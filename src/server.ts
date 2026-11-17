import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { applySecurityHeaders } from "./lib/security-headers.server";
import { runScheduledMissionRecovery } from "./lib/agents/run-scheduled-mission-recovery.server";
import { runScheduledSecretQuarantineCleanup } from "./lib/agents/run-scheduled-secret-quarantine-cleanup.server";
import {
  createAgentVerifierSecretEnvelopeStore,
  createAgentWorkloadSecretEnvelopeStore,
} from "./lib/agents/create-agent-workload-secret-envelope-store.server";
import type { D1Database } from "@cloudflare/workers-types";

type ScheduledEnv = {
  DB?: D1Database;
  SWENETR_AGENT_RECOVERY_SCHEDULE_ENABLED?: string;
  SWENETR_AGENT_SECRET_QUARANTINE_RETRY_ENABLED?: string;
  SWENETR_OWNER_USER_ID?: string;
  SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID?: string;
  SWENETR_AGENT_ENVELOPE_ROOT_KEY?: { get(): Promise<string> };
  SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS?: { get(): Promise<string> };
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
    // Scheduled work is independently opt-in; no secret cleanup runs from an
    // HTTP request or merely because the Worker has a D1 binding.
    const jobs: Promise<unknown>[] = [];
    if (env.SWENETR_AGENT_RECOVERY_SCHEDULE_ENABLED === "true" && env.DB) {
      jobs.push(
        runScheduledMissionRecovery(env.DB,25)
          .then(summary => console.info("SWENETR scheduled mission recovery completed",summary))
          .catch(error => console.error("SWENETR scheduled mission recovery failed",error)),
      );
    }
    if (
      env.SWENETR_AGENT_SECRET_QUARANTINE_RETRY_ENABLED === "true" &&
      env.DB &&
      env.SWENETR_OWNER_USER_ID
    ) {
      jobs.push(
        Promise.all([
          createAgentWorkloadSecretEnvelopeStore(env.DB,env),
          createAgentVerifierSecretEnvelopeStore(env.DB,env),
        ])
          .then(([workload,verifier]) => runScheduledSecretQuarantineCleanup(
            env.DB!,
            {workload,verifier},
            {actorUserId:env.SWENETR_OWNER_USER_ID!},
          ))
          .then(summary => console.info("SWENETR scheduled secret quarantine cleanup completed",summary))
          .catch(error => console.error("SWENETR scheduled secret quarantine cleanup failed",error)),
      );
    }
    if (jobs.length > 0) ctx.waitUntil(Promise.all(jobs));
  },
};
