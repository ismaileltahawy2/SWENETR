import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const httpRpcHarness = readFileSync(
  new URL("../scripts/test-http-rpc-security.mjs", import.meta.url),
  "utf8",
);
const transportVerifier = readFileSync(
  new URL("../scripts/verify-server-function-transport.mjs", import.meta.url),
  "utf8",
);

test("built transport verification covers every server function exercised by HTTP/RPC security", () => {
  const exercised = [...new Set(
    [...httpRpcHarness.matchAll(/findRpcId\("([^"]+)"/g)].map((match) => match[1]),
  )].sort();
  const targetBlock = transportVerifier.match(/const targetFunctions = \[([\s\S]*?)\];/)?.[1];
  expect(targetBlock).toBeDefined();
  const verified = [...(targetBlock?.matchAll(/"([^"]+)"/g) ?? [])].map((match) => match[1]);
  expect(new Set(verified).size).toBe(verified.length);
  expect(exercised.filter((name) => !verified.includes(name))).toEqual([]);
});
test("HTTP/RPC currency fixture enrichment rejects partial snapshots and malformed VALUES tuples", () => {
  const start = httpRpcHarness.indexOf("function addApprovedCurrencySnapshotToProductInserts");
  const end = httpRpcHarness.indexOf("\nfunction addVerifiedCustomerIdentityToOrderInserts", start);
  const helper = httpRpcHarness.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(helper).toContain("precisionCount !== definitionCount");
  expect(helper).toContain("precisionCount > 1 || definitionCount > 1");
  expect(helper).toContain("currency snapshot columns must appear together exactly once");
  expect(helper).toContain("tupleValues.length !== columnNames.length");
  expect(helper).toContain("column/value count mismatch before currency snapshot injection");
  expect(helper).toContain("!/^[A-Z]{3}$/.test(currencyCode)");
  expect(helper).toContain("tupleCount === 0");
  expect(helper).toContain("d.approval_status='approved'");
  expect(helper).toContain("JOIN currency_definition_versions d ON d.id=c.definition_version_id");
  expect(helper).toContain("typeof currencyCode !== \"string\" || !/^[A-Z]{3}$/.test(currencyCode)");
  expect(helper).toContain("Could not parse product/order fixture columns for currency snapshot preflight");
  expect(helper).toContain("Could not parse product/order fixture VALUES tuple");
});

test("HTTP/RPC seed fixtures fail closed unless authenticated fulfillment and stockout identities are complete", () => {
  const authStart = httpRpcHarness.indexOf("function assertAuthenticatedFulfillmentOrderFixtures");
  const authEnd = httpRpcHarness.indexOf("\nfunction addApprovedCurrencySnapshotToProductInserts", authStart);
  const authHelper = httpRpcHarness.slice(authStart, authEnd);
  expect(authStart).toBeGreaterThanOrEqual(0);
  expect(authEnd).toBeGreaterThan(authStart);
  expect(authHelper).toContain("values.length !== columns.length");
  expect(authHelper).toContain("customer_user_id");
  expect(authHelper).toContain("rpc-customer-a");
  expect(authHelper).toContain("Missing authenticated customer identity in fulfillment fixtures");
  expect(authHelper).toContain("rpc-order-fulfill-failure");
  expect(authHelper).toContain("rpc-order-legacy-restatement-usd");
  const authPreflight = httpRpcHarness.indexOf("assertAuthenticatedFulfillmentOrderFixtures(readFileSync(seedSqlPath");
  const seedExecution = httpRpcHarness.indexOf('--file", seedSqlPath', authPreflight);
  expect(authPreflight).toBeGreaterThanOrEqual(0);
  expect(seedExecution).toBeGreaterThan(authPreflight);
  expect(httpRpcHarness).toContain("function addVerifiedCustomerIdentityToOrderInserts");
  expect(httpRpcHarness).toContain("stockoutOrderInsertCount !== 4");
  expect(httpRpcHarness).toContain("stockoutCustomerColumnCount !== stockoutOrderInsertCount");
  expect(httpRpcHarness).toContain("stockoutVerifiedCustomerValueCount !== 13");
  expect(httpRpcHarness).toContain('if (stockoutFixtureSnapshotState !== "13|13|13")');
});
test("HTTP/RPC legacy Seroval errors and HTTP status classes fail closed", () => {
  expect(httpRpcHarness).toContain("function classifyLegacyServerFunctionEnvelope");
  expect(httpRpcHarness).toContain("hasTransportError && transportError !== undefined");
  expect(httpRpcHarness).toContain("const hasTransportError = errorIndex >= 0");
  expect(httpRpcHarness).toContain("if (resultIndex >= 0 || errorIndex >= 0)");
  expect(httpRpcHarness).toContain("for (const legacyError of [null, false, 0])");
  expect(httpRpcHarness).toContain("classifyLegacyServerFunctionEnvelope(false, undefined, true, undefined)");
  expect(httpRpcHarness).toContain("Number.isInteger(status) && status >= 200 && status < 300");
  expect(httpRpcHarness).toContain("Number.isInteger(status) && status >= 200 && status < 500");
  expect(httpRpcHarness).toContain("response: { status: 0 }");
  expect(httpRpcHarness).toContain("response: { status: 302 }");
  expect(httpRpcHarness).toContain("response: { status: 500 }");
});

test("HTTP/RPC D1 helper refuses remote, preview, or unconfigured execution", () => {
  const start = httpRpcHarness.indexOf("function runWrangler(args)");
  const end = httpRpcHarness.indexOf("\nfunction runD1ScalarValue", start);
  const helper = httpRpcHarness.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(helper).toContain('normalizedArgs.includes("--local")');
  expect(helper).toContain('arg.startsWith("--remote")');
  expect(helper).toContain('arg.startsWith("--preview")');
  expect(helper).toContain('normalizedArgs.indexOf("--config")');
  expect(helper).toContain('normalizedArgs[configIndex + 1].trim().length === 0');
  expect(helper).toContain("Refusing HTTP/RPC D1 execution without an explicit local-only config");
});

test("HTTP/RPC pure preflights execute inside the temporary-resource cleanup scope", () => {
  const preflight = httpRpcHarness.indexOf("await assertSerovalReferenceDecoding();");
  const mainTry = httpRpcHarness.indexOf("try {\n  // Run pure preflights inside the resource-cleanup scope");
  const cleanup = httpRpcHarness.lastIndexOf("rmSync(persistDir, { recursive: true, force: true })");
  expect(preflight).toBeGreaterThan(mainTry);
  expect(cleanup).toBeGreaterThan(preflight);
});

test("HTTP/RPC harness cleans up the Worker even when proxy shutdown fails", () => {
  const stopStart = httpRpcHarness.indexOf("async function stopChild(child, label)");
  const stopEnd = httpRpcHarness.indexOf("async function closeServer", stopStart);
  const stopHelper = httpRpcHarness.slice(stopStart, stopEnd);
  expect(stopHelper).toContain("child.pid == null");
  const spawnStart = httpRpcHarness.indexOf('worker = spawn("bunx"');
  const spawnError = httpRpcHarness.indexOf('worker.once("error"', spawnStart);
  const spawnPoll = httpRpcHarness.indexOf("if (workerSpawnError || worker.exitCode !== null) break;", spawnStart);
  expect(spawnStart).toBeGreaterThanOrEqual(0);
  expect(spawnError).toBeGreaterThan(spawnStart);
  expect(spawnPoll).toBeGreaterThan(spawnError);
  const proxyCloseMarker = "await closeServer(responseDropProxy)";
  const proxyClosePosition = httpRpcHarness.lastIndexOf(proxyCloseMarker);
  const outerFinally = httpRpcHarness.lastIndexOf("} finally {", proxyClosePosition);
  const finalizer = httpRpcHarness.slice(outerFinally);
  const proxyClose = finalizer.indexOf(proxyCloseMarker);
  const workerStop = finalizer.indexOf('await stopChild(worker, "Local HTTP/RPC Worker")');
  const persistCleanup = finalizer.indexOf("rmSync(persistDir");
  expect(outerFinally).toBeGreaterThanOrEqual(0);
  expect(proxyClose).toBeGreaterThanOrEqual(0);
  expect(workerStop).toBeGreaterThan(proxyClose);
  expect(persistCleanup).toBeGreaterThan(workerStop);
  expect(finalizer).toContain("try {\n    await closeServer");
  expect(finalizer).toContain("} finally {\n    try {\n      await stopChild");
});

test("HTTP/RPC V5 boundary rejects both legacy referral settlement APIs without an obsolete V3 Worker", () => {
  expect(httpRpcHarness).toContain('const prepareV3SettlementId = findRpcId("prepareOwnerReferralV3Settlement");');
  expect(httpRpcHarness).toContain("const nonOwnerV3Settlement = await postServerFunction(prepareV3SettlementId");
  expect(httpRpcHarness).toContain("const legacyV3SettlementAttempt = await postServerFunction(prepareV3SettlementId");
  expect(httpRpcHarness).toContain("canonical_commission_engine_owns_v5_order");
  expect(httpRpcHarness).toContain("commission_referral_v3_policy_enrollments");
  expect(httpRpcHarness).toContain("commission_referral_v3_evidence_snapshots");
  expect(httpRpcHarness).toContain("commission_referral_v3_settlements");
  expect(httpRpcHarness).toContain("commission_referral_v3_settlement_lines");
  expect(httpRpcHarness).toContain("commission_referral_v3_pool_transfers");
  expect(httpRpcHarness).toContain("commission_referral_v3_tahawy_holds");
  expect(httpRpcHarness).not.toContain('const v3ConfigPath = resolve(root, "wrangler.http-rpc-v3-test.jsonc");');
  expect(httpRpcHarness).not.toContain("const v3ReplayStateQuery");
});

test("HTTP/RPC JSON D1 scalar decoder rejects malformed, multi-row, multi-column, and null results", () => {
  const start = httpRpcHarness.indexOf("function runD1ScalarValue(");
  const end = httpRpcHarness.indexOf("\nfunction runD1ScalarState(", start);
  const decoder = httpRpcHarness.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(decoder).toContain("JSON.parse(output)");
  expect(decoder).toContain("value.success !== true");
  expect(decoder).toContain("D1 JSON scalar query result set did not report success.");
  expect(decoder).toContain("D1 JSON scalar query returned invalid JSON");
  expect(decoder).toContain("rows.length !== 1");
  expect(decoder).toContain("D1 JSON scalar query expected exactly one result row");
  expect(decoder).toContain("columns.length !== 1");
  expect(decoder).toContain("D1 JSON scalar query expected exactly one result column");
  expect(decoder).toContain("value === null || value === undefined");
  expect(decoder).toContain("D1 JSON scalar query returned a null scalar.");
  expect(decoder).toContain("return String(value)");
});

test("HTTP/RPC V5 legacy-settlement boundary preserves pending-vault state without legacy postings", () => {
  expect(httpRpcHarness).toContain("const v5LegacyBoundaryOrderIds = [");
  expect(httpRpcHarness).toContain("canonical_commission_engine_owns_v5_order");
  expect(httpRpcHarness).toContain("const v5LegacyBoundaryBefore = runD1ScalarValue(v5LegacyBoundaryStateQuery);");
  expect(httpRpcHarness).toContain("const v5LegacyBoundaryAfter = runD1ScalarValue(v5LegacyBoundaryStateQuery);");
  expect(httpRpcHarness).toContain('v5LegacyBoundaryFulfilled !== "fulfilled|1|0|0"');
  expect(httpRpcHarness).toContain("commission_pending_destination_plan_commits");
  expect(httpRpcHarness).toContain("commission_pending_tahawy_plan_commits");
  expect(httpRpcHarness).toContain("commission_ledger_entries");
  expect(httpRpcHarness).toContain("commission_allocations");
  expect(httpRpcHarness).toContain("commission_referral_settlements");
  expect(httpRpcHarness).toContain("commission_reserves");
  expect(httpRpcHarness).toContain("commission_component_accruals");
  expect(httpRpcHarness).not.toContain("allocation_mismatch");
  expect(httpRpcHarness).not.toContain("settlement_already_materialized");
  expect(httpRpcHarness).not.toContain("materializedReferralState");
  expect(httpRpcHarness).not.toContain("rpc_force_component_accrual_failure");
  expect(httpRpcHarness).not.toContain("rpc_suspend_association_during_fulfillment");
  expect(httpRpcHarness).toContain('const prepareV3SettlementId = findRpcId("prepareOwnerReferralV3Settlement");');
  expect(httpRpcHarness).toContain("commission_referral_v3_policy_enrollments");
  expect(httpRpcHarness).toContain("commission_referral_v3_evidence_snapshots");
  expect(httpRpcHarness).toContain("commission_referral_v3_settlements");
  expect(httpRpcHarness).toContain("commission_referral_v3_tahawy_holds");
});

test("HTTP/RPC JSON D1 state decoder requires one result row and one string state column", () => {
  const start = httpRpcHarness.indexOf("function runD1ScalarState(");
  const end = httpRpcHarness.indexOf("\nasync function waitForChildExit", start);
  const decoder = httpRpcHarness.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(decoder).toContain("JSON.parse(output)");
  expect(decoder).toContain("value.success !== true");
  expect(decoder).toContain("D1 JSON state query result set did not report success.");
  expect(decoder).toContain("D1 JSON state query returned invalid JSON");
  expect(decoder).toContain("if (Array.isArray(value.results))");
  expect(decoder).toContain("rows.length !== 1");
  expect(decoder).toContain("D1 JSON state query expected exactly one result row");
  expect(decoder).toContain("columns.length !== 1 || columns[0] !== \"state\"");
  expect(decoder).toContain('typeof rows[0].state !== "string"');
  expect(decoder).toContain("return rows[0].state");
});

test("HTTP/RPC post-fulfillment cancellation state uses strict JSON D1 scalar decoding", () => {
  const start = httpRpcHarness.indexOf("const fulfilledRouteCancellationState =");
  const end = httpRpcHarness.indexOf("\n  if (fulfilledRouteCancellationState !==", start);
  const stateRead = httpRpcHarness.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(stateRead).toContain("runD1ScalarValue(");
  expect(stateRead).toContain("AS state;");
  expect(httpRpcHarness).toContain('if (fulfilledRouteCancellationState !== "fulfilled|1|4|1|1|0|0|1")');
  expect(stateRead).not.toContain("runWrangler(");
});

test("HTTP/RPC stockout identity enrichment rejects malformed order fixture rows", () => {
  const start = httpRpcHarness.indexOf("function addVerifiedCustomerIdentityToOrderInserts");
  const end = httpRpcHarness.indexOf("const CURRENT_FULFILLMENT_FIXTURE_IDS", start);
  const helper = httpRpcHarness.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(helper).toContain("customerColumnCount > 1");
  expect(helper).toContain("tupleValues.length !== columnNames.length");
  expect(helper).toContain("Stockout order fixture column/value count mismatch before customer identity injection");
  expect(helper).toContain("tupleCount === 0");
  expect(helper).toContain("customer_user_id");
  expect(helper).toContain("rpc-customer-a");
});

test("HTTP/RPC fixture preflight reads exact D1 scalar values", () => {
  for (const [name, value] of [
    ["partialCancellationFixtureState", "3|3|3"],
    ["restoredLegacyGuardState", "all-eight-commission-and-customer-claim-guards-present"],
    ["legacyFixtureState", "fulfilled|commission-rate-v1-100bp|commission-split-v1-50-40-10|10"],
    ["status", "expected-order-fixtures"],
    ["stockoutFixtureSnapshotState", "13|13|13"],
    ["stockoutSaleEvidence", "3|3|3"],
    ["stockoutEpisodeEvidence", "0|1"],
  ]) {
    expect(httpRpcHarness).toContain("const " + name + " = runD1ScalarValue(");
    expect(httpRpcHarness).toContain("if (" + name + " !== " + JSON.stringify(value) + ")");
  }
});

test("HTTP/RPC registration, login, and logout D1 assertions bind the exact issued session token", () => {
  expect(httpRpcHarness).toContain("sqlText(decodeURIComponent(registrationToken))");
  expect(httpRpcHarness).toContain("sqlText(decodeURIComponent(referredRegistrationToken))");
  expect(httpRpcHarness).toContain("sqlText(decodeURIComponent(loginToken))");
  expect(httpRpcHarness).toContain("parent_role_at_creation='merchant'");
  expect(httpRpcHarness).toContain("child_role_at_creation='customer'");
  expect(httpRpcHarness).toContain("ELSE 'account-session-mismatch' END AS state");
  expect(httpRpcHarness).toContain("ELSE 'login-session-mismatch' END AS state");
  expect(httpRpcHarness).toContain("END AS state FROM sessions WHERE id=\" + sqlText(decodeURIComponent(loginToken))");
});

test("HTTP/RPC authentication fixture states use exact D1 scalar comparisons", () => {
  for (const [name, value] of [
    ["expiredSessionPersistence", "rpc-session-expired|expired"],
    ["registrationRollback", "rolled-back"],
    ["registrationState", "account-session-ok"],
    ["unknownReferralState", "0|0"],
    ["referredRegistrationState", "1|1|1"],
    ["loginState", "login-session-ok"],
    ["rejectedPasswordState", "no-extra-session"],
    ["rateLimitedSessionState", "rate-limit-no-session"],
    ["ipLimitedSessionState", "one-valid-session-only"],
    ["logoutPersistence", "session-revoked"],
  ]) {
    expect(httpRpcHarness).toContain("const " + name + " = runD1ScalarValue(");
    expect(httpRpcHarness).toContain("if (" + name + " !== " + JSON.stringify(value) + ")");
  }
});


test("HTTP/RPC fulfillment response-loss replay verifies the upstream commit before strict D1 state comparison", () => {
  const proxyStart = httpRpcHarness.indexOf("let fulfillmentUpstreamResponse = null;");
  const verificationStart = httpRpcHarness.indexOf("let fulfillmentUpstreamWire;", proxyStart);
  const queryStart = httpRpcHarness.indexOf("const fulfillmentReplayStateQuery =", verificationStart);
  const replayEnd = httpRpcHarness.indexOf("\n  const fulfilledReplayFields", queryStart);
  const proxy = httpRpcHarness.slice(proxyStart, verificationStart);
  const verification = httpRpcHarness.slice(verificationStart, queryStart);
  const replay = httpRpcHarness.slice(queryStart, replayEnd);
  expect(proxyStart).toBeGreaterThanOrEqual(0);
  expect(verificationStart).toBeGreaterThan(proxyStart);
  expect(queryStart).toBeGreaterThan(verificationStart);
  expect(replayEnd).toBeGreaterThan(queryStart);
  expect(proxy).toContain("fulfillmentUpstreamResponse = {");
  expect(proxy).toContain("status: upstreamResponse.statusCode ?? 0");
  expect(proxy).toContain("body: chunks.join(\"\")");
  expect(proxy).toContain("upstreamResponse.on(\"end\"");
  expect(proxy).toContain("upstream transport error:");
  expect(verification).toContain("fulfillmentUpstreamWire = JSON.parse(fulfillmentUpstreamResponse?.body ?? \"\")");
  expect(verification).toContain("isSuccessfulServerFunctionResult(fulfillmentUpstreamResult)");
  expect(verification).toContain("Response-drop proxy did not observe a successful upstream fulfillment");
  expect(replay).toContain("COALESCE((SELECT gross_minor FROM commission_pending_vault WHERE order_id=o.id),-1)");
  expect(replay).toContain("COALESCE((SELECT commission_total_minor FROM commission_pending_vault WHERE order_id=o.id),-1)");
  expect(replay).toContain("COALESCE((SELECT buyer_commission_minor FROM commission_pending_vault WHERE order_id=o.id),-1)");
  expect(replay).toContain("COALESCE((SELECT seller_commission_minor FROM commission_pending_vault WHERE order_id=o.id),-1)");
  expect(replay).toContain("COALESCE((SELECT state FROM commission_pending_vault WHERE order_id=o.id),'missing')");
  expect(replay).toContain("COALESCE((SELECT destination_plan_status FROM commission_pending_vault WHERE order_id=o.id),'missing')");
  expect(replay).toContain("commission_pending_destination_plan_commits WHERE order_id=o.id");
  expect(replay).toContain("commission_pending_destination_lines WHERE order_id=o.id");
  expect(replay).toContain("commission_pending_tahawy_plan_commits WHERE order_id=o.id");
  expect(replay).toContain("commission_pending_tahawy_lines WHERE order_id=o.id");
  expect(replay).toContain("commission_ledger_entries WHERE order_id=o.id AND source_table='commission_pending_vault'");
  expect(replay).toContain("e.source_sha256 IS NOT (CASE WHEN e.id IN (");
  expect(replay).toContain("commission-hold-tahawy:'||(SELECT id FROM commission_pending_vault WHERE order_id=o.id)");
  expect(replay).toContain("commission-buyer-payer-tahawy:'||(SELECT id FROM commission_pending_vault WHERE order_id=o.id)");
  expect(replay).toContain("commission-seller-payer-tahawy:'||(SELECT id FROM commission_pending_vault WHERE order_id=o.id)");
  expect(replay).toContain("(SELECT effective_payer_snapshot_sha256 FROM commission_pending_vault WHERE order_id=o.id)");
  expect(replay).toContain("(SELECT payload_sha256 FROM commission_pending_vault WHERE order_id=o.id)");
  expect(replay).toContain("e.direction IS NOT 'memo'");
  expect(replay).toContain("e.source_currency IS NOT (SELECT currency FROM commission_pending_vault WHERE order_id=o.id)");
  expect(replay).toContain("COUNT(*) FROM commission_allocations WHERE order_id=o.id");
  expect(replay).toContain("COUNT(*) FROM commission_component_accruals WHERE order_id=o.id");
  expect(replay).toContain("const fulfilledStateBeforeValue = runD1ScalarState(fulfillmentReplayStateQuery);");
  expect(replay).toContain("const fulfilledStateAfterValue = runD1ScalarState(fulfillmentReplayStateQuery);");
  expect(replay).toContain("if (fulfilledStateBeforeValue !== fulfilledStateAfterValue)");
  expect(replay).not.toContain(".match(/fulfilled");
});
