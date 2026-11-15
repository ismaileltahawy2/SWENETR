import type { D1Database } from "@cloudflare/workers-types";
import type { AiTaskAuthorizationContext } from "./task-authorization";
import { dispatchAgentTask, type AgentDispatchResult } from "./agent-orchestrator";
import { createServerCommerceReadHandlers } from "./server-commerce-read-handlers";

type ReadOnlyCommerceDatabase = Pick<D1Database, "prepare">;

/**
 * Server-only entry point for the transitional, read-only commerce specialists.
 * It deliberately accepts no handler map, registry, or client-supplied database
 * from the request payload. The authenticated server function supplies its
 * bound database and authorization snapshot; handler composition stays here.
 *
 * This wrapper does not make the legacy path part of the durable mission-child
 * execution ledger and must not be used for side-effecting agents.
 */
export function dispatchServerCommerceRead(input: {
  db: ReadOnlyCommerceDatabase;
  task: unknown;
  authorization: AiTaskAuthorizationContext;
  signal?: AbortSignal;
}): Promise<AgentDispatchResult> {
  const handlers = createServerCommerceReadHandlers(input.db);
  return dispatchAgentTask({
    task: input.task,
    authorization: input.authorization,
    handlers,
    ...(input.signal ? { signal: input.signal } : {}),
  });
}
