import type { SwenetrRole } from "./capability-registry";
import { proposeAiIntentFromMessage } from "./conversation-intent-fallback";

/**
 * Server-only classifier port. Implementations may suggest intent candidates,
 * but callers MUST treat the proposal as untrusted and pass it through
 * prepareAiConversationTask/resolveAiIntentProposal before task creation.
 *
 * This boundary deliberately returns unknown so provider-specific output never
 * becomes an authorization type. It accepts only message text and a role
 * already derived from the authenticated server session.
 */
export interface AiConversationIntentClassifier {
  classify(input: {
    message: string;
    authenticatedRole: SwenetrRole;
  }): Promise<unknown>;
}

/** Current zero-cost implementation; not a language model. */
export class DeterministicAiConversationIntentClassifier
implements AiConversationIntentClassifier {
  async classify(input: {
    message: string;
    authenticatedRole: SwenetrRole;
  }): Promise<unknown> {
    return proposeAiIntentFromMessage(input.message, input.authenticatedRole);
  }
}

/** Single default instance for the server request path. */
export const defaultAiConversationIntentClassifier: AiConversationIntentClassifier =
  new DeterministicAiConversationIntentClassifier();


/**
 * Converts classifier infrastructure failures into an empty, untrusted
 * proposal. The normal intent gate then asks the user to clarify; transport,
 * provider, and credential diagnostics are never exposed to the browser.
 */
export async function classifyAiConversationIntentSafely(
  classifier: AiConversationIntentClassifier,
  input: { message: string; authenticatedRole: SwenetrRole },
): Promise<unknown> {
  try {
    return await classifier.classify(input);
  } catch {
    return { candidates: [] };
  }
}
