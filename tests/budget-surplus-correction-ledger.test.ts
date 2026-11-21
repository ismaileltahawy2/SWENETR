import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { requestBudgetSurplusCorrection, decideBudgetSurplusCorrection, executeBudgetSurplusCorrection, auditBudgetSurplusCorrection } from "../src/lib/commerce/budget-surplus-correction-workflow";

function createDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrationDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
  }

  const insertUser = db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  );
  for (const [id, role] of [
    ["correction-requester", "merchant"],
    ["correction-owner", "merchant"],
    ["correction-executor", "merchant"],
    ["correction-auditor", "merchant"],
  ]) {
    insertUser.run(id, id, `${id}@example.invalid`, "hash", "salt", role);
  }

  db.query("INSERT INTO products (id,owner_id,title,price_minor,stock,status) VALUES (?,?,?,?,?,'active')")
    .run("correction-product", "correction-requester", "Correction fixture", 40000, 2);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')")
    .run("correction-order", "correction-product", "correction-requester", "Test customer", "0000000000", "Test address", 1, 40000, 40000, 40000, "EGP");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,rule_version,commission_rate_basis_points,commission_rate_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("correction-allocation", "correction-order", "commission:correction-order", "EGP", 40000, 1000, 500, 400, 100, 200, 200, "commission-split-v2-50-20-20-10", 250, "commission-rate-v2-250bp");
  db.query("UPDATE orders SET status='fulfilled' WHERE id='correction-order'").run();
  db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)")
    .run("correction-original", "correction-allocation", "referral", 400, "EGP", "no_referral_attribution", "budget-surplus:correction-original");
  return db;
}

function insertRequest(db: Database, options: {
  id?: string; amount?: number; requester?: string; idempotency?: string;
} = {}) {
  db.query(`INSERT INTO budget_surplus_correction_requests
    (id,original_entry_id,allocation_id,requester_user_id,amount_minor,currency,
     reason_code,reason_text,evidence_refs_json,idempotency_key)
    VALUES (?,?,?,?,?,'EGP','incorrect_source_classification',
      'Original entry requires an independently reviewed correction','[]',?)`)
    .run(
      options.id ?? "correction-request",
      "correction-original",
      "correction-allocation",
      options.requester ?? "correction-requester",
      options.amount ?? 400,
      options.idempotency ?? "correction-request-key",
    );
}

function approveRequest(db: Database, options: {
  requestId?: string; approver?: string; decision?: "approved" | "rejected";
} = {}) {
  const requestId = options.requestId ?? "correction-request";
  db.query(`INSERT INTO budget_surplus_correction_approvals
    (id,request_id,approver_user_id,decision,decision_reason,idempotency_key)
    VALUES (?,?,?,?,?,?)`)
    .run("correction-approval", requestId, options.approver ?? "correction-owner",
      options.decision ?? "approved", "Independent owner review decision", "correction-approval-key");
  db.query("UPDATE budget_surplus_correction_requests SET status=? WHERE id=?")
    .run(options.decision ?? "approved", requestId);
}

test("Budget Surplus correction is a linked full-amount reversal and affects the effective balance only after independent audit", () => {
  const db = createDatabase();
  try {
    insertRequest(db);
    approveRequest(db);

    db.query(`INSERT INTO budget_surplus_correction_entries
      (id,request_id,approval_id,original_entry_id,allocation_id,bucket_key,
       amount_minor,currency,reason_code,executor_user_id,idempotency_key)
      VALUES ('correction-entry','correction-request','correction-approval',
       'correction-original','correction-allocation','referral',400,'EGP',
       'incorrect_source_classification','correction-executor','correction-entry-key')`).run();

    expect(db.query("SELECT SUM(signed_amount_minor) AS balance FROM budget_surplus_effective_entries").get())
      .toEqual({ balance: 400 });

    db.query(`INSERT INTO budget_surplus_correction_audits
      (id,correction_entry_id,audit_sequence,auditor_user_id,decision,audit_reason,idempotency_key)
      VALUES ('correction-audit','correction-entry',1,'correction-auditor',
       'verified','Source, approval, amount and linked reversal independently reconciled','correction-audit-key')`).run();

    expect(db.query("SELECT SUM(signed_amount_minor) AS balance FROM budget_surplus_effective_entries").get())
      .toEqual({ balance: 0 });
    expect(db.query("SELECT amount_minor,reason FROM budget_surplus_entries WHERE id='correction-original'").get())
      .toEqual({ amount_minor: 400, reason: "no_referral_attribution" });
    expect(db.query("SELECT original_entry_id,amount_minor,currency FROM budget_surplus_correction_entries").get())
      .toEqual({ original_entry_id: "correction-original", amount_minor: 400, currency: "EGP" });

    expect(() => db.query("UPDATE budget_surplus_entries SET amount_minor=1 WHERE id='correction-original'").run())
      .toThrow(/immutable/);
    expect(() => db.query("DELETE FROM budget_surplus_entries WHERE id='correction-original'").run())
      .toThrow(/cannot be deleted/);
    expect(() => db.query("UPDATE budget_surplus_correction_entries SET amount_minor=1 WHERE id='correction-entry'").run())
      .toThrow(/immutable/);
  } finally {
    db.close();
  }
});

