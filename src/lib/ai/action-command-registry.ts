import type { ZodType } from "zod";

/**
 * Domain command allow-list for AI-proposed state changes.
 *
 * Intentionally empty: a command must be registered only after its owning
 * SWENETR domain defines the payload schema, resource/version revalidation,
 * idempotency semantics and explicit execution policy. A string-shaped
 * actionType is never sufficient authorization.
 */
export interface AiActionCommandDefinition {
  actionType: string;
  capabilityId: string;
  resourceTypes: readonly string[];
  risk: "low" | "material" | "critical";
  payloadSchema: ZodType<unknown>;
  requiresFreshResourceVersion: true;
  executionEnabled: false;
}

export const AI_ACTION_COMMANDS = {} as const satisfies Record<string, AiActionCommandDefinition>;

export function getAiActionCommand(actionType: string): AiActionCommandDefinition | undefined {
  return Object.values(AI_ACTION_COMMANDS).find((command) => command.actionType === actionType);
}
