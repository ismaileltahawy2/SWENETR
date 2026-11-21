import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, test } from "bun:test";
import type { D1Database } from "@cloudflare/workers-types";
import {
  authenticateAiServicePrincipal,
  digestAiServicePrincipalCredential,
} from "../src/lib/ai/service-principal-auth.server";

const NOW = "2099-11-20T18:00:00.000Z";
const BEFORE = "2099-11-20T17:00:00.000Z";
const AFTER = "2099-11-20T19:00:00.000Z";
const TOKEN = "swenetr_agent_" + "A".repeat(43);

let sqlite: Database;

function createD1(database: Database): Pick<D1Database, "prepare"> {
  return {
    prepare(sql: string) {
      let values: unknown[] = [];
      const statement = {
        bind(...next: unknown[]) { values = next; return statement; },
        async all<T>() {
          return { results: database.query(sql).all(...values as never[]) as T[] };
        },
      };
      return statement as unknown as ReturnType<D1Database["prepare"]>;
    },
  };
}

async function seedPrincipal() {
  sqlite.query(`INSERT INTO ai_service_principals
    (principal_id,tenant_id,agent_id,agent_version,created_at)
    VALUES ('workload-finance','tenant-1','finance-reconciliation','v1',?)`).run(BEFORE);
  sqlite.query(`INSERT INTO ai_service_principal_status_events
    (event_id,principal_id,sequence,status,reason_code,actor_kind,actor_id,occurred_at)
    VALUES ('status-finance-0','workload-finance',0,'active','provisioned','human','owner-1',?)`).run(BEFORE);
}

async function seedCredential(input: {
  token?: string; credentialId?: string; notBefore?: string; expiresAt?: string;
} = {}) {
  const token = input.token ?? TOKEN;
  const digest = await digestAiServicePrincipalCredential(token);
  sqlite.query(`INSERT INTO ai_service_principal_credentials
    (credential_id,principal_id,credential_digest,not_before,expires_at,created_at)
    VALUES (?,'workload-finance',?,?,?,?)`).run(
      input.credentialId ?? 'credential-finance', digest, input.notBefore ?? BEFORE, input.expiresAt ?? AFTER, BEFORE,
    );
  return digest;
}

afterEach(() => sqlite?.close());

