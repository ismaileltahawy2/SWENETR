// Server-only access to this app's Cloudflare bindings. Each is present ONLY if
// opted into via app.manifest.json (D1 `DB`, R2 `STORAGE`, KV `KV`, and the
// container `CONTAINER`) — so the accessors are optional; guard before use.
// `cloudflare:workers` is the Workers-runtime module that exposes the Worker
// env (bindings) — usable inside any server-side code (server functions,
// server routes). It is NOT bundled; the runtime provides it.
import { env } from "cloudflare:workers";
// Import the binding types directly — NOT via the global tsconfig `types` list,
// which would clobber the DOM globals the client/SSR React code relies on.
import type {
  D1Database,
  DurableObjectNamespace,
  KVNamespace,
  R2Bucket,
} from "@cloudflare/workers-types";

type AppEnv = {
  DB?: D1Database;
  STORAGE?: R2Bucket;
  KV?: KVNamespace;
  // The container's Durable Object — present only when "container" is set in
  // the manifest. Reach an instance with env.CONTAINER.getByName(id), then
  // .fetch(). See skills/containers.md.
  CONTAINER?: DurableObjectNamespace;
  HF_ENV?: string;
  APP_SLUG?: string;
  // Configure as a protected Worker secret/variable; never accept admin identity from client input.
  SWENETR_ADMIN_USER_ID?: string;
  // Dedicated owner-only identity for sensitive Budget Surplus inspection; fail closed when unset.
  SWENETR_OWNER_USER_ID?: string;
  // Non-secret active key identifier; key material is resolved asynchronously from Secrets Store.
  SWENETR_AGENT_ENVELOPE_ROOT_KEY_ID?: string;
  SWENETR_AGENT_ENVELOPE_ROOT_KEY?: { get(): Promise<string> };
  // Optional Secrets Store binding containing the JSON map of retiring root-key IDs to base64url values.
  SWENETR_AGENT_ENVELOPE_PREVIOUS_ROOT_KEYS?: { get(): Promise<string> };
  // Explicit opt-in for the V3 atomic fulfillment writer; absent/false keeps V2 live.
  SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED?: string;
  // Explicit owner-controlled opt-in for buyer-paid commission preview and order snapshots.
  SWENETR_COMMISSION_LAUNCH_ENABLED?: string;
  // Secret HMAC pepper for guest-order claim digests; never exposed to client code.
  SWENETR_GUEST_ORDER_CLAIM_PEPPER?: string;
  // Internal Worker service binding that dispatches OTPs through a separately configured provider.
  GUEST_ORDER_CLAIM_DELIVERY?: { fetch(request: Request): Promise<Response> };
};

export function bindings(): AppEnv {
  return env as unknown as AppEnv;
}