test("Budget Surplus correction rejects mismatched source amounts and self-approval", () => {
  const db = createDatabase();
  try {
    expect(() => insertRequest(db, { amount: 399 })).toThrow(/exact original entry amount/);
    insertRequest(db);
    expect(() => approveRequest(db, { approver: "correction-requester" }))
      .toThrow(/independent approver/);
    expect(db.query("SELECT status FROM budget_surplus_correction_requests WHERE id='correction-request'").get())
      .toEqual({ status: "pending" });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_correction_approvals").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("Budget Surplus correction rejects execution before approval, shared executor identity, and non-independent audit", () => {
  const db = createDatabase();
  try {
    insertRequest(db);
    const correctionSql = `INSERT INTO budget_surplus_correction_entries
      (id,request_id,approval_id,original_entry_id,allocation_id,bucket_key,
       amount_minor,currency,reason_code,executor_user_id,idempotency_key)
      VALUES ('correction-entry','correction-request','correction-approval',
       'correction-original','correction-allocation','referral',400,'EGP',
       'incorrect_source_classification',?,'correction-entry-key')`;

    expect(() => db.query(correctionSql).run("correction-executor"))
      .toThrow(/approved independent review/);

    approveRequest(db);
    expect(() => db.query(correctionSql).run("correction-owner"))
      .toThrow(/separate executor/);
    db.query(correctionSql).run("correction-executor");

    const auditSql = `INSERT INTO budget_surplus_correction_audits
      (id,correction_entry_id,audit_sequence,auditor_user_id,decision,audit_reason,idempotency_key)
      VALUES ('correction-audit','correction-entry',1,?,'verified',
       'Independent audit','correction-audit-key')`;
    expect(() => db.query(auditSql).run("correction-executor"))
      .toThrow(/independent auditor/);
    expect(() => db.query(auditSql).run("correction-owner"))
      .toThrow(/independent auditor/);

    db.query(auditSql).run("correction-auditor");
    expect(() => db.query("UPDATE budget_surplus_correction_audits SET decision='exception' WHERE id='correction-audit'").run())
      .toThrow(/immutable/);
    expect(() => db.query("DELETE FROM budget_surplus_correction_audits WHERE id='correction-audit'").run())
      .toThrow(/cannot be deleted/);
  } finally {
    db.close();
  }
});

test("rejected Budget Surplus correction request cannot produce a reversal entry", () => {
  const db = createDatabase();
  try {
    insertRequest(db);
    approveRequest(db, { decision: "rejected" });
    expect(db.query("SELECT status FROM budget_surplus_correction_requests WHERE id='correction-request'").get())
      .toEqual({ status: "rejected" });
    expect(() => db.query(`INSERT INTO budget_surplus_correction_entries
      (id,request_id,approval_id,original_entry_id,allocation_id,bucket_key,
       amount_minor,currency,reason_code,executor_user_id,idempotency_key)
      VALUES ('correction-entry','correction-request','correction-approval',
       'correction-original','correction-allocation','referral',400,'EGP',
       'incorrect_source_classification','correction-executor','correction-entry-key')`).run())
      .toThrow(/approved independent review/);
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_correction_entries").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("only the merchant owning the fulfilled source order may request its Budget Surplus correction", () => {
  const db = createDatabase();
  try {
    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run("unrelated-merchant", "Unrelated Merchant", "unrelated-merchant@example.invalid", "hash", "salt", "merchant");
    expect(() => insertRequest(db, { requester: "unrelated-merchant" }))
      .toThrow(/exact original entry amount, currency and allocation/);
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_correction_requests").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


function d1Adapter(sqlite: Database, options: { loseNextBatchAck?: boolean } = {}) {
  let loseNextBatchAck = options.loseNextBatchAck ?? false;
  const adapter = {
    prepare(sql: string) {
      let values: unknown[] = [];
      const statement = {
        bind(...next: unknown[]) { values = next; return this; },
        async first<T>() { return (sqlite.query(sql).get(...values) as T | undefined) ?? null; },
        async all<T>() { return { results: sqlite.query(sql).all(...values) as T[] }; },
        async run() { return sqlite.query(sql).run(...values); },
        runSync() { return sqlite.query(sql).run(...values); },
      };
      return statement;
    },
    async batch(statements: Array<{ runSync(): { changes: number } }>) {
      const execute = sqlite.transaction(() => statements.map((statement) => statement.runSync()));
      const result = execute();
      if (loseNextBatchAck) {
        loseNextBatchAck = false;
        throw new Error("simulated lost approval batch acknowledgement after commit");
      }
      return result.map((entry) => ({ meta: { changes: entry.changes } }));
    },
  };
  return adapter as never;
}

const requestInput = {
  originalEntryId: "correction-original",
  reasonCode: "incorrect_source_classification",
  reasonText: "The original Budget Surplus classification requires correction.",
  evidenceRefs: ["evidence://source-record-1"],
  idempotencyKey: "budget-surplus-request-key-0001",
};

test("merchant correction request derives the original amount and replays only the exact payload", async () => {
  const db = createDatabase();
  try {
    const adapter = d1Adapter(db);
    const first = await requestBudgetSurplusCorrection(
      adapter,
      { id: "correction-requester", role: "merchant" },
      requestInput,
    );
    expect(first).toMatchObject({ ok: true, repeated: false, amountMinor: 400, currency: "EGP" });
    if (!first.ok) throw new Error("expected a persisted correction request");
    const repeated = await requestBudgetSurplusCorrection(
      adapter,
      { id: "correction-requester", role: "merchant" },
      requestInput,
    );
    expect(repeated).toEqual({ ...first, repeated: true });

    const changed = await requestBudgetSurplusCorrection(
      adapter,
      { id: "correction-requester", role: "merchant" },
      { ...requestInput, reasonText: "Changed payload with same key." },
    );
    expect(changed).toEqual({ ok: false, reason: "idempotency_conflict" });
    expect(db.query("SELECT amount_minor,currency,status FROM budget_surplus_correction_requests").get())
      .toEqual({ amount_minor: 400, currency: "EGP", status: "pending" });
  } finally {
    db.close();
  }
});

test("exact correction request retry remains recoverable after the source order changes state", async () => {
  const db = createDatabase();
  try {
    const adapter = d1Adapter(db);
    const first = await requestBudgetSurplusCorrection(
      adapter,
      { id: "correction-requester", role: "merchant" },
      requestInput,
    );
    expect(first).toMatchObject({ ok: true, repeated: false });
    if (!first.ok) throw new Error("expected persisted correction request");

    db.query("UPDATE orders SET status='accepted' WHERE id='correction-order'").run();

    const replay = await requestBudgetSurplusCorrection(
      adapter,
      { id: "correction-requester", role: "merchant" },
      requestInput,
    );
    expect(replay).toEqual({ ...first, repeated: true });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_correction_requests").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("correction requests reject unrelated merchants and approvals reject non-owner or self-approval", async () => {
  const db = createDatabase();
  try {
    const adapter = d1Adapter(db);
    expect(await requestBudgetSurplusCorrection(
      adapter,
      { id: "unrelated-merchant", role: "merchant" },
      requestInput,
    )).toEqual({ ok: false, reason: "source_not_eligible" });
    const request = await requestBudgetSurplusCorrection(
      adapter,
      { id: "correction-requester", role: "merchant" },
      requestInput,
    );
    expect(request.ok).toBe(true);
    if (!request.ok) throw new Error("expected request");

    const approvalInput = {
      requestId: request.requestId,
      decision: "approved" as const,
      decisionReason: "Reviewed source and evidence; approve the linked correction request.",
      idempotencyKey: "budget-surplus-approval-key-0001",
    };
    expect(await decideBudgetSurplusCorrection(
      adapter,
      { id: "another-user", role: "merchant" },
      "correction-owner",
      approvalInput,
    )).toEqual({ ok: false, reason: "forbidden" });
    expect(await decideBudgetSurplusCorrection(
      adapter,
      { id: "correction-requester", role: "merchant" },
      "correction-requester",
      approvalInput,
    )).toEqual({ ok: false, reason: "self_approval" });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_correction_approvals").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});

test("configured owner approval atomically records the decision and recovers a lost D1 acknowledgement", async () => {
  const db = createDatabase();
  try {
    const adapter = d1Adapter(db, { loseNextBatchAck: true });
    const request = await requestBudgetSurplusCorrection(
      adapter,
      { id: "correction-requester", role: "merchant" },
      requestInput,
    );
    expect(request.ok).toBe(true);
    if (!request.ok) throw new Error("expected request");
    const input = {
      requestId: request.requestId,
      decision: "approved" as const,
      decisionReason: "Reviewed source and evidence; approve the linked correction request.",
      idempotencyKey: "budget-surplus-approval-key-0001",
    };
    const approved = await decideBudgetSurplusCorrection(
      adapter,
      { id: "correction-owner", role: "merchant" },
      "correction-owner",
      input,
    );
    expect(approved).toMatchObject({ ok: true, repeated: true, decision: "approved" });
    expect(db.query("SELECT status FROM budget_surplus_correction_requests WHERE id=?").get(request.requestId))
      .toEqual({ status: "approved" });
    expect(db.query("SELECT approver_user_id,decision FROM budget_surplus_correction_approvals WHERE request_id=?").get(request.requestId))
      .toEqual({ approver_user_id: "correction-owner", decision: "approved" });

    const retry = await decideBudgetSurplusCorrection(
      adapter,
      { id: "correction-owner", role: "merchant" },
      "correction-owner",
      input,
    );
    expect(retry).toMatchObject({ ok: true, repeated: true, decision: "approved" });
  } finally {
    db.close();
  }
});

test("only one pending or approved correction request may exist per original entry", () => {
  const db = createDatabase();
  try {
    insertRequest(db);
    expect(() => insertRequest(db, {
      id: "correction-request-duplicate",
      idempotency: "correction-request-key-duplicate",
    })).toThrow(/UNIQUE constraint failed/);
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_correction_requests").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});


test("correction execution and independent verified audit are separate idempotent steps", async () => {
  const db = createDatabase();
  try {
    const adapter = d1Adapter(db);
    const request = await requestBudgetSurplusCorrection(
      adapter,
      { id: "correction-requester", role: "merchant" },
      requestInput,
    );
    expect(request.ok).toBe(true);
    if (!request.ok) throw new Error("expected correction request");

    const approval = await decideBudgetSurplusCorrection(
      adapter,
      { id: "correction-owner", role: "merchant" },
      "correction-owner",
      {
        requestId: request.requestId,
        decision: "approved",
        decisionReason: "Reviewed source and evidence; approve the linked correction request.",
        idempotencyKey: "budget-surplus-approval-key-0002",
      },
    );
    expect(approval.ok).toBe(true);

    const executionInput = {
      requestId: request.requestId,
      idempotencyKey: "budget-surplus-execution-key-0001",
    };
    const executed = await executeBudgetSurplusCorrection(
      adapter,
      { id: "correction-executor", role: "merchant" },
      "correction-executor",
      executionInput.requestId,
      executionInput.idempotencyKey,
    );
    expect(executed).toMatchObject({ ok: true, repeated: false, requestId: request.requestId });
    if (!executed.ok) throw new Error("expected correction execution");
    expect(db.query("SELECT SUM(signed_amount_minor) AS balance FROM budget_surplus_effective_entries").get())
      .toEqual({ balance: 400 });

    const replay = await executeBudgetSurplusCorrection(
      adapter,
      { id: "correction-executor", role: "merchant" },
      "correction-executor",
      executionInput.requestId,
      executionInput.idempotencyKey,
    );
    expect(replay).toMatchObject({ ok: true, repeated: true, correctionEntryId: executed.correctionEntryId });

    const auditInput = {
      correctionEntryId: executed.correctionEntryId,
      decision: "verified" as const,
      auditReason: "Independently reconciled original, approval, amount and reversal.",
      idempotencyKey: "budget-surplus-audit-key-0001",
    };
    expect(await auditBudgetSurplusCorrection(
      adapter,
      { id: "correction-executor", role: "merchant" },
      "correction-auditor",
      auditInput,
    )).toEqual({ ok: false, reason: "forbidden" });

    const audited = await auditBudgetSurplusCorrection(
      adapter,
      { id: "correction-auditor", role: "merchant" },
      "correction-auditor",
      auditInput,
    );
    expect(audited).toMatchObject({ ok: true, repeated: false, decision: "verified" });
    expect(db.query("SELECT SUM(signed_amount_minor) AS balance FROM budget_surplus_effective_entries").get())
      .toEqual({ balance: 0 });

    const auditReplay = await auditBudgetSurplusCorrection(
      adapter,
      { id: "correction-auditor", role: "merchant" },
      "correction-auditor",
      auditInput,
    );
    expect(auditReplay).toMatchObject({ ok: true, repeated: true, decision: "verified" });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_correction_entries").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_correction_audits").get())
      .toEqual({ count: 1 });
  } finally {
    db.close();
  }
});

test("executor and auditor identities must be separate from every prior correction actor", async () => {
  const db = createDatabase();
  try {
    const adapter = d1Adapter(db);
    const request = await requestBudgetSurplusCorrection(
      adapter,
      { id: "correction-requester", role: "merchant" },
      requestInput,
    );
    expect(request.ok).toBe(true);
    if (!request.ok) throw new Error("expected correction request");
    await decideBudgetSurplusCorrection(
      adapter,
      { id: "correction-owner", role: "merchant" },
      "correction-owner",
      {
        requestId: request.requestId,
        decision: "approved",
        decisionReason: "Reviewed source and evidence; approve the linked correction request.",
        idempotencyKey: "budget-surplus-approval-key-0003",
      },
    );

    expect(await executeBudgetSurplusCorrection(
      adapter,
      { id: "correction-owner", role: "merchant" },
      "correction-owner",
      request.requestId,
      "budget-surplus-execution-key-0002",
    )).toEqual({ ok: false, reason: "role_collision" });

    const executed = await executeBudgetSurplusCorrection(
      adapter,
      { id: "correction-executor", role: "merchant" },
      "correction-executor",
      request.requestId,
      "budget-surplus-execution-key-0003",
    );
    expect(executed.ok).toBe(true);
    if (!executed.ok) throw new Error("expected correction execution");

    expect(await auditBudgetSurplusCorrection(
      adapter,
      { id: "correction-executor", role: "merchant" },
      "correction-executor",
      {
        correctionEntryId: executed.correctionEntryId,
        decision: "verified",
        auditReason: "Independently reconciled original, approval, amount and reversal.",
        idempotencyKey: "budget-surplus-audit-key-0002",
      },
    )).toEqual({ ok: false, reason: "role_collision" });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_correction_audits").get())
      .toEqual({ count: 0 });
  } finally {
    db.close();
  }
});


test("an exception audit remains immutable and a later independent re-audit controls the effective balance", async () => {
  const db = createDatabase();
  try {
    const adapter = d1Adapter(db);
    const request = await requestBudgetSurplusCorrection(adapter,
      { id: "correction-requester", role: "merchant" }, requestInput);
    expect(request.ok).toBe(true);
    if (!request.ok) throw new Error("expected request");
    await decideBudgetSurplusCorrection(adapter,
      { id: "correction-owner", role: "merchant" }, "correction-owner", {
        requestId: request.requestId,
        decision: "approved",
        decisionReason: "Reviewed source and evidence; approve the linked correction request.",
        idempotencyKey: "budget-surplus-approval-re-audit",
      });
    const executed = await executeBudgetSurplusCorrection(adapter,
      { id: "correction-executor", role: "merchant" }, "correction-executor",
      request.requestId, "budget-surplus-execution-re-audit");
    expect(executed.ok).toBe(true);
    if (!executed.ok) throw new Error("expected execution");

    const exception = await auditBudgetSurplusCorrection(adapter,
      { id: "correction-auditor", role: "merchant" }, "correction-auditor", {
        correctionEntryId: executed.correctionEntryId,
        decision: "exception",
        auditReason: "Supporting evidence is incomplete; retain the original balance.",
        idempotencyKey: "budget-surplus-audit-exception",
      });
    expect(exception).toMatchObject({ ok: true, repeated: false, decision: "exception" });
    expect(db.query("SELECT SUM(signed_amount_minor) AS balance FROM budget_surplus_effective_entries").get())
      .toEqual({ balance: 400 });

    const verified = await auditBudgetSurplusCorrection(adapter,
      { id: "correction-auditor", role: "merchant" }, "correction-auditor", {
        correctionEntryId: executed.correctionEntryId,
        decision: "verified",
        auditReason: "Additional evidence received and independently reconciled.",
        idempotencyKey: "budget-surplus-audit-verified",
      });
    expect(verified).toMatchObject({ ok: true, repeated: false, decision: "verified" });
    expect(db.query("SELECT audit_sequence,decision FROM budget_surplus_correction_audits ORDER BY audit_sequence")
      .all()).toEqual([
        { audit_sequence: 1, decision: "exception" },
        { audit_sequence: 2, decision: "verified" },
      ]);
    expect(db.query("SELECT SUM(signed_amount_minor) AS balance FROM budget_surplus_effective_entries").get())
      .toEqual({ balance: 0 });
    expect(() => db.query("UPDATE budget_surplus_correction_audits SET decision='verified' WHERE audit_sequence=1").run())
      .toThrow(/immutable/);
  } finally {
    db.close();
  }
});

test("approval idempotency keys cannot be reused across different correction requests", async () => {
  const db = createDatabase();
  try {
    db.query(`INSERT INTO budget_surplus_entries
      (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
      VALUES ('correction-original-second','correction-allocation','referral',200,'EGP',
        'second eligible source entry','budget-surplus:correction-original-second')`).run();
    const adapter = d1Adapter(db);
    const firstRequest = await requestBudgetSurplusCorrection(
      adapter,
      { id: "correction-requester", role: "merchant" },
      requestInput,
    );
    const secondRequest = await requestBudgetSurplusCorrection(
      adapter,
      { id: "correction-requester", role: "merchant" },
      { ...requestInput, originalEntryId: "correction-original-second",
        idempotencyKey: "budget-surplus-request-key-0002" },
    );
    expect(firstRequest.ok).toBe(true);
    expect(secondRequest.ok).toBe(true);
    if (!firstRequest.ok || !secondRequest.ok) throw new Error("expected both correction requests");

    const sharedApproval = {
      decision: "approved" as const,
      decisionReason: "Reviewed source and evidence; approve the linked correction request.",
      idempotencyKey: "budget-surplus-shared-approval-key",
    };
    const firstApproval = await decideBudgetSurplusCorrection(
      adapter,
      { id: "correction-owner", role: "merchant" },
      "correction-owner",
      { ...sharedApproval, requestId: firstRequest.requestId },
    );
    expect(firstApproval).toMatchObject({ ok: true, repeated: false });

    const conflictingReuse = await decideBudgetSurplusCorrection(
      adapter,
      { id: "correction-owner", role: "merchant" },
      "correction-owner",
      { ...sharedApproval, requestId: secondRequest.requestId },
    );
    expect(conflictingReuse).toEqual({ ok: false, reason: "idempotency_conflict" });
    expect(db.query("SELECT status FROM budget_surplus_correction_requests WHERE id=?")
      .get(secondRequest.requestId)).toEqual({ status: "pending" });
    expect(db.query("SELECT COUNT(*) AS count FROM budget_surplus_correction_approvals")
      .get()).toEqual({ count: 1 });
  } finally {
    db.close();
  }
});