describe("AI service-principal bearer authentication", () => {
  test("resolves only the tenant-bound active workload identity", async () => {
    sqlite = new Database(":memory:");
    sqlite.exec("PRAGMA foreign_keys=ON");
    sqlite.exec(readFileSync(new URL("../migrations/0186_ai_task_state_ledger.sql", import.meta.url), "utf8"));
    sqlite.exec(readFileSync(new URL("../migrations/0210_ai_service_principal_delegation_foundation.sql", import.meta.url), "utf8"));
    await seedPrincipal();
    const digest = await seedCredential();
    const result = await authenticateAiServicePrincipal(createD1(sqlite), `Bearer ${TOKEN}`, NOW);
    expect(result).toEqual({
      ok: true,
      principal: {
        kind: "agent",
        principalId: "workload-finance",
        tenantId: "tenant-1",
        agentId: "finance-reconciliation",
        agentVersion: "v1",
      },
    });
    expect(sqlite.query("SELECT credential_digest FROM ai_service_principal_credentials").get())
      .toEqual({ credential_digest: digest });
    expect(JSON.stringify(sqlite.query("SELECT * FROM ai_service_principal_credentials").get()))
      .not.toContain(TOKEN);
  });

  test("rejects missing, malformed and wrong-scheme credentials", async () => {
    sqlite = new Database(":memory:");
    sqlite.exec("PRAGMA foreign_keys=ON");
    sqlite.exec(readFileSync(new URL("../migrations/0186_ai_task_state_ledger.sql", import.meta.url), "utf8"));
    sqlite.exec(readFileSync(new URL("../migrations/0210_ai_service_principal_delegation_foundation.sql", import.meta.url), "utf8"));
    const db = createD1(sqlite);
    expect(await authenticateAiServicePrincipal(db, null, NOW))
      .toEqual({ ok: false, reason: "missing_credential" });
    expect(await authenticateAiServicePrincipal(db, TOKEN, NOW))
      .toEqual({ ok: false, reason: "invalid_credential" });
    expect(await authenticateAiServicePrincipal(db, `Basic ${TOKEN}`, NOW))
      .toEqual({ ok: false, reason: "invalid_credential" });
    expect(await authenticateAiServicePrincipal(db, `Bearer ${TOKEN.slice(0, -1)}!`, NOW))
      .toEqual({ ok: false, reason: "invalid_credential" });
  });

  test("rejects credentials before not-before and at/after expiry", async () => {
    sqlite = new Database(":memory:");
    sqlite.exec("PRAGMA foreign_keys=ON");
    sqlite.exec(readFileSync(new URL("../migrations/0186_ai_task_state_ledger.sql", import.meta.url), "utf8"));
    sqlite.exec(readFileSync(new URL("../migrations/0210_ai_service_principal_delegation_foundation.sql", import.meta.url), "utf8"));
    await seedPrincipal();
    const db = createD1(sqlite);
    await seedCredential({ notBefore: AFTER });
    expect(await authenticateAiServicePrincipal(db, `Bearer ${TOKEN}`, NOW))
      .toEqual({ ok: false, reason: "invalid_credential" });

    const expiredToken = "swenetr_agent_" + "B".repeat(43);
    await seedCredential({
      token: expiredToken, credentialId: "credential-finance-expired",
      notBefore: BEFORE, expiresAt: NOW,
    });
    expect(await authenticateAiServicePrincipal(db, `Bearer ${expiredToken}`, NOW))
      .toEqual({ ok: false, reason: "invalid_credential" });
  });

  test("rejects revoked credentials even when their validity window is open", async () => {
    sqlite = new Database(":memory:");
    sqlite.exec("PRAGMA foreign_keys=ON");
    sqlite.exec(readFileSync(new URL("../migrations/0186_ai_task_state_ledger.sql", import.meta.url), "utf8"));
    sqlite.exec(readFileSync(new URL("../migrations/0210_ai_service_principal_delegation_foundation.sql", import.meta.url), "utf8"));
    await seedPrincipal();
    await seedCredential();
    sqlite.query(`INSERT INTO ai_service_credential_revocations
      (revocation_id,credential_id,reason_code,actor_kind,actor_id,revoked_at)
      VALUES ('credential-revoked','credential-finance','rotation','human','owner-1',?)`).run(NOW);
    expect(await authenticateAiServicePrincipal(createD1(sqlite), `Bearer ${TOKEN}`, NOW))
      .toEqual({ ok: false, reason: "invalid_credential" });
  });

  test("rejects credential revocation evidence dated before credential creation", async () => {
    sqlite = new Database(":memory:");
    sqlite.exec("PRAGMA foreign_keys=ON");
    sqlite.exec(readFileSync(new URL("../migrations/0186_ai_task_state_ledger.sql", import.meta.url), "utf8"));
    sqlite.exec(readFileSync(new URL("../migrations/0210_ai_service_principal_delegation_foundation.sql", import.meta.url), "utf8"));
    await seedPrincipal();
    await seedCredential();
    expect(() => sqlite.query(`INSERT INTO ai_service_credential_revocations
      (revocation_id,credential_id,reason_code,actor_kind,actor_id,revoked_at)
      VALUES ('credential-backdated-revocation','credential-finance','rotation','human','owner-1',?)`)
      .run("2099-11-20T16:00:00.000Z")).toThrow("credential revocation must not predate credential creation");
    expect(sqlite.query("SELECT COUNT(*) AS count FROM ai_service_credential_revocations").get())
      .toEqual({ count: 0 });
  });

  test("rejects suspended service principals", async () => {
    sqlite = new Database(":memory:");
    sqlite.exec("PRAGMA foreign_keys=ON");
    sqlite.exec(readFileSync(new URL("../migrations/0186_ai_task_state_ledger.sql", import.meta.url), "utf8"));
    sqlite.exec(readFileSync(new URL("../migrations/0210_ai_service_principal_delegation_foundation.sql", import.meta.url), "utf8"));
    await seedPrincipal();
    await seedCredential();
    const db = createD1(sqlite);
    sqlite.query(`INSERT INTO ai_service_principal_status_events
      (event_id,principal_id,sequence,status,reason_code,actor_kind,actor_id,occurred_at)
      VALUES ('status-finance-1','workload-finance',1,'suspended','security_hold','human','owner-1',?)`).run(NOW);
    expect(await authenticateAiServicePrincipal(db, `Bearer ${TOKEN}`, NOW))
      .toEqual({ ok: false, reason: "invalid_credential" });
  });

  test("fails closed on invalid server clock or unavailable persistence", async () => {
    sqlite = new Database(":memory:");
    sqlite.exec("PRAGMA foreign_keys=ON");
    sqlite.exec(readFileSync(new URL("../migrations/0186_ai_task_state_ledger.sql", import.meta.url), "utf8"));
    sqlite.exec(readFileSync(new URL("../migrations/0210_ai_service_principal_delegation_foundation.sql", import.meta.url), "utf8"));
    const db = createD1(sqlite);
    expect(await authenticateAiServicePrincipal(db, `Bearer ${TOKEN}`, "not-a-date"))
      .toEqual({ ok: false, reason: "invalid_clock" });
    const unavailable = {
      prepare() {
        throw new Error("database unavailable");
      },
    } as unknown as Pick<D1Database, "prepare">;
    expect(await authenticateAiServicePrincipal(unavailable, `Bearer ${TOKEN}`, NOW))
      .toEqual({ ok: false, reason: "unavailable" });
  });
});
