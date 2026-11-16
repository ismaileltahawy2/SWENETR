import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { applySecurityHeaders } from "./lib/security-headers.server";
import { runScheduledMissionRecovery } from "./lib/agents/run-scheduled-mission-recovery.server";
import type { D1Database } from "@cloudflare/workers-types";

type ScheduledEnv = {
  DB?: D1Database;
  SWENETR_AGENT_RECOVERY_SCHEDULE_ENABLED?: string;
};

type ScheduledContext = {
  waitUntil(promise: Promise<unknown>): void;
};

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!body.includes('"unhandled":true') || !body.includes('"message":"HTTPError"')) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return applySecurityHeaders(await normalizeCatastrophicSsrResponse(response));
    } catch (error) {
      console.error(error);
      return applySecurityHeaders(
        new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
      );
    }
  },

  scheduled(_controller: unknown, rawEnv: unknown, ctx: ScheduledContext) {
    const env = rawEnv as ScheduledEnv;
    // Fail closed until the platform explicitly enables the scheduled recovery
    // flag and injects the D1 binding. This handler never handles HTTP requests.
    if (env.SWENETR_AGENT_RECOVERY_SCHEDULE_ENABLED !== "true" || !env.DB) return;
    ctx.waitUntil(
      runScheduledMissionRecovery(env.DB,25)
        .then(summary => console.info("SWENETR scheduled mission recovery completed",summary))
        .catch(error => console.error("SWENETR scheduled mission recovery failed",error)),
    );
  },
};
