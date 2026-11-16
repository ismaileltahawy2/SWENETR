/**
 * Runtime-only accessor for the D1-backed workload credential envelope store.
 * Must be called only from server-side code after the relevant authorization.
 */
import { bindings } from "../bindings.server";
import { createAgentWorkloadSecretEnvelopeStore } from "./create-agent-workload-secret-envelope-store.server";

export async function getAgentWorkloadSecretEnvelopeStore() {
  const env = bindings();
  if (!env.DB) throw new Error("Agent workload secret D1 binding is unavailable.");
  return createAgentWorkloadSecretEnvelopeStore(env.DB, env);
}
