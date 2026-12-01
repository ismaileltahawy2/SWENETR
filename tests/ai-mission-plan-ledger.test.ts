import { describe, expect, test } from "bun:test";
import { loadAiMissionPlan, persistAiMissionPlan } from "../src/lib/ai/mission-plan-ledger";

const parentId = "11111111-1111-4111-8111-111111111111";
const principalId = "user-1";
const tenantId = "tenant-1";
const envelope = {
  schemaVersion: 1,
  taskId: parentId,
  parentTaskId: null,
  principal: { kind: "human", id: principalId },
  tenantId,
  intent: "mission.read",
  mode: "read",
  resourceScope: [{ type: "public_catalog_product", id: "catalog-root", tenantId }],
  capabilityIds: ["catalog.public.read"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-14T10:00:00.000Z",
  expiresAt: "2026-11-14T10:10:00.000Z",
};
const proposal = {
  goal: "Read the public catalog",
  steps: [{ stepId: "catalog", capabilityId: "catalog.public.read", dependsOn: [] }],
};

function fakeDatabase(state = "policy_checked") {
  const plans = new Map<string, { tenant_id: string; principal_id: string; plan_digest: string; plan_json: string }>();
  const parent = {
    tenant_id: tenantId,
    principal_kind: "human",
    principal_id: principalId,
    envelope_json: JSON.stringify(envelope),
    state,
  };
  const db = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) { args = values; return statement; },
        async first() {
          if (sql.includes("FROM ai_task_runs")) return parent;
          if (sql.includes("FROM ai_mission_plans")) return plans.get(String(args[0])) ?? null;
          return null;
        },
        async run() {
          if (sql.includes("INSERT INTO ai_mission_plans")) {
            plans.set(String(args[0]), {
              tenant_id: String(args[1]),
              principal_id: String(args[2]),
              plan_json: String(args[3]),
              plan_digest: String(args[4]),
            });
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      };
      return statement;
    },
  };
  return { db: db as never, plans, parent };
}

describe("immutable mission plan persistence boundary", () => {
  test("stores a validated plan once and returns an identical replay", async () => {
    const { db, plans } = fakeDatabase();
    const input = {
      parentTaskId: parentId, tenantId, principalId, role: "customer" as const,
      proposal, now: "2026-11-14T10:01:00.000Z",
    };
    const first = await persistAiMissionPlan(db, input);
    expect(first).toMatchObject({ ok: true, executable: false, repeated: false });
    expect(plans.size).toBe(1);
    const replay = await persistAiMissionPlan(db, input);
    expect(replay).toMatchObject({ ok: true, executable: false, repeated: true });
    expect(replay).toMatchObject({ planDigest: (first as { ok: true; planDigest: string }).planDigest });
  });

  test("rejects parent scope mismatch, wrong state, and expired task window", async () => {
    const mismatch = fakeDatabase();
    mismatch.parent.tenant_id = "tenant-2";
    expect(await persistAiMissionPlan(mismatch.db, {
      parentTaskId: parentId, tenantId, principalId, role: "customer", proposal,
      now: "2026-11-14T10:01:00.000Z",
    })).toMatchObject({ ok: false, reason: "parent_scope_mismatch" });

    const notReady = fakeDatabase("dispatched");
    expect(await persistAiMissionPlan(notReady.db, {
      parentTaskId: parentId, tenantId, principalId, role: "customer", proposal,
      now: "2026-11-14T10:01:00.000Z",
    })).toMatchObject({ ok: false, reason: "parent_not_ready" });

    const expired = fakeDatabase();
    expect(await persistAiMissionPlan(expired.db, {
      parentTaskId: parentId, tenantId, principalId, role: "customer", proposal,
      now: "2026-11-14T10:10:00.000Z",
    })).toMatchObject({ ok: false, reason: "parent_scope_mismatch" });
  });

  test("rejects plans that widen the parent capability ceiling or violate role policy", async () => {
    const { db } = fakeDatabase();
    expect(await persistAiMissionPlan(db, {
      parentTaskId: parentId, tenantId, principalId, role: "customer",
      proposal: { goal: "Widen", steps: [{ stepId: "stats", capabilityId: "platform.public.stats.read", dependsOn: [] }] },
      now: "2026-11-14T10:01:00.000Z",
    })).toMatchObject({ ok: false, reason: "parent_capability_mismatch" });

    expect(await persistAiMissionPlan(db, {
      parentTaskId: parentId, tenantId, principalId, role: "unknown" as never,
      proposal, now: "2026-11-14T10:01:00.000Z",
    })).toMatchObject({ ok: false, reason: "plan_rejected" });
  });

  test("loads only the owner-bound plan after digest and current registry revalidation", async () => {
    const { db, plans } = fakeDatabase();
    const input = {
      parentTaskId: parentId, tenantId, principalId, role: "customer" as const,
      proposal, now: "2026-11-14T10:01:00.000Z",
    };
    await persistAiMissionPlan(db, input);
    const loaded = await loadAiMissionPlan(db, {
      parentTaskId: parentId, tenantId, principalId, role: "customer",
    });
    expect(loaded).toMatchObject({ ok: true, executable: false, plan: { accepted: true } });
    expect(await loadAiMissionPlan(db, {
      parentTaskId: parentId, tenantId: "tenant-other", principalId, role: "customer",
    })).toMatchObject({ ok: false, reason: "parent_scope_mismatch" });

    const saved = plans.get(parentId)!;
    plans.set(parentId, { ...saved, plan_json: saved.plan_json.replace("Read the public catalog", "Tampered plan") });
    expect(await loadAiMissionPlan(db, {
      parentTaskId: parentId, tenantId, principalId, role: "customer",
    })).toMatchObject({ ok: false, reason: "plan_integrity_failure" });
  });

});


test("mission plan ledger entry points reject accessor-backed requests without invoking getters", async () => {
  let calls = 0;
  const hostile = Object.defineProperty({}, "parentTaskId", {
    enumerable: true,
    get() { calls += 1; return parentId; },
  });
  const { db } = fakeDatabase();
  expect(await persistAiMissionPlan(db, hostile as never))
    .toMatchObject({ ok: false, reason: "invalid_input" });
  expect(await loadAiMissionPlan(db, hostile as never))
    .toMatchObject({ ok: false, reason: "invalid_input" });
  expect(calls).toBe(0);
});
