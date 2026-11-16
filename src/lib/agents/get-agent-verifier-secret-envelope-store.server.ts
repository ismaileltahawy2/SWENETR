/**
 * Server-only runtime accessor for encrypted independent-verifier credentials.
 * Invoke only after the relevant server-side authorization.
 */
import { bindings } from "../bindings.server";
import { createAgentVerifierSecretEnvelopeStore } from "./create-agent-workload-secret-envelope-store.server";

export async function getAgentVerifierSecretEnvelopeStore() {
  const env = bindings();
  if (!env.DB) throw new Error("Agent verifier secret D1 binding is unavailable.");
  return createAgentVerifierSecretEnvelopeStore(env.DB, env);
}
