import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer, request as httpRequest } from "node:http";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createPlugin, fromCrossJSON, toCrossJSONAsync, toJSONAsync } from "seroval";
import { createClientRpc } from "@tanstack/start-client-core/client-rpc";
import { defaultSerovalPlugins, makeSerovalPlugin } from "@tanstack/router-core";
import { isSameOriginRequest, normalizeRequestIp } from "../src/lib/server/same-origin.server.ts";

const root = process.cwd();
const configPath = resolve(root, "wrangler.http-rpc-test.jsonc");
const expectedConfigName = "swenetr-http-rpc-test";
const expectedDatabaseId = "00000000-0000-0000-0000-000000000001";
const databaseName = expectedConfigName;
const baseUrl = "http://127.0.0.1:8803";
const persistDir = mkdtempSync(join(tmpdir(), "swenetr-rpc-security-"));
const seedSqlPath = join(persistDir, "seed.sql");
let worker;
let workerSpawnError = null;
let responseDropProxy;
let approvedCurrencySnapshots = new Map();

// TanStack Start appends this adapter to its server-function serialization
// adapters. Router-core's default Seroval plugins alone cannot decode the
// corresponding $TSS/serverfn nodes returned by the Worker.
const serverFunctionSerializationAdapter = {
  key: "$TSS/serverfn",
  test(value) {
    return typeof value === "function" && Boolean(value[Symbol.for("TSS_SERVER_FUNCTION")]);
  },
  toSerializable(value) {
    return { functionId: value.serverFnMeta.id };
  },
  fromSerializable({ functionId }) {
    return createClientRpc(functionId);
  },
};
const serverFunctionSerializationPlugin = makeSerovalPlugin(serverFunctionSerializationAdapter);
const rpcSerovalPlugins = [serverFunctionSerializationPlugin, ...defaultSerovalPlugins];

function splitSqlList(source) {
  const values = [];
  let start = 0, depth = 0, quote = null;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (ch === quote && source[i + 1] === quote) { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") { quote = ch; continue; }
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) { values.push(source.slice(start, i).trim()); start = i + 1; }
  }
  values.push(source.slice(start).trim());
  return values;
}

function assertAuthenticatedFulfillmentOrderFixtures(sql) {
  const expectedOrderIds = [
    "rpc-order-fulfill-failure",
    "rpc-order-fulfill-concurrent",
    "rpc-order-race",
    "rpc-order-association-valid",
    "rpc-order-association-remainder",
    "rpc-order-association-no-eligible",
    "rpc-order-association-race",
    "rpc-order-legacy-restatement",
    "rpc-order-legacy-restatement-usd",
  ];
  const expected = new Set(expectedOrderIds);
  const found = new Set();
  const source = String(sql);
  const insertPattern = /INSERT\s+INTO\s+orders\s*\(/ig;
  let match;

  function matchingParen(text, openIndex) {
    let depth = 0, quote = null;
    for (let i = openIndex; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (ch === quote && text[i + 1] === quote) { i++; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === "`") { quote = ch; continue; }
      if (ch === "(") depth++;
      else if (ch === ")" && --depth === 0) return i;
    }
    return -1;
  }

  while ((match = insertPattern.exec(source))) {
    const columnsOpen = source.indexOf("(", match.index);
    const columnsClose = matchingParen(source, columnsOpen);
    if (columnsClose < 0) throw new Error("Could not parse an orders fixture column list.");
    const columns = splitSqlList(source.slice(columnsOpen + 1, columnsClose))
      .map((column) => column.replace(/["`]/g, "").trim().toLowerCase());
    const valuesMatch = /^\s*VALUES\b/i.exec(source.slice(columnsClose + 1));
    if (!valuesMatch) continue;
    const idIndex = columns.indexOf("id");
    const customerIndex = columns.indexOf("customer_user_id");
    if (idIndex < 0) throw new Error("An orders fixture insert has no explicit id column.");
    let cursor = columnsClose + 1 + valuesMatch[0].length;
    while (cursor < source.length) {
      while (cursor < source.length && (source[cursor] === "," || /\s/.test(source[cursor]))) cursor++;
      if (source[cursor] !== "(") break;
      const tupleClose = matchingParen(source, cursor);
      if (tupleClose < 0) throw new Error("Could not parse an orders fixture values tuple.");
      const values = splitSqlList(source.slice(cursor + 1, tupleClose));
      if (values.length !== columns.length) {
        throw new Error("Orders fixture column/value count mismatch before HTTP/RPC startup.");
      }
      const orderId = values[idIndex].replace(/^['"]|['"]$/g, "");
      if (expected.has(orderId)) {
        if (customerIndex < 0 || values[customerIndex].replace(/^['"]|['"]$/g, "") !== "rpc-customer-a") {
          throw new Error("Fulfillment scenario " + orderId + " must be bound to authenticated fixture customer rpc-customer-a before the HTTP/RPC Worker starts.");
        }
        found.add(orderId);
      }
      cursor = tupleClose + 1;
      let next = cursor;
      while (/\s/.test(source[next] ?? "")) next++;
      if (source[next] !== ",") break;
      cursor = next + 1;
    }
    insertPattern.lastIndex = columnsClose + 1;
  }

  const missing = expectedOrderIds.filter((orderId) => !found.has(orderId));
  if (missing.length) {
    throw new Error("Missing authenticated customer identity in fulfillment fixtures: " + missing.join(", "));
  }
  console.log("[http-rpc-security] preflight verified all nine fulfillment and legacy-allocation fixtures use the authenticated customer principal.");
}

function addApprovedCurrencySnapshotToProductInserts(sql) {
  const source = String(sql);
  const edits = [];
  const pattern = /INSERT\s+INTO\s+(products|orders)\s*\(/ig;
  let match;
  while ((match = pattern.exec(source))) {
    const open = source.indexOf("(", match.index);
    let depth = 0, quote = null, close = -1;
    for (let i = open; i < source.length; i++) {
      const ch = source[i];
      if (quote) {
        if (ch === quote && source[i + 1] === quote) { i++; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === "`") { quote = ch; continue; }
      if (ch === "(") depth++;
      else if (ch === ")" && --depth === 0) { close = i; break; }
    }
    if (close < 0) throw new Error("Could not parse product/order fixture columns for currency snapshot preflight.");
    const columns = source.slice(open + 1, close);
    const columnNames = splitSqlList(columns).map((column) => column.replaceAll(String.fromCharCode(34), "").replaceAll(String.fromCharCode(96), "").trim().toLowerCase());
    const precisionCount = columnNames.filter((name) => name === "currency_minor_unit_precision").length;
    const definitionCount = columnNames.filter((name) => name === "currency_definition_version_id").length;
    if (precisionCount !== definitionCount || precisionCount > 1 || definitionCount > 1) {
      throw new Error("Product/order fixture currency snapshot columns must appear together exactly once.");
    }
    if (precisionCount === 1) {
      pattern.lastIndex = close + 1;
      continue;
    }
    const currencyIndex = columnNames.indexOf("currency");
    if (currencyIndex < 0) continue;
    const valuesMatch = /^\s*VALUES\b/i.exec(source.slice(close + 1));
    if (!valuesMatch) continue;
    const valuesStart = close + 1 + valuesMatch[0].length;
    let cursor = valuesStart;
    let tupleCount = 0;
    while (cursor < source.length) {
      while (cursor < source.length && (source[cursor] === "," || /\s/.test(source[cursor]))) cursor++;
      if (source[cursor] !== "(") break;
      let tupleDepth = 0, tupleQuote = null, tupleEnd = -1;
      for (let i = cursor; i < source.length; i++) {
        const ch = source[i];
        if (tupleQuote) {
          if (ch === tupleQuote && source[i + 1] === tupleQuote) { i++; continue; }
          if (ch === tupleQuote) tupleQuote = null;
          continue;
        }
        if (ch === "'" || ch === '"' || ch === "`") { tupleQuote = ch; continue; }
        if (ch === "(") tupleDepth++;
        else if (ch === ")" && --tupleDepth === 0) { tupleEnd = i; break; }
      }
      if (tupleEnd < 0) throw new Error("Could not parse product/order fixture VALUES tuple.");
      const tupleValues = splitSqlList(source.slice(cursor + 1, tupleEnd));
      if (tupleValues.length !== columnNames.length) {
        throw new Error("Product/order fixture column/value count mismatch before currency snapshot injection.");
      }
      const currencyValue = tupleValues[currencyIndex];
      const currencyCode = unquoteSqlLiteral(currencyValue);
      if (typeof currencyCode !== "string" || !/^[A-Z]{3}$/.test(currencyCode)) {
        throw new Error("Product/order fixture currency must be an explicit three-letter ISO code before currency snapshot injection: " + String(currencyCode));
      }
      edits.push({
        at: tupleEnd,
        value: ",(SELECT d.minor_unit_precision FROM currency_definition_registry_current c JOIN currency_definition_versions d ON d.id=c.definition_version_id WHERE c.currency_code=" + currencyValue + " AND c.registry_status='active' AND d.approval_status='approved'),(SELECT c.definition_version_id FROM currency_definition_registry_current c JOIN currency_definition_versions d ON d.id=c.definition_version_id WHERE c.currency_code=" + currencyValue + " AND c.registry_status='active' AND d.approval_status='approved')",
      });
      tupleCount++;
      cursor = tupleEnd + 1;
      let next = cursor;
      while (/\s/.test(source[next] ?? "")) next++;
      if (source[next] !== ",") break;
      cursor = next + 1;
    }
    if (tupleCount === 0) throw new Error("Product/order currency insert contains no VALUES tuples.");
    edits.push({ at: close, value: ",currency_minor_unit_precision,currency_definition_version_id" });
    pattern.lastIndex = close + 1;
  }
  let result = source;
  for (const edit of edits.sort((a,b)=>b.at-a.at)) result = result.slice(0,edit.at) + edit.value + result.slice(edit.at);
  return result;
}

function addVerifiedCustomerIdentityToOrderInserts(sql) {
  const source = String(sql);
  const edits = [];
  const pattern = /INSERT\s+INTO\s+orders\s*\(/ig;
  let match;
  while ((match = pattern.exec(source))) {
    const open = source.indexOf("(", match.index);
    let depth = 0, quote = null, close = -1;
    for (let i = open; i < source.length; i++) {
      const ch = source[i];
      if (quote) {
        if (ch === quote && source[i + 1] === quote) { i++; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === "`") { quote = ch; continue; }
      if (ch === "(") depth++;
      else if (ch === ")" && --depth === 0) { close = i; break; }
    }
    if (close < 0) throw new Error("Could not parse stockout order fixture columns.");
    const columns = source.slice(open + 1, close);
    const columnNames = splitSqlList(columns).map((column) => column.replace(/[\"`]/g, "").trim().toLowerCase());
    const customerColumnCount = columnNames.filter((name) => name === "customer_user_id").length;
    if (customerColumnCount > 1) throw new Error("Stockout order fixture must declare customer_user_id at most once.");
    if (customerColumnCount === 1) {
      pattern.lastIndex = close + 1;
      continue;
    }
    const valuesMatch = /^\s*VALUES\b/i.exec(source.slice(close + 1));
    if (!valuesMatch) throw new Error("Stockout order fixture must use explicit VALUES rows.");
    const valuesStart = close + 1 + valuesMatch[0].length;
    let cursor = valuesStart;
    let tupleCount = 0;
    while (cursor < source.length) {
      while (cursor < source.length && (source[cursor] === "," || /\s/.test(source[cursor]))) cursor++;
      if (source[cursor] !== "(") break;
      let tupleDepth = 0, tupleQuote = null, tupleEnd = -1;
      for (let i = cursor; i < source.length; i++) {
        const ch = source[i];
        if (tupleQuote) {
          if (ch === tupleQuote && source[i + 1] === tupleQuote) { i++; continue; }
          if (ch === tupleQuote) tupleQuote = null;
          continue;
        }
        if (ch === "'" || ch === '"' || ch === "`") { tupleQuote = ch; continue; }
        if (ch === "(") tupleDepth++;
        else if (ch === ")" && --tupleDepth === 0) { tupleEnd = i; break; }
      }
      if (tupleEnd < 0) throw new Error("Could not parse stockout order fixture values.");
      const tupleValues = splitSqlList(source.slice(cursor + 1, tupleEnd));
      if (tupleValues.length !== columnNames.length) {
        throw new Error("Stockout order fixture column/value count mismatch before customer identity injection.");
      }
      edits.push({ at: tupleEnd, value: ",'rpc-customer-a'" });
      tupleCount++;
      cursor = tupleEnd + 1;
      let next = cursor;
      while (/\s/.test(source[next] ?? "")) next++;
      if (source[next] !== ",") break;
      cursor = next + 1;
    }
    if (tupleCount === 0) throw new Error("Stockout order INSERT must contain at least one VALUES tuple.");
    edits.push({ at: close, value: ",customer_user_id" });
    pattern.lastIndex = close + 1;
  }
  let result = source;
  for (const edit of edits.sort((a,b)=>b.at-a.at)) result = result.slice(0,edit.at) + edit.value + result.slice(edit.at);
  return result;
}

const CURRENT_FULFILLMENT_FIXTURE_IDS = new Set([
  "rpc-order-fulfill",
  "rpc-order-partial-customer",
  "rpc-order-partial-concurrent",
  "rpc-order-partial-failure",
  "rpc-order-referral-settlement",
  "rpc-order-referral-tree-settlement",
  "rpc-order-fulfill-failure",
  "rpc-order-fulfill-concurrent",
  "rpc-order-race",
  "rpc-order-association-race",
  "rpc-order-association-valid",
  "rpc-order-association-remainder",
  "rpc-order-association-no-eligible",
  "rpc-order-v3-replay",
  "rpc-order-v3-concurrent",
  "rpc-order-v3-commit-fault",
  "rpc-order-v3-lost-ack",
  "rpc-order-v3-settlement-race",
  "rpc-order-v3-concurrent-settlement",
  "rpc-order-v3-cashless",
  "rpc-stockout-sale-1",
  "rpc-stockout-sale-2",
  "rpc-stockout-sale-3",
  "rpc-stockout-sale-b-1",
  "rpc-stockout-sale-b-2",
  "rpc-stockout-sale-c-1",
  "rpc-stockout-sale-c-2",
  "rpc-stockout-sale-d-1",
  "rpc-stockout-sale-d-2",
  "rpc-stockout-sale-d-3",
  "rpc-stockout-sale-f-1",
  "rpc-stockout-sale-f-2",
  "rpc-stockout-sale-f-3",
]);

function unquoteSqlLiteral(value) {
  const text = String(value ?? "").trim();
  if (text.toUpperCase() === "NULL") return null;
  if (text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1).replace(/''/g, "'");
  if (text.startsWith('"') && text.endsWith('"')) return text.slice(1, -1).replace(/""/g, '"');
  return text;
}

function sqlText(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

/**
 * The HTTP/RPC fixtures that enter fulfillment must model a current production
 * order, not a pre-destination v5 row. Bind each fixture to an idempotency key,
 * destination/referral policy versions, approved currency definition, and the
 * exact immutable 1.25% + 1.25% TAHAWY payer snapshot.
 */
function addExactPayerSnapshotToCurrentOrderInserts(sql) {
  const source = String(sql);
  const edits = [];
  const pattern = /INSERT\s+INTO\s+orders\s*\(/ig;
  let match;

  function matchingParen(text, openIndex) {
    let depth = 0, quote = null;
    for (let i = openIndex; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (ch === quote && text[i + 1] === quote) { i++; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === "\x60") { quote = ch; continue; }
      if (ch === "(") depth++;
      else if (ch === ")" && --depth === 0) return i;
    }
    return -1;
  }

  while ((match = pattern.exec(source))) {
    const columnsOpen = source.indexOf("(", match.index);
    const columnsClose = matchingParen(source, columnsOpen);
    if (columnsClose < 0) throw new Error("Could not parse current fulfillment fixture columns.");
    const columns = splitSqlList(source.slice(columnsOpen + 1, columnsClose))
      .map((column) => column.replace(/["\x60]/g, "").trim().toLowerCase());
    const valuesMatch = /^\s*VALUES\b/i.exec(source.slice(columnsClose + 1));
    if (!valuesMatch) {
      pattern.lastIndex = columnsClose + 1;
      continue;
    }
    const valuesStart = columnsClose + 1 + valuesMatch[0].length;
    const columnIndex = (name) => columns.indexOf(name);
    const requiredBaseColumns = [
      "id", "merchant_id", "unit_price_minor", "quantity", "total_minor",
      "commission_basis_minor", "currency", "commission_snapshot_required",
      "commission_policy_version", "commission_total_minor", "buyer_commission_minor",
      "seller_commission_minor", "buyer_payable_total_minor", "seller_net_minor",
    ];
    if (requiredBaseColumns.some((name) => columnIndex(name) < 0)) {
      pattern.lastIndex = columnsClose + 1;
      continue;
    }

    const fieldsToAppend = [
      "idempotency_key",
      "commission_destination_policy_version",
      "referral_distribution_policy_version",
      "currency_minor_unit_precision",
      "currency_definition_version_id",
      "commission_payer_tahawy_rule_version",
      "commission_total_tahawy",
      "buyer_commission_tahawy",
      "seller_commission_tahawy",
      "budget_surplus_remainder_tahawy",
      "commission_payer_tahawy_snapshot_json",
      "commission_payer_tahawy_snapshot_sha256",
    ].filter((name) => columnIndex(name) < 0);
    let cursor = valuesStart;
    const tupleEdits = [];
    let foundTarget = false;

    while (cursor < source.length) {
      while (cursor < source.length && (source[cursor] === "," || /\s/.test(source[cursor]))) cursor++;
      if (source[cursor] !== "(") break;
      const tupleClose = matchingParen(source, cursor);
      if (tupleClose < 0) throw new Error("Could not parse current fulfillment fixture values.");
      const values = splitSqlList(source.slice(cursor + 1, tupleClose));
      if (values.length !== columns.length) throw new Error("Current fulfillment fixture column/value count mismatch.");
      const valueOf = (name) => columnIndex(name) < 0 ? null : unquoteSqlLiteral(values[columnIndex(name)]);
      const orderId = valueOf("id");
      if (CURRENT_FULFILLMENT_FIXTURE_IDS.has(orderId)) {
        foundTarget = true;
        const merchantId = valueOf("merchant_id");
        const idempotencyKey = valueOf("idempotency_key") ?? orderId;
        const unitPriceMinor = Number(valueOf("unit_price_minor"));
        const quantity = Number(valueOf("quantity"));
        const totalMinor = Number(valueOf("total_minor"));
        const grossMinor = Number(valueOf("commission_basis_minor"));
        const currency = valueOf("currency");
        const currencySnapshot = approvedCurrencySnapshots.get(currency);
        const commissionTotalMinor = Number(valueOf("commission_total_minor"));
        const buyerCommissionMinor = Number(valueOf("buyer_commission_minor"));
        const sellerCommissionMinor = Number(valueOf("seller_commission_minor"));
        const buyerPayableTotalMinor = Number(valueOf("buyer_payable_total_minor"));
        const sellerNetMinor = Number(valueOf("seller_net_minor"));
        const expectedCommission = (BigInt(grossMinor) * 250n + 5000n) / 10000n;
        const expectedProjection = expectedCommission / 2n;
        if (valueOf("commission_snapshot_required") !== "1"
          || valueOf("commission_policy_version") !== "commission-policy-v5-ordinary-250bp-shared-payers"
          || valueOf("commission_transaction_kind") !== "ordinary_sale"
          || valueOf("commission_rate_rule_version") !== "commission-rate-v2-250bp"
          || valueOf("commission_rate_basis_points") !== "250"
          || valueOf("commission_payer_rule_version") !== "commission-payer-v2-shared-125bp"
          || valueOf("commission_payer") !== "shared"
          || valueOf("commission_split_rule_version") !== "commission-split-v2-50-20-20-10"
          || !merchantId || !idempotencyKey || !currencySnapshot
          || !Number.isSafeInteger(unitPriceMinor) || unitPriceMinor <= 0
          || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100
          || !Number.isSafeInteger(totalMinor) || BigInt(unitPriceMinor) * BigInt(quantity) !== BigInt(totalMinor)
          || grossMinor !== totalMinor || !Number.isSafeInteger(grossMinor)
          || expectedCommission !== BigInt(commissionTotalMinor)
          || expectedProjection !== BigInt(buyerCommissionMinor)
          || expectedProjection !== BigInt(sellerCommissionMinor)
          || BigInt(totalMinor) + expectedProjection !== BigInt(buyerPayableTotalMinor)
          || BigInt(totalMinor) - expectedProjection !== BigInt(sellerNetMinor)) {
          throw new Error("Current fulfillment fixture does not match the complete v5 shared-payer order snapshot: " + orderId);
        }

        const gross = BigInt(grossMinor);
        const exactBuyerTahawy = gross * 1_250_000n;
        const exactCommissionTahawy = exactBuyerTahawy * 2n;
        const payerSnapshot = {
          schemaVersion: 1,
          payerRuleVersion: "commission-payer-v3-equal-125bp-tahawy",
          lineId: idempotencyKey,
          merchantId,
          unitPriceMinor,
          quantity,
          grossMinor,
          currency,
          currencyMinorUnitPrecision: currencySnapshot.minorUnitPrecision,
          currencyDefinitionVersionId: currencySnapshot.definitionVersionId,
          commissionTahawy: exactCommissionTahawy.toString(),
          buyerCommissionTahawy: exactBuyerTahawy.toString(),
          sellerCommissionTahawy: exactBuyerTahawy.toString(),
          budgetSurplusRemainderTahawy: "0",
        };
        const payerSnapshotJson = JSON.stringify(payerSnapshot);
        const expectedFields = {
          idempotency_key: idempotencyKey,
          commission_destination_policy_version: "commission-destination-v2-project50-association10-horizontal20-vertical20",
          referral_distribution_policy_version: "referral-distribution-v2-dual-vertical-independent-channels",
          currency_minor_unit_precision: String(currencySnapshot.minorUnitPrecision),
          currency_definition_version_id: currencySnapshot.definitionVersionId,
          commission_payer_tahawy_rule_version: "commission-payer-v3-equal-125bp-tahawy",
          commission_total_tahawy: exactCommissionTahawy.toString(),
          buyer_commission_tahawy: exactBuyerTahawy.toString(),
          seller_commission_tahawy: exactBuyerTahawy.toString(),
          budget_surplus_remainder_tahawy: "0",
          commission_payer_tahawy_snapshot_json: payerSnapshotJson,
          commission_payer_tahawy_snapshot_sha256: createHash("sha256").update(payerSnapshotJson).digest("hex"),
        };
        for (const [name, expected] of Object.entries(expectedFields)) {
          const index = columnIndex(name);
          if (index >= 0) {
            const existing = valueOf(name);
            if (existing !== expected) {
              throw new Error("Current fulfillment fixture has a mismatched " + name + ": " + orderId);
            }
          }
        }
        tupleEdits.push({
          at: tupleClose,
          value: fieldsToAppend.map((name) => sqlText(expectedFields[name])).join(",").replace(/^/, fieldsToAppend.length ? "," : ""),
        });
      } else if (fieldsToAppend.length) {
        tupleEdits.push({ at: tupleClose, value: "," + fieldsToAppend.map(() => "NULL").join(",") });
      }
      cursor = tupleClose + 1;
      let next = cursor;
      while (/\s/.test(source[next] ?? "")) next++;
      if (source[next] !== ",") break;
      cursor = next + 1;
    }

    if (foundTarget) {
      if (fieldsToAppend.length) {
        edits.push(...tupleEdits);
        edits.push({ at: columnsClose, value: "," + fieldsToAppend.join(",") });
      }
    }
    pattern.lastIndex = columnsClose + 1;
  }

  let result = source;
  for (const edit of edits.sort((a, b) => b.at - a.at)) {
    result = result.slice(0, edit.at) + edit.value + result.slice(edit.at);
  }
  return result;
}

function readMigrationTrigger(migrationPath, triggerName) {
  const migration = readFileSync(resolve(root, migrationPath), "utf8");
  const marker = "CREATE TRIGGER " + triggerName;
  const start = migration.indexOf(marker);
  if (start < 0) throw new Error("Missing authoritative trigger definition: " + triggerName);

  // SQLite trigger terminators may be written as a standalone END; or inline
  // after BEGIN SELECT ...; END;. Ignore quoted text/comments and CASE...END
  // expressions so the extracted source always includes the complete trigger.
  let bodyStart = -1;
  for (let i = start + marker.length; i < migration.length;) {
    if (migration.startsWith("--", i)) {
      const newline = migration.indexOf("\n", i + 2);
      i = newline < 0 ? migration.length : newline + 1;
      continue;
    }
    if (migration.startsWith("/*", i)) {
      const close = migration.indexOf("*/", i + 2);
      if (close < 0) throw new Error("Unterminated SQL comment before trigger body: " + triggerName);
      i = close + 2;
      continue;
    }
    const ch = migration[i];
    if (ch === "'" || ch === '"' || ch === "`" || ch === "[") {
      const closeChar = ch === "[" ? "]" : ch;
      i++;
      while (i < migration.length) {
        if (migration[i] === closeChar) {
          if (migration[i + 1] === closeChar && closeChar !== "]") { i += 2; continue; }
          i++;
          break;
        }
        if (ch === "'" && migration[i] === "\\") i++;
        i++;
      }
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const tokenStart = i++;
      while (i < migration.length && /[A-Za-z0-9_]/.test(migration[i])) i++;
      if (migration.slice(tokenStart, i).toUpperCase() === "BEGIN") {
        bodyStart = i;
        break;
      }
      continue;
    }
    i++;
  }
  if (bodyStart < 0) throw new Error("Missing BEGIN for authoritative trigger: " + triggerName);

  let caseDepth = 0;
  for (let i = bodyStart; i < migration.length;) {
    if (migration.startsWith("--", i)) {
      const newline = migration.indexOf("\n", i + 2);
      i = newline < 0 ? migration.length : newline + 1;
      continue;
    }
    if (migration.startsWith("/*", i)) {
      const close = migration.indexOf("*/", i + 2);
      if (close < 0) throw new Error("Unterminated SQL comment in trigger: " + triggerName);
      i = close + 2;
      continue;
    }
    const ch = migration[i];
    if (ch === "'" || ch === '"' || ch === "`" || ch === "[") {
      const closeChar = ch === "[" ? "]" : ch;
      i++;
      while (i < migration.length) {
        if (migration[i] === closeChar) {
          if (migration[i + 1] === closeChar && closeChar !== "]") { i += 2; continue; }
          i++;
          break;
        }
        if (ch === "'" && migration[i] === "\\") i++;
        i++;
      }
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const tokenStart = i++;
      while (i < migration.length && /[A-Za-z0-9_]/.test(migration[i])) i++;
      const token = migration.slice(tokenStart, i).toUpperCase();
      if (token === "CASE") caseDepth++;
      else if (token === "END") {
        if (caseDepth > 0) {
          caseDepth--;
          continue;
        }
        let terminator = i;
        while (/\s/.test(migration[terminator] ?? "")) terminator++;
        if (migration[terminator] === ";") return migration.slice(start, terminator + 1);
      }
      continue;
    }
    i++;
  }
  throw new Error("Unterminated authoritative trigger definition: " + triggerName);
}

function runWrangler(args) {
  const normalizedArgs = [...args];
  const configIndex = normalizedArgs.indexOf("--config");
  const unsafeExecutionFlag = normalizedArgs.some((arg) =>
    typeof arg === "string" && (arg.startsWith("--remote") || arg.startsWith("--preview"))
  );
  if (!normalizedArgs.includes("--local")
    || unsafeExecutionFlag
    || configIndex < 0
    || typeof normalizedArgs[configIndex + 1] !== "string"
    || normalizedArgs[configIndex + 1].trim().length === 0) {
    throw new Error("Refusing HTTP/RPC D1 execution without an explicit local-only config; remote and preview modes are forbidden.");
  }
  const commandIndex = normalizedArgs.indexOf("--command");
  if (commandIndex >= 0 && typeof normalizedArgs[commandIndex + 1] === "string") {
    normalizedArgs[commandIndex + 1] = addApprovedCurrencySnapshotToProductInserts(addExactPayerSnapshotToCurrentOrderInserts(normalizedArgs[commandIndex + 1]));
  }
  const fileIndex = normalizedArgs.indexOf("--file");
  if (fileIndex >= 0 && typeof normalizedArgs[fileIndex + 1] === "string") {
    const fixturePath = resolve(normalizedArgs[fileIndex + 1]);
    // Apply the approved registry snapshot to every generated fixture SQL file,
    // not only the initial seed. Migration files live outside persistDir and
    // must remain byte-for-byte unchanged.
    if (fixturePath.startsWith(persistDir + "/")) {
      writeFileSync(fixturePath, addApprovedCurrencySnapshotToProductInserts(addExactPayerSnapshotToCurrentOrderInserts(addCurrentCommissionSnapshotToOrderInserts(readFileSync(fixturePath, "utf8")))));
    }
  }
  return execFileSync("bunx", ["wrangler", ...normalizedArgs], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function runD1ScalarValue(command, databaseConfigPath = configPath) {
  const output = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", databaseConfigPath, "--json", "--command", command,
  ]);
  let payload;
  try { payload = JSON.parse(output); } catch {
    throw new Error("D1 JSON scalar query returned invalid JSON: " + output.slice(0, 500));
  }
  const rows = [];
  function collect(value) {
    if (Array.isArray(value)) {
      for (const item of value) collect(item);
      return;
    }
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value.results)) {
      if (value.success !== true) {
        throw new Error("D1 JSON scalar query result set did not report success.");
      }
      rows.push(...value.results);
      return;
    }
    for (const item of Object.values(value)) collect(item);
  }
  collect(payload);
  if (rows.length !== 1 || !rows[0] || typeof rows[0] !== "object") {
    throw new Error("D1 JSON scalar query expected exactly one result row; received " + rows.length);
  }
  const columns = Object.keys(rows[0]);
  if (columns.length !== 1) {
    throw new Error("D1 JSON scalar query expected exactly one result column; received " + columns.length);
  }
  const value = rows[0][columns[0]];
  if (value === null || value === undefined) throw new Error("D1 JSON scalar query returned a null scalar.");
  return String(value);
}

function runD1ScalarState(command) {
  const output = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--json", "--command", command,
  ]);
  let payload;
  try { payload = JSON.parse(output); } catch {
    throw new Error("D1 JSON state query returned invalid JSON: " + output.slice(0, 500));
  }
  const rows = [];
  function collect(value) {
    if (Array.isArray(value)) {
      for (const item of value) collect(item);
      return;
    }
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value.results)) {
      if (value.success !== true) {
        throw new Error("D1 JSON state query result set did not report success.");
      }
      rows.push(...value.results);
      return;
    }
    for (const item of Object.values(value)) collect(item);
  }
  collect(payload);
  if (rows.length !== 1 || !rows[0] || typeof rows[0] !== "object") {
    throw new Error("D1 JSON state query expected exactly one result row; received " + rows.length);
  }
  const columns = Object.keys(rows[0]);
  if (columns.length !== 1 || columns[0] !== "state" || typeof rows[0].state !== "string") {
    throw new Error("D1 JSON state query expected exactly one string state column.");
  }
  return rows[0].state;
}

async function waitForChildExit(child, timeoutMs) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return true;
  return new Promise((resolve) => {
    const onExit = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      child.removeListener("exit", onExit);
      resolve(false);
    }, timeoutMs);
    child.once("exit", onExit);
  });
}

async function stopChild(child, label) {
  // A failed spawn has no PID to signal; do not wait on a process that never existed.
  if (!child || child.pid == null || child.exitCode !== null || child.signalCode !== null) return;
  child.kill("SIGTERM");
  if (await waitForChildExit(child, 5000)) return;
  child.kill("SIGKILL");
  if (!(await waitForChildExit(child, 5000))) {
    throw new Error(label + " did not exit after SIGTERM and SIGKILL.");
  }
}

async function closeServer(server) {
  if (!server?.listening) return;
  await new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections?.();
  });
}

function findRpcId(functionName) {
  const files = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(?:js|mjs|cjs)$/.test(entry.name)) files.push(path);
    }
  }
  walk(join(root, "dist/server"));
  const registrationTokens = ["createServerRpc(", "createServerFn(", "createServerFunction("];
  const escapedName = functionName.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  const marker = new RegExp("\\bname\\s*:\\s*[\"']" + escapedName + "[\"']", "g");
  for (const path of files) {
    const source = readFileSync(path, "utf8");
    for (const match of source.matchAll(marker)) {
      const cursor = match.index ?? 0;
      const markerEnd = cursor + match[0].length;
      const priorStarts = registrationTokens
        .map((token) => ({ token, index: source.lastIndexOf(token, cursor) }))
        .filter((candidate) => candidate.index >= 0)
        .sort((a, b) => b.index - a.index);
      const nextStarts = registrationTokens
        .map((token) => source.indexOf(token, markerEnd))
        .filter((index) => index >= 0);
      const registrationStart = priorStarts[0]?.index ?? Math.max(0, cursor - 4096);
      const nextRegistrationStart = nextStarts.length ? Math.min(...nextStarts) : source.length;
      const registration = source.slice(registrationStart, Math.max(markerEnd, nextRegistrationStart));
      if (!registration.includes(match[0])) continue;
      const id = registration.match(/\bid\s*:\s*["']([a-f0-9]{64})["']/)?.[1];
      if (id) return id;
    }
  }
  throw new Error("Could not derive server-function ID from this build: " + functionName);
}

function assertSessionCookieSecurity(cookie, context) {
  const normalized = String(cookie ?? "").toLowerCase();
  for (const attribute of ["path=/", "httponly", "secure", "samesite=lax"]) {
    if (!normalized.split(";").some((part) => part.trim() === attribute)) {
      throw new Error(context + " session cookie is missing required " + attribute + " attribute: " + String(cookie ?? "missing Set-Cookie"));
    }
  }
}

function decodeSerovalValue(value) {
  if (value === null || typeof value !== "object") return value;
  if (value.t === 1) return value.s;
  if (value.t === 2) {
    switch (value.s) {
      case 0: return null;
      case 1: return undefined;
      case 2: return true;
      case 3: return false;
      case 4: return -0;
      case 5: return Infinity;
      case 6: return -Infinity;
      case 7: return NaN;
      default: return value;
    }
  }
  if (value.t === 10 && Array.isArray(value.p?.k) && Array.isArray(value.p?.v)) {
    const result = {};
    for (let index = 0; index < value.p.k.length; index++) {
      result[value.p.k[index]] = decodeSerovalValue(value.p.v[index]);
    }
    return result;
  }
  if (value.t === 11 && Array.isArray(value.p?.v)) {
    return value.p.v.map(decodeSerovalValue);
  }
  return value;
}

function classifyLegacyServerFunctionEnvelope(hasResult, result, hasTransportError, transportError) {
  const hasThrownValue = hasTransportError && transportError !== undefined;
  const isSuccess = hasResult && !hasThrownValue;
  return {
    t: 2,
    s: isSuccess ? 2 : 3,
    v: hasThrownValue || !hasResult ? transportError : result,
  };
}
function decodeOkValue(wire) {
  // Non-JSON HTTP failures (for example, a proxy or Worker HTML error page)
  // are not Seroval nodes. Preserve their status/body for the caller's
  // transport assertions instead of throwing a decoder TypeError here.
  if (!wire || typeof wire !== "object" || !Number.isInteger(wire.t)) return undefined;

  // Start's client decoder uses its registered serialization adapters before
  // router-core defaults. In particular, the server-function adapter is
  // mandatory because Start always registers it on the server.
  const decodedWire = fromCrossJSON(wire, { plugins: rpcSerovalPlugins });
  if (decodedWire && typeof decodedWire === "object") {
    const hasResult = Object.prototype.hasOwnProperty.call(decodedWire, "result");
    const hasTransportError = Object.prototype.hasOwnProperty.call(decodedWire, "error");
    if (hasResult || hasTransportError) {
      // TanStack Start includes error: undefined in successful envelopes.
      // A populated error always wins, even if a malformed envelope also has
      // a result. An error-only envelope remains a thrown value when its value
      // is undefined, null, false, or 0.
      const hasThrownValue = hasTransportError && decodedWire.error !== undefined;
      const isSuccess = hasResult && !hasThrownValue;
      return {
        t: 2,
        s: isSuccess ? 2 : 3,
        v: hasThrownValue || !hasResult ? decodedWire.error : decodedWire.result,
      };
    }
  }

  // Retain the legacy envelope decoder for older generated server-function
  // responses that predate the { result, error, context } wrapper.
  const envelopeKeys = wire?.p?.k;
  const envelopeValues = wire?.p?.v;
  const resultIndex = Array.isArray(envelopeKeys) ? envelopeKeys.indexOf("result") : -1;
  const errorIndex = Array.isArray(envelopeKeys) ? envelopeKeys.indexOf("error") : -1;
  if (resultIndex >= 0 || errorIndex >= 0) {
    if (!Array.isArray(envelopeValues)) return undefined;
    const hasResult = resultIndex >= 0;
    const hasTransportError = errorIndex >= 0;
    const result = hasResult ? decodeSerovalValue(envelopeValues[resultIndex]) : undefined;
    const transportError = hasTransportError ? decodeSerovalValue(envelopeValues[errorIndex]) : undefined;
    return classifyLegacyServerFunctionEnvelope(hasResult, result, hasTransportError, transportError);
  }

  const legacyKeys = wire?.p?.v?.[0]?.p?.k;
  const legacyValues = wire?.p?.v?.[0]?.p?.v;
  const legacyOkIndex = Array.isArray(legacyKeys) ? legacyKeys.indexOf("ok") : -1;
  return legacyOkIndex >= 0 && Array.isArray(legacyValues)
    ? legacyValues[legacyOkIndex]
    : undefined;
}

function serverFunctionPayloadText(result) {
  // Server-function responses are Seroval cross-reference JSON. Semantic
  // assertions must inspect the decoded payload rather than serialized nodes.
  if (result?.okValue && Object.prototype.hasOwnProperty.call(result.okValue, "v")) {
    // Seroval restores BigInt values as native BigInts. Keep the diagnostic
    // and semantic-search representation JSON-safe without losing precision.
    return JSON.stringify(result.okValue.v ?? null, (_key, value) =>
      typeof value === "bigint" ? value.toString() : value,
    );
  }
  return String(result?.body ?? "");
}

async function assertSerovalReferenceDecoding() {
  const shared = { fulfilledOrders: 5, weight: 1n };
  const serverFunctionFixturePlugin = createPlugin({
    tag: "$TSR/t/$TSS/serverfn",
    test(value) {
      return typeof value === "function" && Boolean(value[Symbol.for("TSS_SERVER_FUNCTION")]);
    },
    parse: {
      sync(value, ctx) {
        return { v: ctx.parse({ functionId: value.serverFnMeta.id }) };
      },
      async async(value, ctx) {
        return { v: await ctx.parse({ functionId: value.serverFnMeta.id }) };
      },
      stream(value, ctx) {
        return { v: ctx.parse({ functionId: value.serverFnMeta.id }) };
      },
    },
    serialize() {
      return "";
    },
    deserialize(node, ctx) {
      return createClientRpc(ctx.deserialize(node.v).functionId);
    },
  });
  const serverFunctionFixture = Object.assign(() => undefined, {
    [Symbol.for("TSS_SERVER_FUNCTION")]: true,
    serverFnMeta: { id: "rpc-test-server-function" },
  });
  const wire = await toCrossJSONAsync({
    result: { stats: shared, statsAlias: shared, serverFunction: serverFunctionFixture },
    context: null,
  }, { plugins: [serverFunctionFixturePlugin, ...defaultSerovalPlugins] });
  const decoded = decodeOkValue(wire);
  if (decoded?.s !== 2
    || decoded.v?.stats?.fulfilledOrders !== 5
    || decoded.v.stats !== decoded.v.statsAlias
    || !serverFunctionPayloadText({ okValue: decoded }).includes('"weight":"1"')
    || typeof decoded.v.serverFunction !== "function"
    || decoded.v.serverFunction.serverFnMeta?.id !== "rpc-test-server-function") {
    throw new Error("Seroval RPC decoder must restore shared references and TanStack Start server-function adapters.");
  }

  const successfulEnvelopeWithUndefinedErrorWire = await toCrossJSONAsync({
    result: { ok: true, message: "successful fulfillment" },
    error: undefined,
    context: null,
  });
  const successfulEnvelopeWithUndefinedError = decodeOkValue(successfulEnvelopeWithUndefinedErrorWire);
  if (successfulEnvelopeWithUndefinedError?.s !== 2
    || successfulEnvelopeWithUndefinedError.v?.ok !== true) {
    throw new Error("TanStack Start success envelopes with an explicit undefined error field must remain successful RPC results.");
  }

  const businessDenialWire = await toCrossJSONAsync({
    result: { ok: false, message: "controlled business denial" },
  });
  const businessDenial = decodeOkValue(businessDenialWire);
  if (businessDenial?.s !== 2 || businessDenial.v?.ok !== false) {
    throw new Error("Seroval RPC decoder must preserve returned business denials as successful transport results.");
  }

  const thrownUndefinedWire = await toCrossJSONAsync({ error: undefined, context: null });
  const thrownUndefined = decodeOkValue(thrownUndefinedWire);
  if (thrownUndefined?.s !== 3 || thrownUndefined.v !== undefined) {
    throw new Error("Seroval RPC decoder must recognize a thrown undefined value by the presence of the error key.");
  }

  const populatedErrorWire = await toCrossJSONAsync({
    result: { ok: true, message: "must not mask a transport error" },
    error: null,
    context: null,
  });
  const populatedError = decodeOkValue(populatedErrorWire);
  const legacySuccessWithUndefinedError = classifyLegacyServerFunctionEnvelope(true, { ok: true }, true, undefined);
  if (legacySuccessWithUndefinedError.s !== 2 || legacySuccessWithUndefinedError.v?.ok !== true) {
    throw new Error("Legacy Seroval success envelopes with error: undefined must remain successful RPC results.");
  }
  for (const legacyError of [null, false, 0]) {
    const legacyThrown = classifyLegacyServerFunctionEnvelope(true, { ok: true }, true, legacyError);
    if (legacyThrown.s !== 3 || legacyThrown.v !== legacyError) {
      throw new Error("Legacy Seroval envelopes must prioritize every present non-undefined transport error over a conflicting result.");
    }
  }
  const legacyErrorOnlyUndefined = classifyLegacyServerFunctionEnvelope(false, undefined, true, undefined);
  if (legacyErrorOnlyUndefined.s !== 3 || legacyErrorOnlyUndefined.v !== undefined) {
    throw new Error("Legacy error-only envelopes must remain thrown values when their error is explicitly undefined.");
  }
  const validHttpSuccess = { response: { status: 200 }, okValue: { s: 2, v: { ok: true } } };
  if (!isSuccessfulServerFunctionResult(validHttpSuccess)
    || isSuccessfulServerFunctionResult({ ...validHttpSuccess, response: { status: 0 } })
    || isSuccessfulServerFunctionResult({ ...validHttpSuccess, response: { status: 302 } })) {
    throw new Error("HTTP/RPC success classification must accept only actual 2xx responses and reject missing-status or redirect responses.");
  }
  const validHttpDenial = { response: { status: 403 }, okValue: { s: 2, v: { ok: false, message: "forbidden" } } };
  const validPlainHttpForbidden = { response: { status: 403 }, body: "403 Forbidden", okValue: undefined };
  const validPlainForbiddenBody = { response: { status: 403 }, body: "Forbidden", okValue: undefined };
  if (!isRejectedServerFunctionResult(validPlainHttpForbidden)
    || !isRejectedServerFunctionResult(validPlainForbiddenBody)
    || !isRejectedServerFunctionResult(validHttpDenial)
    || !isControlledBusinessDenial({ response: { status: 200 }, okValue: { s: 2, v: { ok: false, message: "controlled denial" } } })
    || isRejectedServerFunctionResult({ response: { status: 0 }, okValue: { s: 3, v: new Error("transport") } })
    || isRejectedServerFunctionResult({ response: { status: 500 }, okValue: { s: 3, v: new Error("server failure") } })
    || isControlledBusinessDenial({ response: { status: 0 }, okValue: { s: 2, v: { ok: false, message: "denial" } } })) {
    throw new Error("HTTP/RPC rejection classification must require a real response status and keep 5xx failures distinct from controlled denials.");
  }
  if (populatedError?.s !== 3 || populatedError.v !== null) {
    throw new Error("Seroval RPC decoder must prioritize a populated transport error over a conflicting result.");
  }

  if (decodeOkValue(null) !== undefined) {
    throw new Error("Seroval RPC decoder must leave non-JSON HTTP bodies available to transport assertions.");
  }
}

function assertRequestBoundaryHelpers() {
  const requestUrl = "https://swenetr.example/_serverFn/test";
  const sameOrigin = "https://swenetr.example";
  const cases = [
    ["exact Origin", sameOrigin, null, null, true],
    ["hostile Origin despite trusted Referer", "https://attacker.example", sameOrigin + "/", null, false],
    ["opaque Origin", "null", sameOrigin + "/", null, false],
    ["same-origin Referer fallback", null, sameOrigin + "/page", null, true],
    ["hostile Referer fallback", null, "https://attacker.example/page", null, false],
    ["Fetch Metadata same-origin fallback", null, null, "same-origin", true],
    ["Fetch Metadata cross-site overrides Origin", sameOrigin, null, "cross-site", false],
    ["Fetch Metadata cross-site overrides Referer", null, sameOrigin + "/", "cross-site", false],
    ["Fetch Metadata same-site is not same-origin", sameOrigin, null, "same-site", false],
    ["Fetch Metadata none is not same-origin", sameOrigin, null, "none", false],
    ["Empty Fetch Metadata is invalid", sameOrigin, null, "", false],
    ["Sibling subdomain Origin", "https://shop.swenetr.example", null, null, false],
    ["Different scheme Origin", "http://swenetr.example", null, null, false],
    ["Referer with credentials", null, "https://user:pass@swenetr.example/page", null, false],
    ["Malformed Referer fallback", null, "not-a-url", null, false],
    ["Origin with credentials", "https://user:pass@swenetr.example", null, null, false],
    ["non-HTTP request URL", sameOrigin, null, null, false, "file:///tmp/request"],
  ];
  for (const [label, origin, referer, fetchSite, expected, url = requestUrl] of cases) {
    const actual = isSameOriginRequest(origin, referer, fetchSite, url);
    if (actual !== expected) {
      throw new Error("Request-origin helper failed case '" + label + "': expected " + expected + ", received " + actual + ".");
    }
  }
}

async function postServerFunction(id, data, { endpoint = baseUrl, origin = baseUrl, includeOrigin = true, includeReferer = true, secFetchSite, cookie, clientIp = "198.51.100.42" } = {}) {
  const headers = {
    "content-type": "application/json",
    "x-tsr-serverFn": "true",
    accept: "application/json",
  };
  if (clientIp !== null) headers["cf-connecting-ip"] = clientIp;
  if (includeOrigin && origin) headers.origin = origin;
  if (includeReferer) headers.referer = baseUrl + "/";
  if (secFetchSite !== undefined) headers["sec-fetch-site"] = secFetchSite;
  if (cookie) headers.cookie = cookie;
  const body = JSON.stringify(await toJSONAsync({ data }, { plugins: rpcSerovalPlugins }));
  const requestUrl = new URL("/_serverFn/" + id, endpoint);

  // Use a one-request socket for each RPC. The long integration sequence
  // deliberately restarts Wrangler and drops responses; reusing a pooled
  // keep-alive socket can otherwise target a connection already closed by
  // the local Worker, producing UND_ERR_SOCKET before the handler is reached.
  return await new Promise((resolve, reject) => {
    const request = httpRequest(requestUrl, {
      method: "POST",
      headers: { ...headers, "content-length": String(Buffer.byteLength(body)) },
      agent: false,
    }, (incoming) => {
      const chunks = [];
      incoming.setEncoding("utf8");
      incoming.on("data", (chunk) => chunks.push(chunk));
      incoming.on("end", () => {
        const responseBody = chunks.join("");
        let wire;
        try { wire = JSON.parse(responseBody); } catch { wire = null; }
        const responseHeaders = {
          get(name) {
            const value = incoming.headers[String(name).toLowerCase()];
            return Array.isArray(value) ? value.join(", ") : value ?? null;
          },
        };
        resolve({
          response: { status: incoming.statusCode ?? 0, headers: responseHeaders },
          body: responseBody,
          wire,
          okValue: decodeOkValue(wire),
        });
      });
      incoming.on("error", reject);
    });
    request.setTimeout(30000, () => request.destroy(new Error("HTTP/RPC request timed out after 30000ms.")));
    request.on("error", reject);
    request.end(body);
  });
}

async function postServerFunctionDropResponseAfterHeaders(id, data, { endpoint = baseUrl, origin = baseUrl, cookie } = {}) {
  const controller = new AbortController();
  const headers = {
    "content-type": "application/json",
    "x-tsr-serverFn": "true",
    accept: "application/json",
    "cf-connecting-ip": "198.51.100.42",
  };
  if (origin) headers.origin = origin;
  headers.referer = baseUrl + "/";
  if (cookie) headers.cookie = cookie;
  const response = await fetch(endpoint + "/_serverFn/" + id, {
    method: "POST",
    headers,
    body: JSON.stringify(await toJSONAsync({ data }, { plugins: rpcSerovalPlugins })),
    signal: controller.signal,
  });
  // The server has completed the request and sent response headers; discard the body
  // to model a client that loses the acknowledgement after the durable write.
  controller.abort();
  return { status: response.status, responseHeadersReceived: true, responseBodyIntentionallyDiscarded: true };
}

function isSuccessfulServerFunctionResult(result) {
  const status = result?.response?.status;
  return Number.isInteger(status) && status >= 200 && status < 300
    && result?.okValue?.s === 2
    && result?.okValue?.v?.ok !== false;
}

function isRejectedServerFunctionResult(result) {
  const status = result?.response?.status;
  // Same-Origin middleware rejects before TanStack's server-function
  // serializer runs. Its real HTTP boundary response is plain "403 Forbidden",
  // not a Seroval envelope; accept only that exact non-Seroval denial shape.
  const plainHttpForbidden = status === 403
    && result?.okValue === undefined
    && typeof result?.body === "string"
    && /^(?:403 Forbidden|Forbidden)(?:\r?\n|$)/.test(result.body);
  return Number.isInteger(status) && status >= 200 && status < 500
    && (plainHttpForbidden
      || result?.okValue?.s === 3
      || (result?.okValue?.s === 2 && result?.okValue?.v?.ok === false));
}

function isControlledBusinessDenial(result) {
  const status = result?.response?.status;
  const payload = result?.okValue?.v;
  return Number.isInteger(status) && status >= 200 && status < 500
    && result?.okValue?.s === 2
    && payload?.ok === false
    && typeof payload.message === "string"
    && payload.message.length > 0;
}

async function getServerFunction(id, { origin = baseUrl, includeOrigin = true, includeReferer = true, cookie, clientIp = "198.51.100.42" } = {}) {
  const headers = {
    "x-tsr-serverFn": "true",
    accept: "application/json",
  };
  if (clientIp !== null) headers["cf-connecting-ip"] = clientIp;
  if (includeOrigin && origin) headers.origin = origin;
  if (includeReferer) headers.referer = baseUrl + "/";
  if (cookie) headers.cookie = cookie;
  const response = await fetch(baseUrl + "/_serverFn/" + id, {
    method: "GET", headers, signal: AbortSignal.timeout(30000),
  });
  const body = await response.text();
  let wire;
  try { wire = JSON.parse(body); } catch { wire = null; }
  return { response, body, wire, okValue: decodeOkValue(wire) };
}


function addCurrentCommissionSnapshotToOrderInserts(sql) {
  const source = String(sql);
  const edits = [];
  const pattern = /INSERT\s+INTO\s+orders\s*\(/ig;
  let match;

  function matchingParen(text, openIndex) {
    let depth = 0, quote = null;
    for (let i = openIndex; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (ch === quote && text[i + 1] === quote) { i++; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === "\`") { quote = ch; continue; }
      if (ch === "(") depth++;
      else if (ch === ")" && --depth === 0) return i;
    }
    return -1;
  }

  while ((match = pattern.exec(source))) {
    const columnsOpen = source.indexOf("(", match.index);
    const columnsClose = matchingParen(source, columnsOpen);
    if (columnsClose < 0) throw new Error("Could not parse HTTP/RPC order fixture columns.");
    const columns = splitSqlList(source.slice(columnsOpen + 1, columnsClose))
      .map((column) => column.replace(/["\`]/g, "").trim().toLowerCase());
    if (columns.includes("commission_snapshot_required")) {
      pattern.lastIndex = columnsClose + 1;
      continue;
    }
    const valuesMatch = /^\s*VALUES\b/i.exec(source.slice(columnsClose + 1));
    if (!valuesMatch) throw new Error("HTTP/RPC order fixture must use explicit VALUES rows.");
    const totalIndex = columns.indexOf("total_minor");
    const basisIndex = columns.indexOf("commission_basis_minor");
    const idIndex = columns.indexOf("id");
    if (totalIndex < 0 || basisIndex < 0 || idIndex < 0) {
      throw new Error("HTTP/RPC order fixture lacks its identity or commission basis columns.");
    }
    const valuesStart = columnsClose + 1 + valuesMatch[0].length;
    let cursor = valuesStart;
    const tupleEdits = [];
    let legacyInsert = false;
    while (cursor < source.length) {
      while (cursor < source.length && (source[cursor] === "," || /\s/.test(source[cursor]))) cursor++;
      if (source[cursor] !== "(") break;
      const tupleClose = matchingParen(source, cursor);
      if (tupleClose < 0) throw new Error("Could not parse HTTP/RPC order fixture values.");
      const values = splitSqlList(source.slice(cursor + 1, tupleClose));
      if (values.length !== columns.length) throw new Error("HTTP/RPC order fixture column/value count mismatch.");
      const orderId = values[idIndex].replace(/^['"]|['"]$/g, "");
      if (orderId.startsWith("rpc-order-legacy-")) {
        legacyInsert = true;
        break;
      }
      const total = Number(values[totalIndex]);
      const basis = Number(values[basisIndex]);
      if (!Number.isSafeInteger(total) || total <= 0 || !Number.isSafeInteger(basis) || basis !== total) {
        throw new Error("HTTP/RPC current-policy fixture has an invalid total or commission basis: " + orderId);
      }
      // Keep the fixture calculator exact even near JavaScript's safe-integer limit.
      const commissionBig = (BigInt(basis) * 250n + 5000n) / 10000n;
      const maxSafeMinor = BigInt(Number.MAX_SAFE_INTEGER);
      const buyerBig = commissionBig / 2n;
      const sellerBig = commissionBig / 2n;
      const buyerPayableBig = BigInt(total) + buyerBig;
      const sellerNetBig = BigInt(total) - sellerBig;
      if (commissionBig > maxSafeMinor || buyerPayableBig > maxSafeMinor || sellerNetBig < 0n
        || buyerBig !== sellerBig || commissionBig - buyerBig - sellerBig !== commissionBig % 2n) {
        throw new Error("HTTP/RPC fixture minor payer projections exceed safe bounds or violate the non-allocating floor/floor rule: " + orderId);
      }
      // Current v5 minor-unit payer amounts are non-allocating projections:
      // each side is floored independently. An odd minor remainder stays
      // unassigned; exact equal 1.25% liabilities are conserved in TAHAWY.
      tupleEdits.push({
        at: tupleClose,
        value: ",1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10'," +
          commissionBig + "," + buyerBig + "," + sellerBig + "," + buyerPayableBig + "," + sellerNetBig,
      });
      cursor = tupleClose + 1;
      let next = cursor;
      while (/\s/.test(source[next] ?? "")) next++;
      if (source[next] !== ",") break;
      cursor = next + 1;
    }
    if (legacyInsert) {
      pattern.lastIndex = columnsClose + 1;
      continue;
    }
    if (!tupleEdits.length) throw new Error("No order tuples found for current-policy snapshot enrichment.");
    edits.push(...tupleEdits);
    edits.push({
      at: columnsClose,
      value: ",commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor",
    });
    pattern.lastIndex = columnsClose + 1;
  }

  let result = source;
  for (const edit of edits.sort((a, b) => b.at - a.at)) {
    result = result.slice(0, edit.at) + edit.value + result.slice(edit.at);
  }
  return result;
}

try {
  // Run pure preflights inside the resource-cleanup scope so a decoder or
  // request-boundary regression cannot leak the disposable D1 persistence dir.
  await assertSerovalReferenceDecoding();
  assertRequestBoundaryHelpers();

  const config = readFileSync(configPath, "utf8");
  if (!config.includes('"name": "' + expectedConfigName + '"') ||
      !config.includes('"database_name": "' + expectedConfigName + '"') ||
      !config.includes('"database_id": "' + expectedDatabaseId + '"') ||
      !config.includes('"main": "scripts/http-rpc-race-worker.mjs"') ||
      !config.includes('"binding": "DB"') ||
      !config.includes('"directory": "./dist/client"')) {
    throw new Error("Refusing HTTP RPC test: D1 config is not the expected local-only test configuration.");
  }
  if (!readFileSync(join(root, "dist/server/index.js"), "utf8")) {
    throw new Error("Missing built Worker bundle. Run bun run build:cloudflare first.");
  }

  // Seed a fresh disposable local D1 store. No remote/preview flags are accepted.
  for (const name of readdirSync(join(root, "migrations")).filter((entry) => /^\d{4}_.*\.sql$/.test(entry)).sort()) {
    const migrationPath = join(root, "migrations", name);
    const sql = readFileSync(migrationPath, "utf8")
      .replace(/--[^\n]*/g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .trim();
    if (!/\b(?:CREATE|ALTER|INSERT|UPDATE|DELETE|DROP|PRAGMA|WITH|REPLACE)\b/i.test(sql)) continue;
    runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--file", migrationPath]);
  }

  // Establish an isolated, explicitly approved EGP registry fixture before product seeds.
  // This approval is test-only and does not alter the repository's production currency policy.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", `
    INSERT INTO currency_definition_versions (
      id,currency_code,iso_numeric_code,minor_unit_precision,source_authority,source_uri,
      source_release,source_evidence_reference,approval_status,effective_at,approved_by,approved_at,approval_reason
    ) VALUES (
      'rpc-test-egp-818-v1','EGP','818',2,'SIX_ISO_4217_MAINTENANCE_AGENCY',
      'https://six-group.example/local-test-fixture.xml','RPC-SECURITY-TEST-ONLY',
      'synthetic local test fixture; not a production source record','approved',
      '2026-12-08T00:00:00Z','rpc-security-test-owner','2026-12-08T00:00:00Z',
      'Explicit test-only approval for isolated HTTP RPC security fixtures'
    );
    INSERT INTO currency_definition_registry_events (
      id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
      source_release,source_sha256,actor_user_id,reason,created_at
    ) VALUES (
      'rpc-test-egp-activation','EGP','activated',NULL,'rpc-test-egp-818-v1',
      'RPC-SECURITY-TEST-ONLY',lower(hex(zeroblob(32))),'rpc-security-test-owner',
      'Explicit test-only activation for isolated HTTP RPC security fixtures','2026-12-08T00:00:00Z'
    );
    INSERT INTO currency_definition_registry_current (
      currency_code,definition_version_id,registry_status,source_release,source_sha256,
      changed_by,change_reason,changed_at
    ) VALUES (
      'EGP','rpc-test-egp-818-v1','active','RPC-SECURITY-TEST-ONLY',lower(hex(zeroblob(32))),
      'rpc-security-test-owner','Explicit test-only activation for isolated HTTP RPC security fixtures','2026-12-08T00:00:00Z'
    );
    INSERT INTO currency_definition_versions (
      id,currency_code,iso_numeric_code,minor_unit_precision,source_authority,source_uri,
      source_release,source_evidence_reference,approval_status,effective_at,approved_by,approved_at,approval_reason
    ) VALUES (
      'rpc-test-usd-840-v1','USD','840',2,'SIX_ISO_4217_MAINTENANCE_AGENCY',
      'https://six-group.example/local-test-fixture.xml','RPC-SECURITY-TEST-ONLY',
      'synthetic local test fixture; not a production source record','approved',
      '2026-12-08T00:00:00Z','rpc-security-test-owner','2026-12-08T00:00:00Z',
      'Explicit test-only approval for isolated HTTP RPC security fixtures'
    );
    INSERT INTO currency_definition_registry_events (
      id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
      source_release,source_sha256,actor_user_id,reason,created_at
    ) VALUES (
      'rpc-test-usd-activation','USD','activated',NULL,'rpc-test-usd-840-v1',
      'RPC-SECURITY-TEST-ONLY',lower(hex(zeroblob(32))),'rpc-security-test-owner',
      'Explicit test-only activation for isolated HTTP RPC security fixtures','2026-12-08T00:00:00Z'
    );
    INSERT INTO currency_definition_registry_current (
      currency_code,definition_version_id,registry_status,source_release,source_sha256,
      changed_by,change_reason,changed_at
    ) VALUES (
      'USD','rpc-test-usd-840-v1','active','RPC-SECURITY-TEST-ONLY',lower(hex(zeroblob(32))),
      'rpc-security-test-owner','Explicit test-only activation for isolated HTTP RPC security fixtures','2026-12-08T00:00:00Z'
    );
  `]);
  const approvedCurrencyOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'CURRENCY='||c.currency_code||'|'||d.minor_unit_precision||'|'||d.id||'=END' FROM currency_definition_registry_current c JOIN currency_definition_versions d ON d.id=c.definition_version_id WHERE c.registry_status='active' AND d.approval_status='approved' AND c.currency_code IN ('EGP','USD');"]);
  for (const match of approvedCurrencyOutput.matchAll(/CURRENCY=([A-Z]{3})[|]([0-9]+)[|]([^|]+)=END/g)) {
    approvedCurrencySnapshots.set(match[1], { minorUnitPrecision: Number(match[2]), definitionVersionId: match[3] });
  }
  if (!approvedCurrencySnapshots.has("EGP") || !approvedCurrencySnapshots.has("USD")) {
    throw new Error("HTTP/RPC fixtures require the explicitly approved local EGP and USD currency definitions.");
  }

  writeFileSync(seedSqlPath, addCurrentCommissionSnapshotToOrderInserts(`
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-a','RPC Test Merchant A','rpc-merchant-a@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-b','RPC Test Merchant B','rpc-merchant-b@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-c','RPC Test Merchant C','rpc-merchant-c@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-d','RPC Test Merchant D','rpc-merchant-d@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-e','RPC Test Merchant E','rpc-merchant-e@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-f','RPC Test Merchant F','rpc-merchant-f@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-g','RPC Test Merchant G','rpc-merchant-g@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-h','RPC Test Merchant H','rpc-merchant-h@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-i','RPC Test Merchant I','rpc-merchant-i@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-customer-a','RPC Test Customer','rpc-customer-a@example.invalid','unused','unused','customer');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-owner-policy','RPC Test Configured Owner','rpc-owner-policy@example.invalid','unused','unused','merchant');
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-association','SWENETR Test Brand','RPC Model','new','rpc-association-canonical-key','verified',datetime('now'));
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-association-remainder','SWENETR Test Brand','RPC Remainder Model','new','rpc-association-remainder-key','verified',datetime('now'));
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-association-no-eligible','SWENETR Test Brand','RPC No Eligible Model','new','rpc-association-no-eligible-key','verified',datetime('now'));
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-stockout','SWENETR Test Brand','RPC Stockout Model','new','["SWENETR Test Brand","RPC Stockout Model","2020","new"]','verified',datetime('now'));
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-restock','SWENETR Test Brand','RPC Restock Model','new','["SWENETR Test Brand","RPC Restock Model","2026","new"]','verified',datetime('now'));
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-own','rpc-merchant-a','RPC isolated fixture',1000,'EGP',5,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-cancel','rpc-merchant-a','RPC cancellation fixture',1000,'EGP',4,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-partial-customer','rpc-merchant-a','RPC partial cancellation customer fixture',1000,'EGP',2,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-partial-concurrent','rpc-merchant-a','RPC partial cancellation concurrency fixture',1000,'EGP',2,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-partial-failure','rpc-merchant-a','RPC partial cancellation rollback fixture',1000,'EGP',2,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-fulfill','rpc-merchant-a','RPC fulfillment fixture',1000,'EGP',4,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-fulfill-failure','rpc-merchant-a','RPC ledger rollback fixture',1000,'EGP',4,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-race','rpc-merchant-a','RPC terminal-race fixture',1000,'EGP',4,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-fulfill-concurrent','rpc-merchant-a','RPC concurrent fulfillment fixture',1000,'EGP',4,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-checkout','rpc-merchant-a','RPC final-unit fixture',1000,'EGP',1,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-insert-failure','rpc-merchant-a','RPC rollback fixture',1000,'EGP',1,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-event-failure','rpc-merchant-a','RPC creation-event rollback fixture',1000,'EGP',1,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-paused','rpc-merchant-a','RPC paused fixture',1000,'EGP',2,'paused');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,deleted_at)
VALUES ('rpc-product-deleted','rpc-merchant-a','RPC deleted fixture',1000,'EGP',2,'active',datetime('now'));
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-ownerless',NULL,'RPC ownerless fixture',1000,'EGP',2,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-restock-owner','rpc-merchant-a','RPC explicit restock fixture',1000,'EGP',1,'active','rpc-canonical-restock');
UPDATE products SET stock=0 WHERE id='rpc-product-restock-owner';
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-origin','rpc-merchant-a','RPC stockout origin fixture',1000,'EGP',0,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-receiver','rpc-merchant-b','RPC stockout receiver fixture',1000,'EGP',5,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-zero-price','rpc-merchant-a','RPC zero-price fixture',0,'EGP',2,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-sale','rpc-merchant-a','RPC Association sale fixture',1000,'EGP',4,'active','rpc-canonical-association');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-match','rpc-merchant-b','RPC Association matching fixture',1000,'EGP',5,'active','rpc-canonical-association');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-match-duplicate','rpc-merchant-b','RPC Association duplicate listing fixture',1000,'EGP',5,'active','rpc-canonical-association');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-valid','rpc-merchant-a','RPC Association valid-sale fixture',1000,'EGP',4,'active','rpc-canonical-association');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-remainder-sale','rpc-merchant-a','RPC Association remainder-sale fixture',1000,'EGP',4,'active','rpc-canonical-association-remainder');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-no-eligible','rpc-merchant-a','RPC Association no-eligible fixture',1000,'EGP',4,'active','rpc-canonical-association-no-eligible');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-remainder-match-b','rpc-merchant-b','RPC Association remainder matching B',1000,'EGP',5,'active','rpc-canonical-association-remainder');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-remainder-match-c','rpc-merchant-c','RPC Association remainder matching C',1000,'EGP',5,'active','rpc-canonical-association-remainder');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-own','rpc-product-own','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','pending','pending');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-cancel','rpc-product-cancel','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,customer_user_id) VALUES ('rpc-order-partial-customer','rpc-product-partial-customer','rpc-merchant-a','RPC Partial Customer','01000000000','Local test only',3,1000,3000,3000,'EGP','accepted','pending','rpc-customer-a');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,customer_user_id) VALUES ('rpc-order-partial-concurrent','rpc-product-partial-concurrent','rpc-merchant-a','RPC Partial Customer','01000000000','Local test only',3,1000,3000,3000,'EGP','accepted','pending','rpc-customer-a');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,customer_user_id) VALUES ('rpc-order-partial-failure','rpc-product-partial-failure','rpc-merchant-a','RPC Partial Customer','01000000000','Local test only',3,1000,3000,3000,'EGP','accepted','pending','rpc-customer-a');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-cancel-event-failure','rpc-merchant-a','RPC cancellation rollback fixture',1000,'EGP',3,'active');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-cancel-event-failure','rpc-product-cancel-event-failure','rpc-merchant-a','Disposable Customer','01000000000','Local test only',2,1000,2000,2000,'EGP','accepted','pending');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-cancel-concurrent','rpc-merchant-a','RPC concurrent cancellation fixture',1000,'EGP',2,'active');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-cancel-concurrent','rpc-product-cancel-concurrent','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-accept-cancel-race','rpc-merchant-a','RPC acceptance cancellation race fixture',1000,'EGP',2,'active');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-accept-cancel-race','rpc-product-accept-cancel-race','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','pending','pending');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,customer_user_id) VALUES ('rpc-order-fulfill','rpc-product-fulfill','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988,'rpc-customer-a');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,customer_user_id) VALUES ('rpc-order-fulfill-failure','rpc-product-fulfill-failure','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988,'rpc-customer-a');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,customer_user_id) VALUES ('rpc-order-race','rpc-product-race','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988,'rpc-customer-a');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,customer_user_id) VALUES ('rpc-order-fulfill-concurrent','rpc-product-fulfill-concurrent','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988,'rpc-customer-a');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,customer_user_id) VALUES ('rpc-order-association-race','rpc-product-association-sale','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-association',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988,'rpc-customer-a');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,customer_user_id) VALUES ('rpc-order-association-valid','rpc-product-association-valid','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-association',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988,'rpc-customer-a');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,customer_user_id) VALUES ('rpc-order-association-remainder','rpc-product-association-remainder-sale','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-association-remainder',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988,'rpc-customer-a');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,customer_user_id) VALUES ('rpc-order-association-no-eligible','rpc-product-association-no-eligible','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-association-no-eligible',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988,'rpc-customer-a');
-- Simulate a pre-0133 historical 1% allocation in this disposable database.
-- Temporarily bypass only the current-policy/snapshotless-fulfillment guards so
-- the fixture represents an already-fulfilled legacy order; restore both guards
-- before the Worker starts and before any RPC test runs.
DROP TRIGGER trg_commission_allocations_new_rows_require_current_policy;
DROP TRIGGER trg_fulfilled_order_requires_buyer_paid_snapshot;
DROP TRIGGER trg_commission_allocations_require_current_referral_channel_rule;
-- The historical fulfilled v1 rows intentionally have no v5 payer snapshot.
-- Suspend only the v5 fulfillment snapshot guard while constructing those
-- pre-snapshot records, then restore its exact migration-defined predicate.
DROP TRIGGER trg_orders_fulfillment_requires_buyer_commission_snapshot;
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-legacy-restatement','rpc-merchant-a','RPC legacy restatement fixture',1000,'EGP',1,'active');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,customer_user_id)
VALUES
  ('rpc-order-legacy-restatement','rpc-product-legacy-restatement','rpc-merchant-a','Legacy Restatement Customer','01000000030','Local legacy restatement test',1,1000,1000,1000,'EGP','accepted','pending','rpc-customer-a');
INSERT INTO commission_allocations
  (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,
   project_share_minor,referral_share_minor,association_pool_minor,rule_version,status)
VALUES
  ('rpc-legacy-commission-allocation','rpc-order-legacy-restatement','commission:rpc-order-legacy-restatement',
   'EGP',1000,10,'commission-rate-v1-100bp',5,4,1,'commission-split-v1-50-40-10','held');
UPDATE orders SET status='fulfilled' WHERE id='rpc-order-legacy-restatement';
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-legacy-restatement-usd','rpc-merchant-a','RPC legacy USD restatement fixture',1000,'USD',1,'active');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,customer_user_id)
VALUES
  ('rpc-order-legacy-restatement-usd','rpc-product-legacy-restatement-usd','rpc-merchant-a','Legacy USD Restatement Customer','01000000031','Local legacy USD restatement test',1,1000,1000,1000,'USD','accepted','pending','rpc-customer-a');
INSERT INTO commission_allocations
  (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,
   project_share_minor,referral_share_minor,association_pool_minor,rule_version,status)
VALUES
  ('rpc-legacy-commission-allocation-usd','rpc-order-legacy-restatement-usd','commission:rpc-order-legacy-restatement-usd',
   'USD',1000,10,'commission-rate-v1-100bp',5,4,1,'commission-split-v1-50-40-10','held');
UPDATE orders SET status='fulfilled' WHERE id='rpc-order-legacy-restatement-usd';
${readMigrationTrigger("migrations/0133_versioned_commission_rate_rebuild.sql", "trg_commission_allocations_new_rows_require_current_policy")}
${readMigrationTrigger("migrations/0349_non_allocating_minor_payer_projections.sql", "trg_orders_fulfillment_requires_buyer_commission_snapshot")}
CREATE TRIGGER trg_commission_allocations_require_current_referral_channel_rule
BEFORE INSERT ON commission_allocations
WHEN NEW.referral_channel_rule_version <> 'referral-channel-v2-full-share-to-sole-verified-path'
BEGIN
  SELECT RAISE(ABORT, 'new commission allocations must use the current referral channel rule');
END;
CREATE TRIGGER trg_fulfilled_order_requires_buyer_paid_snapshot
BEFORE UPDATE OF status ON orders
WHEN OLD.status='accepted'
  AND NEW.status='fulfilled'
  AND NEW.commission_snapshot_required=0
BEGIN
  SELECT RAISE(ABORT, 'legacy order without buyer-paid commission snapshot cannot be fulfilled');
END;
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-a','rpc-merchant-a',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-a-logout','rpc-merchant-a',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-b','rpc-merchant-b',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-c','rpc-merchant-c',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-d','rpc-merchant-d',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-e','rpc-merchant-e',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-f','rpc-merchant-f',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-g','rpc-merchant-g',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-h','rpc-merchant-h',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-i','rpc-merchant-i',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-customer-a','rpc-customer-a',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-owner-policy','rpc-owner-policy',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-expired','rpc-merchant-a',datetime('now','-1 minute'));
CREATE TRIGGER rpc_force_cancellation_event_failure
BEFORE INSERT ON order_events
WHEN NEW.event_type='cancelled' AND NEW.order_id='rpc-order-cancel-event-failure'
BEGIN
  SELECT RAISE(ABORT, 'forced cancellation audit failure');
END;
CREATE TRIGGER rpc_force_partial_stock_restore_failure
BEFORE UPDATE OF stock ON products
WHEN OLD.id='rpc-product-partial-failure' AND NEW.stock>OLD.stock
BEGIN
  SELECT RAISE(ABORT, 'forced partial stock restore failure');
END;
CREATE TRIGGER rpc_force_order_insert_failure
BEFORE INSERT ON orders
WHEN NEW.product_id='rpc-product-insert-failure'
BEGIN
  SELECT RAISE(ABORT, 'forced checkout insert failure');
END;
CREATE TRIGGER rpc_suppress_creation_event_failure
BEFORE INSERT ON order_events
WHEN NEW.event_type='created' AND NEW.order_id IN (SELECT id FROM orders WHERE product_id='rpc-product-event-failure')
BEGIN
  SELECT RAISE(IGNORE);
END;
CREATE TRIGGER rpc_force_component_accrual_failure
BEFORE INSERT ON commission_component_accruals
WHEN NEW.order_id='rpc-order-fulfill-failure'
BEGIN
  SELECT RAISE(ABORT, 'forced component accrual failure');
END;
CREATE TRIGGER rpc_suspend_association_during_fulfillment
AFTER INSERT ON commission_allocations
WHEN NEW.order_id='rpc-order-association-race'
BEGIN
  UPDATE merchant_association_memberships SET status='suspended' WHERE merchant_id='rpc-merchant-b';
END;
CREATE TRIGGER rpc_force_registration_session_failure
BEFORE INSERT ON sessions
WHEN NEW.user_id IN (SELECT id FROM users WHERE email='rpc-register-failure@example.invalid')
BEGIN
  SELECT RAISE(ABORT, 'forced registration session failure');
END;
`));
  assertAuthenticatedFulfillmentOrderFixtures(readFileSync(seedSqlPath, "utf8"));
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--file", seedSqlPath]);
  const partialCancellationFixtureState = runD1ScalarValue("SELECT COUNT(*)||'|'||SUM(CASE WHEN o.customer_user_id='rpc-customer-a' AND o.quantity=3 AND o.unit_price_minor=1000 AND o.total_minor=3000 AND o.commission_snapshot_required=1 AND o.commission_total_minor=75 AND o.buyer_commission_minor=37 AND o.seller_commission_minor=37 AND o.commission_payer_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy' AND o.commission_total_tahawy IS NOT NULL AND o.commission_payer_tahawy_snapshot_sha256 IS NOT NULL THEN 1 ELSE 0 END)||'|'||SUM(CASE WHEN p.stock=2 THEN 1 ELSE 0 END) FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id IN ('rpc-order-partial-customer','rpc-order-partial-concurrent','rpc-order-partial-failure');");
  if (partialCancellationFixtureState !== "3|3|3") {
    throw new Error("Partial-cancellation Worker fixtures must have authenticated customer ownership, exact current minor/TAHAWY snapshots, and the expected reserved stock before Worker startup: "
      + partialCancellationFixtureState);
  }

  const restoredLegacyGuardState = runD1ScalarValue("SELECT CASE WHEN COUNT(*)=8 THEN 'all-eight-commission-and-customer-claim-guards-present' ELSE 'missing-commission-or-customer-claim-guard' END FROM sqlite_master WHERE type='trigger' AND name IN ('trg_commission_allocations_new_rows_require_current_policy','trg_fulfilled_order_requires_buyer_paid_snapshot','trg_commission_allocation_matches_buyer_paid_order_snapshot','trg_orders_fulfillment_requires_buyer_commission_snapshot','trg_orders_unclaimed_guest_fulfillment_insert_guard','trg_orders_unclaimed_guest_fulfillment_guard','trg_commission_pending_vault_requires_claimed_customer','trg_commission_allocations_requires_claimed_customer');");
  if (restoredLegacyGuardState !== "all-eight-commission-and-customer-claim-guards-present") {
    throw new Error("HTTP/RPC seed did not preserve all commission/snapshot/customer-claim guards before Worker startup: " + restoredLegacyGuardState);
  }
  const legacyFixtureState = runD1ScalarValue("SELECT o.status||'|'||a.commission_rate_rule_version||'|'||a.rule_version||'|'||a.commission_minor FROM orders o JOIN commission_allocations a ON a.order_id=o.id WHERE o.id='rpc-order-legacy-restatement';");
  if (legacyFixtureState !== "fulfilled|commission-rate-v1-100bp|commission-split-v1-50-40-10|10") {
    throw new Error("Historical v1 fixture is not a valid fulfilled 1% source allocation: " + legacyFixtureState);
  }

  const status = runD1ScalarValue("SELECT CASE WHEN COUNT(*)=18 THEN 'expected-order-fixtures' ELSE 'wrong-count' END AS state FROM orders;");
  if (status !== "expected-order-fixtures") {
    throw new Error("Local Worker fixtures did not seed the expected eighteen orders: " + status);
  }

  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", `
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-settlement-customer','Referral Settlement Fixture Customer','rpc-settlement-customer@example.invalid','unused','unused','customer');
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-settlement-customer','rpc-settlement-customer',datetime('now','+1 day'));
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-referral-settlement','rpc-merchant-a','RPC referral settlement fixture',1000,'EGP',4,'active');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,
   unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
   commission_snapshot_required,commission_policy_version,commission_transaction_kind,
   commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
   commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,
   seller_commission_minor,buyer_payable_total_minor,seller_net_minor,customer_user_id)
VALUES
  ('rpc-order-referral-settlement','rpc-product-referral-settlement','rpc-merchant-a',
   'Referral Settlement Customer','01000000009','Local test only',1,1000,1000,1000,'EGP',
   'accepted','pending',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
   'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
   'commission-split-v2-50-20-20-10',25,12,12,1012,988,'rpc-settlement-customer');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-settlement-positive-customer','Referral Tree Settlement Fixture Customer','rpc-settlement-positive@example.invalid','unused','unused','customer');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-referral-tree-settlement','rpc-merchant-a','RPC referral tree settlement fixture',1000,'EGP',4,'active');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,
   unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
   commission_snapshot_required,commission_policy_version,commission_transaction_kind,
   commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
   commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,
   seller_commission_minor,buyer_payable_total_minor,seller_net_minor,customer_user_id)
VALUES
  ('rpc-order-referral-tree-settlement','rpc-product-referral-tree-settlement','rpc-merchant-a',
   'Referral Tree Customer','01000000010','Local test only',1,1000,1000,1000,'EGP',
   'accepted','pending',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
   'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
   'commission-split-v2-50-20-20-10',25,12,12,1012,988,'rpc-settlement-positive-customer');
INSERT INTO referral_tree_edges
  (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version,
   parent_role_at_creation,child_role_at_creation)
VALUES
  ('rpc-settlement-positive-edge','rpc-merchant-b','rpc-settlement-positive-customer',
   'RPC-SETTLEMENT-POSITIVE','verified','referral-tree-v1-parent-half-child',
   'merchant','customer');
`]);

  const stockoutSalesSeedPath = join(persistDir, "stockout-sales-seed.sql");
  writeFileSync(stockoutSalesSeedPath, `
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-history','rpc-merchant-a','RPC stockout completed-sale history fixture',1000,'EGP',3,'active','rpc-canonical-stockout');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor) VALUES ('rpc-stockout-sale-1','rpc-product-stockout-history','rpc-merchant-a','Stockout fixture customer 1','01000000001','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988),
  ('rpc-stockout-sale-2','rpc-product-stockout-history','rpc-merchant-a','Stockout fixture customer 2','01000000002','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988),
  ('rpc-stockout-sale-3','rpc-product-stockout-history','rpc-merchant-a','Stockout fixture customer 3','01000000003','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988);
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-receiver-c','rpc-merchant-c','RPC stockout final receiver fixture',1000,'EGP',5,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-receiver-d','rpc-merchant-d','RPC stockout fourth-hop receiver fixture',1000,'EGP',5,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-receiver-e','rpc-merchant-e','RPC stockout fifth-point terminal fixture',1000,'EGP',5,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-origin-f','rpc-merchant-f','RPC independent chain root fixture',1000,'EGP',5,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-receiver-g','rpc-merchant-g','RPC independent chain receiver fixture',1000,'EGP',5,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-receiver-h','rpc-merchant-h','RPC competing route receiver H',1000,'EGP',5,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-receiver-i','rpc-merchant-i','RPC competing route receiver I',1000,'EGP',5,'active','rpc-canonical-stockout');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor) VALUES ('rpc-stockout-sale-b-1','rpc-product-stockout-receiver','rpc-merchant-b','Stockout B customer 1','01000000011','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988),
  ('rpc-stockout-sale-b-2','rpc-product-stockout-receiver','rpc-merchant-b','Stockout B customer 2','01000000012','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988);
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor) VALUES
('rpc-stockout-sale-c-1','rpc-product-stockout-receiver-c','rpc-merchant-c','Stockout C customer 1','01000000021','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988),
('rpc-stockout-sale-c-2','rpc-product-stockout-receiver-c','rpc-merchant-c','Stockout C customer 2','01000000022','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988),
('rpc-stockout-sale-d-1','rpc-product-stockout-receiver-d','rpc-merchant-d','Stockout D customer 1','01000000031','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988),
('rpc-stockout-sale-d-2','rpc-product-stockout-receiver-d','rpc-merchant-d','Stockout D customer 2','01000000032','Local test only',1,1000,1000,1000,'EGP','accepted','pending', 'rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988),
('rpc-stockout-sale-d-3','rpc-product-stockout-receiver-d','rpc-merchant-d','Stockout D customer 3','01000000033','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988);
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor) VALUES
('rpc-stockout-sale-f-1','rpc-product-stockout-origin-f','rpc-merchant-f','Independent chain F customer 1','01000000041','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988),
('rpc-stockout-sale-f-2','rpc-product-stockout-origin-f','rpc-merchant-f','Independent chain F customer 2','01000000042','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988),
('rpc-stockout-sale-f-3','rpc-product-stockout-origin-f','rpc-merchant-f','Independent chain F customer 3','01000000043','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout',1,'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',25,12,12,1012,988);
`);
  const stockoutSalesSeed = addVerifiedCustomerIdentityToOrderInserts(readFileSync(stockoutSalesSeedPath, "utf8"));
  const stockoutOrderInsertCount = [...stockoutSalesSeed.matchAll(/INSERT\s+INTO\s+orders\s*\(/ig)].length;
  const stockoutCustomerColumnCount = [...stockoutSalesSeed.matchAll(/customer_user_id/ig)].length;
  const stockoutVerifiedCustomerValueCount = [...stockoutSalesSeed.matchAll(/'rpc-customer-a'/g)].length;
  if (stockoutOrderInsertCount !== 4 || stockoutCustomerColumnCount !== stockoutOrderInsertCount
    || stockoutVerifiedCustomerValueCount !== 13) {
    throw new Error("Stockout history fixtures must bind all 13 seeded orders across all 4 INSERT statements to the authenticated customer account; refusing to run HTTP/RPC tests with incomplete identity fixtures.");
  }
  writeFileSync(stockoutSalesSeedPath, stockoutSalesSeed);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--file", stockoutSalesSeedPath]);
  const stockoutFixtureSnapshotState = runD1ScalarValue("SELECT COUNT(*)||'|'||SUM(CASE WHEN customer_user_id='rpc-customer-a' THEN 1 ELSE 0 END)||'|'||SUM(CASE WHEN commission_snapshot_required=1 AND commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND commission_rate_rule_version='commission-rate-v2-250bp' AND commission_rate_basis_points=250 AND commission_payer_rule_version='commission-payer-v2-shared-125bp' AND commission_payer='shared' AND commission_split_rule_version='commission-split-v2-50-20-20-10' AND commission_total_minor=25 AND buyer_commission_minor=12 AND seller_commission_minor=12 AND buyer_payable_total_minor=1012 AND seller_net_minor=988 THEN 1 ELSE 0 END) FROM orders WHERE id IN ('rpc-stockout-sale-1','rpc-stockout-sale-2','rpc-stockout-sale-3','rpc-stockout-sale-b-1','rpc-stockout-sale-b-2','rpc-stockout-sale-c-1','rpc-stockout-sale-c-2','rpc-stockout-sale-d-1','rpc-stockout-sale-d-2','rpc-stockout-sale-d-3','rpc-stockout-sale-f-1','rpc-stockout-sale-f-2','rpc-stockout-sale-f-3');");
  if (stockoutFixtureSnapshotState !== "13|13|13") {
    throw new Error("Stockout fulfillment fixtures must retain all 13 verified customer identities and complete current shared-payer/destination snapshots before Worker startup: " + stockoutFixtureSnapshotState);
  }

  const id = findRpcId("updateOrderStatus");
  const partiallyCancelOrderId = findRpcId("partiallyCancelOrder");
  const placeOrderId = findRpcId("placeOrder");
  // This disposable integration worker explicitly tests the post-launch 250bp path.
  // Production remains default-off; the protected test binding is set in its isolated Wrangler config.
  // Give independent checkout fixtures deterministic documentation-range IPv6 identities.
  // Replays with the same idempotency key retain the same IP; the dedicated limiter case overrides it.
  const orderFixtureClientIp = (idempotencyKey) => {
    const hex = idempotencyKey.replace(/-/g, "").toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(hex)) throw new Error("Order fixture requires a UUID idempotency key before selecting its isolated IP.");
    const suffix = hex.slice(-24);
    return "2001:db8:" + suffix.slice(0,4) + ":" + suffix.slice(4,8) + ":"
      + suffix.slice(8,12) + ":" + suffix.slice(12,16) + ":" + suffix.slice(16,20) + ":" + suffix.slice(20,24);
  };
  const postOrder = (data, options = {}) => postServerFunction(
    placeOrderId,
    { ...data, commissionLaunchEnabled: true },
    {
      ...(data.stockoutRouteId ? { cookie: "swenetr_session=rpc-session-customer-a" } : {}),
      ...(options.clientIp === undefined ? { clientIp: orderFixtureClientIp(data.idempotencyKey) } : {}),
      ...options,
    },
  );
  const createStockoutReferralId = findRpcId("createStockoutReferral");
  const restockMerchantProductId = findRpcId("restockMerchantProduct");
  worker = spawn("bunx", ["wrangler", "dev", "--local", "--persist-to", persistDir, "--config", configPath, "--ip", "127.0.0.1", "--port", "8803", "--log-level", "info"], {
    cwd: root,
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  worker.once("error", (error) => {
    workerSpawnError = error;
  });
  const logStream = [];
  worker.stdout.on("data", (chunk) => logStream.push(chunk.toString()));
  worker.stderr.on("data", (chunk) => logStream.push(chunk.toString()));
  const startedAt = Date.now();
  let ready = false;
  while (Date.now() - startedAt < 45000) {
    if (workerSpawnError || worker.exitCode !== null) break;
    try {
      const response = await fetch(baseUrl + "/", { signal: AbortSignal.timeout(2000) });
      if (response.status === 200) { ready = true; break; }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("Local Worker did not become ready."
    + (workerSpawnError ? " Spawn error: " + workerSpawnError.message : "")
    + " Logs: " + logStream.join("").slice(-12000));
  for (const stockoutSaleId of ["rpc-stockout-sale-1", "rpc-stockout-sale-2", "rpc-stockout-sale-3"]) {
    const stockoutSale = await postServerFunction(id, { orderId: stockoutSaleId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
    if (stockoutSale.response.status >= 500 || !isSuccessfulServerFunctionResult(stockoutSale)) {
      throw new Error("Stockout eligibility fixture could not complete a sale through the Worker fulfillment workflow for " + stockoutSaleId + ": HTTP " + stockoutSale.response.status + " " + stockoutSale.body.slice(0, 800) + "; Worker logs: " + logStream.join("").slice(-12000));
    }
  }
  const stockoutSaleEvidence = runD1ScalarValue("SELECT COUNT(*)||'|'||COALESCE(SUM(CASE WHEN status='fulfilled' THEN 1 ELSE 0 END),0)||'|'||COALESCE(SUM(CASE WHEN status='fulfilled' AND canonical_product_id='rpc-canonical-stockout' AND merchant_id='rpc-merchant-a' THEN 1 ELSE 0 END),0) FROM orders WHERE id IN ('rpc-stockout-sale-1','rpc-stockout-sale-2','rpc-stockout-sale-3');");
  if (stockoutSaleEvidence !== "3|3|3") throw new Error("Stockout eligibility fixtures did not produce three Worker-fulfilled sales for the exact canonical identity: " + stockoutSaleEvidence);
  // The three historical orders are seeded directly, so Worker fulfillment does not reserve/decrement
  // this separate history listing. Drive its inventory through the real positive-to-zero transition
  // so the database trigger opens the merchant/canonical-identity stockout episode used by routing.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "UPDATE products SET stock=0 WHERE id='rpc-product-stockout-history' AND stock=3;"]);
  const stockoutEpisodeEvidence = runD1ScalarValue("SELECT (SELECT COALESCE(SUM(stock),0) FROM products WHERE owner_id='rpc-merchant-a' AND canonical_product_id='rpc-canonical-stockout' AND deleted_at IS NULL)||'|'||(SELECT COUNT(*) FROM merchant_product_stockout_episodes WHERE merchant_id='rpc-merchant-a' AND canonical_product_id='rpc-canonical-stockout' AND status='open');");
  if (stockoutEpisodeEvidence !== "0|1") {
    throw new Error("Stockout history fixture did not open exactly one episode after the real inventory transition: " + stockoutEpisodeEvidence);
  }
  for (const stockoutSaleId of ["rpc-stockout-sale-b-1", "rpc-stockout-sale-b-2"]) {
    const stockoutSale = await postServerFunction(id, { orderId: stockoutSaleId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
    if (stockoutSale.response.status >= 500 || !isSuccessfulServerFunctionResult(stockoutSale)) {
      throw new Error("Intermediate merchant B eligibility fixture could not complete a sale through Worker fulfillment for " + stockoutSaleId + ": HTTP " + stockoutSale.response.status + " " + stockoutSale.body.slice(0, 800));
    }
  }
  for (const stockoutSaleId of ["rpc-stockout-sale-c-1", "rpc-stockout-sale-c-2"]) {
    const stockoutSale = await postServerFunction(id, { orderId: stockoutSaleId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-c" });
    if (stockoutSale.response.status >= 500 || !isSuccessfulServerFunctionResult(stockoutSale)) {
      throw new Error("Intermediate merchant C eligibility fixture could not complete a sale through Worker fulfillment for " + stockoutSaleId + ": HTTP " + stockoutSale.response.status + " " + stockoutSale.body.slice(0, 800));
    }
  }
  for (const stockoutSaleId of ["rpc-stockout-sale-d-1", "rpc-stockout-sale-d-2", "rpc-stockout-sale-d-3"]) {
    const stockoutSale = await postServerFunction(id, { orderId: stockoutSaleId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-d" });
    if (stockoutSale.response.status >= 500 || !isSuccessfulServerFunctionResult(stockoutSale)) {
      throw new Error("Intermediate merchant D eligibility fixture could not complete a sale through Worker fulfillment for " + stockoutSaleId + ": HTTP " + stockoutSale.response.status + " " + stockoutSale.body.slice(0, 800));
    }
  }
  for (const stockoutSaleId of ["rpc-stockout-sale-f-1", "rpc-stockout-sale-f-2", "rpc-stockout-sale-f-3"]) {
    const stockoutSale = await postServerFunction(id, { orderId: stockoutSaleId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-f" });
    if (stockoutSale.response.status >= 500 || !isSuccessfulServerFunctionResult(stockoutSale)) {
      throw new Error("Independent merchant F eligibility fixture could not complete a sale through Worker fulfillment for " + stockoutSaleId + ": HTTP " + stockoutSale.response.status + " " + stockoutSale.body.slice(0, 800));
    }
  }

  const listStockoutReferralCandidatesId = findRpcId("listStockoutReferralCandidates");
  const registerId = findRpcId("registerAccount");
  const loginId = findRpcId("loginAccount");
  const logoutId = findRpcId("logoutAccount");
  const getAccountId = findRpcId("getAccount");
  const requestGuestOrderClaimId = findRpcId("requestGuestOrderClaim");
  const verifyGuestOrderClaimId = findRpcId("verifyGuestOrderClaim");
  const aggregationChoiceId = findRpcId("recordMyTahawyAggregationChoice");
  const requestTahawyCompensationId = findRpcId("requestMyTahawyAggregationCompensation");
  const approveOwnerTahawyCompensationId = findRpcId("approveOwnerTahawyAggregationCompensation");
  const ownerPolicyId = findRpcId("updateOwnerProjectShareException");
  const ownerLedgerId = findRpcId("getOwnerBudgetSurplusLedger");
  const referralEvidencePreviewId = findRpcId("getOwnerReferralSettlementEvidencePreview");
  const referralMaterializeId = findRpcId("materializeOwnerReferralEntitlements");
  const referralAuditId = findRpcId("getOwnerReferralSettlementAudit");
  const merchantDashboardId = findRpcId("getMerchantDashboard");
  const legacyOrderSnapshotGapPreviewId = findRpcId("getOwnerLegacyOrderCommissionSnapshotGapPreview");
  const batchRestatementPreviewId = findRpcId("getOwnerCommissionRateRestatementBatchPreview");
  const persistRestatementPreviewId = findRpcId("createOwnerCommissionRateRestatementPreview");
  const correctionRequestId = findRpcId("requestMyBudgetSurplusCorrection");
  const correctionApprovalId = findRpcId("approveOwnerBudgetSurplusCorrection");
  const myCorrectionRequestsId = findRpcId("getMyBudgetSurplusCorrectionRequests");


  // Guest-claim HTTP/RPC boundaries must fail closed before a real delivery
  // provider and protected pepper are configured. No challenge or OTP is exposed.
  const unauthenticatedGuestClaimRequest = await postServerFunction(requestGuestOrderClaimId, {
    orderId: "rpc-guest-claim-nonexistent",
    contactType: "email",
  });
  if (unauthenticatedGuestClaimRequest.response.status >= 500
    || unauthenticatedGuestClaimRequest.okValue?.s !== 2
    || unauthenticatedGuestClaimRequest.okValue?.v?.ok !== true
    || Object.prototype.hasOwnProperty.call(unauthenticatedGuestClaimRequest.okValue?.v ?? {}, "code")) {
    throw new Error("Unauthenticated guest-claim issuance did not return the generic non-disclosing acknowledgement: HTTP "
      + unauthenticatedGuestClaimRequest.response.status + " " + unauthenticatedGuestClaimRequest.body.slice(0, 1000));
  }
  const unauthenticatedGuestClaimVerification = await postServerFunction(verifyGuestOrderClaimId, {
    orderId: "rpc-guest-claim-nonexistent",
    requestToken: "00000000-0000-4000-8000-000000000002",
    challengeId: "00000000-0000-4000-8000-000000000001",
    code: "00000000",
  });
  if (unauthenticatedGuestClaimVerification.response.status >= 500
    || unauthenticatedGuestClaimVerification.okValue?.s !== 2
    || unauthenticatedGuestClaimVerification.okValue?.v?.ok !== false) {
    throw new Error("Unauthenticated guest-claim verification did not fail closed through the server-function transport: HTTP "
      + unauthenticatedGuestClaimVerification.response.status + " " + unauthenticatedGuestClaimVerification.body.slice(0, 1000));
  }
  console.log("[http-rpc-security] guest-claim issuance and verification RPCs failed closed without authentication, delivery configuration, or OTP disclosure.");

  // Malformed percent-encoding in an untrusted session cookie must fail closed
  // as an unauthenticated read, not throw and turn the account endpoint into HTTP 500.
  const malformedSessionCookieRead = await getServerFunction(getAccountId, {
    cookie: "swenetr_session=%E0%A4%A",
  });
  if (malformedSessionCookieRead.response.status >= 500
    || malformedSessionCookieRead.okValue?.s !== 2
    || malformedSessionCookieRead.okValue?.v?.user !== null) {
    throw new Error("Malformed session cookie did not resolve to an unauthenticated account read: HTTP "
      + malformedSessionCookieRead.response.status + " " + malformedSessionCookieRead.body.slice(0, 1000));
  }
  console.log("[http-rpc-security] malformed percent-encoded session cookie failed closed to an unauthenticated account read.");

  // An expired session must be unauthenticated on the account endpoint even
  // while its database row remains present for independent cleanup.
  const expiredSessionAccountRead = await getServerFunction(getAccountId, {
    cookie: "swenetr_session=rpc-session-expired",
  });
  if (expiredSessionAccountRead.response.status >= 500
    || expiredSessionAccountRead.okValue?.s !== 2
    || expiredSessionAccountRead.okValue?.v?.user !== null) {
    throw new Error("Expired session did not resolve to an unauthenticated account read: HTTP "
      + expiredSessionAccountRead.response.status + " " + expiredSessionAccountRead.body.slice(0, 1000));
  }
  const expiredSessionPersistence = runD1ScalarValue("SELECT id||'|'||CASE WHEN expires_at<=datetime('now') THEN 'expired' ELSE 'active' END FROM sessions WHERE id='rpc-session-expired';");
  if (expiredSessionPersistence !== "rpc-session-expired|expired") {
    throw new Error("Expired-session account check did not retain the expired fixture row for the persistence assertion: " + expiredSessionPersistence);
  }
  console.log("[http-rpc-security] expired session resolved to an unauthenticated account while its expired D1 row remained present.");

  const ownerLedgerReadStateBefore = runD1ScalarState("SELECT (SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards) AS state;");
  const nonOwnerLedgerRead = await getServerFunction(ownerLedgerId, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (!isControlledBusinessDenial(nonOwnerLedgerRead)
    || !nonOwnerLedgerRead.okValue.v.message.includes("متاح لصاحب المشروع فقط.")) {
    throw new Error("Non-owner was not denied private Budget Surplus/owner-policy audit read: " + nonOwnerLedgerRead.body.slice(0, 900));
  }
  const unauthenticatedLedgerRead = await getServerFunction(ownerLedgerId);
  if (!isControlledBusinessDenial(unauthenticatedLedgerRead)
    || !unauthenticatedLedgerRead.okValue.v.message.includes("متاح لصاحب المشروع فقط.")) {
    throw new Error("Unauthenticated caller was not denied private Budget Surplus/owner-policy audit read: " + unauthenticatedLedgerRead.body.slice(0, 900));
  }
  const expiredSessionLedgerRead = await getServerFunction(ownerLedgerId, { cookie: "swenetr_session=rpc-session-expired" });
  if (!isControlledBusinessDenial(expiredSessionLedgerRead)
    || !expiredSessionLedgerRead.okValue.v.message.includes("متاح لصاحب المشروع فقط.")) {
    throw new Error("Expired session was not denied private Budget Surplus/owner-policy audit read: " + expiredSessionLedgerRead.body.slice(0, 900));
  }
  const configuredOwnerLedgerRead = await getServerFunction(ownerLedgerId, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (configuredOwnerLedgerRead.response.status >= 500 || configuredOwnerLedgerRead.okValue?.s !== 2) {
    throw new Error("Configured owner could not read the private owner policy ledger: " + configuredOwnerLedgerRead.body.slice(0, 900));
  }
  const ownerLedgerReadStateAfter = runD1ScalarState("SELECT (SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards) AS state;");
  if (ownerLedgerReadStateAfter !== ownerLedgerReadStateBefore) {
    throw new Error("Private Budget Surplus ledger reads changed financial state: before=" + ownerLedgerReadStateBefore + " after=" + ownerLedgerReadStateAfter);
  }
  console.log("[http-rpc-security] private Budget Surplus ledger read denied unauthenticated/non-owner callers, allowed configured owner, and preserved financial row counts and surplus amount.");

  const legacyGapStateBefore = runD1ScalarState("SELECT (SELECT COUNT(*) FROM orders)||'|'||(SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM commission_reserves)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_component_accruals)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy)||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_previews)||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_preview_components) AS state;");
  const nonOwnerLegacyGap = await getServerFunction(legacyOrderSnapshotGapPreviewId, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (!isControlledBusinessDenial(nonOwnerLegacyGap)
    || !nonOwnerLegacyGap.okValue.v.message.includes("متاحة لصاحب المشروع فقط.")) {
    throw new Error("Non-owner was not denied the legacy order snapshot-gap inventory: " + nonOwnerLegacyGap.body.slice(0, 900));
  }
  const configuredOwnerLegacyGap = await getServerFunction(legacyOrderSnapshotGapPreviewId, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (configuredOwnerLegacyGap.response.status >= 500 || configuredOwnerLegacyGap.okValue?.s !== 2) {
    throw new Error("Configured owner could not read the legacy order snapshot-gap inventory: " + configuredOwnerLegacyGap.body.slice(0, 900));
  }
  const legacyGapStateAfter = runD1ScalarState("SELECT (SELECT COUNT(*) FROM orders)||'|'||(SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM commission_reserves)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_component_accruals)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy)||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_previews)||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_preview_components) AS state;");
  if (legacyGapStateAfter !== legacyGapStateBefore) {
    throw new Error("Legacy snapshot-gap preview changed order or financial ledgers: before=" + legacyGapStateBefore + " after=" + legacyGapStateAfter);
  }
  console.log("[http-rpc-security] legacy order snapshot-gap inventory denied non-owner, allowed configured owner, and performed no order or financial writes.");

  const merchantDashboard = await getServerFunction(merchantDashboardId, { cookie: "swenetr_session=rpc-session-merchant-a", clientIp: "198.51.100.43" });
  const merchantDashboardPayload = merchantDashboard.okValue?.v;
  const merchantDashboardOrders = Array.isArray(merchantDashboardPayload?.orders) ? merchantDashboardPayload.orders : [];
  const merchantDashboardHasUsdSnapshot = merchantDashboardOrders.some((order) => order.total_minor === "1000" && order.currency === "USD");
  if (merchantDashboard.response.status >= 500
    || merchantDashboard.okValue?.s !== 2
    || typeof merchantDashboardPayload?.stats?.fulfilledOrders !== "number"
    || JSON.stringify(merchantDashboardPayload ?? null).includes('"salesMinor"')
    || !merchantDashboardHasUsdSnapshot) {
    throw new Error("Merchant dashboard must return fulfilled-order counts without summing currency minor units: " + JSON.stringify({
      httpStatus: merchantDashboard.response.status,
      transportStatus: merchantDashboard.okValue?.s ?? null,
      readError: merchantDashboardPayload?.readError ?? null,
      stats: merchantDashboardPayload?.stats ?? null,
      orderSample: merchantDashboardOrders.slice(0, 8).map((order) => ({ id: order.id, total_minor: order.total_minor, currency: order.currency })),
      hasUsdSnapshot: merchantDashboardHasUsdSnapshot,
    }) + "; Worker logs: " + logStream.join("").slice(-12000));
  }
  console.log("[http-rpc-security] merchant dashboard exposes fulfilled-order count and no cross-currency monetary scalar.");

  const batchPreviewStateBefore = runD1ScalarState("SELECT (SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_previews)||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_preview_components)||'|'||(SELECT COUNT(*) FROM commission_reserves)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards) AS state;");
  const nonOwnerBatchPreview = await getServerFunction(batchRestatementPreviewId, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (!isControlledBusinessDenial(nonOwnerBatchPreview)) {
    throw new Error("Non-owner was not denied historical commission batch preview: " + nonOwnerBatchPreview.body.slice(0, 900));
  }
  const configuredOwnerBatchPreview = await getServerFunction(batchRestatementPreviewId, { cookie: "swenetr_session=rpc-session-owner-policy" });
  // TanStack Start serializes this response as Seroval cross-reference JSON.
  // Assert against the decoded application payload, never the transport's
  // internal node/key arrays (which are not ordinary JSON object properties).
  const configuredOwnerBatchPreviewPayload = JSON.stringify(configuredOwnerBatchPreview.okValue?.v ?? null);
  if (configuredOwnerBatchPreview.response.status >= 500 || configuredOwnerBatchPreview.okValue?.s !== 2
    || !configuredOwnerBatchPreviewPayload.includes("rpc-legacy-commission-allocation")
    || !configuredOwnerBatchPreviewPayload.includes("targetCommissionMinor")
    || !configuredOwnerBatchPreviewPayload.includes('"byCurrency"')
    || !configuredOwnerBatchPreviewPayload.includes('"minorUnitTotalsAvailable":false')
    || !configuredOwnerBatchPreviewPayload.includes('"currency":"EGP"')
    || !configuredOwnerBatchPreviewPayload.includes('"currency":"USD"')) {
    throw new Error("Configured owner could not read the populated historical commission batch preview: " + JSON.stringify({
      httpStatus: configuredOwnerBatchPreview.response.status,
      transportStatus: configuredOwnerBatchPreview.okValue?.s ?? null,
      payload: configuredOwnerBatchPreviewPayload.slice(0, 2400),
      rawTransport: configuredOwnerBatchPreview.body.slice(0, 700),
    }));
  }
  const batchPreviewStateAfter = runD1ScalarState("SELECT (SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_previews)||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_preview_components)||'|'||(SELECT COUNT(*) FROM commission_reserves)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards) AS state;");
  if (batchPreviewStateAfter !== batchPreviewStateBefore) {
    throw new Error("Historical commission batch preview changed financial or preview ledgers: before=" + batchPreviewStateBefore + " after=" + batchPreviewStateAfter);
  }
  console.log("[http-rpc-security] historical commission batch preview denied non-owner, allowed configured owner, and performed no writes.");

  const missingRestatementPreviewStateBefore = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM commission_rate_restatement_previews)||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_preview_components)||'|'||(SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM commission_reserves)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries) AS state;");
  const nonOwnerPersistedPreview = await postServerFunction(persistRestatementPreviewId, { allocationId: "rpc-missing-historical-allocation" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (nonOwnerPersistedPreview.response.status >= 500 || !isRejectedServerFunctionResult(nonOwnerPersistedPreview)) {
    throw new Error("Non-owner was not denied historical preview persistence: " + nonOwnerPersistedPreview.body.slice(0, 900));
  }
  const ownerMissingSourcePreview = await postServerFunction(persistRestatementPreviewId, { allocationId: "rpc-missing-historical-allocation" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (ownerMissingSourcePreview.response.status >= 500 || !serverFunctionPayloadText(ownerMissingSourcePreview).includes("سجل العمولة التاريخي غير موجود")) {
    throw new Error("Owner historical preview request did not fail closed for a missing source allocation: HTTP " + ownerMissingSourcePreview.response.status + " " + ownerMissingSourcePreview.body.slice(0, 900));
  }
  const missingRestatementPreviewStateAfter = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM commission_rate_restatement_previews)||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_preview_components)||'|'||(SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM commission_reserves)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries) AS state;");
  if (missingRestatementPreviewStateAfter !== missingRestatementPreviewStateBefore) {
    throw new Error("Missing-source historical preview attempt wrote preview or financial records: before=" + missingRestatementPreviewStateBefore + " after=" + missingRestatementPreviewStateAfter);
  }
  console.log("[http-rpc-security] historical preview persistence denied non-owner and rejected missing source without any preview or financial writes.");

  const historicalFinancialStateBefore = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM commission_reserves)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_component_accruals)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards) AS state;");
  const persistedLegacyPreview = await postServerFunction(persistRestatementPreviewId, { allocationId: "rpc-legacy-commission-allocation" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (persistedLegacyPreview.response.status >= 500
    || !serverFunctionPayloadText(persistedLegacyPreview).includes("balanced")
    || !serverFunctionPayloadText(persistedLegacyPreview).includes("targetCommissionMinor")
    || !serverFunctionPayloadText(persistedLegacyPreview).includes("totalDeltaMinor")) {
    throw new Error("Owner could not persist a balanced preview for the verified legacy v1 allocation: HTTP " + persistedLegacyPreview.response.status + " " + persistedLegacyPreview.body.slice(0, 1400));
  }
  const persistedLegacyPreviewState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM commission_rate_restatement_previews)||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_preview_components)||'|'||(SELECT reconciliation_state FROM commission_rate_restatement_preview_reconciliation WHERE source_allocation_id='rpc-legacy-commission-allocation')||'|'||(SELECT gross_minor FROM commission_rate_restatement_previews WHERE source_allocation_id='rpc-legacy-commission-allocation')||'|'||(SELECT source_commission_minor FROM commission_rate_restatement_previews WHERE source_allocation_id='rpc-legacy-commission-allocation')||'|'||(SELECT target_commission_minor FROM commission_rate_restatement_previews WHERE source_allocation_id='rpc-legacy-commission-allocation')||'|'||(SELECT total_delta_minor FROM commission_rate_restatement_previews WHERE source_allocation_id='rpc-legacy-commission-allocation') AS state;"]);
  if (!persistedLegacyPreviewState.includes("1|5|balanced|1000|10|25|15")) {
    throw new Error("Persisted historical preview did not reconcile one 1% source into five balanced 2.5% components: " + persistedLegacyPreviewState);
  }
  const historicalFinancialStateAfter = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM commission_reserves)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_component_accruals)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards) AS state;");
  if (historicalFinancialStateAfter !== historicalFinancialStateBefore) {
    throw new Error("Persisting a historical preview changed financial ledgers: before=" + historicalFinancialStateBefore + " after=" + historicalFinancialStateAfter);
  }
  const persistedLegacyPreviewRetry = await postServerFunction(persistRestatementPreviewId, { allocationId: "rpc-legacy-commission-allocation" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (persistedLegacyPreviewRetry.response.status >= 500 || !serverFunctionPayloadText(persistedLegacyPreviewRetry).includes("balanced")) {
    throw new Error("Idempotent historical preview retry failed to reconcile the existing balanced record: " + persistedLegacyPreviewRetry.body.slice(0, 1200));
  }
  const persistedLegacyPreviewStateAfterRetry = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM commission_rate_restatement_previews)||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_preview_components)||'|'||(SELECT reconciliation_state FROM commission_rate_restatement_preview_reconciliation WHERE source_allocation_id='rpc-legacy-commission-allocation') AS state;"]);
  if (!persistedLegacyPreviewStateAfterRetry.includes("1|5|balanced")) {
    throw new Error("Historical preview retry duplicated or damaged the immutable preview record: " + persistedLegacyPreviewStateAfterRetry);
  }

  // Parse only the D1 scalar row. Wrangler's human-readable progress output is not
  // stable across invocations and must never be part of a ledger-state comparison.
  const usdPreviewFinancialStateBefore = runD1ScalarState("SELECT (SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM commission_reserves)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_component_accruals)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards) AS state;");
  const injectedPreviewFailureSetup = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "CREATE TRIGGER rpc_fail_restatement_preview_component BEFORE INSERT ON commission_rate_restatement_preview_components WHEN NEW.component_key='referral_aggregate' AND NEW.restatement_id IN (SELECT id FROM commission_rate_restatement_previews WHERE source_allocation_id='rpc-legacy-commission-allocation-usd') BEGIN SELECT RAISE(ABORT,'injected restatement preview component failure'); END;"]);
  const injectedPreviewFailure = await postServerFunction(persistRestatementPreviewId, { allocationId: "rpc-legacy-commission-allocation-usd" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (injectedPreviewFailure.response.status >= 500 || serverFunctionPayloadText(injectedPreviewFailure).includes('"balanced"')) {
    throw new Error("Injected component failure did not fail safely through the actual Worker RPC: HTTP " + injectedPreviewFailure.response.status + " " + injectedPreviewFailure.body.slice(0, 1200));
  }
  const failedPreviewAtomicState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM commission_rate_restatement_previews WHERE source_allocation_id='rpc-legacy-commission-allocation-usd')||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_preview_components c JOIN commission_rate_restatement_previews p ON p.id=c.restatement_id WHERE p.source_allocation_id='rpc-legacy-commission-allocation-usd') AS state;"]);
  if (!failedPreviewAtomicState.includes("0|0")) {
    throw new Error("Failed Worker preview left an orphan header/component: " + failedPreviewAtomicState);
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "DROP TRIGGER rpc_fail_restatement_preview_component;"]);
  console.log("[http-rpc-security] injected Worker preview component failure rolled back its header and every component.");

  const lostAckPayload = { allocationId: "rpc-legacy-commission-allocation-usd" };
  const lostAck = await postServerFunctionDropResponseAfterHeaders(persistRestatementPreviewId, lostAckPayload, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (!lostAck.responseHeadersReceived || lostAck.status >= 500) {
    throw new Error("Lost-acknowledgement simulation did not reach a completed Worker response: " + JSON.stringify(lostAck));
  }
  const lostAckRetry = await postServerFunction(persistRestatementPreviewId, lostAckPayload, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (lostAckRetry.response.status >= 500 || !serverFunctionPayloadText(lostAckRetry).includes("balanced")) {
    throw new Error("Retry after discarded Worker response did not recover the persisted preview: HTTP " + lostAckRetry.response.status + " " + lostAckRetry.body.slice(0, 1200));
  }
  const lostAckState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM commission_rate_restatement_previews WHERE source_allocation_id='rpc-legacy-commission-allocation-usd')||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_preview_components c JOIN commission_rate_restatement_previews p ON p.id=c.restatement_id WHERE p.source_allocation_id='rpc-legacy-commission-allocation-usd')||'|'||(SELECT reconciliation_state FROM commission_rate_restatement_preview_reconciliation WHERE source_allocation_id='rpc-legacy-commission-allocation-usd') AS state;"]);
  if (!lostAckState.includes("1|5|balanced")) {
    throw new Error("Retry after discarded Worker acknowledgement duplicated or damaged the preview: " + lostAckState);
  }
  console.log("[http-rpc-security] discarded the completed Worker response, retried the same request, and recovered exactly one balanced immutable preview.");

  // Proxy the real Worker request, wait for its complete upstream response, then
  // destroy the client connection without forwarding response headers or body.
  // This deterministically models a post-commit transport loss before client acknowledgement.
  responseDropProxy = createServer((incoming, outgoing) => {
    const upstream = httpRequest({
      hostname: "127.0.0.1",
      port: 8803,
      path: incoming.url,
      method: incoming.method,
      headers: { ...incoming.headers, host: "127.0.0.1:8803" },
    }, (upstreamResponse) => {
      upstreamResponse.resume();
      upstreamResponse.on("end", () => {
        outgoing.destroy();
        responseDropProxy.close();
      });
    });
    upstream.setTimeout(15000, () => upstream.destroy(new Error("HTTP/RPC response-drop proxy upstream timed out.")));
    incoming.on("aborted", () => upstream.destroy());
    upstream.on("error", () => {
      outgoing.destroy();
      if (responseDropProxy?.listening) responseDropProxy.close();
    });
    incoming.pipe(upstream);
  });
  const previewProxyClosed = new Promise((resolve) => responseDropProxy.once("close", resolve));
  await new Promise((resolve, reject) => {
    responseDropProxy.once("error", reject);
    responseDropProxy.listen(0, "127.0.0.1", resolve);
  });
  const previewProxyAddress = responseDropProxy.address();
  if (!previewProxyAddress || typeof previewProxyAddress === "string") {
    throw new Error("Preview response-loss proxy did not bind a TCP port.");
  }
  const preHeaderAbortPayload = { allocationId: "rpc-legacy-commission-allocation-usd" };
  let previewResponseWasDropped = false;
  try {
    await postServerFunction(persistRestatementPreviewId, preHeaderAbortPayload, {
      endpoint: "http://127.0.0.1:" + previewProxyAddress.port,
      cookie: "swenetr_session=rpc-session-owner-policy",
    });
  } catch {
    previewResponseWasDropped = true;
  }
  if (!previewResponseWasDropped) {
    throw new Error("Preview response-loss proxy unexpectedly delivered Worker response headers.");
  }
  await previewProxyClosed;
  responseDropProxy = undefined;
  const preHeaderAbortRetry = await postServerFunction(persistRestatementPreviewId, preHeaderAbortPayload, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (preHeaderAbortRetry.response.status >= 500 || !serverFunctionPayloadText(preHeaderAbortRetry).includes("balanced")) {
    throw new Error("Retry after post-commit response loss did not converge to a balanced preview: HTTP " + preHeaderAbortRetry.response.status + " " + preHeaderAbortRetry.body.slice(0, 1200));
  }
  const preHeaderAbortState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM commission_rate_restatement_previews WHERE source_allocation_id='rpc-legacy-commission-allocation-usd')||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_preview_components c JOIN commission_rate_restatement_previews p ON p.id=c.restatement_id WHERE p.source_allocation_id='rpc-legacy-commission-allocation-usd')||'|'||(SELECT reconciliation_state FROM commission_rate_restatement_preview_reconciliation WHERE source_allocation_id='rpc-legacy-commission-allocation-usd') AS state;"]);
  if (!preHeaderAbortState.includes("1|5|balanced")) {
    throw new Error("Retry after post-commit response loss duplicated or damaged the preview: " + preHeaderAbortState);
  }
  console.log("[http-rpc-security] Worker committed the preview but proxy dropped the entire response before headers; same-request retry converged to exactly one balanced preview.");

  const concurrentPreviewResponses = await Promise.all([
    postServerFunction(persistRestatementPreviewId, { allocationId: "rpc-legacy-commission-allocation-usd" }, { cookie: "swenetr_session=rpc-session-owner-policy" }),
    postServerFunction(persistRestatementPreviewId, { allocationId: "rpc-legacy-commission-allocation-usd" }, { cookie: "swenetr_session=rpc-session-owner-policy" }),
  ]);
  for (const [index, response] of concurrentPreviewResponses.entries()) {
    if (response.response.status >= 500 || !serverFunctionPayloadText(response).includes("balanced")
      || !serverFunctionPayloadText(response).includes("financialWritesPerformed")) {
      throw new Error("Concurrent owner restatement preview request " + index + " did not reconcile the winning immutable preview: HTTP " + response.response.status + " " + response.body.slice(0, 1200));
    }
  }
  const concurrentPreviewState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM commission_rate_restatement_previews WHERE source_allocation_id='rpc-legacy-commission-allocation-usd')||'|'||(SELECT COUNT(*) FROM commission_rate_restatement_preview_components c JOIN commission_rate_restatement_previews p ON p.id=c.restatement_id WHERE p.source_allocation_id='rpc-legacy-commission-allocation-usd')||'|'||(SELECT reconciliation_state FROM commission_rate_restatement_preview_reconciliation WHERE source_allocation_id='rpc-legacy-commission-allocation-usd') AS state;"]);
  if (!concurrentPreviewState.includes("1|5|balanced")) {
    throw new Error("Concurrent restatement preview requests did not converge to exactly one balanced five-component record: " + concurrentPreviewState);
  }
  console.log("[http-rpc-security] concurrent owner restatement preview RPCs converged to one immutable balanced preview without duplicate components.");
  const usdPreviewFinancialStateAfter = runD1ScalarState("SELECT (SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM commission_reserves)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_component_accruals)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards) AS state;");
  if (usdPreviewFinancialStateAfter !== usdPreviewFinancialStateBefore) {
    throw new Error("USD preview failure/retry/response-loss/concurrency scenarios changed financial ledgers: before=" + usdPreviewFinancialStateBefore + " after=" + usdPreviewFinancialStateAfter);
  }
  console.log("[http-rpc-security] all USD preview failure/retry/response-loss/concurrency paths left every financial ledger unchanged.");
  console.log("[http-rpc-security] persisted a balanced 1% to 2.5% preview, proved five-component conservation, unchanged financial ledgers, and idempotent replay.");



  const ownerPolicyFinancialStateBefore = runD1ScalarState("SELECT (SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards) AS state;");

  const ownerPolicyEnablePayload = {
    enabled: true,
    idempotencyKey: "10000000-0000-4000-8000-000000000020",
    reason: "Owner approved controlled project share exception test",
    confirmationPhrase: "تأكيد استثناء حصة المشروع",
  };
  const unauthorizedOwnerPolicy = await postServerFunction(ownerPolicyId, ownerPolicyEnablePayload, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (unauthorizedOwnerPolicy.response.status >= 500 || !isRejectedServerFunctionResult(unauthorizedOwnerPolicy)) {
    throw new Error("Non-owner was not denied project-share policy mutation: " + unauthorizedOwnerPolicy.body.slice(0, 900));
  }

  const unauthenticatedOwnerPolicy = await postServerFunction(ownerPolicyId, ownerPolicyEnablePayload);
  if (unauthenticatedOwnerPolicy.response.status >= 500 || !isRejectedServerFunctionResult(unauthenticatedOwnerPolicy)) {
    throw new Error("Unauthenticated project-share policy mutation was not denied: " + unauthenticatedOwnerPolicy.body.slice(0, 900));
  }

  const invalidOwnerPolicyConfirmation = await postServerFunction(ownerPolicyId, {
    ...ownerPolicyEnablePayload,
    idempotencyKey: "10000000-0000-4000-8000-000000000022",
    confirmationPhrase: "wrong confirmation",
  }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (
    invalidOwnerPolicyConfirmation.response.status >= 500 ||
    !(invalidOwnerPolicyConfirmation.response.status >= 400 && invalidOwnerPolicyConfirmation.response.status < 500) &&
      !isRejectedServerFunctionResult(invalidOwnerPolicyConfirmation)
  ) {
    throw new Error("Owner policy mutation accepted a missing/incorrect confirmation phrase: " + invalidOwnerPolicyConfirmation.body.slice(0, 900));
  }
  const initialOwnerPolicyState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT enabled||'|'||version||'|'||(SELECT COUNT(*) FROM owner_policy_audit_events) AS state FROM owner_policy_settings WHERE policy_key='project_share_exception';"]);
  if (!initialOwnerPolicyState.includes("0|0|0")) {
    throw new Error("Denied owner policy mutation changed the setting or audit history: " + initialOwnerPolicyState);
  }

  const ownerPolicyEnabled = await postServerFunction(ownerPolicyId, ownerPolicyEnablePayload, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (ownerPolicyEnabled.response.status >= 500 || ownerPolicyEnabled.okValue?.s !== 2) {
    throw new Error("Configured owner could not enable the explicitly confirmed policy: " + ownerPolicyEnabled.body.slice(0, 1000));
  }
  const enabledOwnerPolicyState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT enabled||'|'||version||'|'||(SELECT COUNT(*) FROM owner_policy_audit_events) AS state FROM owner_policy_settings WHERE policy_key='project_share_exception';"]);
  if (!enabledOwnerPolicyState.includes("1|1|1")) {
    throw new Error("Owner policy enable did not atomically persist state and one audit event: " + enabledOwnerPolicyState);
  }

  const ownerPolicyRetry = await postServerFunction(ownerPolicyId, ownerPolicyEnablePayload, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (ownerPolicyRetry.response.status >= 500 || ownerPolicyRetry.okValue?.s !== 2) {
    throw new Error("Owner policy idempotent retry did not succeed: " + ownerPolicyRetry.body.slice(0, 900));
  }
  const ownerPolicyRetryState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT enabled||'|'||version||'|'||(SELECT COUNT(*) FROM owner_policy_audit_events) AS state FROM owner_policy_settings WHERE policy_key='project_share_exception';"]);
  if (!ownerPolicyRetryState.includes("1|1|1")) {
    throw new Error("Idempotent owner policy retry created a duplicate event or changed state: " + ownerPolicyRetryState);
  }

  const ownerPolicyConflict = await postServerFunction(ownerPolicyId, {
    ...ownerPolicyEnablePayload,
    enabled: false,
    reason: "Conflicting reuse of same owner policy key",
  }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (ownerPolicyConflict.response.status >= 500 || !isRejectedServerFunctionResult(ownerPolicyConflict)) {
    throw new Error("Conflicting owner policy idempotency-key reuse was not rejected: " + ownerPolicyConflict.body.slice(0, 900));
  }

  const ownerPolicyDisable = await postServerFunction(ownerPolicyId, {
    enabled: false,
    idempotencyKey: "10000000-0000-4000-8000-000000000021",
    reason: "Owner explicitly disabled controlled project share exception test",
    confirmationPhrase: "تأكيد استثناء حصة المشروع",
  }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (ownerPolicyDisable.response.status >= 500 || ownerPolicyDisable.okValue?.s !== 2) {
    throw new Error("Configured owner could not disable the explicitly confirmed policy: " + ownerPolicyDisable.body.slice(0, 900));
  }
  const disabledOwnerPolicyState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT enabled||'|'||version||'|'||(SELECT COUNT(*) FROM owner_policy_audit_events) AS state FROM owner_policy_settings WHERE policy_key='project_share_exception';"]);
  if (!disabledOwnerPolicyState.includes("0|2|2")) {
    throw new Error("Owner policy disable did not preserve sequential state/audit history: " + disabledOwnerPolicyState);
  }

  const ownerPolicyFinancialStateAfter = runD1ScalarState("SELECT (SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards) AS state;");
  if (ownerPolicyFinancialStateAfter !== ownerPolicyFinancialStateBefore) {
    throw new Error("Owner policy mutation altered financial ledger row counts: before=" + ownerPolicyFinancialStateBefore + " after=" + ownerPolicyFinancialStateAfter);
  }
  console.log("[http-rpc-security] owner policy mutation verified configured-owner authorization, non-owner denial, audit atomicity, idempotent replay/conflict handling, explicit disable, and financial-ledger isolation.");

  const failedRegistration = await postServerFunction(registerId, {
    fullName: "Rollback Registration",
    email: "rpc-register-failure@example.invalid",
    password: "RPC-Test-Password-123!",
    role: "customer",
    referralCode: "",
  });
  if (failedRegistration.response.status < 400 && isSuccessfulServerFunctionResult(failedRegistration)) {
    throw new Error("Registration unexpectedly succeeded despite the forced session INSERT failure.");
  }
  const registrationRollback = runD1ScalarValue("SELECT CASE WHEN (SELECT COUNT(*) FROM users WHERE email='rpc-register-failure@example.invalid')=0 AND (SELECT COUNT(*) FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email='rpc-register-failure@example.invalid')=0 THEN 'rolled-back' ELSE 'partial' END AS state;");
  if (registrationRollback !== "rolled-back") throw new Error("Failed registration left an account/session behind: " + registrationRollback);
  console.log("[http-rpc-security] forced initial-session failure rolled back account creation.");

  const registrationPassword = "RPC-Test-Password-123!";
  const registration = await postServerFunction(registerId, {
    fullName: "RPC Registered Customer",
    email: "rpc-register@example.invalid",
    password: registrationPassword,
    role: "customer",
    referralCode: "",
  });
  if (registration.response.status >= 500 || !isSuccessfulServerFunctionResult(registration)) {
    throw new Error("Registration RPC failed: HTTP " + registration.response.status + " " + registration.body.slice(0, 1000));
  }
  const registrationCookie = registration.response.headers.get("set-cookie") ?? "";
  assertSessionCookieSecurity(registrationCookie, "Registration");
  const registrationToken = registrationCookie.match(/swenetr_session=([^;]+)/)?.[1];
  if (!registrationToken || !registrationCookie.includes("Max-Age=2592000")) {
    throw new Error("Registration did not issue a persistent session cookie: " + registrationCookie);
  }
  if (!/^[a-f0-9-]+$/i.test(decodeURIComponent(registrationToken))) throw new Error("Registration returned a malformed session token.");
  const registrationState = runD1ScalarValue("SELECT CASE WHEN EXISTS (SELECT 1 FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.email='rpc-register@example.invalid' AND s.id=" + sqlText(decodeURIComponent(registrationToken)) + ") THEN 'account-session-ok' ELSE 'account-session-mismatch' END AS state;");
  if (registrationState !== "account-session-ok") throw new Error("Registration cookie does not match the persisted account/session: " + registrationState);
  console.log("[http-rpc-security] registration created account+session atomically and issued the matching cookie.");

  const unknownRegistration = await postServerFunction(registerId, {
    fullName: "Unknown Referral Rejection",
    email: "rpc-register-invalid-referral@example.invalid",
    password: "RPC-Test-Password-123!",
    role: "customer",
    referralCode: "SW-NOT-A-REAL-CODE",
  });
  if (unknownRegistration.response.status >= 500
    || !isRejectedServerFunctionResult(unknownRegistration)
    || !serverFunctionPayloadText(unknownRegistration).includes("كود الإحالة غير صحيح")) {
    throw new Error("Registration did not reject an unknown referral code through the actual Worker handler: HTTP "
      + unknownRegistration.response.status + " " + unknownRegistration.body.slice(0, 1000));
  }
  const unknownReferralState = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM users WHERE email='rpc-register-invalid-referral@example.invalid')||'|'||(SELECT COUNT(*) FROM referral_tree_edges e JOIN users u ON u.id=e.child_user_id WHERE u.email='rpc-register-invalid-referral@example.invalid') AS state;");
  if (unknownReferralState !== "0|0") {
    throw new Error("Unknown referral code left an account or ancestry edge behind: " + unknownReferralState);
  }

  const validRegistrationReferrerCodeOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'REFERRAL_CODE='||referral_code||'=END' FROM user_referral_codes WHERE user_id='rpc-merchant-a' AND status='active';"]);
  const validRegistrationReferrerCode = validRegistrationReferrerCodeOutput.match(/REFERRAL_CODE=(SW[A-F0-9]{32})=END/)?.[1];
  if (!validRegistrationReferrerCode) {
    throw new Error("Could not read the seeded merchant's active opaque referral code: " + validRegistrationReferrerCodeOutput);
  }
  const referredRegistration = await postServerFunction(registerId, {
    fullName: "RPC Referred Customer",
    email: "rpc-register-referred@example.invalid",
    password: "RPC-Test-Password-456!",
    role: "customer",
    referralCode: validRegistrationReferrerCode.toLowerCase(),
  });
  if (referredRegistration.response.status >= 500
    || !isSuccessfulServerFunctionResult(referredRegistration)) {
    throw new Error("Registration with a real active referral code failed through Worker RPC: HTTP "
      + referredRegistration.response.status + " " + referredRegistration.body.slice(0, 1000));
  }
  const referredRegistrationCookie = referredRegistration.response.headers.get("set-cookie") ?? "";
  assertSessionCookieSecurity(referredRegistrationCookie, "Referred registration");
  const referredRegistrationToken = referredRegistrationCookie.match(/swenetr_session=([^;]+)/)?.[1];
  if (!referredRegistrationToken || !referredRegistrationCookie.includes("Max-Age=2592000")) {
    throw new Error("Referred registration did not issue a persistent session cookie: " + referredRegistrationCookie);
  }
  if (!/^[a-f0-9-]+$/i.test(decodeURIComponent(referredRegistrationToken))) {
    throw new Error("Referred registration returned a malformed session token.");
  }
  const referredRegistrationState = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM users WHERE email='rpc-register-referred@example.invalid')||'|'||(SELECT COUNT(*) FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.email='rpc-register-referred@example.invalid' AND s.id=" + sqlText(decodeURIComponent(referredRegistrationToken)) + ")||'|'||(SELECT COUNT(*) FROM referral_tree_edges e JOIN users u ON u.id=e.child_user_id WHERE u.email='rpc-register-referred@example.invalid' AND e.parent_user_id='rpc-merchant-a' AND e.parent_role_at_creation='merchant' AND e.child_role_at_creation='customer') AS state;");
  if (referredRegistrationState !== "1|1|1") {
    throw new Error("Referred registration did not atomically persist account/session and verified role-snapshotted ancestry: " + referredRegistrationState);
  }
  console.log("[http-rpc-security] Worker registration rejected an unknown code without partial writes and accepted a case-insensitive active code with verified ancestry.");

  const login = await postServerFunction(loginId, { email: "rpc-register@example.invalid", password: registrationPassword });
  if (login.response.status >= 500 || !isSuccessfulServerFunctionResult(login)) {
    throw new Error("Login RPC failed for the freshly registered account: HTTP " + login.response.status + " " + login.body.slice(0, 1000));
  }
  const loginCookie = login.response.headers.get("set-cookie") ?? "";
  assertSessionCookieSecurity(loginCookie, "Login");
  const loginToken = loginCookie.match(/swenetr_session=([^;]+)/)?.[1];
  if (!loginToken || !loginCookie.includes("Max-Age=2592000")) throw new Error("Login did not issue a persistent session cookie: " + loginCookie);
  if (!/^[a-f0-9-]+$/i.test(decodeURIComponent(loginToken))) throw new Error("Login returned a malformed session token.");
  const loginState = runD1ScalarValue("SELECT CASE WHEN EXISTS (SELECT 1 FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.email='rpc-register@example.invalid' AND s.id=" + sqlText(decodeURIComponent(loginToken)) + ") THEN 'login-session-ok' ELSE 'login-session-mismatch' END AS state;");
  if (loginState !== "login-session-ok") throw new Error("Login cookie does not match the persisted account/session: " + loginState);
  console.log("[http-rpc-security] login verified the password and issued a persisted session cookie.");

  const unknownEmailSessionCountBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'SESSION_COUNT='||COUNT(*)||'=END' FROM sessions;"]).match(/SESSION_COUNT=([0-9]+)=END/)?.[1];
  if (unknownEmailSessionCountBefore === undefined) {
    throw new Error("Could not read the pre-login session count for unknown-email isolation.");
  }
  const unknownEmailLogin = await postServerFunction(loginId, {
    email: "rpc-no-such-account@example.invalid",
    password: "Definitely-Wrong-Password-123!",
  });
  if (unknownEmailLogin.response.status >= 500
    || !isRejectedServerFunctionResult(unknownEmailLogin)
    || !serverFunctionPayloadText(unknownEmailLogin).includes("بيانات الدخول غير صحيحة")) {
    throw new Error("Login did not return the same controlled denial for an unknown email: HTTP "
      + unknownEmailLogin.response.status + " " + unknownEmailLogin.body.slice(0, 900));
  }
  const unknownEmailState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM users WHERE email='rpc-no-such-account@example.invalid')||'|'||(SELECT COUNT(*) FROM sessions)||'|'||(SELECT COUNT(*) FROM sessions WHERE user_id NOT IN (SELECT id FROM users)) AS state;"]);
  const unknownEmailStateMatch = unknownEmailState.match(/([0-9]+)\|([0-9]+)\|([0-9]+)/);
  if (!unknownEmailStateMatch || unknownEmailStateMatch[1] !== "0"
    || unknownEmailStateMatch[2] !== unknownEmailSessionCountBefore
    || unknownEmailStateMatch[3] !== "0") {
    throw new Error("Unknown-email login created an account/session or changed session state: before="
      + unknownEmailSessionCountBefore + " after=" + unknownEmailState);
  }
  console.log("[http-rpc-security] unknown-email login followed the controlled generic-denial path without account/session creation.");

  const rejectedPasswordLogin = await postServerFunction(loginId, {
    email: "rpc-register@example.invalid",
    password: "Definitely-Wrong-Password-123!",
  });
  if (rejectedPasswordLogin.response.status >= 500
    || !isRejectedServerFunctionResult(rejectedPasswordLogin)) {
    throw new Error("Login did not reject an incorrect password: HTTP "
      + rejectedPasswordLogin.response.status + " " + rejectedPasswordLogin.body.slice(0, 800));
  }
  const rejectedPasswordState = runD1ScalarValue("SELECT CASE WHEN COUNT(*)=2 THEN 'no-extra-session' ELSE 'unexpected-session' END AS state FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email='rpc-register@example.invalid';");
  if (rejectedPasswordState !== "no-extra-session") {
    throw new Error("Incorrect-password login created a session: " + rejectedPasswordState);
  }
  console.log("[http-rpc-security] incorrect password was rejected without creating a session.");

  // The per-account limiter must stop even a correct password after ten
  // attempts in the same 15-minute window. This proves the gate is enforced
  // before password verification/session creation, not merely on bad passwords.
  for (let attempt = 2; attempt <= 10; attempt++) {
    const repeatedWrongPassword = await postServerFunction(loginId, {
      email: "rpc-register@example.invalid",
      password: "Definitely-Wrong-Password-123!",
    });
    if (repeatedWrongPassword.response.status >= 500
      || !isRejectedServerFunctionResult(repeatedWrongPassword)) {
      throw new Error("Repeated incorrect-password attempt " + attempt + " did not return a controlled denial: HTTP "
        + repeatedWrongPassword.response.status + " " + repeatedWrongPassword.body.slice(0, 800));
    }
  }
  const correctPasswordAfterLimit = await postServerFunction(loginId, {
    email: "rpc-register@example.invalid",
    password: registrationPassword,
  });
  if (correctPasswordAfterLimit.response.status >= 500
    || !isRejectedServerFunctionResult(correctPasswordAfterLimit)
    || !serverFunctionPayloadText(correctPasswordAfterLimit).includes("تم تجاوز عدد محاولات تسجيل الدخول")) {
    throw new Error("Correct password was not blocked by the exhausted per-account login limit: HTTP "
      + correctPasswordAfterLimit.response.status + " " + correctPasswordAfterLimit.body.slice(0, 1000));
  }
  const rateLimitedSessionState = runD1ScalarValue("SELECT CASE WHEN COUNT(*)=2 THEN 'rate-limit-no-session' ELSE 'rate-limit-created-session' END AS state FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email='rpc-register@example.invalid';");
  if (rateLimitedSessionState !== "rate-limit-no-session") {
    throw new Error("Rate-limited correct-password login created a session: " + rateLimitedSessionState);
  }
  console.log("[http-rpc-security] per-account login limit blocked the 11th attempt before session creation.");

  // The IP-wide limiter must span distinct account identifiers and must not
  // reset after a successful login. The valid login is attempt 1; 29 distinct
  // unknown accounts bring the shared IP bucket to 30; attempt 31 must be denied.
  const ipLimitFixtureIp = "198.51.100.99";
  const initialIpLimitedSuccess = await postServerFunction(loginId, {
    email: "rpc-register@example.invalid",
    password: registrationPassword,
  }, { clientIp: ipLimitFixtureIp });
  if (initialIpLimitedSuccess.response.status >= 500
    || !isSuccessfulServerFunctionResult(initialIpLimitedSuccess)) {
    throw new Error("Fresh-IP valid login failed before IP-counter persistence test: HTTP "
      + initialIpLimitedSuccess.response.status + " " + initialIpLimitedSuccess.body.slice(0, 900));
  }
  for (let attempt = 1; attempt <= 29; attempt++) {
    const distinctAccountAttempt = await postServerFunction(loginId, {
      email: "ip-limit-" + attempt + "@example.invalid",
      password: "Definitely-Wrong-Password-123!",
    }, { clientIp: ipLimitFixtureIp });
    if (distinctAccountAttempt.response.status >= 500
      || !isRejectedServerFunctionResult(distinctAccountAttempt)
      || serverFunctionPayloadText(distinctAccountAttempt).includes("تم تجاوز عدد محاولات تسجيل الدخول")) {
      throw new Error("IP-wide limiter rejected before attempt 30 across distinct accounts: HTTP "
        + distinctAccountAttempt.response.status + " " + distinctAccountAttempt.body.slice(0, 900));
    }
  }
  const correctPasswordAfterIpLimit = await postServerFunction(loginId, {
    email: "rpc-register@example.invalid",
    password: registrationPassword,
  }, { clientIp: ipLimitFixtureIp });
  if (correctPasswordAfterIpLimit.response.status >= 500
    || !isRejectedServerFunctionResult(correctPasswordAfterIpLimit)
    || !serverFunctionPayloadText(correctPasswordAfterIpLimit).includes("تم تجاوز عدد محاولات تسجيل الدخول")) {
    throw new Error("IP-wide limiter did not block attempt 31 after a successful login: HTTP "
      + correctPasswordAfterIpLimit.response.status + " " + correctPasswordAfterIpLimit.body.slice(0, 1000));
  }
  const ipLimitedSessionState = runD1ScalarValue("SELECT CASE WHEN COUNT(*)=3 THEN 'one-valid-session-only' ELSE 'unexpected-session-count' END AS state FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email='rpc-register@example.invalid';");
  if (ipLimitedSessionState !== "one-valid-session-only") {
    throw new Error("IP-limited correct-password login created an unexpected additional session: " + ipLimitedSessionState);
  }
  console.log("[http-rpc-security] IP-wide login limit spanned 30 attempts across distinct accounts and remained active after a successful login.");

  // Workerd injects a socket-derived cf-connecting-ip value, so an HTTP
  // request cannot faithfully represent an absent edge header in this harness.
  // Exercise the exact pure normalization function used by requestIp instead
  // of relying on a brittle source-code regular expression.
  for (const missingIp of [null, undefined, "", "   ", "\t\r\n"]) {
    if (normalizeRequestIp(missingIp) !== null) {
      throw new Error("requestIp normalization must reject absent and whitespace-only client-IP headers.");
    }
  }
  for (const [rawIp, expectedIp] of [
    ["198.51.100.42", "198.51.100.42"],
    [" 198.51.100.42 ", "198.51.100.42"],
    ["2001:db8::42", "2001:db8::42"],
  ]) {
    if (normalizeRequestIp(rawIp) !== expectedIp) {
      throw new Error("requestIp normalization did not return the canonical trimmed header value.");
    }
  }
  console.log("[http-rpc-security] requestIp's production normalization function rejects absent/blank values and trims valid IPv4/IPv6 header values.");

  // Logout must revoke the exact persisted session and clear the browser cookie.
  // A subsequent account read using the old token must resolve as unauthenticated.
  const logout = await postServerFunction(logoutId, {}, { cookie: "swenetr_session=" + loginToken });
  if (logout.response.status >= 500 || !isSuccessfulServerFunctionResult(logout)) {
    throw new Error("Logout RPC failed for the newly issued login session: HTTP " + logout.response.status + " " + logout.body.slice(0, 900));
  }
  const logoutCookie = logout.response.headers.get("set-cookie") ?? "";
  assertSessionCookieSecurity(logoutCookie, "Logout");
  if (!/Max-Age=0(?:;|$)/i.test(logoutCookie)) {
    throw new Error("Logout did not clear the session cookie with Max-Age=0: " + logoutCookie);
  }
  const logoutPersistence = runD1ScalarValue("SELECT CASE WHEN COUNT(*)=0 THEN 'session-revoked' ELSE 'session-still-active' END AS state FROM sessions WHERE id=" + sqlText(decodeURIComponent(loginToken)) + ";");
  if (logoutPersistence !== "session-revoked") {
    throw new Error("Logout did not revoke the persisted login session: " + logoutPersistence);
  }
  const accountAfterLogout = await getServerFunction(getAccountId, { cookie: "swenetr_session=" + loginToken });
  if (accountAfterLogout.response.status >= 500 || accountAfterLogout.okValue?.s !== 2
    || accountAfterLogout.okValue?.v?.user !== null) {
    throw new Error("Revoked session remained authenticated after logout: HTTP " + accountAfterLogout.response.status + " " + accountAfterLogout.body.slice(0, 900));
  }
  console.log("[http-rpc-security] logout cleared the secure cookie, revoked its D1 session, and made the old token unauthenticated.");

  const checkoutPayloads = [
    { productId: "rpc-product-checkout", customerName: "Concurrent Customer", phone: "01000000000", address: "Local integration test", quantity: 1, referralCode: "", idempotencyKey: "10000000-0000-4000-8000-000000000001" },
    { productId: "rpc-product-checkout", customerName: "Concurrent Customer", phone: "01000000000", address: "Local integration test", quantity: 1, referralCode: "", idempotencyKey: "10000000-0000-4000-8000-000000000002" },
  ];
  const checkoutSettled = await Promise.allSettled(checkoutPayloads.map((payload) => postOrder(payload)));
  const checkoutTransportErrors = checkoutSettled.filter((result) => result.status === "rejected").map((result) => String(result.reason));
  if (checkoutTransportErrors.length) throw new Error("Concurrent checkout RPC transport failed: " + JSON.stringify(checkoutTransportErrors) + "; Worker logs: " + logStream.join("").slice(-10000));
  const checkoutResults = checkoutSettled.map((result) => result.value);
  if (checkoutResults.some((result) => result.response.status >= 500 || !(result.okValue?.t === 2 && [2, 3].includes(result.okValue?.s)))) {
    throw new Error("Concurrent checkout returned an unexpected HTTP/RPC result: " + JSON.stringify(checkoutResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 800), ok: result.okValue }))));
  }
  const checkoutWinners = checkoutResults.filter((result) => isSuccessfulServerFunctionResult(result)).length;
  const checkoutStateQuery = "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-checkout')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-checkout') AS state FROM products WHERE id='rpc-product-checkout';";
  const checkoutState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", checkoutStateQuery]);
  if (checkoutWinners !== 1 || !checkoutState.includes("0|1|1")) {
    throw new Error("Checkout final-unit race violated stock/order/event conservation: winners=" + checkoutWinners + "; state=" + checkoutState + "; responses=" + JSON.stringify(checkoutResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 500), ok: result.okValue }))));
  }
  const winningIndex = checkoutResults.findIndex((result) => isSuccessfulServerFunctionResult(result));
  const checkoutRetry = await postOrder(checkoutPayloads[winningIndex]);
  if (checkoutRetry.response.status >= 500 || !isSuccessfulServerFunctionResult(checkoutRetry)) {
    throw new Error("Idempotent checkout retry was not accepted: HTTP " + checkoutRetry.response.status + " " + checkoutRetry.body.slice(0, 800));
  }
  const checkoutRetryState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", checkoutStateQuery]);
  if (!checkoutRetryState.includes("0|1|1")) throw new Error("Idempotent checkout retry changed stock/orders/events: " + checkoutRetryState);
  console.log("[http-rpc-security] concurrent checkout sold the final unit once; idempotent retry did not reserve stock again.");

  // Exercise concurrent requests carrying the exact same idempotency key against
  // the actual Worker/D1 path, using a separate disposable product with stock > 1.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES ('rpc-product-same-key','rpc-merchant-a','RPC same-key fixture',1000,'EGP',3,'active');"]);
  const sameKeyPayload = {
    productId: "rpc-product-same-key",
    customerName: "Same Key Customer",
    phone: "01000000000",
    address: "Local integration test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: "10000000-0000-4000-8000-000000000008",
  };
  const sameKeySettled = await Promise.allSettled([
    postOrder(sameKeyPayload),
    postOrder(sameKeyPayload),
  ]);
  const sameKeyTransportErrors = sameKeySettled.filter((result) => result.status === "rejected").map((result) => String(result.reason));
  if (sameKeyTransportErrors.length) {
    throw new Error("Concurrent same-key checkout transport failed: " + JSON.stringify(sameKeyTransportErrors) + "; Worker logs: " + logStream.join("").slice(-10000));
  }
  const sameKeyResults = sameKeySettled.map((result) => result.value);
  if (sameKeyResults.some((result) => result.response.status >= 500 || !(result.okValue?.t === 2 && [2, 3].includes(result.okValue?.s)))) {
    throw new Error("Concurrent same-key checkout returned an unexpected HTTP/RPC result: " + JSON.stringify(sameKeyResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 800), ok: result.okValue }))));
  }
  const sameKeyStateQuery = "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-same-key')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-same-key') AS state FROM products WHERE id='rpc-product-same-key';";
  const sameKeyState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", sameKeyStateQuery]);
  if (!sameKeyState.includes("2|1|1") || sameKeyResults.some((result) => result.okValue?.s !== 2)) {
    throw new Error("Concurrent same-key retry did not converge to one confirmed order/event and one stock decrement: state=" + sameKeyState + "; responses=" + JSON.stringify(sameKeyResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 500), ok: result.okValue }))));
  }
  const mismatchedSameKey = await postOrder({
    ...sameKeyPayload,
    customerName: "Different Customer",
  });
  if (mismatchedSameKey.response.status >= 500 || !isRejectedServerFunctionResult(mismatchedSameKey)) {
    throw new Error("Reusing an order idempotency key with a mismatched payload was not rejected: HTTP " + mismatchedSameKey.response.status + " " + mismatchedSameKey.body.slice(0, 800));
  }
  const afterMismatchState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", sameKeyStateQuery]);
  if (!afterMismatchState.includes("2|1|1")) {
    throw new Error("Mismatched same-key request mutated inventory/order/event state: " + afterMismatchState);
  }
  console.log("[http-rpc-security] concurrent same-key requests converged to one order; mismatched-payload key reuse was rejected without changing state.");

  // Verify the actual Worker/D1 order snapshot, not only the order/event count.
  // The merchant's 1,000-minor-unit gross remains unchanged. The 25-minor-unit
  // fee projects to 12 minor units per payer; the indivisible remainder stays unassigned.
  const buyerPaidSnapshotState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT total_minor||'|'||commission_basis_minor||'|'||commission_snapshot_required||'|'||commission_policy_version||'|'||commission_payer||'|'||commission_rate_basis_points||'|'||commission_split_rule_version||'|'||commission_total_minor||'|'||buyer_commission_minor||'|'||seller_commission_minor||'|'||buyer_payable_total_minor||'|'||seller_net_minor FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000008';"]);
  const expectedBuyerPaidSnapshot = "1000|1000|1|commission-policy-v5-ordinary-250bp-shared-payers|shared|250|commission-split-v2-50-20-20-10|25|12|12|1012|988";
  if (!buyerPaidSnapshotState.includes(expectedBuyerPaidSnapshot)) {
    throw new Error("Worker/D1 checkout did not persist the complete shared-payer 250bp immutable order snapshot: " + buyerPaidSnapshotState);
  }
  console.log("[http-rpc-security] Worker/D1 checkout preserved merchant gross and persisted the shared buyer/seller 2.5% fee and buyer payable total.");

  // Simulate a corrupted persisted snapshot below the normal database guard.
  // An idempotent retry must fail closed instead of returning the altered fee.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "DROP TRIGGER trg_orders_buyer_commission_snapshot_immutable; DROP TRIGGER trg_orders_v5_commission_snapshot_immutable_after_activation; UPDATE orders SET buyer_commission_minor=14 WHERE idempotency_key='10000000-0000-4000-8000-000000000008';"]);
  const corruptedSnapshotRetry = await postOrder(sameKeyPayload);
  if (corruptedSnapshotRetry.response.status >= 500
    || !isRejectedServerFunctionResult(corruptedSnapshotRetry)) {
    throw new Error("Idempotent retry did not fail closed on a corrupted persisted buyer-fee snapshot: HTTP "
      + corruptedSnapshotRetry.response.status + " " + corruptedSnapshotRetry.body.slice(0, 900));
  }
  const afterCorruptedSnapshotRetry = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", sameKeyStateQuery]);
  if (!afterCorruptedSnapshotRetry.includes("2|1|1")) {
    throw new Error("Corrupted-snapshot retry changed stock/order/event state: " + afterCorruptedSnapshotRetry);
  }
  console.log("[http-rpc-security] idempotent retry rejected a corrupted persisted buyer-fee snapshot without changing stock, orders, or events.");

  // Simulate a transport that drops the response only after the Worker has
  // completed the request and returned its upstream response. Retry must replay
  // the committed order rather than decrement stock or create a second event.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES ('rpc-product-response-loss','rpc-merchant-a','RPC response-loss fixture',1000,'EGP',1,'active');"]);
  responseDropProxy = createServer((incoming, outgoing) => {
    const upstream = httpRequest({
      hostname: "127.0.0.1",
      port: 8803,
      path: incoming.url,
      method: incoming.method,
      headers: { ...incoming.headers, host: "127.0.0.1:8803" },
    }, (upstreamResponse) => {
      upstreamResponse.resume();
      upstreamResponse.on("end", () => {
        outgoing.destroy();
        responseDropProxy.close();
      });
    });
    upstream.setTimeout(15000, () => upstream.destroy(new Error("HTTP/RPC response-drop proxy upstream timed out.")));
    incoming.on("aborted", () => upstream.destroy());
    upstream.on("error", () => {
      outgoing.destroy();
      if (responseDropProxy?.listening) responseDropProxy.close();
    });
    incoming.pipe(upstream);
  });
  const responseDropProxyClosed = new Promise((resolve) => responseDropProxy.once("close", resolve));
  await new Promise((resolve, reject) => {
    responseDropProxy.once("error", reject);
    responseDropProxy.listen(0, "127.0.0.1", resolve);
  });
  const proxyAddress = responseDropProxy.address();
  if (!proxyAddress || typeof proxyAddress === "string") throw new Error("Response-drop proxy did not bind a TCP port.");
  const responseLossPayload = { productId: "rpc-product-response-loss", customerName: "Response Loss Customer", phone: "01000000000", address: "Local integration test", quantity: 1, referralCode: "", idempotencyKey: "10000000-0000-4000-8000-000000000010" };
  let responseWasDropped = false;
  try {
    await postOrder(responseLossPayload, { endpoint: "http://127.0.0.1:" + proxyAddress.port });
  } catch {
    responseWasDropped = true;
  }
  if (!responseWasDropped) throw new Error("Response-loss proxy unexpectedly delivered the checkout response.");
  await responseDropProxyClosed;
  responseDropProxy = undefined;
  const responseLossRetry = await postOrder(responseLossPayload);
  if (responseLossRetry.response.status >= 500 || !isSuccessfulServerFunctionResult(responseLossRetry)) {
    throw new Error("Retry after a dropped post-commit response did not reconcile the existing order: HTTP " + responseLossRetry.response.status + " " + responseLossRetry.body.slice(0, 800));
  }
  const responseLossState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-response-loss')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-response-loss') AS state FROM products WHERE id='rpc-product-response-loss';"]);
  if (!responseLossState.includes("0|1|1")) throw new Error("Retry after response loss duplicated the order/event or changed stock more than once: " + responseLossState);

  const mismatchedRouteRetry = await postOrder({
    ...responseLossPayload,
    stockoutRouteId: "rpc-missing-stockout-route",
  });
  if (mismatchedRouteRetry.response.status >= 500 || !isRejectedServerFunctionResult(mismatchedRouteRetry)) {
    throw new Error("Same-key retry with a different stockout route was not rejected: HTTP " + mismatchedRouteRetry.response.status + " " + mismatchedRouteRetry.body.slice(0, 800));
  }
  const mismatchedRouteRetryState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-response-loss')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-response-loss') AS state FROM products WHERE id='rpc-product-response-loss';"]);
  if (!mismatchedRouteRetryState.includes("0|1|1")) throw new Error("Mismatched stockout-route retry changed the already committed order state: " + mismatchedRouteRetryState);
  console.log("[http-rpc-security] idempotency replay with a changed stockout route was rejected without extra order/event or stock mutation.");

  console.log("[http-rpc-security] dropped post-commit HTTP response; same-key retry reconciled one order/event and one stock decrement.");

  const failedCheckoutPayload = { productId: "rpc-product-insert-failure", customerName: "Rollback Customer", phone: "01000000000", address: "Local integration test", quantity: 1, referralCode: "", idempotencyKey: "10000000-0000-4000-8000-000000000003" };
  const failedCheckout = await postOrder(failedCheckoutPayload);
  if (failedCheckout.response.status >= 500 || !isRejectedServerFunctionResult(failedCheckout)) {
    throw new Error("Injected order INSERT failure did not return a rejected checkout result: HTTP " + failedCheckout.response.status + " " + failedCheckout.body.slice(0, 800));
  }
  const rollbackState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-insert-failure')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-insert-failure') AS state FROM products WHERE id='rpc-product-insert-failure';"]);
  if (!rollbackState.includes("1|0|0")) throw new Error("Injected order INSERT failure left partial stock/order/event writes: " + rollbackState);
  console.log("[http-rpc-security] injected checkout INSERT failure rolled back stock, order, and event atomically.");
  
  const missingCreationEventPayload = { productId: "rpc-product-event-failure", customerName: "Missing Event Customer", phone: "01000000000", address: "Local integration test", quantity: 1, referralCode: "", idempotencyKey: "10000000-0000-4000-8000-000000000009" };
  const missingCreationEvent = await postOrder(missingCreationEventPayload);
  if (missingCreationEvent.response.status >= 500 || !isRejectedServerFunctionResult(missingCreationEvent)) {
    throw new Error("Checkout with a suppressed creation event was not rejected safely: HTTP " + missingCreationEvent.response.status + " " + missingCreationEvent.body.slice(0, 800));
  }
  const missingEventState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-event-failure')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-event-failure') AS state FROM products WHERE id='rpc-product-event-failure';"]);
  if (!missingEventState.includes("1|0|0")) throw new Error("Suppressed creation event did not force atomic checkout rollback: " + missingEventState);
  console.log("[http-rpc-security] suppressed creation event forced checkout rollback; no order or stock decrement was committed.");

  const stockoutLedgerBeforeUnauthenticatedAttempt = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral') AS state;"]);
  const unauthenticatedStockoutRoute = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-checkout",
    receivingProductId: "rpc-product-checkout",
    idempotencyKey: "10000000-0000-4000-8000-000000000024",
  });
  if (unauthenticatedStockoutRoute.response.status >= 500 || !isRejectedServerFunctionResult(unauthenticatedStockoutRoute)) {
    throw new Error("Unauthenticated caller was not denied stockout route creation: HTTP " + unauthenticatedStockoutRoute.response.status + " " + unauthenticatedStockoutRoute.body.slice(0, 800));
  }
  const customerStockoutRoute = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin",
    receivingProductId: "rpc-product-stockout-receiver",
    idempotencyKey: "10000000-0000-4000-8000-000000000042",
  }, { cookie: "swenetr_session=rpc-session-customer-a" });
  if (customerStockoutRoute.response.status >= 500
    || !isRejectedServerFunctionResult(customerStockoutRoute)) {
    throw new Error("Customer role was able to create an otherwise eligible horizontal merchant route: HTTP "
      + customerStockoutRoute.response.status + " " + customerStockoutRoute.body.slice(0, 900));
  }
  const unauthenticatedCandidates = await postServerFunction(listStockoutReferralCandidatesId, {
    originalProductId: "rpc-product-checkout",
  });
  if (unauthenticatedCandidates.response.status >= 500 || unauthenticatedCandidates.okValue?.s !== 2) {
    throw new Error("Unauthenticated stockout candidate lookup did not fail closed: HTTP " + unauthenticatedCandidates.response.status + " " + unauthenticatedCandidates.body.slice(0, 800));
  }
  const stockoutLedgerAfterUnauthenticatedAttempt = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral') AS state;"]);
  if (!stockoutLedgerBeforeUnauthenticatedAttempt.includes("0|0") ||
      !stockoutLedgerAfterUnauthenticatedAttempt.includes("0|0")) {
    throw new Error("Unauthenticated stockout RPC changed route or notification ledger state: before=" + stockoutLedgerBeforeUnauthenticatedAttempt + " after=" + stockoutLedgerAfterUnauthenticatedAttempt);
  }
  console.log("[http-rpc-security] unauthenticated stockout route creation was denied; candidate lookup failed closed and both left route/notification ledgers unchanged.");

  const authenticatedStockoutLedgerBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral') AS state;"]);
  const invalidAuthenticatedStockoutRoute = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-checkout",
    receivingProductId: "rpc-product-checkout",
    idempotencyKey: "10000000-0000-4000-8000-000000000025",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (invalidAuthenticatedStockoutRoute.response.status >= 500 ||
      !isRejectedServerFunctionResult(invalidAuthenticatedStockoutRoute)) {
    throw new Error("Authenticated merchant was allowed to route a product to itself or received an unsafe failure: HTTP " + invalidAuthenticatedStockoutRoute.response.status + " " + invalidAuthenticatedStockoutRoute.body.slice(0, 800));
  }
  const authenticatedCandidates = await postServerFunction(listStockoutReferralCandidatesId, {
    originalProductId: "rpc-product-checkout",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (authenticatedCandidates.response.status >= 500 || authenticatedCandidates.okValue?.s !== 2) {
    throw new Error("Ineligible origin product did not produce a safe empty stockout-candidate result: HTTP " + authenticatedCandidates.response.status + " " + authenticatedCandidates.body.slice(0, 800));
  }
  const foreignOriginRoute = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-checkout",
    receivingProductId: "rpc-product-checkout",
    idempotencyKey: "10000000-0000-4000-8000-000000000026",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (foreignOriginRoute.response.status >= 500 ||
      !isRejectedServerFunctionResult(foreignOriginRoute)) {
    throw new Error("Authenticated merchant was allowed to create a route for another merchant's origin product: HTTP " + foreignOriginRoute.response.status + " " + foreignOriginRoute.body.slice(0, 800));
  }
  const foreignOriginCandidates = await postServerFunction(listStockoutReferralCandidatesId, {
    originalProductId: "rpc-product-checkout",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (foreignOriginCandidates.response.status >= 500 || foreignOriginCandidates.okValue?.s !== 2) {
    throw new Error("Authenticated merchant could not safely query an origin product owned by another merchant: HTTP " + foreignOriginCandidates.response.status + " " + foreignOriginCandidates.body.slice(0, 800));
  }
  const authenticatedStockoutLedgerAfter = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral') AS state;"]);
  if (!authenticatedStockoutLedgerBefore.includes("0|0") || !authenticatedStockoutLedgerAfter.includes("0|0")) {
    throw new Error("Rejected authenticated stockout route changed route/notification ledgers: before=" + authenticatedStockoutLedgerBefore + " after=" + authenticatedStockoutLedgerAfter);
  }
  console.log("[http-rpc-security] authenticated self-routing/ineligible origin was rejected safely; no route or notification records were created.");

  const stockoutSuccessKey = "10000000-0000-4000-8000-000000000027";
  const stockoutSuccess = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin",
    receivingProductId: "rpc-product-stockout-receiver",
    idempotencyKey: stockoutSuccessKey,
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (stockoutSuccess.response.status >= 500 || !isSuccessfulServerFunctionResult(stockoutSuccess)) {
    throw new Error("Eligible stockout route was not created through the actual Worker RPC: HTTP " + stockoutSuccess.response.status + " " + stockoutSuccess.body.slice(0, 800) + "; Worker logs: " + logStream.join("").slice(-12000));
  }
  const stockoutSuccessState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT r.route_status||'|'||r.attempt_no||'|'||r.confirmed_fulfilled_sales||'|'||(SELECT COUNT(*) FROM user_notifications n WHERE n.route_id=r.id AND n.kind='stockout_referral' AND n.user_id IN (r.original_merchant_id,r.receiving_merchant_id)) AS state FROM stockout_referral_routes r WHERE r.idempotency_key='10000000-0000-4000-8000-000000000027';"]);
  if (!stockoutSuccessState.includes("restock_notified|1|3|2")) throw new Error("Eligible route did not persist its expected route state and paired notifications: " + stockoutSuccessState);
  const stockoutReplay = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin",
    receivingProductId: "rpc-product-stockout-receiver",
    idempotencyKey: stockoutSuccessKey,
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (stockoutReplay.response.status >= 500 || !isSuccessfulServerFunctionResult(stockoutReplay)) {
    throw new Error("Completed stockout route retry did not reconcile idempotently: HTTP " + stockoutReplay.response.status + " " + stockoutReplay.body.slice(0, 800));
  }
  const stockoutReplayCount = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000027')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000027' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL) AS state;"]);
  if (!stockoutReplayCount.includes("1|2")) throw new Error("Stockout route replay duplicated route or recipient notifications: " + stockoutReplayCount);

  // Reusing a completed idempotency key with a different origin must fail closed.
  const mismatchedStockoutReplay = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-checkout",
    receivingProductId: "rpc-product-stockout-receiver",
    idempotencyKey: stockoutSuccessKey,
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (mismatchedStockoutReplay.response.status >= 500 ||
      !isRejectedServerFunctionResult(mismatchedStockoutReplay)) {
    throw new Error("Stockout idempotency key was accepted for a different origin payload: HTTP " +
      mismatchedStockoutReplay.response.status + " " + mismatchedStockoutReplay.body.slice(0, 800));
  }
  const mismatchedStockoutReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000027')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000027' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL) AS state;"]);
  if (!mismatchedStockoutReplayState.includes("1|2")) {
    throw new Error("Mismatched stockout replay changed the durable route or notification ledger: " + mismatchedStockoutReplayState);
  }
  // The receiving product is part of the idempotent request identity too.
  const mismatchedReceiverReplay = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin",
    receivingProductId: "rpc-product-checkout",
    idempotencyKey: stockoutSuccessKey,
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (mismatchedReceiverReplay.response.status >= 500 ||
      !isRejectedServerFunctionResult(mismatchedReceiverReplay)) {
    throw new Error("Stockout idempotency key was accepted for a different receiving product: HTTP " +
      mismatchedReceiverReplay.response.status + " " + mismatchedReceiverReplay.body.slice(0, 800));
  }
  const mismatchedReceiverReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000027')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000027' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL) AS state;"]);
  if (!mismatchedReceiverReplayState.includes("1|2")) {
    throw new Error("Mismatched receiving-product replay changed the durable route or notification ledger: " + mismatchedReceiverReplayState);
  }
  // Exercise the positive route-to-checkout path through the real Worker RPC.
  const persistedRouteIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ROUTE_ID='||id||'=END' FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000027';"]);
  const persistedRouteId = persistedRouteIdOutput.match(/ROUTE_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!persistedRouteId) throw new Error("Could not recover the persisted route ID for routed checkout: " + persistedRouteIdOutput);
  const foreignMerchantReplay = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin",
    receivingProductId: "rpc-product-stockout-receiver",
    idempotencyKey: "10000000-0000-4000-8000-000000000027",
  }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (foreignMerchantReplay.response.status >= 500 || !isRejectedServerFunctionResult(foreignMerchantReplay)
    || serverFunctionPayloadText(foreignMerchantReplay).includes(persistedRouteId)) {
    throw new Error("A different merchant learned the existing route identity or received a successful replay: HTTP " + foreignMerchantReplay.response.status + " " + foreignMerchantReplay.body.slice(0, 900));
  }
  const foreignMerchantReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000027')||'|'||(SELECT COUNT(*) FROM user_notifications WHERE route_id='" + persistedRouteId + "' AND kind='stockout_referral' AND user_id IS NOT NULL);"]);
  if (!foreignMerchantReplayState.includes("1|2")) throw new Error("Foreign-merchant idempotency replay changed the existing route or notification evidence: " + foreignMerchantReplayState);
  const fourHopStartKey = "10000000-0000-4000-8000-000000000051";
  const fourHopStart = await postServerFunction(findRpcId("startStockoutRouteJourney"), {
    routeId: persistedRouteId,
    terminalRouteId: persistedRouteId,
    idempotencyKey: fourHopStartKey,
  });
  if (fourHopStart.response.status >= 500 || !isSuccessfulServerFunctionResult(fourHopStart)) {
    throw new Error("Could not start the isolated four-hop journey from the available A-to-B edge: HTTP " + fourHopStart.response.status + " " + fourHopStart.body.slice(0, 900));
  }
  const fourHopJourneyOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'JOURNEY_ID='||id||'=END' FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + fourHopStartKey + "';"]);
  const fourHopJourneyId = fourHopJourneyOutput.match(/JOURNEY_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!fourHopJourneyId) throw new Error("Could not recover the isolated four-hop journey ID: " + fourHopJourneyOutput);
  const fourHopInitialState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||MIN(hop_index)||'|'||MAX(hop_index) FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "';"]);
  if (!fourHopInitialState.includes("1|1|1")) throw new Error("Four-hop journey did not begin with exactly one persisted starting hop: " + fourHopInitialState);
  // Keep a separate one-hop A -> B journey open while B is still active.
  // After B later becomes a hidden stockout terminal, its own merchant must
  // still be able to append the B -> C edge to this already-resolved journey.
  const hiddenAppendJourneyKey = "10000000-0000-4000-8000-000000000071";
  const hiddenAppendJourneyStart = await postServerFunction(findRpcId("startStockoutRouteJourney"), {
    routeId: persistedRouteId,
    terminalRouteId: persistedRouteId,
    idempotencyKey: hiddenAppendJourneyKey,
  });
  if (hiddenAppendJourneyStart.response.status >= 500
    || !isSuccessfulServerFunctionResult(hiddenAppendJourneyStart)) {
    throw new Error("Could not prepare the one-hop A -> B journey for later hidden-intermediate append coverage: "
      + hiddenAppendJourneyStart.body.slice(0, 900));
  }
  const hiddenAppendJourneyOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'JOURNEY_ID='||id||'=END' FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + hiddenAppendJourneyKey + "';"]);
  const hiddenAppendJourneyId = hiddenAppendJourneyOutput.match(/JOURNEY_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!hiddenAppendJourneyId) throw new Error("Could not recover the prepared hidden-append journey ID: " + hiddenAppendJourneyOutput);
  const hiddenAppendPredecessorOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'HOP_ID='||id||'=END' FROM stockout_route_chain_hops WHERE journey_id='" + hiddenAppendJourneyId + "' AND hop_index=1;"]);
  const hiddenAppendPredecessorId = hiddenAppendPredecessorOutput.match(/HOP_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!hiddenAppendPredecessorId) throw new Error("Could not recover the A -> B predecessor for the hidden-intermediate append scenario.");

  const routedCheckoutJourneyKey = "10000000-0000-4000-8000-000000000077";
  const routedCheckoutJourneyStart = await postServerFunction(findRpcId("startStockoutRouteJourney"), {
    routeId: persistedRouteId,
    terminalRouteId: persistedRouteId,
    idempotencyKey: routedCheckoutJourneyKey,
  });
  if (routedCheckoutJourneyStart.response.status >= 500
    || !isSuccessfulServerFunctionResult(routedCheckoutJourneyStart)) {
    throw new Error("Could not start the isolated routed-checkout journey: "
      + routedCheckoutJourneyStart.body.slice(0, 900));
  }
  const routedCheckoutJourneyOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'JOURNEY_ID='||id||'=END' FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + routedCheckoutJourneyKey + "';"]);
  const routedCheckoutJourneyId = routedCheckoutJourneyOutput.match(/JOURNEY_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!routedCheckoutJourneyId) throw new Error("Could not recover the routed-checkout journey ID: " + routedCheckoutJourneyOutput);

  const routedCheckoutPayload = {
    productId: "rpc-product-stockout-receiver",
    stockoutRouteId: persistedRouteId,
    journeyId: routedCheckoutJourneyId,
    customerName: "Routed Checkout Customer",
    phone: "01000000027",
    address: "Local routed checkout test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: "10000000-0000-4000-8000-000000000028",
  };
  // Approved guest checkout policy applies to routed orders too. Use a dedicated
  // journey so the later authenticated-customer checkout can independently prove
  // that the same route edge remains reusable after this guest order is cancelled.
  const guestRoutedCheckoutKey = "10000000-0000-4000-8000-000000000078";
  const guestRoutedJourneyKey = "10000000-0000-4000-8000-000000000083";
  const guestRoutedJourneyStart = await postServerFunction(findRpcId("startStockoutRouteJourney"), {
    routeId: persistedRouteId,
    terminalRouteId: persistedRouteId,
    idempotencyKey: guestRoutedJourneyKey,
  });
  if (guestRoutedJourneyStart.response.status >= 500
    || !isSuccessfulServerFunctionResult(guestRoutedJourneyStart)) {
    throw new Error("Could not start the isolated guest-checkout journey: "
      + guestRoutedJourneyStart.body.slice(0, 900));
  }
  const guestRoutedJourneyOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'JOURNEY_ID='||id||'=END' FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + guestRoutedJourneyKey + "';"]);
  const guestRoutedJourneyId = guestRoutedJourneyOutput.match(/JOURNEY_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!guestRoutedJourneyId) throw new Error("Could not recover the guest-checkout journey ID: " + guestRoutedJourneyOutput);
  const guestRouteStateQuery = "SELECT (SELECT stock FROM products WHERE id='rpc-product-stockout-receiver')||'|'||(SELECT COUNT(*) FROM orders WHERE idempotency_key='" + guestRoutedCheckoutKey + "')||'|'||(SELECT COUNT(*) FROM stockout_route_order_intents WHERE idempotency_key='" + guestRoutedCheckoutKey + "')||'|'||(SELECT status FROM stockout_route_chain_sessions WHERE id='" + guestRoutedJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + guestRoutedJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE journey_id='" + guestRoutedJourneyId + "' AND to_status='order_pending');";
  const guestRouteStateBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", guestRouteStateQuery]);
  const guestRoutedCheckout = await postOrder({
    ...routedCheckoutPayload,
    journeyId: guestRoutedJourneyId,
    customerName: "Guest Routed Checkout",
    idempotencyKey: guestRoutedCheckoutKey,
  }, { cookie: null });
  if (guestRoutedCheckout.response.status >= 500
    || !isSuccessfulServerFunctionResult(guestRoutedCheckout)) {
    throw new Error("Approved guest checkout was rejected for a valid stockout route: HTTP "
      + guestRoutedCheckout.response.status + " " + guestRoutedCheckout.body.slice(0, 900));
  }
  const guestRoutedCheckoutState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", guestRouteStateQuery]);
  if (!guestRouteStateBefore.includes("5|0|0|resolved|1|0")
    || !guestRoutedCheckoutState.includes("4|1|1|order_pending|1|1")) {
    throw new Error("Guest routed checkout did not create exactly one pending order/route intent and reserve one unit: before="
      + guestRouteStateBefore + " after=" + guestRoutedCheckoutState);
  }
  const guestRoutedOrderOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='" + guestRoutedCheckoutKey + "' AND customer_user_id IS NULL AND status='pending';"]);
  const guestRoutedOrderId = guestRoutedOrderOutput.match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!guestRoutedOrderId) throw new Error("Guest route order was not persisted as an unclaimed pending order: " + guestRoutedOrderOutput);
  const guestRoutedFulfillment = await postServerFunction(id, {
    orderId: guestRoutedOrderId,
    status: "accepted",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (guestRoutedFulfillment.response.status >= 500
    || !isSuccessfulServerFunctionResult(guestRoutedFulfillment)) {
    throw new Error("Receiving merchant could not accept a valid guest routed order: "
      + guestRoutedFulfillment.body.slice(0, 900));
  }
  const unclaimedGuestFulfillment = await postServerFunction(id, {
    orderId: guestRoutedOrderId,
    status: "fulfilled",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (unclaimedGuestFulfillment.response.status >= 500
    || !isRejectedServerFunctionResult(unclaimedGuestFulfillment)) {
    throw new Error("Unclaimed guest routed order bypassed the verified-contact fulfillment gate: "
      + unclaimedGuestFulfillment.body.slice(0, 900));
  }
  const guestFulfillmentState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT o.status||'|'||(o.customer_user_id IS NULL)||'|'||p.stock||'|'||s.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id) FROM orders o JOIN products p ON p.id=o.product_id JOIN stockout_route_order_intents i ON i.order_id=o.id JOIN stockout_route_chain_sessions s ON s.id=i.journey_id WHERE o.id='" + guestRoutedOrderId + "';"]);
  if (!guestFulfillmentState.includes("accepted|1|4|order_pending|0")) {
    throw new Error("Denied unclaimed guest fulfillment changed order, inventory, journey, or commission state: "
      + guestFulfillmentState);
  }
  const guestRoutedCancellation = await postServerFunction(id, {
    orderId: guestRoutedOrderId,
    status: "cancelled",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (guestRoutedCancellation.response.status >= 500
    || !isSuccessfulServerFunctionResult(guestRoutedCancellation)) {
    throw new Error("Merchant could not cancel the unclaimed guest route order after its fulfillment was safely blocked: "
      + guestRoutedCancellation.body.slice(0, 900));
  }
  const guestRoutedCancellationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT o.status||'|'||(o.customer_user_id IS NULL)||'|'||p.stock||'|'||s.status||'|'||(SELECT COUNT(*) FROM order_events e WHERE e.order_id=o.id AND e.event_type='cancelled')||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id) FROM orders o JOIN products p ON p.id=o.product_id JOIN stockout_route_order_intents i ON i.order_id=o.id JOIN stockout_route_chain_sessions s ON s.id=i.journey_id WHERE o.id='" + guestRoutedOrderId + "';"]);
  if (!guestRoutedCancellationState.includes("cancelled|1|5|cancelled|1|0")) {
    throw new Error("Guest route cancellation did not restore the exact reservation and terminalize its journey once: "
      + guestRoutedCancellationState);
  }
  console.log("[http-rpc-security] guest routed checkout remains available; unclaimed guest fulfillment is blocked until verified contact ownership, and merchant cancellation restores the reservation.");

  const merchantRoutedCheckoutKey = "10000000-0000-4000-8000-000000000079";
  const merchantRouteStateQuery = "SELECT (SELECT stock FROM products WHERE id='rpc-product-stockout-receiver')||'|'||(SELECT COUNT(*) FROM orders WHERE idempotency_key='" + merchantRoutedCheckoutKey + "')||'|'||(SELECT COUNT(*) FROM stockout_route_order_intents WHERE idempotency_key='" + merchantRoutedCheckoutKey + "')||'|'||(SELECT status FROM stockout_route_chain_sessions WHERE id='" + routedCheckoutJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + routedCheckoutJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE journey_id='" + routedCheckoutJourneyId + "');";
  const merchantRouteStateBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", merchantRouteStateQuery]);
  const merchantRoutedCheckout = await postOrder({
    ...routedCheckoutPayload,
    // Attempt to spoof the authenticated customer principal through request data.
    // The server must derive customerUserId solely from the current session role.
    customerUserId: "rpc-customer-a",
    customerName: "Merchant Routed Checkout Must Be Rejected",
    idempotencyKey: merchantRoutedCheckoutKey,
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (merchantRoutedCheckout.response.status >= 500
    || !isRejectedServerFunctionResult(merchantRoutedCheckout)) {
    throw new Error("Merchant-role checkout with a spoofed customer principal was not rejected before stockout-route order creation: HTTP "
      + merchantRoutedCheckout.response.status + " " + merchantRoutedCheckout.body.slice(0, 900));
  }
  const merchantRoutedCheckoutState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", merchantRouteStateQuery]);
  const merchantRouteStateBeforeValue = merchantRouteStateBefore.match(/\b\d+\|0\|0\|resolved\|\d+\|\d+\b/)?.[0];
  if (!merchantRouteStateBeforeValue || !merchantRoutedCheckoutState.includes(merchantRouteStateBeforeValue)) {
    throw new Error("Rejected merchant-role routed checkout changed inventory, created an order/route intent, or consumed the journey: before="
      + merchantRouteStateBefore + " after=" + merchantRoutedCheckoutState);
  }

  const routedCheckout = await postOrder(routedCheckoutPayload);
  if (routedCheckout.response.status >= 500 || !isSuccessfulServerFunctionResult(routedCheckout)) {
    throw new Error("Valid stockout route was rejected by checkout: HTTP " + routedCheckout.response.status + " " + routedCheckout.body.slice(0, 800));
  }
  const routedCheckoutEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_order_intents i JOIN orders o ON o.id=i.order_id WHERE i.route_id='" + persistedRouteId + "' AND i.idempotency_key='10000000-0000-4000-8000-000000000028' AND i.original_product_id='rpc-product-stockout-origin' AND i.receiving_product_id='rpc-product-stockout-receiver' AND o.product_id='rpc-product-stockout-receiver' AND o.status='pending' AND EXISTS(SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.event_type='created'))||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver');"]);
  if (!routedCheckoutEvidence.includes("1|4")) throw new Error("Routed checkout did not persist one matching route intent, order creation event, and exactly one stock reservation: " + routedCheckoutEvidence);
  const routedJourneyCheckoutEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||COALESCE(SUM(CASE WHEN s.status='order_pending' AND s.path_snapshot_sha256=i.path_snapshot_sha256 THEN 1 ELSE 0 END),0)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h WHERE h.journey_id=s.id)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events je WHERE je.journey_id=s.id AND je.to_status='order_pending') FROM stockout_route_chain_sessions s JOIN stockout_route_order_intents i ON i.journey_id=s.id WHERE i.idempotency_key='10000000-0000-4000-8000-000000000028';"]);
  if (!routedJourneyCheckoutEvidence.includes("1|1|1|1")) throw new Error("Route-aware checkout did not atomically bind one pending journey, immutable one-hop snapshot and state event: " + routedJourneyCheckoutEvidence);
  const routedCheckoutRetry = await postOrder(routedCheckoutPayload);
  if (routedCheckoutRetry.response.status >= 500 || !isSuccessfulServerFunctionResult(routedCheckoutRetry)) {
    throw new Error("Same-payload routed checkout retry did not reconcile idempotently: HTTP " + routedCheckoutRetry.response.status + " " + routedCheckoutRetry.body.slice(0, 800));
  }
  const routedCheckoutRetryEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000028')||'|'||(SELECT COUNT(*) FROM stockout_route_order_intents WHERE idempotency_key='10000000-0000-4000-8000-000000000028')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver');"]);
  if (!routedCheckoutRetryEvidence.includes("1|1|4")) throw new Error("Routed checkout retry duplicated its order/route intent or reserved stock twice: " + routedCheckoutRetryEvidence);
  const secondRoutedJourneyKey = "10000000-0000-4000-8000-000000000081";
  const secondRoutedJourneyStart = await postServerFunction(findRpcId("startStockoutRouteJourney"), {
    routeId: persistedRouteId,
    terminalRouteId: persistedRouteId,
    idempotencyKey: secondRoutedJourneyKey,
  });
  if (secondRoutedJourneyStart.response.status >= 500
    || !isSuccessfulServerFunctionResult(secondRoutedJourneyStart)) {
    throw new Error("Could not start the independent second-customer journey: "
      + secondRoutedJourneyStart.body.slice(0, 900));
  }
  const secondRoutedJourneyOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'JOURNEY_ID='||id||'=END' FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + secondRoutedJourneyKey + "';"]);
  const secondRoutedJourneyId = secondRoutedJourneyOutput.match(/JOURNEY_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!secondRoutedJourneyId) throw new Error("Could not recover the independent second-customer journey ID: " + secondRoutedJourneyOutput);

  const secondRoutedCheckout = await postOrder({
    ...routedCheckoutPayload,
    journeyId: secondRoutedJourneyId,
    customerName: "Second Customer Reusing Same Route",
    phone: "01000000029",
    idempotencyKey: "10000000-0000-4000-8000-000000000029",
  }, { cookie: "swenetr_session=rpc-session-settlement-customer" });
  if (secondRoutedCheckout.response.status >= 500 || !isSuccessfulServerFunctionResult(secondRoutedCheckout)) {
    throw new Error("A second customer could not reuse the same eligible route edge: HTTP " + secondRoutedCheckout.response.status + " " + secondRoutedCheckout.body.slice(0, 800));
  }
  const secondRoutedOrderIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000029';"]);
  const secondRoutedOrderId = secondRoutedOrderIdOutput.match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!secondRoutedOrderId) throw new Error("Could not recover the second routed order ID: " + secondRoutedOrderIdOutput);
  const secondRoutedCancelled = await postServerFunction(id, { orderId: secondRoutedOrderId, status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (secondRoutedCancelled.response.status >= 500 || !isSuccessfulServerFunctionResult(secondRoutedCancelled)) {
    throw new Error("Second journey cancellation failed: HTTP " + secondRoutedCancelled.response.status + " " + secondRoutedCancelled.body.slice(0, 800));
  }
  const sharedRouteJourneyIsolation = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT status FROM stockout_route_chain_sessions WHERE id='" + routedCheckoutJourneyId + "' AND starting_route_id='" + persistedRouteId + "')||'|'||(SELECT status FROM stockout_route_chain_sessions WHERE id='" + secondRoutedJourneyId + "' AND starting_route_id='" + persistedRouteId + "')||'|'||(SELECT route_status FROM stockout_referral_routes WHERE id='" + persistedRouteId + "')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE order_id='" + secondRoutedOrderId + "' AND to_status='cancelled');"]);
  if (!sharedRouteJourneyIsolation.includes("order_pending|cancelled|restock_notified|4|1")) throw new Error("Cancelling one customer's journey changed the other customer's session, reusable route edge, stock restoration or journey audit: " + sharedRouteJourneyIsolation);

  // A journey-event failure must roll back the order cancellation, stock
  // restoration and journey transition together; after removing the injected
  // failure, the same order must still be cancellable exactly once.
  const failureJourneyKey = "10000000-0000-4000-8000-000000000052";
  const failureJourneyStartKey = "10000000-0000-4000-8000-000000000082";
  const failureJourneyStart = await postServerFunction(findRpcId("startStockoutRouteJourney"), {
    routeId: persistedRouteId,
    terminalRouteId: persistedRouteId,
    idempotencyKey: failureJourneyStartKey,
  });
  if (failureJourneyStart.response.status >= 500
    || !isSuccessfulServerFunctionResult(failureJourneyStart)) {
    throw new Error("Could not start the isolated journey-cancellation fixture: "
      + failureJourneyStart.body.slice(0, 900));
  }
  const failureJourneyStartOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'JOURNEY_ID='||id||'=END' FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + failureJourneyStartKey + "';"]);
  const failureJourneyId = failureJourneyStartOutput.match(/JOURNEY_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!failureJourneyId) throw new Error("Could not recover the isolated journey-cancellation ID: " + failureJourneyStartOutput);
  const failureJourneyCheckout = await postOrder({
    ...routedCheckoutPayload,
    journeyId: failureJourneyId,
    customerName: "Journey Cancellation Failure Customer",
    phone: "01000000052",
    idempotencyKey: failureJourneyKey,
  });
  if (failureJourneyCheckout.response.status >= 500 || !isSuccessfulServerFunctionResult(failureJourneyCheckout)) {
    throw new Error("Could not create isolated routed order for journey-cancellation rollback: HTTP " + failureJourneyCheckout.response.status + " " + failureJourneyCheckout.body.slice(0, 900));
  }
  const failureJourneyOrderOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='" + failureJourneyKey + "';"]);
  const failureJourneyOrderId = failureJourneyOrderOutput.match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!failureJourneyOrderId) throw new Error("Could not recover isolated journey-cancellation order ID: " + failureJourneyOrderOutput);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "CREATE TRIGGER rpc_fail_journey_cancellation_event BEFORE INSERT ON stockout_route_chain_events WHEN NEW.to_status='cancelled' AND NEW.order_id='" + failureJourneyOrderId + "' BEGIN SELECT RAISE(ABORT,'injected journey cancellation event failure'); END;"]);
  const failedJourneyCancellation = await postServerFunction(id, { orderId: failureJourneyOrderId, status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (failedJourneyCancellation.response.status >= 500 || !isRejectedServerFunctionResult(failedJourneyCancellation)) {
    throw new Error("Injected journey-cancellation event failure did not fail closed: HTTP " + failedJourneyCancellation.response.status + " " + failedJourneyCancellation.body.slice(0, 900));
  }
  const failedJourneyCancellationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT o.status||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver')||'|'||(SELECT COUNT(*) FROM order_events e WHERE e.order_id=o.id AND e.event_type='cancelled')||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||s.status||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events je WHERE je.order_id=o.id AND je.to_status='cancelled') FROM orders o JOIN stockout_route_order_intents i ON i.order_id=o.id JOIN stockout_route_chain_sessions s ON s.id=i.journey_id WHERE o.id='" + failureJourneyOrderId + "';"]);
  if (!failedJourneyCancellationState.includes("pending|3|0|0|order_pending|0")) {
    throw new Error("Journey-cancellation batch failure left a partial order, stock, allocation or journey event: " + failedJourneyCancellationState);
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "DROP TRIGGER rpc_fail_journey_cancellation_event;"]);
  const retriedJourneyCancellation = await postServerFunction(id, { orderId: failureJourneyOrderId, status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (retriedJourneyCancellation.response.status >= 500 || !isSuccessfulServerFunctionResult(retriedJourneyCancellation)) {
    throw new Error("Journey cancellation did not succeed after the injected audit failure was removed: HTTP " + retriedJourneyCancellation.response.status + " " + retriedJourneyCancellation.body.slice(0, 900));
  }
  const retriedJourneyCancellationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT o.status||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver')||'|'||(SELECT COUNT(*) FROM order_events e WHERE e.order_id=o.id AND e.event_type='cancelled')||'|'||s.status||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events je WHERE je.order_id=o.id AND je.to_status='cancelled') FROM orders o JOIN stockout_route_order_intents i ON i.order_id=o.id JOIN stockout_route_chain_sessions s ON s.id=i.journey_id WHERE o.id='" + failureJourneyOrderId + "';"]);
  if (!retriedJourneyCancellationState.includes("cancelled|4|1|cancelled|1")) {
    throw new Error("Successful retry after injected failure did not persist one complete cancellation and stock restoration: " + retriedJourneyCancellationState);
  }
  const duplicateJourneyCancellation = await postServerFunction(id, { orderId: failureJourneyOrderId, status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (duplicateJourneyCancellation.response.status >= 500 || !isSuccessfulServerFunctionResult(duplicateJourneyCancellation)) {
    throw new Error("Duplicate journey cancellation replay was not acknowledged idempotently: HTTP " + duplicateJourneyCancellation.response.status + " " + duplicateJourneyCancellation.body.slice(0, 900));
  }
  const duplicateJourneyCancellationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT o.status||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver')||'|'||(SELECT COUNT(*) FROM order_events e WHERE e.order_id=o.id AND e.event_type='cancelled')||'|'||s.status||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events je WHERE je.order_id=o.id AND je.to_status='cancelled') FROM orders o JOIN stockout_route_order_intents i ON i.order_id=o.id JOIN stockout_route_chain_sessions s ON s.id=i.journey_id WHERE o.id='" + failureJourneyOrderId + "';"]);
  if (!duplicateJourneyCancellationState.includes("cancelled|4|1|cancelled|1")) {
    throw new Error("Duplicate journey cancellation changed stock or duplicated its order/journey audit: " + duplicateJourneyCancellationState);
  }
  console.log("[http-rpc-security] injected journey cancellation event failure rolled back the complete batch; retry committed once and duplicate retry reconciled idempotently.");
  const routedOrderIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000028';"]);
  const routedOrderId = routedOrderIdOutput.match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!routedOrderId) throw new Error("Could not recover the persisted routed order ID: " + routedOrderIdOutput);
  const routedOrderAccepted = await postServerFunction(id, { orderId: routedOrderId, status: "accepted" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (routedOrderAccepted.response.status >= 500 || !isSuccessfulServerFunctionResult(routedOrderAccepted)) {
    throw new Error("Receiving merchant could not accept the routed order: HTTP " + routedOrderAccepted.response.status + " " + routedOrderAccepted.body.slice(0, 800));
  }
  const routedOrderFulfilled = await postServerFunction(id, { orderId: routedOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (routedOrderFulfilled.response.status >= 500 || !isSuccessfulServerFunctionResult(routedOrderFulfilled)) {
    throw new Error("Receiving merchant could not fulfill the routed order with its immutable pending-vault snapshot: HTTP " + routedOrderFulfilled.response.status + " " + routedOrderFulfilled.body.slice(0, 800));
  }
  const routedFulfillmentEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM orders WHERE id='" + routedOrderId + "' AND status='fulfilled')||'|'||(SELECT COUNT(*) FROM commission_pending_vault v WHERE v.order_id='" + routedOrderId + "' AND v.state='policy_review' AND v.gross_minor=1000 AND v.commission_total_minor=25 AND v.currency='EGP')||'|'||(SELECT COUNT(*) FROM stockout_route_vault_fulfilled_evidence e JOIN stockout_route_order_intents i ON i.id=e.route_intent_id WHERE e.order_id='" + routedOrderId + "' AND e.route_id='" + persistedRouteId + "' AND e.receiving_product_id='rpc-product-stockout-receiver' AND e.receiving_merchant_id='rpc-merchant-b' AND e.canonical_product_id='rpc-canonical-stockout' AND i.order_id=e.order_id)||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='" + routedOrderId + "')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver');"]);
  if (!routedFulfillmentEvidence.includes("1|1|1|0|4")) throw new Error("Fulfilled routed order lacks its immutable policy-review vault and exact fulfilled-route evidence, or posted an allocation while the commission gate is held: " + routedFulfillmentEvidence);

  // Once fulfillment has created its immutable pending-vault anchor and route
  // evidence, cancellation must be rejected without changing terminal or financial
  // state. The closed commission gate intentionally prevents final allocation.
  const fulfilledRouteCancellation = await postServerFunction(id, { orderId: routedOrderId, status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (fulfilledRouteCancellation.response.status >= 500 || !isRejectedServerFunctionResult(fulfilledRouteCancellation)) {
    throw new Error("Fulfilled routed order cancellation was not safely rejected: HTTP " + fulfilledRouteCancellation.response.status + " " + fulfilledRouteCancellation.body.slice(0, 900));
  }
  const fulfilledRouteCancellationState = runD1ScalarValue(
    "SELECT (SELECT status FROM orders WHERE id='" + routedOrderId + "')||'|'||(SELECT COUNT(*) FROM commission_pending_vault v WHERE v.order_id='" + routedOrderId + "' AND v.state='policy_review')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_sessions s WHERE s.order_id='" + routedOrderId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_sessions s JOIN stockout_route_order_intents i ON i.journey_id=s.id WHERE i.order_id='" + routedOrderId + "' AND s.status='fulfilled')||'|'||(SELECT COUNT(*) FROM order_events e WHERE e.order_id='" + routedOrderId + "' AND e.event_type='cancelled')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events je WHERE je.order_id='" + routedOrderId + "' AND je.to_status='cancelled')||'|'||(SELECT COUNT(*) FROM stockout_route_order_intents i WHERE i.order_id='" + routedOrderId + "') AS state;",
  );
  if (fulfilledRouteCancellationState !== "fulfilled|1|4|1|1|0|0|1") {
    throw new Error("Rejected post-fulfillment cancellation mutated the order, pending vault, inventory or route journey: " + fulfilledRouteCancellationState);
  }
  console.log("[http-rpc-security] post-fulfillment routed cancellation was rejected without changing commission, stock or journey evidence.");
  const horizontalEntitlementEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT merchant_id||'|'||prior_fulfilled_sales||'|'||entitlement_count_before||'|'||entitlement_sequence||'|'||eligible||'|'||reason||'|'||(stockout_episode_id IS NOT NULL) FROM commission_pending_horizontal_referral_eligibility_decisions WHERE order_id='" + routedOrderId + "' ORDER BY merchant_id;"]);
  if (!horizontalEntitlementEvidence.includes("rpc-merchant-a|3|0|1|1|eligible_within_post_stockout_allowance|1")
    || horizontalEntitlementEvidence.includes("rpc-merchant-b|")) {
    throw new Error("Fulfilled stockout route did not reserve exactly one eligible prior-merchant entitlement while excluding the executing merchant: " + horizontalEntitlementEvidence);
  }
  const fulfilledJourneyEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||COALESCE(SUM(CASE WHEN s.status='fulfilled' AND s.path_snapshot_sha256=i.path_snapshot_sha256 THEN 1 ELSE 0 END),0)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events je WHERE je.journey_id=s.id AND je.to_status='fulfilled') FROM stockout_route_chain_sessions s JOIN stockout_route_order_intents i ON i.journey_id=s.id WHERE i.order_id='" + routedOrderId + "';"]);
  if (!fulfilledJourneyEvidence.includes("1|1|1")) throw new Error("Fulfillment did not terminalize the exact journey with immutable evidence and one audit event: " + fulfilledJourneyEvidence);
  const routedCommissionBreakdown = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT gross_minor||'|'||commission_total_minor||'|'||json_extract(payload_json,'$.destinationPolicy.plan.projectShareMinor')||'|'||json_extract(payload_json,'$.destinationPolicy.plan.associationPoolMinor')||'|'||json_extract(payload_json,'$.destinationPolicy.plan.verticalPoolMinor')||'|'||json_extract(payload_json,'$.destinationPolicy.plan.horizontalPoolMinor') FROM commission_pending_vault WHERE order_id='" + routedOrderId + "' AND currency='EGP' AND state='policy_review';"]);
  if (!routedCommissionBreakdown.includes("1000|25|13|2|5|5")) {
    throw new Error("Routed order's immutable pending-vault plan does not match the 2.5% gross-sale policy and 50/10/20/20 split for a 1000-minor-unit fixture: " + routedCommissionBreakdown);
  }
  let routedFulfillmentReplay;
  try {
    routedFulfillmentReplay = await postServerFunction(id, { orderId: routedOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  } catch (error) {
    const transportError = error instanceof Error ? error.name + ": " + error.message : String(error);
    const workerState = worker ? "exitCode=" + worker.exitCode + "; signalCode=" + worker.signalCode : "worker unavailable";
    throw new Error("Repeated fulfillment RPC transport failed after the terminal state: " + transportError
      + "; Worker process: " + workerState + "; Worker logs: " + logStream.join("").slice(-16000), { cause: error });
  }
  const routedFulfillmentReplayPayload = serverFunctionPayloadText(routedFulfillmentReplay);
  const routedFulfillmentReplayAcknowledged = isRejectedServerFunctionResult(routedFulfillmentReplay)
    || (isSuccessfulServerFunctionResult(routedFulfillmentReplay)
      && routedFulfillmentReplayPayload.includes("الطلب مكتمل بالفعل؛ تم التحقق من مخزن العمولة المعلقة دون إنشاء قيود توزيع أو تكرار أي سجل."));
  if (routedFulfillmentReplay.response.status >= 500 || !routedFulfillmentReplayAcknowledged) {
    throw new Error("Repeated fulfillment did not return a safe terminal replay acknowledgement: HTTP "
      + routedFulfillmentReplay.response.status + " " + routedFulfillmentReplay.body.slice(0, 800));
  }
  const routedFulfillmentReplayEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM commission_pending_vault WHERE order_id='" + routedOrderId + "' AND state='policy_review')||'|'||(SELECT COUNT(*) FROM stockout_route_vault_fulfilled_evidence WHERE order_id='" + routedOrderId + "')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='" + routedOrderId + "')||'|'||(SELECT COUNT(*) FROM commission_pending_horizontal_referral_eligibility_decisions WHERE order_id='" + routedOrderId + "');"]);
  if (!routedFulfillmentReplayEvidence.includes("1|1|0|1")) throw new Error("Repeated fulfillment duplicated the pending vault, route evidence, or horizontal eligibility decision, or posted a commission allocation while the gate is held: " + routedFulfillmentReplayEvidence);
  console.log("[http-rpc-security] routed stockout checkout, idempotent inventory reservation, merchant fulfillment, pending-vault snapshot, and fulfilled-route evidence are covered through Worker RPC.");

  // Resolve a complete A -> B -> C route path and bind the final product C order to the full immutable path.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE products SET stock=0 WHERE id='rpc-product-stockout-receiver';"]);
  const downstreamRoute = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-receiver",
    receivingProductId: "rpc-product-stockout-receiver-c",
    idempotencyKey: "10000000-0000-4000-8000-000000000033",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (downstreamRoute.response.status >= 500 || !isSuccessfulServerFunctionResult(downstreamRoute)) {
    throw new Error("Intermediate merchant B could not create its authenticated downstream B-to-C route: HTTP " + downstreamRoute.response.status + " " + downstreamRoute.body.slice(0, 800));
  }
  const downstreamRouteIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ROUTE_ID='||id||'=END' FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000033';"]);
  const downstreamRouteId = downstreamRouteIdOutput.match(/ROUTE_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!downstreamRouteId) throw new Error("Could not recover downstream B-to-C route ID: " + downstreamRouteIdOutput);

  // Run the competing append while merchant B's intermediate listing is still
  // in its eligible stockout episode, before the later third-attempt retirement.
  const appendOnlyJourneyStartKey = "10000000-0000-4000-8000-000000000038";
  const startJourneyId = findRpcId("startStockoutRouteJourney");
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE products SET stock=1 WHERE id='rpc-product-stockout-receiver';"]);
  const appendOnlyJourneyStart = await postServerFunction(startJourneyId, {
    routeId: persistedRouteId,
    terminalRouteId: persistedRouteId,
    idempotencyKey: appendOnlyJourneyStartKey,
  });
  if (appendOnlyJourneyStart.response.status >= 500 || !isSuccessfulServerFunctionResult(appendOnlyJourneyStart)) {
    throw new Error("Could not create a one-edge session for concurrent downstream append testing: HTTP " + appendOnlyJourneyStart.response.status + " " + appendOnlyJourneyStart.body.slice(0, 900));
  }
  const appendOnlyJourneyIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'JOURNEY_ID='||id||'=END' FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + appendOnlyJourneyStartKey + "';"]);
  const appendOnlyJourneyId = appendOnlyJourneyIdOutput.match(/JOURNEY_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!appendOnlyJourneyId) throw new Error("Could not recover append-race journey ID: " + appendOnlyJourneyIdOutput);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE products SET stock=0 WHERE id='rpc-product-stockout-receiver';"]);
  const appendJourneyHopId = findRpcId("appendStockoutRouteJourneyHop");
  const appendOnlyPredecessorHopId = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'HOP_ID='||id||'=END' FROM stockout_route_chain_hops WHERE journey_id='" + appendOnlyJourneyId + "' AND hop_index=1;"]).match(/HOP_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!appendOnlyPredecessorHopId) throw new Error("Could not recover the predecessor hop for customer-role authorization testing.");
  const customerAppendAttempt = await postServerFunction(appendJourneyHopId, {
    journeyId: appendOnlyJourneyId,
    predecessorHopId: appendOnlyPredecessorHopId,
    routeId: downstreamRouteId,
    idempotencyKey: "10000000-0000-4000-8000-000000000041",
  }, { cookie: "swenetr_session=rpc-session-customer-a" });
  if (customerAppendAttempt.response.status >= 500 || !isRejectedServerFunctionResult(customerAppendAttempt)) {
    throw new Error("Customer-role RPC was able to append a merchant-only horizontal route hop: HTTP " + customerAppendAttempt.response.status + " " + customerAppendAttempt.body.slice(0, 900));
  }
  const customerAppendState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||COALESCE(SUM(CASE WHEN hop_index=2 THEN 1 ELSE 0 END),0) FROM stockout_route_chain_hops WHERE journey_id='" + appendOnlyJourneyId + "';"]);
  if (!customerAppendState.includes("1|0")) {
    throw new Error("Rejected customer-role append changed the merchant route journey: " + customerAppendState);
  }
  console.log("[http-rpc-security] customer-role append denied before mutation; horizontal journey hops remain merchant-only.");
  const concurrentAppends = await Promise.all([
    postServerFunction(appendJourneyHopId, {
      journeyId: appendOnlyJourneyId,
      predecessorHopId: (runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
        "SELECT 'HOP_ID='||id||'=END' FROM stockout_route_chain_hops WHERE journey_id='" + appendOnlyJourneyId + "' AND hop_index=1;"]).match(/HOP_ID=([0-9a-f-]{36})=END/) || [])[1],
      routeId: downstreamRouteId,
      idempotencyKey: "10000000-0000-4000-8000-000000000039",
    }, { cookie: "swenetr_session=rpc-session-merchant-b" }),
    postServerFunction(appendJourneyHopId, {
      journeyId: appendOnlyJourneyId,
      predecessorHopId: (runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
        "SELECT 'HOP_ID='||id||'=END' FROM stockout_route_chain_hops WHERE journey_id='" + appendOnlyJourneyId + "' AND hop_index=1;"]).match(/HOP_ID=([0-9a-f-]{36})=END/) || [])[1],
      routeId: downstreamRouteId,
      idempotencyKey: "10000000-0000-4000-8000-000000000040",
    }, { cookie: "swenetr_session=rpc-session-merchant-b" }),
  ]);
  const appendSuccesses = concurrentAppends.filter(result => result.okValue?.t === 2 && isSuccessfulServerFunctionResult(result)).length;
  const appendFailures = concurrentAppends.filter(result => isRejectedServerFunctionResult(result)).length;
  const appendRaceState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||COALESCE(SUM(CASE WHEN hop_index=2 THEN 1 ELSE 0 END),0) FROM stockout_route_chain_hops WHERE journey_id='" + appendOnlyJourneyId + "';"]);
  if (appendSuccesses !== 1 || appendFailures !== 1 || !appendRaceState.includes("2|1")) {
    throw new Error("Concurrent append attempts did not produce exactly one successor without a fork: successes=" + appendSuccesses + " failures=" + appendFailures + " state=" + appendRaceState + " responses=" + concurrentAppends.map((result,index) => "attempt" + (index + 1) + ":HTTP " + result.response.status + ":" + result.body.slice(0,1600)).join(" || "));
  }
  console.log("[http-rpc-security] injected journey-start and checkout-event failures rolled back partial D1 writes; concurrent downstream appends produced one successor and no fork.");
  const earlierOrderSnapshotAfterLaterRoute = runD1ScalarValue("SELECT COUNT(*) FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id WHERE i.idempotency_key='10000000-0000-4000-8000-000000000028' AND s.status='fulfilled' AND s.path_snapshot_sha256=i.path_snapshot_sha256 AND json_array_length(json_extract(s.path_snapshot_json,'$.hops'))=1 AND (SELECT COUNT(*) FROM stockout_route_chain_hops h WHERE h.journey_id=s.id)=1 AND EXISTS (SELECT 1 FROM stockout_route_chain_hops h WHERE h.journey_id=s.id AND h.hop_index=1 AND h.route_id='" + persistedRouteId + "');");
  if (earlierOrderSnapshotAfterLaterRoute !== "1") {
    throw new Error("Appending the later B-to-C reusable route changed or invalidated the earlier fulfilled A-to-B order's immutable one-hop snapshot: " + earlierOrderSnapshotAfterLaterRoute);
  }
  const fourHopFirstPredecessor = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'HOP_ID='||id||'=END' FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "' AND hop_index=1;"]).match(/HOP_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!fourHopFirstPredecessor) throw new Error("Could not recover four-hop starting predecessor.");
  const fourHopAppendB = await postServerFunction(findRpcId("appendStockoutRouteJourneyHop"), {
    journeyId: fourHopJourneyId,
    predecessorHopId: fourHopFirstPredecessor,
    routeId: downstreamRouteId,
    idempotencyKey: "10000000-0000-4000-8000-000000000052",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (fourHopAppendB.response.status >= 500 || !isSuccessfulServerFunctionResult(fourHopAppendB)) {
    throw new Error("Intermediate merchant B could not append the second four-hop edge through Worker RPC: HTTP " + fourHopAppendB.response.status + " " + fourHopAppendB.body.slice(0, 900));
  }
  // These are competing payloads for one logical submission, so both must
  // carry the same idempotency key. Distinct keys represent separate, valid
  // referral attempts and may legitimately advance the episode sequence.
  const competingRouteCreations = await Promise.all([
    postServerFunction(createStockoutReferralId, {
      originalProductId: "rpc-product-stockout-receiver",
      receivingProductId: "rpc-product-stockout-receiver-h",
      idempotencyKey: "10000000-0000-4000-8000-000000000061",
    }, { cookie: "swenetr_session=rpc-session-merchant-b" }),
    postServerFunction(createStockoutReferralId, {
      originalProductId: "rpc-product-stockout-receiver",
      receivingProductId: "rpc-product-stockout-receiver-i",
      idempotencyKey: "10000000-0000-4000-8000-000000000061",
    }, { cookie: "swenetr_session=rpc-session-merchant-b" }),
  ]);
  const competingRouteSuccesses = competingRouteCreations.filter(result => result.okValue?.t === 2 && isSuccessfulServerFunctionResult(result)).length;
  const competingRouteFailures = competingRouteCreations.filter(result => isRejectedServerFunctionResult(result)).length;
  const competingRouteState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||MIN(attempt_no)||'|'||MAX(attempt_no)||'|'||COUNT(DISTINCT receiving_merchant_id)||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.original_product_id='rpc-product-stockout-receiver' AND r.attempt_no=2 AND n.kind='stockout_referral' AND n.user_id IS NOT NULL)||'|'||(SELECT COUNT(*) FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000061') FROM stockout_referral_routes WHERE original_product_id='rpc-product-stockout-receiver';"]);
  if (competingRouteSuccesses !== 1 || competingRouteFailures !== 1 || !competingRouteState.includes("2|1|2|2|2|1")) {
    throw new Error("Competing payloads for one idempotency key did not commit exactly one contiguous attempt with one paired notification set: successes=" + competingRouteSuccesses + " failures=" + competingRouteFailures + " state=" + competingRouteState);
  }
  const thirdAttemptReceiver = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'PRODUCT_ID='||p.id||'=END' FROM products p WHERE p.id IN ('rpc-product-stockout-receiver-h','rpc-product-stockout-receiver-i') AND NOT EXISTS (SELECT 1 FROM stockout_referral_routes r WHERE r.original_product_id='rpc-product-stockout-receiver' AND r.receiving_product_id=p.id) LIMIT 1;"]).match(/PRODUCT_ID=([A-Za-z0-9_-]+)=END/)?.[1];
  if (!thirdAttemptReceiver) throw new Error("Could not find the unused receiver for the notification rollback route test.");
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "CREATE TRIGGER rpc_fail_stockout_receiver_notification BEFORE INSERT ON user_notifications WHEN NEW.kind='stockout_referral' AND NEW.user_id IN ('rpc-merchant-h','rpc-merchant-i') AND NEW.route_id IN (SELECT id FROM stockout_referral_routes WHERE original_product_id='rpc-product-stockout-receiver' AND attempt_no=3) BEGIN SELECT RAISE(ABORT,'injected stockout receiver notification failure'); END;"]);
  const notificationFailureRoute = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-receiver",
    receivingProductId: thirdAttemptReceiver,
    idempotencyKey: "10000000-0000-4000-8000-000000000063",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (notificationFailureRoute.response.status >= 500 || !isRejectedServerFunctionResult(notificationFailureRoute)) {
    throw new Error("Injected receiver-notification failure was not returned as a safe route-creation rejection: HTTP " + notificationFailureRoute.response.status + " " + notificationFailureRoute.body.slice(0, 900));
  }
  const notificationFailureState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE original_product_id='rpc-product-stockout-receiver')||'|'||(SELECT COUNT(*) FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000063')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.original_product_id='rpc-product-stockout-receiver' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL);"]);
  if (!notificationFailureState.includes("2|0|4")) throw new Error("Receiver-notification failure did not roll back the route and both notification writes: " + notificationFailureState);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "DROP TRIGGER rpc_fail_stockout_receiver_notification;"]);

  const publicRouteOptionsId = findRpcId("listPublicStockoutRouteOptions");
  const publicRouteOptions = await getServerFunction(publicRouteOptionsId);
  if (publicRouteOptions.response.status >= 500 || !serverFunctionPayloadText(publicRouteOptions).includes(persistedRouteId)
      || !serverFunctionPayloadText(publicRouteOptions).includes(downstreamRouteId) || !serverFunctionPayloadText(publicRouteOptions).includes("rpc-product-stockout-receiver-c")) {
    throw new Error("Public route discovery did not expose the complete A-to-B-to-C option: HTTP " + publicRouteOptions.response.status + " " + publicRouteOptions.body.slice(0, 1200));
  }

  const failedJourneyStartKey = "10000000-0000-4000-8000-000000000036";
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "CREATE TRIGGER rpc_fail_journey_start_event BEFORE INSERT ON stockout_route_chain_events WHEN NEW.idempotency_key='stockout-journey-start:" + failedJourneyStartKey + ":resolved' BEGIN SELECT RAISE(ABORT,'injected journey-start event failure'); END;"]);
  const failedJourneyStart = await postServerFunction(startJourneyId, {
    routeId: persistedRouteId,
    terminalRouteId: downstreamRouteId,
    idempotencyKey: failedJourneyStartKey,
  });
  if (failedJourneyStart.response.status >= 500 || !isRejectedServerFunctionResult(failedJourneyStart)) {
    throw new Error("Injected journey-start event failure was not returned as a safe failed operation: HTTP " + failedJourneyStart.response.status + " " + failedJourneyStart.body.slice(0, 900));
  }
  const failedJourneyStartState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + failedJourneyStartKey + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h JOIN stockout_route_chain_sessions s ON s.id=h.journey_id WHERE s.idempotency_key='stockout-journey-start:" + failedJourneyStartKey + "');"]);
  if (!failedJourneyStartState.includes("0|0")) throw new Error("Failed journey-start batch left partial session/hop rows: " + failedJourneyStartState);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "DROP TRIGGER rpc_fail_journey_start_event;"]);

  const multiHopStartKey = "10000000-0000-4000-8000-000000000034";
  const multiHopStart = await postServerFunction(startJourneyId, {
    routeId: persistedRouteId,
    terminalRouteId: downstreamRouteId,
    idempotencyKey: multiHopStartKey,
  });
  if (multiHopStart.response.status >= 500 || !isSuccessfulServerFunctionResult(multiHopStart)) {
    throw new Error("Worker did not resolve the exact A-to-B-to-C journey: HTTP " + multiHopStart.response.status + " " + multiHopStart.body.slice(0, 1000));
  }
  const multiHopJourneyOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'JOURNEY_ID='||id||'=END' FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + multiHopStartKey + "';"]);
  const multiHopJourneyId = multiHopJourneyOutput.match(/JOURNEY_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!multiHopJourneyId) throw new Error("Could not recover the resolved multi-hop journey ID: " + multiHopJourneyOutput);
  // Manual selection and the public system-recommended option must materialize the same server-owned first-hop evidence.
  const routeSelectionPathParity = runD1ScalarValue("SELECT COUNT(*) FROM stockout_route_chain_hops manual JOIN stockout_route_chain_hops recommended ON manual.route_id=recommended.route_id AND manual.hop_index=recommended.hop_index AND manual.original_product_id=recommended.original_product_id AND manual.original_merchant_id=recommended.original_merchant_id AND manual.receiving_product_id=recommended.receiving_product_id AND manual.receiving_merchant_id=recommended.receiving_merchant_id AND manual.canonical_product_id=recommended.canonical_product_id AND manual.manufacturing_year=recommended.manufacturing_year AND manual.route_status_snapshot=recommended.route_status_snapshot WHERE manual.journey_id='" + fourHopJourneyId + "' AND recommended.journey_id='" + multiHopJourneyId + "' AND manual.hop_index=1 AND recommended.hop_index=1 AND manual.route_id='" + persistedRouteId + "';");
  if (routeSelectionPathParity !== "1") throw new Error("Manual route selection and public system-recommended route selection did not use the same immutable server-side first-hop evidence: " + routeSelectionPathParity);
  const multiHopStartReplay = await postServerFunction(startJourneyId, {
    routeId: persistedRouteId,
    terminalRouteId: downstreamRouteId,
    idempotencyKey: multiHopStartKey,
  });
  if (multiHopStartReplay.response.status >= 500
    || !isSuccessfulServerFunctionResult(multiHopStartReplay)
    || !serverFunctionPayloadText(multiHopStartReplay).includes(multiHopJourneyId)) {
    throw new Error("Same-payload journey-start retry did not return the original journey: HTTP "
      + multiHopStartReplay.response.status + " " + multiHopStartReplay.body.slice(0, 1000));
  }
  const mismatchedMultiHopStartReplay = await postServerFunction(startJourneyId, {
    routeId: persistedRouteId,
    terminalRouteId: persistedRouteId,
    idempotencyKey: multiHopStartKey,
  });
  if (mismatchedMultiHopStartReplay.response.status >= 500
    || !isRejectedServerFunctionResult(mismatchedMultiHopStartReplay)) {
    throw new Error("Journey-start key reuse with a different terminal route was not rejected: HTTP "
      + mismatchedMultiHopStartReplay.response.status + " " + mismatchedMultiHopStartReplay.body.slice(0, 1000));
  }
  const multiHopStartReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + multiHopStartKey + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + multiHopJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE journey_id='" + multiHopJourneyId + "' AND to_status='resolved');"]);
  if (!multiHopStartReplayState.includes("1|2|1")) {
    throw new Error("Journey-start replay or mismatched-key rejection changed durable state: " + multiHopStartReplayState);
  }
  const multiHopPathEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||MIN(hop_index)||'|'||MAX(hop_index)||'|'||COALESCE(SUM(CASE WHEN predecessor_hop_id IS NULL THEN 1 ELSE 0 END),0)||'|'||(SELECT route_id FROM stockout_route_chain_hops WHERE journey_id='" + multiHopJourneyId + "' ORDER BY hop_index DESC LIMIT 1) FROM stockout_route_chain_hops WHERE journey_id='" + multiHopJourneyId + "';"]);
  if (!multiHopPathEvidence.includes("2|1|2|1|" + downstreamRouteId)) {
    throw new Error("Resolved route journey did not persist two contiguous A-to-B-to-C hops with the expected terminal route: " + multiHopPathEvidence);
  }

  const multiHopOrderKey = "10000000-0000-4000-8000-000000000035";
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "CREATE TRIGGER rpc_fail_journey_order_event BEFORE INSERT ON stockout_route_chain_events WHEN NEW.idempotency_key='stockout-journey-bind:" + multiHopOrderKey + ":order_pending' BEGIN SELECT RAISE(ABORT,'injected journey-order event failure'); END;"]);
  const failedMultiHopCheckout = await postOrder({
    productId: "rpc-product-stockout-receiver-c",
    stockoutRouteId: persistedRouteId,
    journeyId: multiHopJourneyId,
    customerName: "Multi-hop Checkout Customer",
    phone: "01000000035",
    address: "Local multi-hop checkout test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: multiHopOrderKey,
  });
  if (failedMultiHopCheckout.response.status >= 500 || !isRejectedServerFunctionResult(failedMultiHopCheckout)) {
    throw new Error("Injected journey-order event failure was not returned as a safe failed checkout: HTTP " + failedMultiHopCheckout.response.status + " " + failedMultiHopCheckout.body.slice(0, 900));
  }
  const failedMultiHopCheckoutState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM orders WHERE idempotency_key='" + multiHopOrderKey + "')||'|'||(SELECT COUNT(*) FROM stockout_route_order_intents WHERE idempotency_key='" + multiHopOrderKey + "')||'|'||(SELECT status FROM stockout_route_chain_sessions WHERE id='" + multiHopJourneyId + "')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver-c');"]);
  if (!failedMultiHopCheckoutState.includes("0|0|resolved|5")) {
    throw new Error("Failed checkout batch left a partial order/intent, advanced the journey, or reserved final-product stock: " + failedMultiHopCheckoutState);
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "DROP TRIGGER rpc_fail_journey_order_event;"]);

  const multiHopCheckout = await postOrder({
    productId: "rpc-product-stockout-receiver-c",
    stockoutRouteId: persistedRouteId,
    journeyId: multiHopJourneyId,
    customerName: "Multi-hop Checkout Customer",
    phone: "01000000035",
    address: "Local multi-hop checkout test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: multiHopOrderKey,
  });
  if (multiHopCheckout.response.status >= 500 || !isSuccessfulServerFunctionResult(multiHopCheckout)) {
    throw new Error("Checkout did not bind the final C product to the complete A-to-B-to-C journey: HTTP " + multiHopCheckout.response.status + " " + multiHopCheckout.body.slice(0, 1000));
  }
  const multiHopOrderIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='" + multiHopOrderKey + "';"]);
  const multiHopOrderId = multiHopOrderIdOutput.match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!multiHopOrderId) throw new Error("Could not recover multi-hop order ID: " + multiHopOrderIdOutput);
  const multiHopOrderEvidence = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM stockout_route_order_intents i WHERE i.order_id='" + multiHopOrderId + "' AND i.route_id='" + downstreamRouteId + "' AND i.journey_id='" + multiHopJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + multiHopJourneyId + "')||'|'||(SELECT json_array_length(json_extract(path_snapshot_json,'$.hops')) FROM stockout_route_chain_sessions WHERE id='" + multiHopJourneyId + "')||'|'||(SELECT receiving_product_id FROM stockout_route_order_intents WHERE order_id='" + multiHopOrderId + "')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver-c');");
  if (multiHopOrderEvidence !== "1|2|2|rpc-product-stockout-receiver-c|4") {
    throw new Error("Multi-hop checkout lost the terminal route, full snapshot, or final product stock reservation: " + multiHopOrderEvidence);
  }
  const multiHopAccepted = await postServerFunction(id, { orderId: multiHopOrderId, status: "accepted" }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (multiHopAccepted.response.status >= 500 || !isSuccessfulServerFunctionResult(multiHopAccepted)) {
    throw new Error("Final receiving merchant C could not accept the multi-hop order: HTTP " + multiHopAccepted.response.status + " " + multiHopAccepted.body.slice(0, 800));
  }
  const multiHopFulfilled = await postServerFunction(id, { orderId: multiHopOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (multiHopFulfilled.response.status >= 500 || !isSuccessfulServerFunctionResult(multiHopFulfilled)) {
    throw new Error("Final receiving merchant C could not fulfill the multi-hop order: HTTP " + multiHopFulfilled.response.status + " " + multiHopFulfilled.body.slice(0, 800));
  }
  const multiHopTerminalEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT status FROM stockout_route_chain_sessions WHERE id='" + multiHopJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_vault_fulfilled_evidence WHERE order_id='" + multiHopOrderId + "' AND route_id='" + downstreamRouteId + "' AND journey_id='" + multiHopJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE journey_id='" + multiHopJourneyId + "' AND to_status='fulfilled')||'|'||(SELECT status FROM orders WHERE id='" + multiHopOrderId + "');"]);
  if (!multiHopTerminalEvidence.includes("fulfilled|1|1|fulfilled")) {
    throw new Error("Multi-hop fulfillment did not terminalize the exact journey and preserve terminal-edge evidence: " + multiHopTerminalEvidence);
  }

  // Continue the independent journey through C->D and D->E, appending only while each next receiver still has stock.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE products SET stock=0 WHERE id='rpc-product-stockout-receiver-c';"]);
  const fourHopRouteCD = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-receiver-c",
    receivingProductId: "rpc-product-stockout-receiver-d",
    idempotencyKey: "10000000-0000-4000-8000-000000000053",
  }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (fourHopRouteCD.response.status >= 500 || !isSuccessfulServerFunctionResult(fourHopRouteCD)) {
    throw new Error("Intermediate merchant C could not create its downstream C-to-D route: HTTP " + fourHopRouteCD.response.status + " " + fourHopRouteCD.body.slice(0, 900));
  }
  const fourHopRouteCDId = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ROUTE_ID='||id||'=END' FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000053';"]).match(/ROUTE_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!fourHopRouteCDId) throw new Error("Could not recover C-to-D route ID.");
  const fourHopSecondPredecessor = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'HOP_ID='||id||'=END' FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "' AND hop_index=2;"]).match(/HOP_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!fourHopSecondPredecessor) throw new Error("Could not recover the second four-hop predecessor.");
  const fourHopAppendC = await postServerFunction(findRpcId("appendStockoutRouteJourneyHop"), {
    journeyId: fourHopJourneyId,
    predecessorHopId: fourHopSecondPredecessor,
    routeId: fourHopRouteCDId,
    idempotencyKey: "10000000-0000-4000-8000-000000000054",
  }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (fourHopAppendC.response.status >= 500 || !isSuccessfulServerFunctionResult(fourHopAppendC)) {
    throw new Error("Intermediate merchant C could not append the third four-hop edge through Worker RPC: HTTP " + fourHopAppendC.response.status + " " + fourHopAppendC.body.slice(0, 900));
  }

  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE products SET stock=0 WHERE id='rpc-product-stockout-receiver-d';"]);
  const fourHopRouteDE = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-receiver-d",
    receivingProductId: "rpc-product-stockout-receiver-e",
    idempotencyKey: "10000000-0000-4000-8000-000000000055",
  }, { cookie: "swenetr_session=rpc-session-merchant-d" });
  if (fourHopRouteDE.response.status >= 500 || !isSuccessfulServerFunctionResult(fourHopRouteDE)) {
    throw new Error("Intermediate merchant D could not create its downstream D-to-E route: HTTP " + fourHopRouteDE.response.status + " " + fourHopRouteDE.body.slice(0, 900));
  }
  const fourHopRouteDEId = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ROUTE_ID='||id||'=END' FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000055';"]).match(/ROUTE_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!fourHopRouteDEId) throw new Error("Could not recover D-to-E route ID.");
  const fourHopThirdPredecessor = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'HOP_ID='||id||'=END' FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "' AND hop_index=3;"]).match(/HOP_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!fourHopThirdPredecessor) throw new Error("Could not recover the third four-hop predecessor.");
  const fourHopAppendD = await postServerFunction(findRpcId("appendStockoutRouteJourneyHop"), {
    journeyId: fourHopJourneyId,
    predecessorHopId: fourHopThirdPredecessor,
    routeId: fourHopRouteDEId,
    idempotencyKey: "10000000-0000-4000-8000-000000000056",
  }, { cookie: "swenetr_session=rpc-session-merchant-d" });
  if (fourHopAppendD.response.status >= 500 || !isSuccessfulServerFunctionResult(fourHopAppendD)) {
    throw new Error("Intermediate merchant D could not append the fourth four-hop edge through Worker RPC: HTTP " + fourHopAppendD.response.status + " " + fourHopAppendD.body.slice(0, 900));
  }

  const fourHopRows = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*)||'|'||MIN(hop_index)||'|'||MAX(hop_index) FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h2 JOIN stockout_route_chain_hops h1 ON h1.journey_id=h2.journey_id AND h1.hop_index=1 WHERE h2.journey_id='" + fourHopJourneyId + "' AND h2.hop_index=2 AND h2.predecessor_hop_id=h1.id AND h2.original_product_id=h1.receiving_product_id AND h2.original_merchant_id=h1.receiving_merchant_id AND h2.canonical_product_id=h1.canonical_product_id AND h2.manufacturing_year=h1.manufacturing_year)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h3 JOIN stockout_route_chain_hops h2 ON h2.journey_id=h3.journey_id AND h2.hop_index=2 WHERE h3.journey_id='" + fourHopJourneyId + "' AND h3.hop_index=3 AND h3.predecessor_hop_id=h2.id AND h3.original_product_id=h2.receiving_product_id AND h3.original_merchant_id=h2.receiving_merchant_id AND h3.canonical_product_id=h2.canonical_product_id AND h3.manufacturing_year=h2.manufacturing_year)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h4 JOIN stockout_route_chain_hops h3 ON h3.journey_id=h4.journey_id AND h3.hop_index=3 WHERE h4.journey_id='" + fourHopJourneyId + "' AND h4.hop_index=4 AND h4.predecessor_hop_id=h3.id AND h4.original_product_id=h3.receiving_product_id AND h4.original_merchant_id=h3.receiving_merchant_id AND h4.canonical_product_id=h3.canonical_product_id AND h4.manufacturing_year=h3.manufacturing_year)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "' AND canonical_product_id='rpc-canonical-stockout' AND manufacturing_year='2020' AND route_status_snapshot IN ('restock_notified','listing_hidden'))||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h JOIN stockout_referral_routes r ON r.id=h.route_id WHERE h.journey_id='" + fourHopJourneyId + "' AND h.route_status_snapshot=r.route_status)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "' AND hop_index=1 AND route_id='" + persistedRouteId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "' AND hop_index=2 AND route_id='" + downstreamRouteId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "' AND hop_index=3 AND route_id='" + fourHopRouteCDId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "' AND hop_index=4 AND route_id='" + fourHopRouteDEId + "');"]);
  if (!fourHopRows.includes("4|1|4|1|1|1|4|4|1|1|1|1")) throw new Error("Four-hop journey did not persist contiguous indices, exact predecessor/product/merchant/identity/year linkage and immutable route snapshots: " + fourHopRows);

  const fourHopFourthHopId = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'HOP_ID='||id||'=END' FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "' AND hop_index=4;"]).match(/HOP_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!fourHopFourthHopId) throw new Error("Could not recover fourth hop for the fifth-hop rejection test.");
  const fifthHopKey = "10000000-0000-4000-8000-000000000057";
  const fourHopBoundaryBefore = runD1ScalarValue(
    "SELECT (SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "' AND append_idempotency_key IS NOT NULL)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE append_idempotency_key='stockout-journey-hop:" + fifthHopKey + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE journey_id='" + fourHopJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE idempotency_key='stockout-journey-hop:" + fifthHopKey + ":guard')||'|'||(SELECT COUNT(*) FROM user_notifications WHERE route_id IN ('" + persistedRouteId + "','" + downstreamRouteId + "','" + fourHopRouteCDId + "','" + fourHopRouteDEId + "') AND kind='stockout_referral')||'|'||(SELECT COUNT(*) FROM orders)||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver-c')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver-d')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver-e')||'|'||(SELECT group_concat(id||':'||route_status||':'||attempt_no,',') FROM stockout_referral_routes WHERE id IN ('" + persistedRouteId + "','" + downstreamRouteId + "','" + fourHopRouteCDId + "','" + fourHopRouteDEId + "'));");
  const fifthHopAttempt = await postServerFunction(findRpcId("appendStockoutRouteJourneyHop"), {
    journeyId: fourHopJourneyId,
    predecessorHopId: fourHopFourthHopId,
    routeId: "rpc-missing-fifth-hop-route",
    idempotencyKey: fifthHopKey,
  }, { cookie: "swenetr_session=rpc-session-merchant-e" });
  if (fifthHopAttempt.response.status >= 500 || !isRejectedServerFunctionResult(fifthHopAttempt)) {
    throw new Error("Worker RPC did not reject a fifth persisted hop at the four-hop boundary: HTTP " + fifthHopAttempt.response.status + " " + fifthHopAttempt.body.slice(0, 900));
  }
  const fourHopBoundaryAfter = runD1ScalarValue(
    "SELECT (SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "' AND append_idempotency_key IS NOT NULL)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE append_idempotency_key='stockout-journey-hop:" + fifthHopKey + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE journey_id='" + fourHopJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE idempotency_key='stockout-journey-hop:" + fifthHopKey + ":guard')||'|'||(SELECT COUNT(*) FROM user_notifications WHERE route_id IN ('" + persistedRouteId + "','" + downstreamRouteId + "','" + fourHopRouteCDId + "','" + fourHopRouteDEId + "') AND kind='stockout_referral')||'|'||(SELECT COUNT(*) FROM orders)||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver-c')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver-d')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver-e')||'|'||(SELECT group_concat(id||':'||route_status||':'||attempt_no,',') FROM stockout_referral_routes WHERE id IN ('" + persistedRouteId + "','" + downstreamRouteId + "','" + fourHopRouteCDId + "','" + fourHopRouteDEId + "'));");
  if (!fourHopBoundaryBefore || fourHopBoundaryAfter !== fourHopBoundaryBefore || !fourHopBoundaryAfter.startsWith("4|3|0|1|0|8|")) {
    throw new Error("Rejected fifth-hop RPC changed persisted hops, append idempotency, journey events, notifications, orders, stock or route states: before=" + fourHopBoundaryBefore + " after=" + fourHopBoundaryAfter);
  }

  const fourHopFinalReplay = await postServerFunction(findRpcId("appendStockoutRouteJourneyHop"), {
    journeyId: fourHopJourneyId,
    predecessorHopId: fourHopThirdPredecessor,
    routeId: fourHopRouteDEId,
    idempotencyKey: "10000000-0000-4000-8000-000000000056",
  }, { cookie: "swenetr_session=rpc-session-merchant-d" });
  if (fourHopFinalReplay.response.status >= 500 || !isSuccessfulServerFunctionResult(fourHopFinalReplay)
    || !fourHopFinalReplay.okValue?.v?.repeated) {
    throw new Error("Exact replay of the fourth hop did not return its durable original result: HTTP " + fourHopFinalReplay.response.status + " " + fourHopFinalReplay.body.slice(0, 900));
  }
  const fourHopMismatchReplay = await postServerFunction(findRpcId("appendStockoutRouteJourneyHop"), {
    journeyId: fourHopJourneyId,
    predecessorHopId: fourHopThirdPredecessor,
    routeId: downstreamRouteId,
    idempotencyKey: "10000000-0000-4000-8000-000000000056",
  }, { cookie: "swenetr_session=rpc-session-merchant-d" });
  if (fourHopMismatchReplay.response.status >= 500 || !isRejectedServerFunctionResult(fourHopMismatchReplay)) {
    throw new Error("Fourth-hop idempotency key reuse with a different route was not rejected: HTTP " + fourHopMismatchReplay.response.status + " " + fourHopMismatchReplay.body.slice(0, 900));
  }
  const fourHopReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||MAX(hop_index)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE journey_id='" + fourHopJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "' AND append_idempotency_key='" + "stockout-journey-hop:10000000-0000-4000-8000-000000000056" + "') FROM stockout_route_chain_hops WHERE journey_id='" + fourHopJourneyId + "';"]);
  if (!fourHopReplayState.includes("4|4|1|1")) throw new Error("Exact/mismatched fourth-hop replay changed the four-hop durable state: " + fourHopReplayState);

  // A second root with the same canonical identity/year must remain an independent route graph.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE products SET stock=0 WHERE id='rpc-product-stockout-origin-f';"]);
  const independentRoute = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin-f",
    receivingProductId: "rpc-product-stockout-receiver-g",
    idempotencyKey: "10000000-0000-4000-8000-000000000058",
  }, { cookie: "swenetr_session=rpc-session-merchant-f" });
  if (independentRoute.response.status >= 500 || !isSuccessfulServerFunctionResult(independentRoute)) {
    throw new Error("Independent merchant F could not create a same-identity route in its own chain: HTTP " + independentRoute.response.status + " " + independentRoute.body.slice(0, 900));
  }
  const independentRouteId = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ROUTE_ID='||id||'=END' FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000058';"]).match(/ROUTE_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!independentRouteId) throw new Error("Could not recover independent F-to-G route ID.");
  const crossChainStartKey = "10000000-0000-4000-8000-000000000059";
  const crossChainStart = await postServerFunction(findRpcId("startStockoutRouteJourney"), {
    routeId: independentRouteId,
    terminalRouteId: downstreamRouteId,
    idempotencyKey: crossChainStartKey,
  });
  if (crossChainStart.response.status >= 500 || !isRejectedServerFunctionResult(crossChainStart)) {
    throw new Error("Journey resolver mixed an unrelated same-canonical route graph into the independent F-to-G chain: HTTP " + crossChainStart.response.status + " " + crossChainStart.body.slice(0, 900));
  }
  const crossChainRejectedState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + crossChainStartKey + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h JOIN stockout_route_chain_sessions s ON s.id=h.journey_id WHERE s.idempotency_key='stockout-journey-start:" + crossChainStartKey + "');"]);
  if (!crossChainRejectedState.includes("0|0")) throw new Error("Rejected cross-chain resolution left a partial session or hop: " + crossChainRejectedState);
  const independentStartKey = "10000000-0000-4000-8000-000000000060";
  const independentStart = await postServerFunction(findRpcId("startStockoutRouteJourney"), {
    routeId: independentRouteId,
    terminalRouteId: independentRouteId,
    idempotencyKey: independentStartKey,
  });
  if (independentStart.response.status >= 500 || !isSuccessfulServerFunctionResult(independentStart)) {
    throw new Error("Independent F-to-G chain could not resolve on its own: HTTP " + independentStart.response.status + " " + independentStart.body.slice(0, 900));
  }
  const independentJourneyState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||MIN(h.hop_index)||'|'||MAX(h.hop_index)||'|'||COUNT(DISTINCT h.route_id)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops other JOIN stockout_route_chain_sessions os ON os.id=other.journey_id WHERE os.starting_route_id='" + persistedRouteId + "' AND other.route_id='" + independentRouteId + "') FROM stockout_route_chain_sessions s JOIN stockout_route_chain_hops h ON h.journey_id=s.id WHERE s.idempotency_key='stockout-journey-start:" + independentStartKey + "';"]);
  if (!independentJourneyState.includes("1|1|1|1|0")) throw new Error("Independent same-canonical journey did not remain a single isolated F-to-G hop: " + independentJourneyState);
  const independentAttemptTwo = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin-f",
    receivingProductId: "rpc-product-stockout-receiver-h",
    idempotencyKey: "10000000-0000-4000-8000-000000000064",
  }, { cookie: "swenetr_session=rpc-session-merchant-f" });
  if (independentAttemptTwo.response.status >= 500 || !isSuccessfulServerFunctionResult(independentAttemptTwo)) {
    throw new Error("Independent merchant F could not create its second permitted route attempt: HTTP " + independentAttemptTwo.response.status + " " + independentAttemptTwo.body.slice(0, 900));
  }
  // A pending customer order must defer the third-route terminal hide. Replenish
  // the origin, reserve its only unit through real checkout, then prove the same
  // third-attempt key succeeds only after the customer order is fulfilled.
  const independentOriginRestock = await postServerFunction(restockMerchantProductId, {
    productId: "rpc-product-stockout-origin-f",
    quantity: 1,
    idempotencyKey: "10000000-0000-4000-8000-000000000094",
  }, { cookie: "swenetr_session=rpc-session-merchant-f" });
  if (independentOriginRestock.response.status >= 500 || independentOriginRestock.okValue?.s !== 2) {
    throw new Error("Merchant F could not replenish the independent origin before the unresolved-order terminal-hide case: "
      + independentOriginRestock.body.slice(0, 900));
  }
  const terminalHidePendingOrder = await postOrder({
    productId: "rpc-product-stockout-origin-f",
    customerName: "Terminal Hide Pending Order",
    phone: "01000000094",
    address: "Local terminal-hide pending-order fixture",
    quantity: 1,
    referralCode: "",
    idempotencyKey: "10000000-0000-4000-8000-000000000095",
  }, { cookie: "swenetr_session=rpc-session-customer-a" });
  if (terminalHidePendingOrder.response.status >= 500 || !isSuccessfulServerFunctionResult(terminalHidePendingOrder)) {
    throw new Error("Authenticated customer could not reserve the replenished origin unit for terminal-hide deferral: "
      + terminalHidePendingOrder.body.slice(0, 1000));
  }
  const pendingTerminalHideAttempt = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin-f",
    receivingProductId: "rpc-product-stockout-receiver-i",
    idempotencyKey: "10000000-0000-4000-8000-000000000065",
  }, { cookie: "swenetr_session=rpc-session-merchant-f" });
  if (pendingTerminalHideAttempt.response.status >= 500 || !isRejectedServerFunctionResult(pendingTerminalHideAttempt)) {
    throw new Error("Third stockout route hid an origin listing while a pending customer order still depended on it: "
      + pendingTerminalHideAttempt.body.slice(0, 1000));
  }
  const pendingTerminalHideState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE original_product_id='rpc-product-stockout-origin-f')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.original_product_id='rpc-product-stockout-origin-f' AND r.attempt_no=3)||'|'||(SELECT status FROM products WHERE id='rpc-product-stockout-origin-f')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-origin-f')||'|'||(SELECT status FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000095')||'|'||(SELECT status FROM merchant_product_stockout_episodes WHERE merchant_id='rpc-merchant-f' AND canonical_product_id='rpc-canonical-stockout' AND episode_number=2);"]);
  if (!pendingTerminalHideState.includes("2|0|active|0|pending|open")) {
    throw new Error("Deferred third-route attempt changed route/notification evidence or retired an origin with an unresolved order: "
      + pendingTerminalHideState);
  }
  const originalTerminalHideOrderId = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000095';"])
    .match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!originalTerminalHideOrderId) throw new Error("Could not recover the original pending customer order ID before cancellation.");
  const cancelTerminalHideOrder = await postServerFunction(id, {
    orderId: originalTerminalHideOrderId,
    status: "cancelled",
  }, { cookie: "swenetr_session=rpc-session-merchant-f" });
  if (cancelTerminalHideOrder.response.status >= 500 || !isSuccessfulServerFunctionResult(cancelTerminalHideOrder)) {
    throw new Error("Merchant F could not cancel the pending origin order and restore its reserved stock: "
      + cancelTerminalHideOrder.body.slice(0, 1000));
  }
  const cancelledTerminalHideState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command",
    "SELECT (SELECT status FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000095')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-origin-f')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.idempotency_key='10000000-0000-4000-8000-000000000095' AND e.event_type='cancelled' AND e.actor_user_id='rpc-merchant-f');"]);
  if (!cancelledTerminalHideState.includes("cancelled|1|1")) {
    throw new Error("Cancellation did not atomically resolve the pending order and restore exactly one origin unit: "
      + cancelledTerminalHideState);
  }
  const cancelTerminalHideOrderReplay = await postServerFunction(id, {
    orderId: originalTerminalHideOrderId,
    status: "cancelled",
  }, { cookie: "swenetr_session=rpc-session-merchant-f" });
  if (cancelTerminalHideOrderReplay.response.status >= 500 || !isSuccessfulServerFunctionResult(cancelTerminalHideOrderReplay)) {
    throw new Error("Exact cancellation replay did not reconcile the already-cancelled origin order: "
      + cancelTerminalHideOrderReplay.body.slice(0, 1000));
  }
  const cancelledTerminalHideReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command",
    "SELECT (SELECT status FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000095')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-origin-f')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.idempotency_key='10000000-0000-4000-8000-000000000095' AND e.event_type='cancelled' AND e.actor_user_id='rpc-merchant-f');"]);
  if (!cancelledTerminalHideReplayState.includes("cancelled|1|1")) {
    throw new Error("Exact cancellation replay duplicated stock restoration or the durable cancellation event: "
      + cancelledTerminalHideReplayState);
  }
  const replacementPendingTerminalHideOrder = await postOrder({
    productId: "rpc-product-stockout-origin-f",
    customerName: "Terminal Hide Replacement Pending Order",
    phone: "01000000096",
    address: "Local terminal-hide replacement pending-order fixture",
    quantity: 1,
    referralCode: "",
    idempotencyKey: "10000000-0000-4000-8000-000000000096",
  }, { cookie: "swenetr_session=rpc-session-customer-a" });
  if (replacementPendingTerminalHideOrder.response.status >= 500 || !isSuccessfulServerFunctionResult(replacementPendingTerminalHideOrder)) {
    throw new Error("Customer could not reserve the unit restored by cancellation before terminal-hide retry: "
      + replacementPendingTerminalHideOrder.body.slice(0, 1000));
  }
  const replacementPendingTerminalHideState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command",
    "SELECT (SELECT status FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000096')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-origin-f');"]);
  if (!replacementPendingTerminalHideState.includes("pending|0")) {
    throw new Error("The post-cancellation order did not reserve the restored final origin unit: "
      + replacementPendingTerminalHideState);
  }
  const replacementPendingTerminalHideAttempt = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin-f",
    receivingProductId: "rpc-product-stockout-receiver-i",
    idempotencyKey: "10000000-0000-4000-8000-000000000065",
  }, { cookie: "swenetr_session=rpc-session-merchant-f" });
  if (replacementPendingTerminalHideAttempt.response.status >= 500 || !isRejectedServerFunctionResult(replacementPendingTerminalHideAttempt)) {
    throw new Error("Third stockout route ignored the replacement pending order after cancellation restored and the customer re-reserved the origin unit: "
      + replacementPendingTerminalHideAttempt.body.slice(0, 1000));
  }
  const replacementPendingTerminalHideEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE original_product_id='rpc-product-stockout-origin-f')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.original_product_id='rpc-product-stockout-origin-f' AND r.attempt_no=3)||'|'||(SELECT status FROM products WHERE id='rpc-product-stockout-origin-f')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-origin-f')||'|'||(SELECT status FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000096');"]);
  if (!replacementPendingTerminalHideEvidence.includes("2|0|active|0|pending")) {
    throw new Error("Replacement pending-order guard changed route/notification evidence or origin state: "
      + replacementPendingTerminalHideEvidence);
  }
  const terminalHideOrderId = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000096';"])
    .match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!terminalHideOrderId) throw new Error("Could not recover the replacement pending customer order ID for terminal-hide deferral.");
  const acceptTerminalHideOrder = await postServerFunction(id, { orderId: terminalHideOrderId, status: "accepted" },
    { cookie: "swenetr_session=rpc-session-merchant-f" });
  if (acceptTerminalHideOrder.response.status >= 500 || !isSuccessfulServerFunctionResult(acceptTerminalHideOrder)) {
    throw new Error("Merchant F could not accept the pending origin order before resolving terminal hide: "
      + acceptTerminalHideOrder.body.slice(0, 1000));
  }
  const acceptedTerminalHideAttempt = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin-f",
    receivingProductId: "rpc-product-stockout-receiver-i",
    idempotencyKey: "10000000-0000-4000-8000-000000000065",
  }, { cookie: "swenetr_session=rpc-session-merchant-f" });
  if (acceptedTerminalHideAttempt.response.status >= 500 || !isRejectedServerFunctionResult(acceptedTerminalHideAttempt)) {
    throw new Error("Third stockout route hid an origin listing while an accepted customer order still depended on it: "
      + acceptedTerminalHideAttempt.body.slice(0, 1000));
  }
  const acceptedTerminalHideState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE original_product_id='rpc-product-stockout-origin-f')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.original_product_id='rpc-product-stockout-origin-f' AND r.attempt_no=3)||'|'||(SELECT status FROM products WHERE id='rpc-product-stockout-origin-f')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-origin-f')||'|'||(SELECT status FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000096');"]);
  if (!acceptedTerminalHideState.includes("2|0|active|0|accepted")) {
    throw new Error("Accepted-order terminal-hide rejection changed route/notification evidence or retired the origin: "
      + acceptedTerminalHideState);
  }
  const resolveTerminalHideOrder = await postServerFunction(id, { orderId: terminalHideOrderId, status: "fulfilled" },
    { cookie: "swenetr_session=rpc-session-merchant-f" });
  if (resolveTerminalHideOrder.response.status >= 500 || !isSuccessfulServerFunctionResult(resolveTerminalHideOrder)) {
    throw new Error("Merchant F could not fulfill the accepted origin order before retrying terminal hide: "
      + resolveTerminalHideOrder.body.slice(0, 1100));
  }
  const [independentAttemptThree,independentAttemptThreeConcurrentReplay] = await Promise.all([
    postServerFunction(createStockoutReferralId, {
      originalProductId: "rpc-product-stockout-origin-f",
      receivingProductId: "rpc-product-stockout-receiver-i",
      idempotencyKey: "10000000-0000-4000-8000-000000000065",
    }, { cookie: "swenetr_session=rpc-session-merchant-f" }),
    postServerFunction(createStockoutReferralId, {
      originalProductId: "rpc-product-stockout-origin-f",
      receivingProductId: "rpc-product-stockout-receiver-i",
      idempotencyKey: "10000000-0000-4000-8000-000000000065",
    }, { cookie: "swenetr_session=rpc-session-merchant-f" }),
  ]);
  if ([independentAttemptThree,independentAttemptThreeConcurrentReplay].some(result =>
    result.response.status >= 500 || !isSuccessfulServerFunctionResult(result))) {
    throw new Error("Concurrent exact third-route requests did not converge after the origin order resolved: "
      + [independentAttemptThree,independentAttemptThreeConcurrentReplay].map(result =>
        "HTTP " + result.response.status + " " + result.body.slice(0, 800)).join(" | "));
  }
  const independentFinalRouteState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT r.route_status||'|'||r.attempt_no||'|'||(SELECT COUNT(*) FROM user_notifications n WHERE n.route_id=r.id AND n.kind='stockout_referral' AND n.user_id IN (r.original_merchant_id,r.receiving_merchant_id))||'|'||p.status||'|'||(p.deleted_at IS NOT NULL)||'|'||p.stock||'|'||(SELECT status FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000096')||'|'||(SELECT COUNT(*) FROM orders pending_order WHERE pending_order.product_id=p.id AND pending_order.status IN ('pending','accepted')) FROM stockout_referral_routes r JOIN products p ON p.id=r.original_product_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000065';"]);
  if (!independentFinalRouteState.includes("listing_hidden|3|2|paused|0|0|fulfilled|0")) {
    throw new Error("Third route attempt did not wait for the origin order to fulfill before persisting both notifications and hiding the exhausted origin listing: " + independentFinalRouteState);
  }
  const independentFinalReplay = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin-f",
    receivingProductId: "rpc-product-stockout-receiver-i",
    idempotencyKey: "10000000-0000-4000-8000-000000000065",
  }, { cookie: "swenetr_session=rpc-session-merchant-f" });
  if (independentFinalReplay.response.status >= 500 || !isSuccessfulServerFunctionResult(independentFinalReplay)
    || !independentFinalReplay.okValue?.v?.repeated) {
    throw new Error("Third-attempt terminal replay did not return its exact completed route without duplicating effects: HTTP " + independentFinalReplay.response.status + " " + independentFinalReplay.body.slice(0, 900));
  }
  const independentFinalReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000065')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000065' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL)||'|'||(SELECT COUNT(*) FROM stockout_referral_routes WHERE original_product_id='rpc-product-stockout-origin-f');"]);
  if (!independentFinalReplayState.includes("1|2|3")) throw new Error("Third-attempt replay duplicated the terminal route or recipient notifications: " + independentFinalReplayState);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id) VALUES ('rpc-product-stockout-extra-b','rpc-merchant-b','RPC extra B inventory guard fixture',1000,'EGP',1,'active','rpc-canonical-stockout'); INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id) VALUES ('rpc-product-stockout-extra-f','rpc-merchant-f','RPC extra F inventory guard fixture',1000,'EGP',1,'active','rpc-canonical-stockout');"]);
  const staleRouteRecommendations = await getServerFunction(publicRouteOptionsId);
  if (staleRouteRecommendations.response.status >= 500
    || serverFunctionPayloadText(staleRouteRecommendations).includes(persistedRouteId)
    || serverFunctionPayloadText(staleRouteRecommendations).includes(independentRouteId)) {
    throw new Error("Public route recommendations exposed paths after an intermediate/origin merchant regained aggregate canonical-product stock: HTTP " + staleRouteRecommendations.response.status + " " + staleRouteRecommendations.body.slice(0, 1200));
  }
  console.log("[http-rpc-security] four-hop journey accepted; fifth hop rejected; independent same-canonical chains isolated; public recommendations suppress routes after aggregate stock returns.");
  const firstMultiHopEntitlements = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT merchant_id||'|'||prior_fulfilled_sales||'|'||entitlement_count_before||'|'||COALESCE(entitlement_sequence,'NULL')||'|'||eligible||'|'||reason FROM commission_pending_horizontal_referral_eligibility_decisions WHERE order_id='" + multiHopOrderId + "' ORDER BY merchant_id;"]);
  if (!firstMultiHopEntitlements.includes("rpc-merchant-a|3|1|2|1|eligible_within_post_stockout_allowance")
    || !firstMultiHopEntitlements.includes("rpc-merchant-b|3|0|1|1|eligible_within_post_stockout_allowance")
    || firstMultiHopEntitlements.includes("rpc-merchant-c|")) {
    throw new Error("A-to-B-to-C fulfillment did not allocate independent horizontal entitlement sequences to the two prior stockout merchants only: " + firstMultiHopEntitlements);
  }



  console.log("[http-rpc-security] complete A-to-B-to-C route discovery, journey resolution, checkout snapshot binding, and terminal C fulfillment are covered through Worker RPC.");



  const invalidStockoutRouteKey = "10000000-0000-4000-8000-000000000023";
  const invalidStockoutRoute = await postServerFunction(findRpcId("startStockoutRouteJourney"), {
    routeId: "rpc-missing-stockout-route",
    terminalRouteId: "rpc-missing-stockout-route",
    idempotencyKey: invalidStockoutRouteKey,
  });
  if (invalidStockoutRoute.response.status >= 500
    || !isRejectedServerFunctionResult(invalidStockoutRoute)) {
    throw new Error("Journey start accepted a nonexistent stockout route: HTTP "
      + invalidStockoutRoute.response.status + " " + invalidStockoutRoute.body.slice(0, 800));
  }
  const invalidStockoutRouteState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + invalidStockoutRouteKey + "')||'|'||(SELECT stock FROM products WHERE id='rpc-product-checkout')||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-checkout')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-checkout');"]);
  if (!invalidStockoutRouteState.includes("0|0|1|1")) throw new Error("Rejected nonexistent route created a journey or changed existing checkout state: " + invalidStockoutRouteState);
  console.log("[http-rpc-security] nonexistent stockout route was rejected before journey, order, event, or stock mutation.");

  const invalidProductCases = [
    { productId: "rpc-product-paused", key: "10000000-0000-4000-8000-000000000004", label: "paused product" },
    { productId: "rpc-product-deleted", key: "10000000-0000-4000-8000-000000000005", label: "soft-deleted product" },
    { productId: "rpc-product-ownerless", key: "10000000-0000-4000-8000-000000000006", label: "ownerless product" },
    { productId: "rpc-product-zero-price", key: "10000000-0000-4000-8000-000000000007", label: "zero-price product" },
  ];
  for (const item of invalidProductCases) {
    const rejected = await postOrder({
      productId: item.productId,
      customerName: "Invalid Product Customer",
      phone: "01000000000",
      address: "Local integration test",
      quantity: 1,
      referralCode: "",
      idempotencyKey: item.key,
    });
    if (rejected.response.status >= 500 || !isRejectedServerFunctionResult(rejected)) {
      throw new Error("Checkout accepted " + item.label + ": HTTP " + rejected.response.status + " " + rejected.body.slice(0, 800));
    }
    const state = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='" + item.productId + "')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='" + item.productId + "') AS state FROM products WHERE id='" + item.productId + "';"]);
    if (!state.includes("2|0|0")) throw new Error("Rejected " + item.label + " changed inventory/order/event state: " + state);
  }
  console.log("[http-rpc-security] paused, soft-deleted, ownerless, and zero-price products were rejected without inventory/order/event changes.");

  const unauthenticated = await postServerFunction(id, { orderId: "rpc-order-own", status: "accepted" });
  if (unauthenticated.response.status >= 500 || !isRejectedServerFunctionResult(unauthenticated)) {
    throw new Error("Same-origin unauthenticated RPC was not denied: " + unauthenticated.response.status + " " + unauthenticated.body.slice(0, 800));
  }

  // Verify the same-origin guard over the real Worker transport with a valid
  // merchant session. Origin is authoritative even if Referer looks local.
  const crossOriginMutation = await postServerFunction(
    id,
    { orderId: "rpc-order-own", status: "accepted" },
    { cookie: "swenetr_session=rpc-session-merchant-a", origin: "https://attacker.example" },
  );
  if (crossOriginMutation.response.status !== 403 || !isRejectedServerFunctionResult(crossOriginMutation)) {
    throw new Error("Cross-origin authenticated mutation was not rejected with HTTP 403: "
      + crossOriginMutation.response.status + " " + crossOriginMutation.body.slice(0, 900));
  }
  const hostileOriginWithTrustedReferer = await postServerFunction(
    id,
    { orderId: "rpc-order-own", status: "accepted" },
    { cookie: "swenetr_session=rpc-session-merchant-a", origin: "null" },
  );
  if (hostileOriginWithTrustedReferer.response.status !== 403
    || !isRejectedServerFunctionResult(hostileOriginWithTrustedReferer)) {
    throw new Error("An opaque/null Origin was accepted or incorrectly overridden by a same-origin Referer.");
  }
  const missingOriginAndReferer = await postServerFunction(
    id,
    { orderId: "rpc-order-own", status: "accepted" },
    { cookie: "swenetr_session=rpc-session-merchant-a", includeOrigin: false, includeReferer: false },
  );
  if (missingOriginAndReferer.response.status !== 403 || !isRejectedServerFunctionResult(missingOriginAndReferer)) {
    throw new Error("Authenticated mutation without Origin, Referer, or Fetch Metadata was not rejected with HTTP 403.");
  }
  const crossSiteFetchMetadata = await postServerFunction(
    id,
    { orderId: "rpc-order-own", status: "accepted" },
    { cookie: "swenetr_session=rpc-session-merchant-a", includeOrigin: false, includeReferer: false, secFetchSite: "cross-site" },
  );
  if (crossSiteFetchMetadata.response.status !== 403 || !isRejectedServerFunctionResult(crossSiteFetchMetadata)) {
    throw new Error("Cross-site Fetch Metadata without Origin/Referer was not rejected with HTTP 403.");
  }
  const conflictingFetchMetadata = await postServerFunction(
    id,
    { orderId: "rpc-order-own", status: "accepted" },
    { cookie: "swenetr_session=rpc-session-merchant-a", includeOrigin: false, includeReferer: true, secFetchSite: "cross-site" },
  );
  if (conflictingFetchMetadata.response.status !== 403 || !isRejectedServerFunctionResult(conflictingFetchMetadata)) {
    throw new Error("Cross-site Fetch Metadata was incorrectly overridden by a same-origin Referer.");
  }
  const conflictingFetchMetadataWithOrigin = await postServerFunction(
    id,
    { orderId: "rpc-order-own", status: "accepted" },
    { cookie: "swenetr_session=rpc-session-merchant-a", secFetchSite: "cross-site" },
  );
  if (conflictingFetchMetadataWithOrigin.response.status !== 403
    || !isRejectedServerFunctionResult(conflictingFetchMetadataWithOrigin)) {
    throw new Error("Cross-site Fetch Metadata was incorrectly overridden by a same-origin Origin.");
  }
  const rejectedOriginMutationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-own') FROM orders WHERE id='rpc-order-own';"]);
  if (!rejectedOriginMutationState.includes("pending|0")) {
    throw new Error("A rejected cross-origin/missing-origin request changed the protected order before the trusted fallback: " + rejectedOriginMutationState);
  }
  const sameOriginRefererFallback = await postServerFunction(
    id,
    { orderId: "rpc-order-own", status: "accepted" },
    { cookie: "swenetr_session=rpc-session-merchant-a", includeOrigin: false, includeReferer: true },
  );
  if (!isSuccessfulServerFunctionResult(sameOriginRefererFallback)) {
    throw new Error("Same-origin Referer fallback was not accepted when Origin was absent: HTTP "
      + sameOriginRefererFallback.response.status + " " + sameOriginRefererFallback.body.slice(0, 900));
  }
  const originGuardState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-own') FROM orders WHERE id='rpc-order-own';"]);
  if (!originGuardState.includes("accepted|1")) {
    throw new Error("Origin/Referer guard rejections or the trusted Referer fallback produced an unexpected order state: " + originGuardState);
  }
  console.log("[http-rpc-security] actual Worker RPC rejected hostile Origin, missing browser-origin signals, and conflicting cross-site Fetch Metadata; same-origin Referer fallback succeeded.");

  for (const attempt of [
    { label: "cross-merchant", cookie: "swenetr_session=rpc-session-merchant-b" },
    { label: "customer-role", cookie: "swenetr_session=rpc-session-customer-a" },
    { label: "expired-session", cookie: "swenetr_session=rpc-session-expired" },
  ]) {
    const result = await postServerFunction(id, { orderId: "rpc-order-own", status: "accepted" }, { cookie: attempt.cookie });
    if (result.response.status >= 500 || !isRejectedServerFunctionResult(result)) {
      throw new Error(attempt.label + " request was not denied: HTTP " + result.response.status + " " + result.body.slice(0, 800));
    }
    console.log("[http-rpc-security] " + attempt.label + " denied through actual RPC.");
  }

  console.log("[http-rpc-security] owning merchant accepted its pending order through the verified same-origin Referer fallback.");

  // Snapshotless legacy accepted orders must not receive a new 2.5% allocation.
  const legacyFulfillmentAttempt = await postServerFunction(id, { orderId: "rpc-order-cancel", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (legacyFulfillmentAttempt.response.status >= 500 || !isRejectedServerFunctionResult(legacyFulfillmentAttempt)) {
    throw new Error("Snapshotless legacy order was not failed closed before fulfillment: HTTP " + legacyFulfillmentAttempt.response.status + " " + legacyFulfillmentAttempt.body.slice(0, 900));
  }
  const legacyFulfillmentState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT status||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-cancel')||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-cancel')||'|'||(SELECT stock FROM products WHERE id='rpc-product-cancel') AS state FROM orders WHERE id='rpc-order-cancel';"]);
  if (!legacyFulfillmentState.includes("accepted|0|0|4")) {
    throw new Error("Snapshotless legacy fulfillment attempt changed order, allocation, event or stock: " + legacyFulfillmentState);
  }
  console.log("[http-rpc-security] snapshotless legacy accepted order was quarantined from fulfillment without any financial or stock writes.");

  const legacyLogout = await postServerFunction(logoutId, {}, { cookie: "swenetr_session=rpc-session-merchant-a-logout" });
  if (legacyLogout.response.status >= 500 || !isSuccessfulServerFunctionResult(legacyLogout)) {
    throw new Error("Logout RPC failed: HTTP " + legacyLogout.response.status + " " + legacyLogout.body.slice(0, 800));
  }
  assertSessionCookieSecurity(legacyLogout.response.headers.get("set-cookie"), "Logout");
  if (!(legacyLogout.response.headers.get("set-cookie") ?? "").includes("Max-Age=0")) {
    throw new Error("Logout RPC did not expire the session cookie: " + (legacyLogout.response.headers.get("set-cookie") ?? "missing Set-Cookie"));
  }
  const sessionState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT CASE WHEN COUNT(*)=0 THEN 'missing' ELSE 'present' END AS state FROM sessions WHERE id='rpc-session-merchant-a-logout';"]);
  if (!sessionState.includes("missing")) throw new Error("Logout did not delete the persisted session: " + sessionState);
  const replayAfterLogout = await postServerFunction(id, { orderId: "rpc-order-cancel", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a-logout" });
  if (replayAfterLogout.response.status >= 500 || !isRejectedServerFunctionResult(replayAfterLogout)) {
    throw new Error("A logged-out session cookie was accepted on replay: HTTP " + replayAfterLogout.response.status + " " + replayAfterLogout.body.slice(0, 800));
  }
  const replayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-cancel')||'|'||(SELECT stock FROM products WHERE id='rpc-product-cancel')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-cancel') AS state FROM orders WHERE id='rpc-order-cancel';"]);
  if (!replayState.includes("accepted|0|4|0")) throw new Error("Post-logout replay changed commerce state: " + replayState);
  console.log("[http-rpc-security] logout deleted the server session, expired the cookie, and rejected stale-cookie replay.");

  const cancelled = await postServerFunction(id, { orderId: "rpc-order-cancel", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (cancelled.response.status >= 500 || !isSuccessfulServerFunctionResult(cancelled)) {
    throw new Error("Owning merchant could not cancel its accepted order: HTTP " + cancelled.response.status + " " + cancelled.body.slice(0, 800));
  }
  const cancelledState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-cancel')||'|'||(SELECT stock FROM products WHERE id='rpc-product-cancel')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-cancel') AS state FROM orders WHERE id='rpc-order-cancel';"]);
  if (!cancelledState.includes("cancelled|1|5|0")) throw new Error("Cancellation did not restore stock and write one event exactly once: " + cancelledState);
  const cancelledRetry = await postServerFunction(id, { orderId: "rpc-order-cancel", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (cancelledRetry.response.status >= 500 || !isSuccessfulServerFunctionResult(cancelledRetry)) {
    throw new Error("Repeated cancellation replay was not acknowledged idempotently: HTTP " + cancelledRetry.response.status + " " + cancelledRetry.body.slice(0, 800));
  }
  const cancelledRetryState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-cancel')||'|'||(SELECT stock FROM products WHERE id='rpc-product-cancel')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-cancel') AS state FROM orders WHERE id='rpc-order-cancel';"]);
  if (!cancelledRetryState.includes("cancelled|1|5|0")) throw new Error("Cancellation retry changed stock/events/allocation: " + cancelledRetryState);
  console.log("[http-rpc-security] cancellation restored stock once; exact retry was acknowledged idempotently without repeating writes.");

  // Force the cancellation audit insert to abort after the guarded status and
  // inventory statements have run. The D1 batch must roll the whole operation
  // back, leaving the order accepted and stock untouched.
  const cancellationRollback = await postServerFunction(id, { orderId: "rpc-order-cancel-event-failure", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (cancellationRollback.response.status >= 500 || !isRejectedServerFunctionResult(cancellationRollback)) {
    throw new Error("Forced cancellation audit failure did not fail closed: HTTP " + cancellationRollback.response.status + " " + cancellationRollback.body.slice(0, 800));
  }
  const cancellationRollbackState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT stock FROM products WHERE id='rpc-product-cancel-event-failure')||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-cancel-event-failure')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-cancel-event-failure') AS state FROM orders WHERE id='rpc-order-cancel-event-failure';"]);
  if (!cancellationRollbackState.includes("accepted|3|0|0")) {
    throw new Error("Cancellation batch failure left a partial status, stock, event or allocation write: " + cancellationRollbackState);
  }
  console.log("[http-rpc-security] forced cancellation audit failure rolled back status and stock atomically.");

  // Two simultaneous retries must still produce exactly one terminal winner,
  // one stock restoration and one cancellation event.
  const concurrentCancellations = await Promise.allSettled([
    postServerFunction(id, { orderId: "rpc-order-cancel-concurrent", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
    postServerFunction(id, { orderId: "rpc-order-cancel-concurrent", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ]);
  const concurrentCancelErrors = concurrentCancellations.filter((attempt) => attempt.status === "rejected").map((attempt) => String(attempt.reason));
  if (concurrentCancelErrors.length) throw new Error("Concurrent cancellation requests failed at transport: " + JSON.stringify(concurrentCancelErrors));
  const concurrentCancelResults = concurrentCancellations.map((attempt) => attempt.value);
  if (concurrentCancelResults.some((result) => result.response.status >= 500 || !(result.okValue?.t === 2 && [2, 3].includes(result.okValue?.s)))) {
    throw new Error("Concurrent cancellation returned an unexpected HTTP/RPC result: " + JSON.stringify(concurrentCancelResults.map((result) => ({ status: result.response.status, ok: result.okValue, body: result.body.slice(0, 700) }))));
  }
  // Both requests are acknowledged: one commits; the overlapping retry is
  // accepted only after the actor-bound persisted cancellation proves replay.
  const concurrentCancelAcknowledgements = concurrentCancelResults.filter((result) => isSuccessfulServerFunctionResult(result)).length;
  const concurrentCancelState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-cancel-concurrent')||'|'||(SELECT stock FROM products WHERE id='rpc-product-cancel-concurrent')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-cancel-concurrent') AS state FROM orders WHERE id='rpc-order-cancel-concurrent';"]);
  if (concurrentCancelAcknowledgements !== 2 || !concurrentCancelState.includes("cancelled|1|3|0")) {
    throw new Error("Concurrent cancellation did not acknowledge both identical requests while preserving one stock restore and one event: acknowledgements=" + concurrentCancelAcknowledgements + "; state=" + concurrentCancelState);
  }
  console.log("[http-rpc-security] concurrent duplicate cancellation preserved one terminal winner and one stock restoration.");

  // Drop only the client-facing response after capturing the complete
  // upstream response. This proves the Worker actually handled the request;
  // a proxy/socket failure before the handler must not masquerade as a
  // successful response-loss replay scenario.
  let fulfillmentUpstreamResponse = null;
  responseDropProxy = createServer((incoming, outgoing) => {
    const upstream = httpRequest({
      hostname: "127.0.0.1",
      port: 8803,
      path: incoming.url,
      method: incoming.method,
      headers: { ...incoming.headers, host: "127.0.0.1:8803" },
    }, (upstreamResponse) => {
      const chunks = [];
      upstreamResponse.setEncoding("utf8");
      upstreamResponse.on("data", (chunk) => chunks.push(chunk));
      upstreamResponse.on("end", () => {
        fulfillmentUpstreamResponse = {
          status: upstreamResponse.statusCode ?? 0,
          body: chunks.join(""),
        };
        outgoing.destroy();
        responseDropProxy.close();
      });
    });
    upstream.setTimeout(15000, () => upstream.destroy(new Error("HTTP/RPC response-drop proxy upstream timed out.")));
    incoming.on("aborted", () => upstream.destroy());
    upstream.on("error", (error) => {
      fulfillmentUpstreamResponse = { status: 0, body: "upstream transport error: " + String(error) };
      outgoing.destroy();
      if (responseDropProxy?.listening) responseDropProxy.close();
    });
    incoming.pipe(upstream);
  });
  const fulfillmentResponseDropClosed = new Promise((resolve) => responseDropProxy.once("close", resolve));
  await new Promise((resolve, reject) => {
    responseDropProxy.once("error", reject);
    responseDropProxy.listen(0, "127.0.0.1", resolve);
  });
  const fulfillmentProxyAddress = responseDropProxy.address();
  if (!fulfillmentProxyAddress || typeof fulfillmentProxyAddress === "string") throw new Error("Fulfillment response-drop proxy did not bind a TCP port.");
  let fulfillmentResponseWasDropped = false;
  try {
    await postServerFunction(id, { orderId: "rpc-order-fulfill", status: "fulfilled" }, {
      endpoint: "http://127.0.0.1:" + fulfillmentProxyAddress.port,
      cookie: "swenetr_session=rpc-session-merchant-a",
    });
  } catch {
    fulfillmentResponseWasDropped = true;
  }
  if (!fulfillmentResponseWasDropped) throw new Error("Fulfillment response-loss proxy unexpectedly delivered the response.");
  await fulfillmentResponseDropClosed;
  responseDropProxy = undefined;
  let fulfillmentUpstreamWire;
  try { fulfillmentUpstreamWire = JSON.parse(fulfillmentUpstreamResponse?.body ?? ""); } catch { fulfillmentUpstreamWire = null; }
  const fulfillmentUpstreamResult = {
    response: { status: fulfillmentUpstreamResponse?.status ?? 0 },
    body: fulfillmentUpstreamResponse?.body ?? "",
    wire: fulfillmentUpstreamWire,
    okValue: decodeOkValue(fulfillmentUpstreamWire),
  };
  if (!isSuccessfulServerFunctionResult(fulfillmentUpstreamResult)) {
    throw new Error("Response-drop proxy did not observe a successful upstream fulfillment before disconnecting the client: HTTP "
      + fulfillmentUpstreamResult.response.status + " " + fulfillmentUpstreamResult.body.slice(0, 1200));
  }
  const fulfillmentReplayStateQuery = "SELECT o.status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id=o.id)||'|'||COALESCE((SELECT stock FROM products WHERE id='rpc-product-fulfill'),-1)||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id=o.id)||'|'||COALESCE((SELECT gross_minor FROM commission_allocations WHERE order_id=o.id),-1)||'|'||COALESCE((SELECT commission_minor FROM commission_allocations WHERE order_id=o.id),-1)||'|'||COALESCE((SELECT project_share_minor FROM commission_allocations WHERE order_id=o.id),-1)||'|'||COALESCE((SELECT referral_tree_share_minor FROM commission_allocations WHERE order_id=o.id),-1)||'|'||COALESCE((SELECT transaction_referral_share_minor FROM commission_allocations WHERE order_id=o.id),-1)||'|'||COALESCE((SELECT association_pool_minor FROM commission_allocations WHERE order_id=o.id),-1)||'|'||COALESCE((SELECT currency FROM commission_allocations WHERE order_id=o.id),'missing')||'|'||(SELECT COALESCE(SUM(r.amount_minor),0) FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id=o.id AND r.bucket_key='referral')||'|'||(SELECT COALESCE(SUM(r.amount_minor),0) FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id=o.id AND r.bucket_key='association')||'|'||(SELECT COALESCE(SUM(b.amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id=o.id AND event_type='commission_allocated')||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM stockout_route_fulfilled_evidence WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.order_id=o.id AND ca.component_key='project')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.order_id=o.id AND ca.component_key='referral_tree')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.order_id=o.id AND ca.component_key='transaction_referral')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.order_id=o.id AND ca.component_key='association')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca JOIN commission_allocations a ON a.id=ca.allocation_id WHERE a.order_id=o.id AND (ca.status<>'held' OR ca.currency<>a.currency OR ca.rule_version<>a.rule_version OR ca.idempotency_key<>'commission:' || a.id || ':' || ca.component_key OR (ca.component_key='project' AND ca.amount_tahawy<>a.project_share_tahawy) OR (ca.component_key='referral_tree' AND ca.amount_tahawy<>a.referral_tree_share_tahawy) OR (ca.component_key='transaction_referral' AND ca.amount_tahawy<>a.transaction_referral_share_tahawy) OR (ca.component_key='association' AND ca.amount_tahawy<>a.association_share_tahawy) OR ca.component_key NOT IN ('project','referral_tree','transaction_referral','association')))||'|'||(SELECT COUNT(*) FROM order_events WHERE event_type='fulfillment_guard' AND actor_user_id='rpc-merchant-a') AS state FROM orders o WHERE o.id='rpc-order-fulfill';";
  const fulfilledStateBeforeValue = runD1ScalarState(fulfillmentReplayStateQuery);
  const fulfilled = await postServerFunction(id, { orderId: "rpc-order-fulfill", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (fulfilled.response.status >= 500 || !isSuccessfulServerFunctionResult(fulfilled)) {
    throw new Error("Owning merchant could not fulfill its accepted order through RPC: HTTP " + fulfilled.response.status + " " + fulfilled.body.slice(0, 1000));
  }
  const fulfilledStateAfterValue = runD1ScalarState(fulfillmentReplayStateQuery);
  const fulfilledState = fulfilledStateAfterValue;
  if (fulfilledStateBeforeValue !== fulfilledStateAfterValue) {
    throw new Error("Fulfillment retry after dropped response changed the committed order, commission, reserve, surplus, component, event, or inventory state: before=" + fulfilledStateBeforeValue + " after=" + fulfilledStateAfterValue);
  }
  const fulfilledReplayFields = fulfilledStateAfterValue?.split("|") ?? [];
  const fulfilledReplayLedgerCounts = fulfilledReplayFields.slice(16, 28).map((value) => Number.parseInt(value, 10));
  const fulfilledReplayComponentCounts = fulfilledReplayFields.slice(28, 32).map((value) => Number.parseInt(value, 10));
  const invalidFulfilledReplayComponentCount = Number.parseInt(fulfilledReplayFields[32] ?? "NaN", 10);
  const fulfilledReplayGuardCount = Number.parseInt(fulfilledReplayFields[33] ?? "NaN", 10);
  if (Number.parseInt(fulfilledReplayFields[15] ?? "NaN", 10) !== 1
    || fulfilledReplayLedgerCounts.length !== 12
    || fulfilledReplayLedgerCounts.some((count) => !Number.isInteger(count) || count < 0)
    || fulfilledReplayComponentCounts.length !== 4
    || fulfilledReplayComponentCounts.some((count) => count !== 1)
    || invalidFulfilledReplayComponentCount !== 0
    || fulfilledReplayGuardCount !== 0) {
    throw new Error("Fulfillment response-loss replay did not preserve unique commission event/child ledgers, exactly four valid component accruals, or a zero guard-sentinel count: " + fulfilledState);
  }
  if (!fulfilledState.includes("fulfilled|1|4|1|1000|25|13|5|5|2|EGP|10|2|0|4")) {
    throw new Error("Fulfillment commission split/reserves/component accruals did not reconcile exactly: " + fulfilledState);
  }
  const fulfilledRetry = await postServerFunction(id, { orderId: "rpc-order-fulfill", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (fulfilledRetry.response.status >= 500 || !isRejectedServerFunctionResult(fulfilledRetry)) {
    throw new Error("Repeated fulfillment was not rejected: HTTP " + fulfilledRetry.response.status + " " + fulfilledRetry.body.slice(0, 800));
  }
  const fulfilledRetryState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-fulfill')||'|'||(SELECT stock FROM products WHERE id='rpc-product-fulfill')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-fulfill') AS state FROM orders WHERE id='rpc-order-fulfill';"]);
  if (!fulfilledRetryState.includes("fulfilled|1|4|1")) throw new Error("Fulfillment retry duplicated allocation/event or changed stock: " + fulfilledRetryState);
  console.log("[http-rpc-security] fulfillment created one commission allocation; retry was idempotently denied.");

  const previewStateQuery = "SELECT (SELECT group_concat(v,';') FROM (SELECT id||':'||status||':'||commission_basis_minor AS v FROM orders ORDER BY id))||'#'||(SELECT group_concat(v,';') FROM (SELECT id||':'||gross_minor||':'||commission_minor||':'||project_share_minor||':'||referral_share_minor||':'||association_pool_minor||':'||status AS v FROM commission_allocations ORDER BY id))||'#'||(SELECT group_concat(v,';') FROM (SELECT id||':'||allocation_id||':'||bucket_key||':'||amount_minor||':'||reason||':'||status AS v FROM commission_reserves ORDER BY id))||'#'||(SELECT group_concat(v,';') FROM (SELECT id||':'||allocation_id||':'||component_key||':'||amount_tahawy||':'||status AS v FROM commission_component_accruals ORDER BY id))||'#'||(SELECT group_concat(v,';') FROM (SELECT id||':'||amount_minor||':'||status AS v FROM referral_tree_rewards ORDER BY id))||'#'||(SELECT group_concat(v,';') FROM (SELECT id||':'||amount_minor||':'||status AS v FROM transaction_referral_rewards ORDER BY id))||'#'||(SELECT group_concat(v,';') FROM (SELECT id||':'||allocation_id||':'||bucket_key||':'||amount_minor||':'||reason AS v FROM budget_surplus_entries ORDER BY id))||'#'||(SELECT group_concat(v,';') FROM (SELECT id||':'||allocation_id||':'||component_key||':'||amount_tahawy||':'||reason AS v FROM budget_surplus_tahawy_entries ORDER BY id))||'#'||(SELECT group_concat(v,';') FROM (SELECT id||':'||allocation_id||':'||reserve_id||':'||status||':'||COALESCE(committed_at,'') AS v FROM commission_referral_settlements ORDER BY id))||'#'||(SELECT group_concat(v,';') FROM (SELECT id||':'||settlement_id||':'||allocation_id||':'||reserve_id||':'||component_key||':'||destination_kind||':'||destination_id||':'||amount_minor AS v FROM commission_reserve_reclassifications ORDER BY id));";
  const previewStateBefore = runD1ScalarValue(previewStateQuery);
  const routeReplayStateQuery = (orderId) => "SELECT o.status||'|'||COALESCE((SELECT v.state||':'||v.payload_sha256 FROM commission_pending_vault v WHERE v.order_id=o.id LIMIT 1),'none')||'|'||(SELECT COUNT(*) FROM stockout_route_vault_fulfilled_evidence e WHERE e.order_id=o.id)||'|'||COALESCE((SELECT s.status||':'||s.path_snapshot_sha256||':'||hex(s.path_snapshot_json) FROM stockout_route_chain_sessions s WHERE s.order_id=o.id LIMIT 1),'none')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events e WHERE e.order_id=o.id AND e.to_status='fulfilled')||'|'||(SELECT COUNT(*) FROM order_events e WHERE e.order_id=o.id AND e.event_type='cancelled')||'|'||COALESCE((SELECT p.stock FROM products p WHERE p.id=(SELECT i.receiving_product_id FROM stockout_route_order_intents i WHERE i.order_id=o.id)),-1) FROM orders o WHERE o.id='" + orderId + "';";
  const routeReplayState = (orderId) => runD1ScalarValue(routeReplayStateQuery(orderId));
  const sqlLiteral = (value) => value === null ? "NULL" : "'" + String(value).replace(/'/g,"''") + "'";
  const nonOwnerReferralPreview = await postServerFunction(referralEvidencePreviewId, { orderId: "rpc-order-fulfill" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (nonOwnerReferralPreview.response.status >= 500
    || !serverFunctionPayloadText(nonOwnerReferralPreview).includes("معاينة أدلة تسوية الإحالات متاحة لصاحب المشروع فقط")
    || serverFunctionPayloadText(nonOwnerReferralPreview).includes("readOnly")) {
    throw new Error("Non-owner was not denied the private referral evidence preview: " + nonOwnerReferralPreview.body.slice(0, 900));
  }
  const ownerReferralPreview = await postServerFunction(referralEvidencePreviewId, { orderId: "rpc-order-fulfill" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (ownerReferralPreview.response.status >= 500 || !serverFunctionPayloadText(ownerReferralPreview).includes("readOnly")
    || !serverFunctionPayloadText(ownerReferralPreview).includes("settlementExecuted")) {
    throw new Error("Configured owner could not read the read-only referral evidence preview: " + ownerReferralPreview.body.slice(0, 1200));
  }
  const ownerReferralPreviewRetry = await postServerFunction(referralEvidencePreviewId, { orderId: "rpc-order-fulfill" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  const previewDigest = ownerReferralPreview.okValue?.v?.evidenceSha256;
  const retryPreviewDigest = ownerReferralPreviewRetry.okValue?.v?.evidenceSha256;
  if (!/^[0-9a-f]{64}$/.test(previewDigest ?? "") || retryPreviewDigest !== previewDigest) {
    throw new Error("Repeated read-only referral preview was not deterministic: first=" + ownerReferralPreview.body.slice(0, 900) + " retry=" + ownerReferralPreviewRetry.body.slice(0, 900));
  }
  const oneHopRouteStateBeforePreview = routeReplayState(routedOrderId);
  const multiHopRouteStateBeforePreview = routeReplayState(multiHopOrderId);
  const oneHopReferralPreview = await postServerFunction(referralEvidencePreviewId, { orderId: routedOrderId }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (oneHopReferralPreview.response.status >= 500 || !serverFunctionPayloadText(oneHopReferralPreview).includes("allocation_mismatch")
    || serverFunctionPayloadText(oneHopReferralPreview).includes("readOnly")) {
    throw new Error("Pending-vault one-hop route was incorrectly treated as an allocation-backed settlement preview: " + oneHopReferralPreview.body.slice(0, 1200));
  }
  const multiHopReferralPreview = await postServerFunction(referralEvidencePreviewId, { orderId: multiHopOrderId }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (multiHopReferralPreview.response.status >= 500 || !serverFunctionPayloadText(multiHopReferralPreview).includes("allocation_mismatch")
    || serverFunctionPayloadText(multiHopReferralPreview).includes("readOnly")) {
    throw new Error("Pending-vault multi-hop route was incorrectly treated as an allocation-backed settlement preview: " + multiHopReferralPreview.body.slice(0, 1200));
  }
  const previewStateAfterValidReads = runD1ScalarValue(previewStateQuery);
  if (previewStateAfterValidReads !== previewStateBefore) {
    throw new Error("Valid read-only referral previews changed financial facts: before=" + previewStateBefore + " after=" + previewStateAfterValidReads);
  }
  if (routeReplayState(routedOrderId) !== oneHopRouteStateBeforePreview
    || routeReplayState(multiHopOrderId) !== multiHopRouteStateBeforePreview) {
    throw new Error("Pending-vault referral preview changed route, inventory, evidence or journey state.");
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version) VALUES ('rpc-preview-held-edge','rpc-merchant-b','rpc-customer-a','TEST-HELD','held','referral-tree-v1-parent-half-child');"]);
  const heldAncestryStateBefore = runD1ScalarValue(previewStateQuery);
  const heldAncestryPreview = await postServerFunction(referralEvidencePreviewId, { orderId: "rpc-order-fulfill" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (heldAncestryPreview.response.status >= 500 || !serverFunctionPayloadText(heldAncestryPreview).includes("attribution_invalid")
    || serverFunctionPayloadText(heldAncestryPreview).includes("readOnly")) {
    throw new Error("Held registration ancestry was not rejected by the evidence preview: " + heldAncestryPreview.body.slice(0, 1200));
  }
  const heldAncestryStateAfter = runD1ScalarValue(previewStateQuery);
  if (heldAncestryStateAfter !== heldAncestryStateBefore) throw new Error("Rejected held-ancestry preview changed financial facts.");
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "DROP TRIGGER trg_referral_tree_edge_no_delete; DELETE FROM referral_tree_edges WHERE id='rpc-preview-held-edge';"]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,rule_version) VALUES ('rpc-preview-verified-edge','rpc-merchant-b','rpc-customer-a','TEST-VERIFIED','verified','referral-tree-v1-parent-half-child');"]);
  const verifiedAncestryStateBefore = runD1ScalarValue(previewStateQuery);
  const verifiedAncestryPreview = await postServerFunction(referralEvidencePreviewId, { orderId: "rpc-order-fulfill" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  const verifiedAncestryPreviewRetry = await postServerFunction(referralEvidencePreviewId, { orderId: "rpc-order-fulfill" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (verifiedAncestryPreview.response.status >= 500 || !serverFunctionPayloadText(verifiedAncestryPreview).includes("readOnly")
    || !serverFunctionPayloadText(verifiedAncestryPreview).includes('"weight":"1"')
    || serverFunctionPayloadText(verifiedAncestryPreview) !== serverFunctionPayloadText(verifiedAncestryPreviewRetry)) {
    throw new Error("Verified ancestry preview did not serialize BigInt weights or remain deterministic: " + verifiedAncestryPreview.body.slice(0, 1400));
  }
  const verifiedAncestryStateAfter = runD1ScalarValue(previewStateQuery);
  if (verifiedAncestryStateAfter !== verifiedAncestryStateBefore) throw new Error("Verified-ancestry preview changed financial facts.");
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "DELETE FROM referral_tree_edges WHERE id='rpc-preview-verified-edge';"]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "DROP TRIGGER trg_commission_reserves_financial_facts_immutable; UPDATE commission_reserves SET amount_minor=amount_minor+1 WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='rpc-order-fulfill') AND bucket_key='referral';"]);
  const tamperedReserveStateBefore = runD1ScalarValue(previewStateQuery);
  const tamperedReservePreview = await postServerFunction(referralEvidencePreviewId, { orderId: "rpc-order-fulfill" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (tamperedReservePreview.response.status >= 500 || !serverFunctionPayloadText(tamperedReservePreview).includes("reserve_mismatch")
    || serverFunctionPayloadText(tamperedReservePreview).includes("readOnly")) {
    throw new Error("Tampered referral reserve amount was not rejected: " + tamperedReservePreview.body.slice(0, 1200));
  }
  const tamperedReserveStateAfter = runD1ScalarValue(previewStateQuery);
  if (tamperedReserveStateAfter !== tamperedReserveStateBefore) {
    throw new Error("Rejected tampered-reserve preview changed financial facts.");
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "DROP TRIGGER trg_commission_component_accrual_facts_immutable; UPDATE commission_component_accruals SET idempotency_key='tampered-component-key' WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='rpc-order-fulfill') AND component_key='referral_tree';"]);
  const tamperedAccrualStateBefore = runD1ScalarValue(previewStateQuery);
  const tamperedAccrualPreview = await postServerFunction(referralEvidencePreviewId, { orderId: "rpc-order-fulfill" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (tamperedAccrualPreview.response.status >= 500 || !serverFunctionPayloadText(tamperedAccrualPreview).includes("component_accrual_mismatch")
    || serverFunctionPayloadText(tamperedAccrualPreview).includes("readOnly")) {
    throw new Error("Tampered referral component idempotency key was not rejected: " + tamperedAccrualPreview.body.slice(0, 1200));
  }
  const tamperedAccrualStateAfter = runD1ScalarValue(previewStateQuery);
  if (tamperedAccrualStateAfter !== tamperedAccrualStateBefore) {
    throw new Error("Rejected tampered-accrual preview changed financial facts.");
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE commission_component_accruals SET idempotency_key='commission:' || allocation_id || ':referral_tree' WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='rpc-order-fulfill') AND component_key='referral_tree'; UPDATE commission_component_accruals SET idempotency_key='tampered-project-key' WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='rpc-order-fulfill') AND component_key='project';"]);
  const tamperedNonReferralAccrualStateBefore = runD1ScalarValue(previewStateQuery);
  const tamperedNonReferralAccrualPreview = await postServerFunction(referralEvidencePreviewId, { orderId: "rpc-order-fulfill" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (tamperedNonReferralAccrualPreview.response.status >= 500 || !serverFunctionPayloadText(tamperedNonReferralAccrualPreview).includes("component_accrual_mismatch")
    || serverFunctionPayloadText(tamperedNonReferralAccrualPreview).includes("readOnly")) {
    throw new Error("Tampered project commission accrual was not rejected by the evidence preview: " + tamperedNonReferralAccrualPreview.body.slice(0, 1200));
  }
  const tamperedNonReferralAccrualStateAfter = runD1ScalarValue(previewStateQuery);
  if (tamperedNonReferralAccrualStateAfter !== tamperedNonReferralAccrualStateBefore) {
    throw new Error("Rejected tampered non-referral accrual preview changed financial facts.");
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE commission_component_accruals SET idempotency_key='commission:' || allocation_id || ':project' WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='rpc-order-fulfill') AND component_key='project';"]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE commission_component_accruals SET amount_tahawy='1' WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='rpc-order-fulfill') AND component_key='association';"]);
  const tamperedAssociationAccrualStateBefore = runD1ScalarValue(previewStateQuery);
  const tamperedAssociationAccrualPreview = await postServerFunction(referralEvidencePreviewId, { orderId: "rpc-order-fulfill" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (tamperedAssociationAccrualPreview.response.status >= 500 || !serverFunctionPayloadText(tamperedAssociationAccrualPreview).includes("component_accrual_mismatch")
    || serverFunctionPayloadText(tamperedAssociationAccrualPreview).includes("readOnly")) {
    throw new Error("Tampered Association commission accrual was not rejected by the evidence preview: " + tamperedAssociationAccrualPreview.body.slice(0, 1200));
  }
  const tamperedAssociationAccrualStateAfter = runD1ScalarValue(previewStateQuery);
  if (tamperedAssociationAccrualStateAfter !== tamperedAssociationAccrualStateBefore) {
    throw new Error("Rejected tampered Association accrual preview changed financial facts.");
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE commission_component_accruals SET amount_tahawy='0' WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='rpc-order-fulfill') AND component_key='association';"]);
  const routeSessionUpdateGuardSql = runD1ScalarValue("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_session_update_guard';");
  const routeEventNoDeleteSql = runD1ScalarValue("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_chain_event_no_delete';");
  const routeVaultEvidenceInsertGuardSql = runD1ScalarValue("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_vault_fulfilled_evidence_insert_guard';");
  const routeVaultEvidenceNoDeleteSql = runD1ScalarValue("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_stockout_route_vault_fulfilled_evidence_no_delete';");
  const executableTriggerSql = (sql) => sql.trim().endsWith(";") ? sql : sql.trim()+";";
  const multiHopOriginalSnapshotHex = runD1ScalarValue("SELECT hex(path_snapshot_json) FROM stockout_route_chain_sessions WHERE id='" + multiHopJourneyId + "';");
  if (!/^[0-9a-f]+$/i.test(multiHopOriginalSnapshotHex)
    || !routeSessionUpdateGuardSql.startsWith("CREATE TRIGGER")
    || !routeEventNoDeleteSql.startsWith("CREATE TRIGGER")
    || !routeVaultEvidenceInsertGuardSql.startsWith("CREATE TRIGGER")
    || !routeVaultEvidenceNoDeleteSql.startsWith("CREATE TRIGGER")) {
    throw new Error("Could not capture the exact route integrity triggers and original multi-hop snapshot before tamper tests.");
  }

  const multiHopRouteBaseline = routeReplayState(multiHopOrderId);
  const corruptedSnapshotFinancialBefore = runD1ScalarValue(previewStateQuery);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "DROP TRIGGER trg_stockout_route_chain_session_update_guard;"]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "UPDATE stockout_route_chain_sessions SET path_snapshot_json='{}' WHERE order_id='" + multiHopOrderId + "';"]);
  const corruptedSnapshotStateBefore = routeReplayState(multiHopOrderId);
  const corruptedSnapshotReplay = await postServerFunction(id, { orderId: multiHopOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (corruptedSnapshotReplay.response.status >= 500 || !isRejectedServerFunctionResult(corruptedSnapshotReplay)) {
    throw new Error("Pending-vault fulfillment replay accepted a corrupted multi-hop path snapshot: " + corruptedSnapshotReplay.body.slice(0, 1200));
  }
  const corruptedSnapshotStateAfter = routeReplayState(multiHopOrderId);
  if (corruptedSnapshotStateAfter !== corruptedSnapshotStateBefore
    || runD1ScalarValue(previewStateQuery) !== corruptedSnapshotFinancialBefore) {
    throw new Error("Rejected corrupted-snapshot replay changed route or financial state.");
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE stockout_route_chain_sessions SET path_snapshot_json=CAST(X'" + multiHopOriginalSnapshotHex + "' AS TEXT) WHERE order_id='" + multiHopOrderId + "';"]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", executableTriggerSql(routeSessionUpdateGuardSql)]);
  if (routeReplayState(multiHopOrderId) !== multiHopRouteBaseline) throw new Error("Multi-hop snapshot/guard restoration did not reproduce the original route state.");

  const fulfilledEventJson = runD1ScalarValue("SELECT json_object('id',id,'journey_id',journey_id,'order_id',order_id,'from_status',from_status,'to_status',to_status,'idempotency_key',idempotency_key,'note',note,'created_at',created_at) FROM stockout_route_chain_events WHERE order_id='" + routedOrderId + "' AND to_status='fulfilled';");
  const fulfilledEvent = JSON.parse(fulfilledEventJson);
  if (!fulfilledEvent.id || !fulfilledEvent.journey_id || !fulfilledEvent.order_id || !fulfilledEvent.idempotency_key
    || fulfilledEvent.from_status !== "order_pending" || fulfilledEvent.to_status !== "fulfilled") {
    throw new Error("Could not capture the exact append-only fulfilled journey event for the missing-event replay test.");
  }
  const routedOrderRouteBaseline = routeReplayState(routedOrderId);
  const missingEventFinancialBefore = runD1ScalarValue(previewStateQuery);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "DROP TRIGGER trg_stockout_route_chain_event_no_delete;"]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "DELETE FROM stockout_route_chain_events WHERE order_id='" + routedOrderId + "' AND to_status='fulfilled';"]);
  const missingEventStateBefore = routeReplayState(routedOrderId);
  const missingEventReplay = await postServerFunction(id, { orderId: routedOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (missingEventReplay.response.status >= 500 || !isRejectedServerFunctionResult(missingEventReplay)) {
    throw new Error("Pending-vault fulfillment replay accepted a missing append-only fulfilled journey event: " + missingEventReplay.body.slice(0, 1200));
  }
  const missingEventStateAfter = routeReplayState(routedOrderId);
  if (missingEventStateAfter !== missingEventStateBefore
    || runD1ScalarValue(previewStateQuery) !== missingEventFinancialBefore) {
    throw new Error("Rejected missing-event replay changed route or financial state.");
  }
  const restoreEventSql = "INSERT INTO stockout_route_chain_events (id,journey_id,order_id,from_status,to_status,idempotency_key,note,created_at) VALUES ("
    + [fulfilledEvent.id,fulfilledEvent.journey_id,fulfilledEvent.order_id,fulfilledEvent.from_status,fulfilledEvent.to_status,fulfilledEvent.idempotency_key,fulfilledEvent.note,fulfilledEvent.created_at]
      .map(sqlLiteral).join(",") + ");";
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", restoreEventSql]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", executableTriggerSql(routeEventNoDeleteSql)]);
  if (routeReplayState(routedOrderId) !== routedOrderRouteBaseline) throw new Error("Fulfilled journey event/guard restoration did not reproduce the original one-hop route state.");

  const multiHopEvidenceJson = runD1ScalarValue("SELECT json_object('id',id,'vault_id',vault_id,'route_id',route_id,'order_id',order_id,'route_intent_id',route_intent_id,'canonical_product_id',canonical_product_id,'receiving_product_id',receiving_product_id,'receiving_merchant_id',receiving_merchant_id,'journey_id',journey_id,'terminal_hop_id',terminal_hop_id,'path_snapshot_sha256',path_snapshot_sha256,'evidence_at',evidence_at) FROM stockout_route_vault_fulfilled_evidence WHERE order_id='" + multiHopOrderId + "';");
  const multiHopEvidence = JSON.parse(multiHopEvidenceJson);
  if (!multiHopEvidence.id || !multiHopEvidence.vault_id || !multiHopEvidence.route_intent_id || !multiHopEvidence.journey_id) {
    throw new Error("Could not capture the exact pending-vault fulfillment evidence for the missing-evidence replay test.");
  }
  const multiHopEvidenceRouteBaseline = routeReplayState(multiHopOrderId);
  const missingEvidenceFinancialBefore = runD1ScalarValue(previewStateQuery);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "DROP TRIGGER trg_stockout_route_vault_fulfilled_evidence_no_delete; DROP TRIGGER trg_stockout_route_vault_fulfilled_evidence_insert_guard;"]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "DELETE FROM stockout_route_vault_fulfilled_evidence WHERE order_id='" + multiHopOrderId + "';"]);
  const missingEvidenceStateBefore = routeReplayState(multiHopOrderId);
  const missingEvidenceReplay = await postServerFunction(id, { orderId: multiHopOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (missingEvidenceReplay.response.status >= 500 || !isRejectedServerFunctionResult(missingEvidenceReplay)) {
    throw new Error("Pending-vault fulfillment replay accepted missing order-bound vault route evidence: " + missingEvidenceReplay.body.slice(0, 1200));
  }
  const missingEvidenceStateAfter = routeReplayState(multiHopOrderId);
  if (missingEvidenceStateAfter !== missingEvidenceStateBefore
    || runD1ScalarValue(previewStateQuery) !== missingEvidenceFinancialBefore) {
    throw new Error("Rejected missing-vault-evidence replay changed route or financial state.");
  }
  const restoreEvidenceSql = "INSERT INTO stockout_route_vault_fulfilled_evidence (id,vault_id,route_id,order_id,route_intent_id,canonical_product_id,receiving_product_id,receiving_merchant_id,journey_id,terminal_hop_id,path_snapshot_sha256,evidence_at) VALUES ("
    + [multiHopEvidence.id,multiHopEvidence.vault_id,multiHopEvidence.route_id,multiHopEvidence.order_id,multiHopEvidence.route_intent_id,multiHopEvidence.canonical_product_id,multiHopEvidence.receiving_product_id,multiHopEvidence.receiving_merchant_id,multiHopEvidence.journey_id,multiHopEvidence.terminal_hop_id,multiHopEvidence.path_snapshot_sha256,multiHopEvidence.evidence_at]
      .map(sqlLiteral).join(",") + ");";
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", restoreEvidenceSql]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", executableTriggerSql(routeVaultEvidenceInsertGuardSql)]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", executableTriggerSql(routeVaultEvidenceNoDeleteSql)]);
  if (routeReplayState(multiHopOrderId) !== multiHopEvidenceRouteBaseline) throw new Error("Vault route evidence/guard restoration did not reproduce the original multi-hop route state.");
  console.log("[http-rpc-security] pending-vault fulfillment replay rejected corrupted snapshots, missing journey events and missing vault route evidence without state or financial writes; all original triggers and fixture evidence were restored.");
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO commission_referral_settlements (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status) SELECT 'rpc-preview-existing-settlement',a.id,o.id,cr.id,'rpc-preview-existing-settlement',a.currency,'test-only-existing-settlement','preparing' FROM commission_allocations a JOIN orders o ON o.id=a.order_id JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral' WHERE o.id='rpc-order-fulfill' AND o.status='fulfilled' AND a.rule_version='commission-split-v2-50-20-20-10';"]);
  const seededSettlement = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT status FROM commission_referral_settlements WHERE id='rpc-preview-existing-settlement';"]);
  if (!seededSettlement.includes("preparing")) throw new Error("Could not seed a valid preparing referral settlement for the materialization guard test.");
  const existingSettlementStateBefore = runD1ScalarValue(previewStateQuery);
  const existingSettlementPreview = await postServerFunction(referralEvidencePreviewId, { orderId: "rpc-order-fulfill" }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (existingSettlementPreview.response.status >= 500 || !serverFunctionPayloadText(existingSettlementPreview).includes("settlement_already_materialized")
    || serverFunctionPayloadText(existingSettlementPreview).includes("readOnly")) {
    throw new Error("Preview did not fail closed when a referral settlement was already materialized: " + existingSettlementPreview.body.slice(0, 1200));
  }
  const existingSettlementStateAfter = runD1ScalarValue(previewStateQuery);
  if (existingSettlementStateAfter !== existingSettlementStateBefore) {
    throw new Error("Preview against an already materialized settlement changed financial facts.");
  }
  console.log("[http-rpc-security] referral preview refuses to produce a fresh plan when a settlement header already exists.");

  const preparingSettlementMaterialization = await postServerFunction(referralMaterializeId,
    { orderId: "rpc-order-fulfill" },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (preparingSettlementMaterialization.response.status >= 500
    || !serverFunctionPayloadText(preparingSettlementMaterialization).includes("settlement_incomplete")) {
    throw new Error("Materializer did not fail closed for a pre-existing preparing header: " + preparingSettlementMaterialization.body.slice(0, 1000));
  }
  const preparingSettlementMaterializationState = runD1ScalarValue(previewStateQuery);
  if (preparingSettlementMaterializationState !== existingSettlementStateBefore) {
    throw new Error("Materializer changed an incomplete preparing settlement instead of requiring manual reconciliation.");
  }


  // Exercise the first held-entitlement materialization against a separate
  // fulfilled order. The injected destination failure must roll back the
  // header and every earlier reclassification write in the same D1 batch.
  const settlementOrderFulfilled = await postServerFunction(id, {
    orderId: "rpc-order-referral-settlement", status: "fulfilled",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (settlementOrderFulfilled.response.status >= 500
    || !isSuccessfulServerFunctionResult(settlementOrderFulfilled)) {
    throw new Error("Referral-settlement fixture order did not fulfill: " + settlementOrderFulfilled.body.slice(0, 1200));
  }
  const referralMaterializationStateQuery = "SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='referral')||'|'||(SELECT COALESCE(SUM(b.amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='referral')||'|'||(SELECT reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='referral' LIMIT 1)||'|'||(SELECT amount_minor||':'||status FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id=o.id AND r.bucket_key='referral')||'|'||(SELECT COUNT(*) FROM commission_component_accruals c WHERE c.order_id=o.id) AS state FROM orders o WHERE o.id='rpc-order-referral-settlement';";
  const nonOwnerMaterialization = await postServerFunction(referralMaterializeId,
    { orderId: "rpc-order-referral-settlement" },
    { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (nonOwnerMaterialization.response.status >= 500
    || !serverFunctionPayloadText(nonOwnerMaterialization).includes("إنشاء مستحقات الإحالة المعلّقة متاح لصاحب المشروع فقط")) {
    throw new Error("Non-owner could materialize held referral entitlements: " + nonOwnerMaterialization.body.slice(0, 1000));
  }
  const beforeInjectedSettlementFailure = runD1ScalarValue(referralMaterializationStateQuery);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "CREATE TRIGGER rpc_force_referral_settlement_destination_failure BEFORE INSERT ON budget_surplus_entries WHEN NEW.bucket_key='referral' AND NEW.allocation_id=(SELECT id FROM commission_allocations WHERE order_id='rpc-order-referral-settlement') BEGIN SELECT RAISE(ABORT,'forced referral settlement destination failure'); END;"]);
  const failedReferralMaterialization = await postServerFunction(referralMaterializeId,
    { orderId: "rpc-order-referral-settlement" },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (failedReferralMaterialization.response.status >= 500
    || !serverFunctionPayloadText(failedReferralMaterialization).includes("settlement_unverified")) {
    throw new Error("Injected referral destination failure was not safely rejected: " + failedReferralMaterialization.body.slice(0, 1200));
  }
  const afterInjectedSettlementFailure = runD1ScalarValue(referralMaterializationStateQuery);
  if (afterInjectedSettlementFailure !== beforeInjectedSettlementFailure
    || afterInjectedSettlementFailure !== "fulfilled|0|0|0|0|0|0||10:reserved|4") {
    throw new Error("Failed referral settlement left partial header, reclassification, destination, reserve or accrual changes: before=" + beforeInjectedSettlementFailure + " after=" + afterInjectedSettlementFailure);
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "DROP TRIGGER rpc_force_referral_settlement_destination_failure;"]);

  const concurrentMaterializations = await Promise.all([
    postServerFunction(referralMaterializeId, { orderId: "rpc-order-referral-settlement" }, { cookie: "swenetr_session=rpc-session-owner-policy" }),
    postServerFunction(referralMaterializeId, { orderId: "rpc-order-referral-settlement" }, { cookie: "swenetr_session=rpc-session-owner-policy" }),
  ]);
  if (concurrentMaterializations.some((result) => result.response.status >= 500 || !serverFunctionPayloadText(result).includes('"ok":true'))
    || !concurrentMaterializations.some((result) => serverFunctionPayloadText(result).includes('"created":true'))
    || !concurrentMaterializations.some((result) => serverFunctionPayloadText(result).includes('"repeated":true'))) {
    throw new Error("Concurrent referral materialization did not reconcile one create and one exact replay: "
      + concurrentMaterializations.map((result) => result.body.slice(0, 1200)).join(" | "));
  }
  const materializedReferralState = runD1ScalarValue(referralMaterializationStateQuery);
  if (materializedReferralState !== "fulfilled|1|2|0|0|1|10|no_referral_attribution|10:reserved|4") {
    throw new Error("Held referral entitlement materialization did not conserve the full pool or preserve the reserve: " + materializedReferralState);
  }
  const repeatedMaterialization = await postServerFunction(referralMaterializeId,
    { orderId: "rpc-order-referral-settlement" },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (repeatedMaterialization.response.status >= 500 || !serverFunctionPayloadText(repeatedMaterialization).includes('"repeated":true')) {
    throw new Error("Repeated referral materialization was not reconciled to the committed result: " + repeatedMaterialization.body.slice(0, 1200));
  }
  const materializedReferralStateAfterRetry = runD1ScalarValue(referralMaterializationStateQuery);
  if (materializedReferralStateAfterRetry !== materializedReferralState) {
    throw new Error("Referral settlement replay duplicated a held destination or changed the reserve: before=" + materializedReferralState + " after=" + materializedReferralStateAfterRetry);
  }
  console.log("[http-rpc-security] held referral materialization passed owner access, injected atomic rollback, concurrent exact-once creation, replay readback and reserve-preservation checks.");

  const positiveTreeFulfillment = await postServerFunction(id, {
    orderId: "rpc-order-referral-tree-settlement", status: "fulfilled",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (positiveTreeFulfillment.response.status >= 500
    || !isSuccessfulServerFunctionResult(positiveTreeFulfillment)) {
    throw new Error("Verified-ancestry settlement fixture did not fulfill: " + positiveTreeFulfillment.body.slice(0, 1000));
  }
  const positiveTreePreview = await postServerFunction(referralEvidencePreviewId,
    { orderId: "rpc-order-referral-tree-settlement" },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (positiveTreePreview.response.status >= 500
    || !serverFunctionPayloadText(positiveTreePreview).includes('"readOnly":true')
    || !serverFunctionPayloadText(positiveTreePreview).includes('"settlementExecuted":false')) {
    throw new Error("Verified vertical fixture did not pass the owner read-only evidence preview: " + positiveTreePreview.body.slice(0, 1200));
  }
  const positiveTreeLostAck = await postServerFunctionDropResponseAfterHeaders(referralMaterializeId,
    { orderId: "rpc-order-referral-tree-settlement" },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (positiveTreeLostAck.status < 200 || positiveTreeLostAck.status >= 300
    || !positiveTreeLostAck.responseHeadersReceived
    || !positiveTreeLostAck.responseBodyIntentionallyDiscarded) {
    throw new Error("V2 materialization lost-ack fixture did not complete the Worker response before discarding its acknowledgement: " + JSON.stringify(positiveTreeLostAck));
  }
  const positiveTreeMaterialization = await postServerFunction(referralMaterializeId,
    { orderId: "rpc-order-referral-tree-settlement" },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (positiveTreeMaterialization.response.status >= 500
    || !serverFunctionPayloadText(positiveTreeMaterialization).includes('"repeated":true')
    || !serverFunctionPayloadText(positiveTreeMaterialization).includes('"heldTreeRewardCount":1')
    || !serverFunctionPayloadText(positiveTreeMaterialization).includes('"heldTransactionRewardCount":0')
    || !serverFunctionPayloadText(positiveTreeMaterialization).includes('"heldSurplusCount":0')) {
    throw new Error("V2 lost-ack replay did not recover the exact committed held vertical entitlement: " + positiveTreeMaterialization.body.slice(0, 1200));
  }
  const positiveTreeState = runD1ScalarValue("SELECT (SELECT status FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id='rpc-order-referral-tree-settlement')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-referral-tree-settlement')||'|'||(SELECT beneficiary_user_id||':'||child_user_id||':'||depth_from_root||':'||amount_minor||':'||status FROM referral_tree_rewards WHERE order_id='rpc-order-referral-tree-settlement')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id='rpc-order-referral-tree-settlement')||'|'||COALESCE((SELECT amount_minor||':'||reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='rpc-order-referral-tree-settlement' AND b.bucket_key='referral'),'-')||'|'||(SELECT amount_minor||':'||status FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-referral-tree-settlement' AND r.bucket_key='referral')||'|'||(SELECT referral_channel_rule_version FROM commission_allocations WHERE order_id='rpc-order-referral-tree-settlement') AS state;");
  if (positiveTreeState !== "committed|1|rpc-merchant-b:rpc-settlement-positive-customer:0:10:held|0|-|10:reserved|referral-channel-v2-full-share-to-sole-verified-path") {
    throw new Error("Verified vertical referral entitlement, transaction-channel surplus or reserve preservation diverged: " + positiveTreeState);
  }
  let referralChannelRuleMutationRejected = false;
  try {
    runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
      "--command", "UPDATE commission_allocations SET referral_channel_rule_version='referral-channel-v1-fixed-10-10' WHERE order_id='rpc-order-referral-tree-settlement';"]);
  } catch (error) {
    referralChannelRuleMutationRejected = String(error?.stderr ?? error).includes("commission referral channel rule version is immutable");
  }
  if (!referralChannelRuleMutationRejected) {
    throw new Error("Committed allocation referral channel rule version was mutable.");
  }
  console.log("[http-rpc-security] committed referral channel rule version rejected direct SQL mutation.");

  const positiveTreeAudit = await postServerFunction(referralAuditId,
    { orderId: "rpc-order-referral-tree-settlement" },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (positiveTreeAudit.response.status >= 500
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"ok":true')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"readOnly":true')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"status":"committed"')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"conserved":true')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"expectedReferralShareMinor":10')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"reclassifiedMinor":10')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"referralTree":10')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"transactionReferral":0')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"beneficiary_user_id":"rpc-merchant-b"')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"child_user_id":"rpc-settlement-positive-customer"')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"depth_from_root":0')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"amount_minor":10')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"status":"held"')) {
    throw new Error("Owner audit did not verify the exact V2 vertical settlement identity and conservation after lost-ack replay: " + positiveTreeAudit.body.slice(0, 1800));
  }
  if (!serverFunctionPayloadText(positiveTreeAudit).includes('"reserveReleased":false')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"payoutEnabled":false')
    || !serverFunctionPayloadText(positiveTreeAudit).includes('"liveCurrencyMoved":false')) {
    throw new Error("V2 owner audit did not preserve the held-only financial boundary: " + positiveTreeAudit.body.slice(0, 1200));
  }
  const positiveTreeStateAfterAudit = runD1ScalarValue("SELECT (SELECT status FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id='rpc-order-referral-tree-settlement')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-referral-tree-settlement')||'|'||(SELECT beneficiary_user_id||':'||child_user_id||':'||depth_from_root||':'||amount_minor||':'||status FROM referral_tree_rewards WHERE order_id='rpc-order-referral-tree-settlement')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id='rpc-order-referral-tree-settlement')||'|'||COALESCE((SELECT amount_minor||':'||reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='rpc-order-referral-tree-settlement' AND b.bucket_key='referral'),'-')||'|'||(SELECT amount_minor||':'||status FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-referral-tree-settlement' AND r.bucket_key='referral')||'|'||(SELECT referral_channel_rule_version FROM commission_allocations WHERE order_id='rpc-order-referral-tree-settlement') AS state;");
  if (positiveTreeStateAfterAudit !== positiveTreeState) {
    throw new Error("Read-only V2 owner audit changed vertical settlement or reserve facts: before=" + positiveTreeState + " after=" + positiveTreeStateAfterAudit);
  }
  let verticalAttributionMutationRejected = false;
  try {
    runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
      "--command", "UPDATE referral_tree_rewards SET beneficiary_user_id='rpc-merchant-c' WHERE order_id='rpc-order-referral-tree-settlement';"]);
  } catch (error) {
    verticalAttributionMutationRejected = String(error?.stderr ?? error).includes("v2 referral tree beneficiary and attribution evidence are immutable");
  }
  if (!verticalAttributionMutationRejected) {
    throw new Error("D1 migration 0249 did not reject a committed V2 vertical beneficiary reassignment.");
  }

  const positiveTreeReplay = await postServerFunction(referralMaterializeId,
    { orderId: "rpc-order-referral-tree-settlement" },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (positiveTreeReplay.response.status >= 500 || !serverFunctionPayloadText(positiveTreeReplay).includes('"repeated":true')) {
    throw new Error("Positive tree settlement replay did not return the exact committed result: " + positiveTreeReplay.body.slice(0, 1000));
  }
  console.log("[http-rpc-security] verified vertical referral beneficiary was materialized as a held reward with immediate-child identity; transaction component was separately conserved to Budget Surplus.");

  const routedSettlementJourneyKey = "10000000-0000-4000-8000-000000000079";
  const routedSettlementJourneyStart = await postServerFunction(findRpcId("startStockoutRouteJourney"), {
    routeId: persistedRouteId,
    terminalRouteId: persistedRouteId,
    idempotencyKey: routedSettlementJourneyKey,
  });
  if (routedSettlementJourneyStart.response.status >= 500
    || !isSuccessfulServerFunctionResult(routedSettlementJourneyStart)) {
    throw new Error("Could not start the routed-settlement journey: "
      + routedSettlementJourneyStart.body.slice(0, 900));
  }
  const routedSettlementJourneyOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'JOURNEY_ID='||id||'=END' FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + routedSettlementJourneyKey + "';"]);
  const routedSettlementJourneyId = routedSettlementJourneyOutput.match(/JOURNEY_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!routedSettlementJourneyId) throw new Error("Could not recover the routed-settlement journey ID: " + routedSettlementJourneyOutput);

  const routedSettlementCheckout = await postOrder({
    productId: "rpc-product-stockout-receiver",
    stockoutRouteId: persistedRouteId,
    journeyId: routedSettlementJourneyId,
    customerName: "Routed Referral Settlement Customer",
    phone: "01000000040",
    address: "Local routed settlement test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: "10000000-0000-4000-8000-000000000040",
  }, { cookie: "swenetr_session=rpc-session-settlement-customer" });
  if (routedSettlementCheckout.response.status >= 500 || routedSettlementCheckout.okValue?.s !== 2) {
    throw new Error("Routed settlement order was not created through the real checkout path: " + routedSettlementCheckout.body.slice(0, 1000));
  }
  const routedSettlementOrderOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000040';"]);
  const routedSettlementOrderId = routedSettlementOrderOutput.match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!routedSettlementOrderId) throw new Error("Could not recover the routed settlement order ID: " + routedSettlementOrderOutput);
  const routedOrderTreeRule = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT referral_tree_rule_version FROM orders WHERE id='" + routedSettlementOrderId + "';"]);
  if (!routedOrderTreeRule.includes("registration-tree-v1-child-double-parent")) {
    throw new Error("New checkout did not snapshot the final 1:2:4 root-to-nearest registration weighting rule: " + routedOrderTreeRule);
  }
  const routedSettlementFulfillment = await postServerFunction(id,
    { orderId: routedSettlementOrderId, status: "fulfilled" },
    { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (routedSettlementFulfillment.response.status >= 500 || routedSettlementFulfillment.okValue?.s !== 2) {
    throw new Error("Receiving merchant could not fulfill the routed settlement order: " + routedSettlementFulfillment.body.slice(0, 1000));
  }
  const routedAllocationTreeRule = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT o.referral_tree_rule_version||'|'||a.referral_tree_rule_version FROM orders o JOIN commission_allocations a ON a.order_id=o.id WHERE o.id='" + routedSettlementOrderId + "';"]);
  if (!routedAllocationTreeRule.includes("registration-tree-v1-child-double-parent|registration-tree-v1-child-double-parent")) {
    throw new Error("Fulfillment allocation did not preserve the order's immutable final 1:2:4 tree-weighting snapshot: " + routedAllocationTreeRule);
  }
  const routedSettlementMaterialization = await postServerFunction(referralMaterializeId,
    { orderId: routedSettlementOrderId },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (routedSettlementMaterialization.response.status >= 500
    || !serverFunctionPayloadText(routedSettlementMaterialization).includes('"heldTransactionRewardCount":1')
    || !serverFunctionPayloadText(routedSettlementMaterialization).includes('"heldTreeRewardCount":0')) {
    throw new Error("Verified one-hop route attribution did not produce one horizontal held reward: " + routedSettlementMaterialization.body.slice(0, 1200));
  }
  const routedSettlementState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT status FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id='" + routedSettlementOrderId + "')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='" + routedSettlementOrderId + "')||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE order_id='" + routedSettlementOrderId + "')||'|'||(SELECT beneficiary_merchant_id||':'||referred_to_merchant_id||':'||amount_minor||':'||status FROM transaction_referral_rewards WHERE order_id='" + routedSettlementOrderId + "')||'|'||COALESCE((SELECT amount_minor||':'||reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='" + routedSettlementOrderId + "' AND b.bucket_key='referral'),'-')||'|'||(SELECT amount_minor||':'||status FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='" + routedSettlementOrderId + "' AND r.bucket_key='referral') AS state;"]);
  if (!routedSettlementState.includes("committed|1|0|rpc-merchant-a:rpc-merchant-b:10:held|-|10:reserved")) {
    throw new Error("Horizontal route reward did not credit the origin merchant, exclude the executing merchant, or conserve the remaining tree pool: " + routedSettlementState);
  }
  let horizontalAttributionMutationRejected = false;
  try {
    runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
      "--command", "UPDATE transaction_referral_rewards SET referred_to_merchant_id='rpc-merchant-c' WHERE order_id='" + routedSettlementOrderId + "';"]);
  } catch (error) {
    horizontalAttributionMutationRejected = String(error?.stderr ?? error).includes("v2 transaction referral beneficiary and eligibility evidence are immutable");
  }
  if (!horizontalAttributionMutationRejected) {
    throw new Error("D1 migration 0249 did not reject a committed V2 horizontal referred-to merchant reassignment.");
  }
  const routedSettlementReplay = await postServerFunction(referralMaterializeId,
    { orderId: routedSettlementOrderId },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (routedSettlementReplay.response.status >= 500 || !serverFunctionPayloadText(routedSettlementReplay).includes('"repeated":true')) {
    throw new Error("Routed horizontal referral settlement replay was not idempotent: " + routedSettlementReplay.body.slice(0, 1000));
  }
  console.log("[http-rpc-security] one-hop route settlement credited the original merchant, excluded the executing merchant, held the reward, and conserved the separate tree pool.");

  const intermediateStockBeforeJourney = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT stock FROM products WHERE id='rpc-product-stockout-receiver';"]);
  const intermediateStockValue = Number(intermediateStockBeforeJourney.match(/(?:^|\\n)\s*(\\d+)\s*(?:\\n|$)/)?.[1] ?? intermediateStockBeforeJourney.match(/\\b(\\d+)\\b/)?.[1]);
  if (!Number.isSafeInteger(intermediateStockValue) || intermediateStockValue < 0) {
    throw new Error("Could not capture the intermediate listing stock before the multi-hop settlement fixture: " + intermediateStockBeforeJourney);
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE products SET stock=0 WHERE id='rpc-product-stockout-receiver';"]);
  const settlementMultiHopStartKey = "10000000-0000-4000-8000-000000000042";
  const settlementMultiHopStart = await postServerFunction(startJourneyId, {
    routeId: persistedRouteId,
    terminalRouteId: downstreamRouteId,
    idempotencyKey: settlementMultiHopStartKey,
  });
  if (settlementMultiHopStart.response.status >= 500 || settlementMultiHopStart.okValue?.s !== 2) {
    throw new Error("Could not create an independent A-to-B-to-C settlement journey: " + settlementMultiHopStart.body.slice(0, 1200));
  }
  const settlementMultiHopJourneyOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'JOURNEY_ID='||id||'=END' FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + settlementMultiHopStartKey + "';"]);
  const settlementMultiHopJourneyId = settlementMultiHopJourneyOutput.match(/JOURNEY_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!settlementMultiHopJourneyId) throw new Error("Could not recover the independent multi-hop journey ID: " + settlementMultiHopJourneyOutput);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE products SET stock=" + intermediateStockValue + " WHERE id='rpc-product-stockout-receiver';"]);
  const settlementMultiHopCheckout = await postOrder({
    productId: "rpc-product-stockout-receiver-c",
    stockoutRouteId: persistedRouteId,
    journeyId: settlementMultiHopJourneyId,
    customerName: "Multi-hop Referral Settlement Customer",
    phone: "01000000041",
    address: "Local multi-hop settlement test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: "10000000-0000-4000-8000-000000000043",
  }, { cookie: "swenetr_session=rpc-session-settlement-customer" });
  if (settlementMultiHopCheckout.response.status >= 500 || settlementMultiHopCheckout.okValue?.s !== 2) {
    throw new Error("Multi-hop A-to-B-to-C settlement checkout failed: " + settlementMultiHopCheckout.body.slice(0, 1200));
  }
  const settlementMultiHopOrderOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000043';"]);
  const settlementMultiHopOrderId = settlementMultiHopOrderOutput.match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!settlementMultiHopOrderId) throw new Error("Could not recover the multi-hop settlement order ID: " + settlementMultiHopOrderOutput);
  const settlementMultiHopFulfillment = await postServerFunction(id,
    { orderId: settlementMultiHopOrderId, status: "fulfilled" },
    { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (settlementMultiHopFulfillment.response.status >= 500 || settlementMultiHopFulfillment.okValue?.s !== 2) {
    throw new Error("Final merchant C could not fulfill the multi-hop settlement order: " + settlementMultiHopFulfillment.body.slice(0, 1000));
  }
  const settlementMultiHopMaterialization = await postServerFunction(referralMaterializeId,
    { orderId: settlementMultiHopOrderId },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (settlementMultiHopMaterialization.response.status >= 500
    || !serverFunctionPayloadText(settlementMultiHopMaterialization).includes('"heldTransactionRewardCount":2')
    || !serverFunctionPayloadText(settlementMultiHopMaterialization).includes('"heldTreeRewardCount":0')) {
    throw new Error("A-to-B-to-C settlement did not materialize exactly two prior-merchant rewards: " + settlementMultiHopMaterialization.body.slice(0, 1200));
  }
  const settlementMultiHopState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT status FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "')||'|'||(SELECT group_concat(v,';') FROM (SELECT beneficiary_merchant_id||':'||referred_to_merchant_id||':'||amount_minor||':'||status AS v FROM transaction_referral_rewards WHERE order_id='" + settlementMultiHopOrderId + "' ORDER BY beneficiary_merchant_id))||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id='" + settlementMultiHopOrderId + "' AND beneficiary_merchant_id='rpc-merchant-c')||'|'||(SELECT amount_minor||':'||reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "' AND b.bucket_key='referral')||'|'||(SELECT amount_minor||':'||status FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "' AND r.bucket_key='referral') AS state;"]);
  if (!settlementMultiHopState.includes("committed|2|rpc-merchant-a:rpc-merchant-b:5:held;rpc-merchant-b:rpc-merchant-c:5:held|0|-|10:reserved")) {
    throw new Error("A-to-B-to-C horizontal rewards were not split across A/B with C excluded, or the separate tree pool was not conserved: " + settlementMultiHopState);
  }
  const settlementMultiHopReplay = await postServerFunction(referralMaterializeId,
    { orderId: settlementMultiHopOrderId },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (settlementMultiHopReplay.response.status >= 500 || !serverFunctionPayloadText(settlementMultiHopReplay).includes('"repeated":true')) {
    throw new Error("Multi-hop referral settlement replay was not idempotent: " + settlementMultiHopReplay.body.slice(0, 1000));
  }
  console.log("[http-rpc-security] multi-hop A-to-B-to-C settlement split the horizontal reward between A and B, excluded executing merchant C, and kept all entitlements held.");

  // Existing V2 materialization above consumes A's third slot and B's second.
  // Verify the remaining slots and each merchant's fourth-attempt rejection
  // after materialization, without disturbing the earlier settlement fixtures.
  const episodeAllowanceCases = [
    { orderNumber: 5, a: "rpc-merchant-a|3|3|NULL|0|post_stockout_allowance_exhausted", b: "rpc-merchant-b|3|2|3|1|eligible_in_stock" },
    { orderNumber: 6, a: "rpc-merchant-a|3|3|NULL|0|post_stockout_allowance_exhausted", b: "rpc-merchant-b|3|3|NULL|0|post_stockout_allowance_exhausted" },
  ];
  for (const allowanceCase of episodeAllowanceCases) {
    const journeyKey = "10000000-0000-4000-8000-" + String(50 + allowanceCase.orderNumber).padStart(12, "0");
    const journeyStart = await postServerFunction(startJourneyId, {
      routeId: persistedRouteId,
      terminalRouteId: downstreamRouteId,
      idempotencyKey: journeyKey,
    });
    if (journeyStart.response.status >= 500 || journeyStart.okValue?.s !== 2) {
      throw new Error("Could not start repeated A-to-B-to-C journey " + allowanceCase.orderNumber + ": " + journeyStart.body.slice(0, 900));
    }
    const journeyIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
      "SELECT 'JOURNEY_ID='||id||'=END' FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + journeyKey + "';"]);
    const journeyId = journeyIdOutput.match(/JOURNEY_ID=([0-9a-f-]{36})=END/)?.[1];
    if (!journeyId) throw new Error("Could not recover repeated journey ID: " + journeyIdOutput);

    const orderKey = "10000000-0000-4000-8000-" + String(60 + allowanceCase.orderNumber).padStart(12, "0");
    const checkout = await postOrder({
      productId: "rpc-product-stockout-receiver-c",
      stockoutRouteId: persistedRouteId,
      journeyId,
      customerName: "Allowance Customer " + allowanceCase.orderNumber,
      phone: "010000000" + String(60 + allowanceCase.orderNumber),
      address: "Local entitlement allowance test",
      quantity: 1,
      referralCode: "",
      idempotencyKey: orderKey,
    });
    if (checkout.response.status >= 500 || checkout.okValue?.s !== 2) {
      throw new Error("Repeated A-to-B-to-C checkout " + allowanceCase.orderNumber + " failed: " + checkout.body.slice(0, 900));
    }
    const orderIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
      "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='" + orderKey + "';"]);
    const orderId = orderIdOutput.match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
    if (!orderId) throw new Error("Could not recover repeated routed order ID: " + orderIdOutput);
    const accepted = await postServerFunction(id, { orderId, status: "accepted" }, { cookie: "swenetr_session=rpc-session-merchant-c" });
    if (accepted.response.status >= 500 || accepted.okValue?.s !== 2) {
      throw new Error("Final merchant C could not accept entitlement-order " + allowanceCase.orderNumber + ": " + accepted.body.slice(0, 900));
    }
    const fulfilled = await postServerFunction(id, { orderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-c" });
    if (fulfilled.response.status >= 500 || fulfilled.okValue?.s !== 2) {
      throw new Error("Final merchant C could not fulfill entitlement-order " + allowanceCase.orderNumber + ": " + fulfilled.body.slice(0, 900));
    }
    const decisionState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
      "SELECT merchant_id||'|'||prior_fulfilled_sales||'|'||entitlement_count_before||'|'||COALESCE(entitlement_sequence,'NULL')||'|'||eligible||'|'||reason FROM horizontal_referral_eligibility_decisions WHERE order_id='" + orderId + "' ORDER BY merchant_id;"]);
    if (!decisionState.includes(allowanceCase.a) || !decisionState.includes(allowanceCase.b)
      || decisionState.includes("rpc-merchant-c|")) {
      throw new Error("Wrong per-merchant three-slot allowance outcome for routed order " + allowanceCase.orderNumber + ": " + decisionState);
    }
  }
  console.log("[http-rpc-security] V2 owner materialization consumed the earlier held entitlements; subsequent Worker fulfillments proved A/B fourth attempts are rejected independently and final executor C stays excluded.");

  const multiHopAuditStateBefore = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id='" + settlementMultiHopOrderId + "')||'|'||(SELECT COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "' AND b.bucket_key='referral')||'|'||(SELECT amount_minor||':'||status FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "' AND r.bucket_key='referral');");
  const nonOwnerReferralAudit = await postServerFunction(referralAuditId,
    { orderId: settlementMultiHopOrderId },
    { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (nonOwnerReferralAudit.response.status >= 500
    || !serverFunctionPayloadText(nonOwnerReferralAudit).includes("مراجعة تسوية الإحالات متاحة لصاحب المشروع فقط")) {
    throw new Error("Non-owner could read the private referral settlement audit: " + nonOwnerReferralAudit.body.slice(0, 1000));
  }
  const ownerReferralAudit = await postServerFunction(referralAuditId,
    { orderId: settlementMultiHopOrderId },
    { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (ownerReferralAudit.response.status >= 500 || !serverFunctionPayloadText(ownerReferralAudit).includes('"readOnly":true')
    || !serverFunctionPayloadText(ownerReferralAudit).includes('"conserved":true')
    || !serverFunctionPayloadText(ownerReferralAudit).includes('"expectedReferralShareMinor":10')
    || !serverFunctionPayloadText(ownerReferralAudit).includes('"reclassifiedMinor":10')
    || !serverFunctionPayloadText(ownerReferralAudit).includes('"transactionReferral":10')
    || !serverFunctionPayloadText(ownerReferralAudit).includes('"referralTree":0')
    || !serverFunctionPayloadText(ownerReferralAudit).includes('"beneficiary_merchant_id":"rpc-merchant-a"')
    || !serverFunctionPayloadText(ownerReferralAudit).includes('"referred_to_merchant_id":"rpc-merchant-b"')
    || !serverFunctionPayloadText(ownerReferralAudit).includes('"beneficiary_merchant_id":"rpc-merchant-b"')
    || !serverFunctionPayloadText(ownerReferralAudit).includes('"referred_to_merchant_id":"rpc-merchant-c"')
    || !serverFunctionPayloadText(ownerReferralAudit).includes('"amount_minor":5')
    || !serverFunctionPayloadText(ownerReferralAudit).includes('"status":"held"')) {
    throw new Error("Owner referral settlement audit did not report the exact A-to-B-to-C horizontal beneficiaries, held amounts, and component conservation: " + ownerReferralAudit.body.slice(0, 1800));
  }
  const multiHopAuditStateAfter = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id='" + settlementMultiHopOrderId + "')||'|'||(SELECT COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "' AND b.bucket_key='referral')||'|'||(SELECT amount_minor||':'||status FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "' AND r.bucket_key='referral');");
  if (multiHopAuditStateAfter !== multiHopAuditStateBefore) {
    throw new Error("Read-only referral settlement audit changed financial state: before=" + multiHopAuditStateBefore + " after=" + multiHopAuditStateAfter);
  }

  const immutableSettlementSql = [
    "UPDATE commission_referral_settlements SET attribution_snapshot='tampered' WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + settlementMultiHopOrderId + "');",
    "UPDATE commission_reserve_reclassifications SET amount_minor=amount_minor+1 WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + settlementMultiHopOrderId + "');",
    "DELETE FROM commission_reserve_reclassifications WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + settlementMultiHopOrderId + "');",
    "DELETE FROM commission_referral_settlements WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + settlementMultiHopOrderId + "');",
  ];
  for (const sql of immutableSettlementSql) {
    let rejected = false;
    try {
      runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", sql]);
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error("Committed referral settlement immutability guard accepted a direct mutation: " + sql);
  }
  const multiHopAuditStateAfterTamperAttempts = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id='" + settlementMultiHopOrderId + "')||'|'||(SELECT COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "' AND b.bucket_key='referral')||'|'||(SELECT amount_minor||':'||status FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='" + settlementMultiHopOrderId + "' AND r.bucket_key='referral');");
  if (multiHopAuditStateAfterTamperAttempts !== multiHopAuditStateBefore) {
    throw new Error("Rejected direct mutation changed committed referral settlement facts.");
  }
  console.log("[http-rpc-security] owner-only read-only settlement audit proved component conservation; committed header/reclassification facts rejected direct update/delete attempts.");






  const failedFulfillment = await postServerFunction(id, { orderId: "rpc-order-fulfill-failure", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (failedFulfillment.response.status >= 500 || !isRejectedServerFunctionResult(failedFulfillment)) {
    throw new Error("Injected commission-component INSERT failure was not rejected: HTTP " + failedFulfillment.response.status + " " + failedFulfillment.body.slice(0, 1000));
  }
  const failedFulfillmentState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.order_id=o.id)||'|'||(SELECT COUNT(*) FROM order_events e WHERE e.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT stock FROM products WHERE id='rpc-product-fulfill-failure')||'|'||(SELECT COUNT(*) FROM association_pool_rewards ar WHERE ar.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy at WHERE at.order_id=o.id)||'|'||(SELECT COUNT(*) FROM stockout_route_fulfilled_evidence se WHERE se.order_id=o.id) AS state FROM orders o WHERE o.id='rpc-order-fulfill-failure';"]);
  if (!failedFulfillmentState.includes("accepted|0|0|0|0|4|0|0|0")) {
    throw new Error("Injected commission-component failure left partial order, commission, Association, route-evidence, event, reserve, or stock writes: " + failedFulfillmentState);
  }
  console.log("[http-rpc-security] injected component-accrual failure rolled back order state, commission allocation/components, reserves, Association rewards, route evidence, events and stock.");

  const concurrentFulfillmentAttempts = await Promise.allSettled([
    postServerFunction(id, { orderId: "rpc-order-fulfill-concurrent", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
    postServerFunction(id, { orderId: "rpc-order-fulfill-concurrent", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ]);
  const concurrentFulfillmentTransportErrors = concurrentFulfillmentAttempts.filter((attempt) => attempt.status === "rejected").map((attempt) => String(attempt.reason));
  if (concurrentFulfillmentTransportErrors.length) {
    throw new Error("Concurrent fulfillment retries failed at transport: " + JSON.stringify(concurrentFulfillmentTransportErrors));
  }
  const concurrentFulfillmentResults = concurrentFulfillmentAttempts.map((attempt) => attempt.value);
  if (concurrentFulfillmentResults.some((result) => result.response.status >= 500 || !(result.okValue?.t === 2 && [2, 3].includes(result.okValue?.s))) || concurrentFulfillmentResults.filter((result) => isSuccessfulServerFunctionResult(result)).length !== 1) {
    throw new Error("Concurrent duplicate fulfillment did not produce exactly one winner: " + JSON.stringify(concurrentFulfillmentResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 700), ok: result.okValue }))));
  }
  const concurrentFulfillmentState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT stock FROM products WHERE id='rpc-product-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM commission_component_accruals WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT commission_minor||'|'||project_share_minor||'|'||referral_tree_share_minor||'|'||transaction_referral_share_minor||'|'||association_pool_minor FROM commission_allocations WHERE order_id='rpc-order-fulfill-concurrent' LIMIT 1)||'|'||(SELECT COUNT(*) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent' AND cr.bucket_key='referral')||'|'||(SELECT COALESCE(SUM(cr.amount_minor),0) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent' AND cr.bucket_key='referral')||'|'||(SELECT COALESCE(MAX(cr.reason),'missing') FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent' AND cr.bucket_key='referral')||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-fulfill-concurrent' AND event_type='commission_allocated')||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM association_pool_rewards WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM association_reward_tahawy WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM stockout_route_fulfilled_evidence WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca JOIN commission_allocations a ON a.id=ca.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent' AND ca.component_key='project')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca JOIN commission_allocations a ON a.id=ca.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent' AND ca.component_key='referral_tree')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca JOIN commission_allocations a ON a.id=ca.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent' AND ca.component_key='transaction_referral')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca JOIN commission_allocations a ON a.id=ca.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent' AND ca.component_key='association')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca JOIN commission_allocations a ON a.id=ca.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent' AND (ca.status<>'held' OR ca.currency<>a.currency OR ca.rule_version<>a.rule_version OR ca.idempotency_key<>'commission:' || a.id || ':' || ca.component_key OR (ca.component_key='project' AND ca.amount_tahawy<>a.project_share_tahawy) OR (ca.component_key='referral_tree' AND ca.amount_tahawy<>a.referral_tree_share_tahawy) OR (ca.component_key='transaction_referral' AND ca.amount_tahawy<>a.transaction_referral_share_tahawy) OR (ca.component_key='association' AND ca.amount_tahawy<>a.association_share_tahawy) OR ca.component_key NOT IN ('project','referral_tree','transaction_referral','association')))||'|'||(SELECT COUNT(*) FROM order_events WHERE event_type='fulfillment_guard' AND actor_user_id='rpc-merchant-a') AS state FROM orders WHERE id='rpc-order-fulfill-concurrent';"]);
  if (!concurrentFulfillmentState.includes("fulfilled|1|3|1|4|25|13|5|5|2|1|10|held_for_review|1")) {
    throw new Error("Concurrent duplicate fulfillment duplicated terminal events, stock decrement, allocation/components/reserves, or failed to preserve the exact held-for-review referral amount and single commission_allocated event: " + concurrentFulfillmentState);
  }
  const concurrentStateFields = concurrentFulfillmentState.match(/fulfilled\|[^\r\n]+/)?.[0]?.split("|") ?? [];
  const concurrentLedgerCounts = concurrentStateFields.slice(13, 25).map((value) => Number.parseInt(value, 10));
  const concurrentComponentCounts = concurrentStateFields.slice(25, 29).map((value) => Number.parseInt(value, 10));
  const invalidConcurrentComponentCount = Number.parseInt(concurrentStateFields[29] ?? "NaN", 10);
  const concurrentFulfillmentGuardCount = Number.parseInt(concurrentStateFields[30] ?? "NaN", 10);
  if (concurrentLedgerCounts.length !== 12 || concurrentLedgerCounts.some((count) => !Number.isInteger(count) || count > 1)) {
    throw new Error("Concurrent fulfillment duplicated one or more referral, Association, surplus, settlement, reclassification, or stockout evidence rows: " + concurrentFulfillmentState);
  }
  if (concurrentComponentCounts.length !== 4 || concurrentComponentCounts.some((count) => count !== 1)
    || invalidConcurrentComponentCount !== 0 || concurrentFulfillmentGuardCount !== 0) {
    throw new Error("Concurrent fulfillment did not persist exactly one correctly valued, held, currency/rule-matched, idempotent accrual for each commission component: " + concurrentFulfillmentState);
  }
  console.log("[http-rpc-security] concurrent duplicate fulfillment preserved one terminal winner, one inventory decrement, and the exact 2.5% commission split.");

  const terminalAttempts = await Promise.allSettled([
    postServerFunction(id, { orderId: "rpc-order-race", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
    postServerFunction(id, { orderId: "rpc-order-race", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ]);
  const transportErrors = terminalAttempts.filter((attempt) => attempt.status === "rejected").map((attempt) => String(attempt.reason));
  if (transportErrors.length) {
    throw new Error("Concurrent cancellation/fulfillment HTTP requests failed at transport: " + JSON.stringify(transportErrors) + "; Worker logs: " + logStream.join("").slice(-10000));
  }
  const terminalResults = terminalAttempts.map((attempt) => attempt.value);
  if (terminalResults.some((result) => result.response.status >= 500 || !(result.okValue?.t === 2 && [2, 3].includes(result.okValue?.s)))) {
    throw new Error("Concurrent cancellation/fulfillment returned an unexpected HTTP/RPC result: " + JSON.stringify(terminalResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 700), ok: result.okValue }))));
  }
  const winners = terminalResults.filter((result) => isSuccessfulServerFunctionResult(result)).length;
  const raceStateQuery = "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-race')||'|'||(SELECT stock FROM products WHERE id='rpc-product-race')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM commission_component_accruals WHERE order_id='rpc-order-race')||'|'||COALESCE((SELECT commission_minor||':'||project_share_minor||':'||referral_tree_share_minor||':'||transaction_referral_share_minor||':'||association_pool_minor FROM commission_allocations WHERE order_id='rpc-order-race' LIMIT 1),'none')||'|'||(SELECT COUNT(*) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-race')||'|'||(SELECT COALESCE(SUM(cr.amount_minor),0) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-race')||'|'||COALESCE((SELECT MAX(cr.reason) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-race'),'none')||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-race' AND event_type='commission_allocated')||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM association_pool_rewards WHERE order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM association_reward_tahawy WHERE order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM stockout_route_fulfilled_evidence WHERE order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM commission_component_accruals WHERE order_id='rpc-order-race' AND component_key='project')||'|'||(SELECT COUNT(*) FROM commission_component_accruals WHERE order_id='rpc-order-race' AND component_key='referral_tree')||'|'||(SELECT COUNT(*) FROM commission_component_accruals WHERE order_id='rpc-order-race' AND component_key='transaction_referral')||'|'||(SELECT COUNT(*) FROM commission_component_accruals WHERE order_id='rpc-order-race' AND component_key='association')||'|'||(SELECT COUNT(*) FROM commission_component_accruals WHERE order_id='rpc-order-race' AND (status<>'held' OR idempotency_key NOT LIKE 'commission:%'))||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT id||':'||status||':'||idempotency_key||':'||currency||':'||rule_version||':'||gross_minor||':'||commission_minor||':'||project_share_minor||':'||referral_share_minor||':'||association_pool_minor AS item FROM commission_allocations WHERE order_id='rpc-order-race' ORDER BY id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT cr.id||':'||cr.bucket_key||':'||cr.amount_minor||':'||cr.reason||':'||cr.status AS item FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-race' ORDER BY cr.id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT id||':'||component_key||':'||amount_tahawy||':'||currency||':'||status||':'||rule_version||':'||idempotency_key AS item FROM commission_component_accruals WHERE order_id='rpc-order-race' ORDER BY component_key,id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT id||':'||beneficiary_user_id||':'||amount_minor||':'||currency||':'||status AS item FROM referral_tree_rewards WHERE order_id='rpc-order-race' ORDER BY id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT id||':'||beneficiary_merchant_id||':'||amount_minor||':'||currency||':'||status AS item FROM transaction_referral_rewards WHERE order_id='rpc-order-race' ORDER BY id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT id||':'||merchant_id||':'||matched_product_id||':'||amount_minor||':'||currency||':'||status AS item FROM association_pool_rewards WHERE order_id='rpc-order-race' ORDER BY id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT id||':'||merchant_id||':'||matched_product_id||':'||amount_tahawy||':'||currency||':'||status||':'||rule_version AS item FROM association_reward_tahawy WHERE order_id='rpc-order-race' ORDER BY id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT b.id||':'||b.bucket_key||':'||b.amount_minor||':'||b.currency||':'||b.reason AS item FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='rpc-order-race' ORDER BY b.id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT b.id||':'||b.component_key||':'||b.amount_tahawy||':'||b.currency||':'||b.reason AS item FROM budget_surplus_tahawy_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='rpc-order-race' ORDER BY b.id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT s.id||':'||s.reserve_id||':'||s.status||':'||COALESCE(s.committed_at,'')||':'||s.idempotency_key AS item FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id='rpc-order-race' ORDER BY s.id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT r.id||':'||r.reserve_id||':'||r.component_key||':'||r.destination_kind||':'||r.destination_id||':'||r.amount_minor||':'||r.currency AS item FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-race' ORDER BY r.id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT id||':'||event_type||':'||COALESCE(actor_user_id,'') AS item FROM order_events WHERE order_id='rpc-order-race' ORDER BY id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT id||':'||starting_route_id||':'||idempotency_key||':'||resolution_policy_version||':'||status||':'||COALESCE(order_id,'')||':'||COALESCE(terminal_hop_id,'')||':'||COALESCE(path_snapshot_sha256,'') AS item FROM stockout_route_chain_sessions WHERE order_id='rpc-order-race' ORDER BY id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT id||':'||journey_id||':'||hop_index||':'||route_id||':'||COALESCE(predecessor_hop_id,'')||':'||original_product_id||':'||original_merchant_id||':'||receiving_product_id||':'||receiving_merchant_id||':'||canonical_product_id||':'||manufacturing_year||':'||route_status_snapshot AS item FROM stockout_route_chain_hops WHERE journey_id IN (SELECT id FROM stockout_route_chain_sessions WHERE order_id='rpc-order-race') ORDER BY journey_id,hop_index)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT id||':'||route_id||':'||order_id||':'||allocation_id||':'||route_intent_id||':'||canonical_product_id||':'||receiving_product_id||':'||receiving_merchant_id||':'||COALESCE(journey_id,'')||':'||COALESCE(terminal_hop_id,'')||':'||COALESCE(path_snapshot_sha256,'') AS item FROM stockout_route_fulfilled_evidence WHERE order_id='rpc-order-race' ORDER BY id)),'none')||'|'||COALESCE((SELECT group_concat(item, ',') FROM (SELECT id||':'||journey_id||':'||COALESCE(order_id,'')||':'||COALESCE(from_status,'')||':'||to_status||':'||idempotency_key AS item FROM stockout_route_chain_events WHERE order_id='rpc-order-race' ORDER BY id)),'none') AS state FROM orders o WHERE id='rpc-order-race';";
  const raceState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", raceStateQuery]);
  const cancelWon = raceState.includes("cancelled|1|5|0|0|0");
  const fulfillWon = raceState.includes("fulfilled|1|4|1|4|");
  if (winners !== 1 || (!cancelWon && !fulfillWon)) {
    throw new Error("Concurrent cancellation/fulfillment violated the one-terminal-winner invariant: winners=" + winners + "; state=" + raceState + "; results=" + JSON.stringify(terminalResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 500), ok: result.okValue }))));
  }
  const raceSnapshot = raceState.match(/(?:cancelled|fulfilled)\|[^\r\n]+/)?.[0];
  if (!raceSnapshot) throw new Error("Could not parse the persisted cancellation/fulfillment race snapshot: " + raceState);
  const terminalRaceRetry = cancelWon
    ? await postServerFunction(id, { orderId: "rpc-order-race", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a" })
    : await postServerFunction(id, { orderId: "rpc-order-race", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  const expectedRaceRetryStatus = 2; // Exact terminal replays are acknowledged idempotently for both cancellation and fulfillment.
  if (terminalRaceRetry.response.status >= 500 || !(terminalRaceRetry.okValue?.t === 2 && terminalRaceRetry.okValue?.s === expectedRaceRetryStatus)) {
    throw new Error("Terminal replay after cancellation/fulfillment race did not follow the expected idempotency contract: "
      + JSON.stringify({ cancelWon, status: terminalRaceRetry.response.status, body: terminalRaceRetry.body.slice(0, 900), ok: terminalRaceRetry.okValue }));
  }
  const staleAcceptanceRetry = await postServerFunction(id, { orderId: "rpc-order-race", status: "accepted" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (staleAcceptanceRetry.response.status >= 500 || !isRejectedServerFunctionResult(staleAcceptanceRetry)) {
    throw new Error("Acceptance replay after the terminal race was not rejected: HTTP " + staleAcceptanceRetry.response.status + " " + staleAcceptanceRetry.body.slice(0, 900));
  }
  const raceStateAfterRetry = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", raceStateQuery]);
  const raceSnapshotAfterRetry = raceStateAfterRetry.match(/(?:cancelled|fulfilled)\|[^\r\n]+/)?.[0];
  if (!raceSnapshotAfterRetry || raceSnapshotAfterRetry !== raceSnapshot) {
    throw new Error("Cancellation/fulfillment retry changed terminal, inventory, commission, reserve, accrual, referral, Association, or Budget Surplus facts: before="
      + raceSnapshot + "; after=" + raceSnapshotAfterRetry + "; raw=" + raceStateAfterRetry);
  }
  const raceFields = raceSnapshot.split("|");
  if (cancelWon) {
    if (raceFields[0] !== "cancelled" || raceFields[1] !== "1" || raceFields[2] !== "5"
      || raceFields.slice(3).some((value, index) => index !== 2 && value !== "0" && value !== "none")) {
      throw new Error("Cancellation winner unexpectedly retained financial allocation/reserve/reward facts: " + raceSnapshot);
    }
  } else {
    const componentCounts = raceFields.slice(21, 25).map((value) => Number.parseInt(value, 10));
    if (raceFields[0] !== "fulfilled" || raceFields[1] !== "1" || raceFields[2] !== "4"
      || raceFields[3] !== "1" || raceFields[4] !== "4" || raceFields[9] !== "1"
      || componentCounts.length !== 4 || componentCounts.some((count) => count !== 1)
      || raceFields[25] !== "0") {
      throw new Error("Fulfillment winner did not preserve exactly one allocation/event and one valid accrual per commission component: " + raceSnapshot);
    }
  }
  console.log("[http-rpc-security] cancellation/fulfillment terminal replay preserved the original order, stock, allocation, accrual, reserve, reward and surplus snapshot.");
  console.log("[http-rpc-security] cancellation/fulfillment race passed with one consistent terminal result: " + raceState.trim());

  // Acceptance and cancellation may both commit only as the valid ordered
  // progression pending -> accepted -> cancelled. Cancellation must win the
  // terminal state exactly once; stock is restored once and no allocation exists.
  const acceptanceCancellationAttempts = await Promise.allSettled([
    postServerFunction(id, { orderId: "rpc-order-accept-cancel-race", status: "accepted" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
    postServerFunction(id, { orderId: "rpc-order-accept-cancel-race", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ]);
  const acceptanceCancellationTransportErrors = acceptanceCancellationAttempts
    .filter((attempt) => attempt.status === "rejected").map((attempt) => String(attempt.reason));
  if (acceptanceCancellationTransportErrors.length) {
    throw new Error("Concurrent acceptance/cancellation requests failed at transport: " + JSON.stringify(acceptanceCancellationTransportErrors));
  }
  const acceptanceCancellationResults = acceptanceCancellationAttempts.map((attempt) => attempt.value);
  if (acceptanceCancellationResults.some((result) => result.response.status >= 500
    || !(result.okValue?.t === 2 && [2, 3].includes(result.okValue?.s)))) {
    throw new Error("Concurrent acceptance/cancellation returned an unexpected RPC result: "
      + JSON.stringify(acceptanceCancellationResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 700), ok: result.okValue }))));
  }
  const acceptanceWon = isSuccessfulServerFunctionResult(acceptanceCancellationResults[0]);
  const cancellationWon = isSuccessfulServerFunctionResult(acceptanceCancellationResults[1]);
  const acceptanceCancellationState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-accept-cancel-race' AND event_type='accepted')||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-accept-cancel-race' AND event_type='cancelled')||'|'||(SELECT stock FROM products WHERE id='rpc-product-accept-cancel-race')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-accept-cancel-race') FROM orders WHERE id='rpc-order-accept-cancel-race';",
  ]);
  const expectedAcceptedEvents = acceptanceWon ? 1 : 0;
  if (!cancellationWon || !acceptanceCancellationState.includes("cancelled|" + expectedAcceptedEvents + "|1|3|0")) {
    throw new Error("Concurrent acceptance/cancellation violated the valid transition sequence or stock/allocation invariant: acceptanceWon="
      + acceptanceWon + "; cancellationWon=" + cancellationWon + "; state=" + acceptanceCancellationState);
  }
  console.log("[http-rpc-security] concurrent acceptance/cancellation preserved pending -> [accepted ->] cancelled ordering, one stock restoration, and zero commission allocations.");

  // A replay after the race must be rejected without changing any terminal,
  // inventory, audit, allocation, accrual, reserve, or reward facts.
  const acceptanceCancellationRetry = await postServerFunction(
    id,
    { orderId: "rpc-order-accept-cancel-race", status: "cancelled" },
    { cookie: "swenetr_session=rpc-session-merchant-a" },
  );
  if (acceptanceCancellationRetry.response.status >= 500
    || !isSuccessfulServerFunctionResult(acceptanceCancellationRetry)) {
    throw new Error("Post-race duplicate cancellation replay was not acknowledged idempotently: HTTP "
      + acceptanceCancellationRetry.response.status + " " + acceptanceCancellationRetry.body.slice(0, 900));
  }
  const acceptanceCancellationRetryState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-accept-cancel-race' AND event_type='accepted')||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-accept-cancel-race' AND event_type='cancelled')||'|'||(SELECT stock FROM products WHERE id='rpc-product-accept-cancel-race')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-accept-cancel-race')||'|'||(SELECT COUNT(*) FROM commission_component_accruals WHERE order_id='rpc-order-accept-cancel-race')||'|'||(SELECT COUNT(*) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-accept-cancel-race')||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-accept-cancel-race' AND event_type='commission_allocated')||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE order_id='rpc-order-accept-cancel-race')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id='rpc-order-accept-cancel-race')||'|'||(SELECT COUNT(*) FROM association_pool_rewards WHERE order_id='rpc-order-accept-cancel-race')||'|'||(SELECT COUNT(*) FROM association_reward_tahawy WHERE order_id='rpc-order-accept-cancel-race')||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='rpc-order-accept-cancel-race') FROM orders WHERE id='rpc-order-accept-cancel-race';",
  ]);
  if (!acceptanceCancellationRetryState.includes("cancelled|" + expectedAcceptedEvents + "|1|3|0|0|0|0|0|0|0|0|0")) {
    throw new Error("Post-race cancellation retry changed order, stock, audit, commission, reserve, reward, or Budget Surplus facts: "
      + acceptanceCancellationRetryState);
  }
  console.log("[http-rpc-security] post-race cancellation replay was acknowledged idempotently; inventory, terminal events, commission ledgers, reserves, rewards and Budget Surplus remained unchanged.");

  const associationValid = await postServerFunction(id, { orderId: "rpc-order-association-valid", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (associationValid.response.status >= 500 || !isSuccessfulServerFunctionResult(associationValid)) {
    throw new Error("Eligible Association fulfillment failed through Worker RPC: HTTP " + associationValid.response.status + " " + associationValid.body.slice(0, 1000));
  }
  const associationValidState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COALESCE(SUM(r.amount_minor),0) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT merchant_id FROM association_pool_rewards r WHERE r.order_id=o.id LIMIT 1)||'|'||(SELECT matched_product_id FROM association_pool_rewards r WHERE r.order_id=o.id LIMIT 1)||'|'||(SELECT COALESCE(SUM(cr.amount_minor),0) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id=o.id AND cr.bucket_key='association')||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id AND r.merchant_id=o.merchant_id) AS state FROM orders o WHERE o.id='rpc-order-association-valid';"]);
  if (!associationValidState.includes("fulfilled|1|1|1|rpc-merchant-b|rpc-product-association-match|0|0")) {
    throw new Error("Eligible Association reward failed seller exclusion/pool conservation: " + associationValidState);
  }
  console.log("[http-rpc-security] verified Association identity/membership/listing eligibility, seller exclusion, duplicate-listing deduplication, and exact pool conservation.");
  const associationSourceOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT r.id||'|'||r.amount_tahawy||'|'||(SELECT CAST(p.amount_minor AS TEXT) FROM association_pool_rewards p WHERE p.order_id=r.order_id AND p.allocation_id=r.allocation_id AND p.merchant_id=r.merchant_id AND p.currency=r.currency LIMIT 1) FROM association_reward_tahawy r WHERE r.order_id='rpc-order-association-valid' AND r.merchant_id='rpc-merchant-b' LIMIT 1;"]);
  const associationSourceMatch = associationSourceOutput.match(/([0-9a-f-]{36})\|([1-9][0-9]*)\|(0|[1-9][0-9]*)/i);
  if (!associationSourceMatch) throw new Error("Could not locate the generated Association TAHAWY source entitlement: " + associationSourceOutput);
  const aggregationSourceId = associationSourceMatch[1];
  const aggregationChoicePayload = {
    sourceEntitlementType: "association_reward_tahawy",
    sourceEntitlementId: aggregationSourceId,
    routeChoice: "swenetr_threshold",
    idempotencyKey: "rpc:aggregation:association-source-1",
  };
  const unauthenticatedAggregationChoice = await postServerFunction(aggregationChoiceId, aggregationChoicePayload);
  if (unauthenticatedAggregationChoice.response.status >= 500 || !isRejectedServerFunctionResult(unauthenticatedAggregationChoice)) {
    throw new Error("Unauthenticated TAHAWY aggregation choice was not denied: HTTP " + unauthenticatedAggregationChoice.response.status + " " + unauthenticatedAggregationChoice.body.slice(0, 900));
  }
  const crossAccountAggregationChoice = await postServerFunction(aggregationChoiceId, aggregationChoicePayload, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (crossAccountAggregationChoice.response.status >= 500 || !isRejectedServerFunctionResult(crossAccountAggregationChoice)) {
    throw new Error("Cross-account TAHAWY aggregation claim was not denied: HTTP " + crossAccountAggregationChoice.response.status + " " + crossAccountAggregationChoice.body.slice(0, 900));
  }
  const budgetSurplusBeforeAggregationChoice = runD1ScalarValue("SELECT COUNT(*)||'|'||COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries;");
  const recordedAggregationChoice = await postServerFunction(aggregationChoiceId, aggregationChoicePayload, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (recordedAggregationChoice.response.status >= 500 || recordedAggregationChoice.okValue?.s !== 2) {
    throw new Error("Beneficiary's TAHAWY aggregation choice failed: HTTP " + recordedAggregationChoice.response.status + " " + recordedAggregationChoice.body.slice(0, 900));
  }
  const repeatedAggregationChoice = await postServerFunction(aggregationChoiceId, aggregationChoicePayload, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (repeatedAggregationChoice.response.status >= 500 || repeatedAggregationChoice.okValue?.s !== 2) {
    throw new Error("Exact idempotent TAHAWY aggregation retry failed: HTTP " + repeatedAggregationChoice.response.status + " " + repeatedAggregationChoice.body.slice(0, 900));
  }
  const conflictingSourceClaim = await postServerFunction(aggregationChoiceId, {
    ...aggregationChoicePayload,
    idempotencyKey: "rpc:aggregation:association-source-conflict",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (conflictingSourceClaim.response.status >= 500 || !isRejectedServerFunctionResult(conflictingSourceClaim)) {
    throw new Error("A second idempotency key claimed an already-claimed source: HTTP " + conflictingSourceClaim.response.status + " " + conflictingSourceClaim.body.slice(0, 900));
  }
  const conflictingSameKeyChoice = await postServerFunction(aggregationChoiceId, {
    ...aggregationChoicePayload,
    sourceEntitlementId: aggregationSourceId + "-conflict",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (conflictingSameKeyChoice.response.status >= 500 || !isRejectedServerFunctionResult(conflictingSameKeyChoice)) {
    throw new Error("A reused idempotency key with a conflicting source entitlement was not rejected: HTTP " + conflictingSameKeyChoice.response.status + " " + conflictingSameKeyChoice.body.slice(0, 900));
  }
  const prematureCashChoice = await postServerFunction(aggregationChoiceId, {
    ...aggregationChoicePayload,
    routeChoice: "direct_live_currency",
    idempotencyKey: "rpc:aggregation:premature-cash",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (prematureCashChoice.response.status >= 500 || !isRejectedServerFunctionResult(prematureCashChoice)) {
    throw new Error("Premature live-currency route was not failed closed: HTTP " + prematureCashChoice.response.status + " " + prematureCashChoice.body.slice(0, 900));
  }
  const aggregationLedgerState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT COUNT(*)||'|'||COALESCE(MAX(route_choice),'none')||'|'||COALESCE(MAX(amount_tahawy),'none')||'|'||COALESCE(MAX(source_amount_minor),'none') FROM tahawy_aggregation_book_entries WHERE source_entitlement_id='" + aggregationSourceId + "' AND entry_kind='claim';"]);
  if (!aggregationLedgerState.includes("1|swenetr_threshold|" + associationSourceMatch[2] + "|" + associationSourceMatch[3])) {
    throw new Error("TAHAWY aggregation choice did not persist exactly once or source amount diverged: " + aggregationLedgerState);
  }
  const budgetSurplusAfterAggregationChoice = runD1ScalarValue("SELECT COUNT(*)||'|'||COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries;");
  const budgetState = (output) => output.match(/(\d+\|\d+)/)?.[1];
  if (!budgetState(budgetSurplusBeforeAggregationChoice) || budgetState(budgetSurplusBeforeAggregationChoice) !== budgetState(budgetSurplusAfterAggregationChoice)) {
    throw new Error("TAHAWY aggregation choice unexpectedly mutated Budget Surplus: before=" + budgetSurplusBeforeAggregationChoice + " after=" + budgetSurplusAfterAggregationChoice);
  }
  const expectSqlRejection = (command, label) => {
    try {
      runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", command]);
    } catch {
      return;
    }
    throw new Error("Expected SQLite guard to reject " + label + ", but the mutation succeeded.");
  };
  expectSqlRejection(
    "UPDATE association_reward_tahawy SET status='reversed' WHERE id='" + aggregationSourceId + "';",
    "reversing a claimed Association TAHAWY entitlement without compensation",
  );
  expectSqlRejection(
    "UPDATE tahawy_aggregation_book_entries SET amount_tahawy='1' WHERE source_entitlement_id='" + aggregationSourceId + "' AND entry_kind='claim';",
    "editing immutable TAHAWY aggregation claim history",
  );
  const protectedAggregationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT (SELECT status FROM association_reward_tahawy WHERE id='" + aggregationSourceId + "')||'|'||(SELECT amount_tahawy FROM tahawy_aggregation_book_entries WHERE source_entitlement_id='" + aggregationSourceId + "' AND entry_kind='claim' LIMIT 1);"]);
  if (!protectedAggregationState.includes("held|" + associationSourceMatch[2])) {
    throw new Error("TAHAWY source or aggregation claim changed after rejected mutation: " + protectedAggregationState);
  }
  console.log("[http-rpc-security] TAHAWY choice RPC verified authentication, beneficiary ownership, idempotency conflicts, source amount snapshot, Budget Surplus isolation, immutable claim history, compensation-before-reversal, and premature cash-route denial.");


  const associationRemainder = await postServerFunction(id, { orderId: "rpc-order-association-remainder", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (associationRemainder.response.status >= 500 || !isSuccessfulServerFunctionResult(associationRemainder)) {
    throw new Error("Association fractional-remainder fulfillment failed: HTTP " + associationRemainder.response.status + " " + associationRemainder.body.slice(0, 1000));
  }
  const associationRemainderState = runD1ScalarValue("SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT COALESCE(SUM(b.amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association' LIMIT 1)||'|'||(SELECT idempotency_key FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association' LIMIT 1)||'|'||(SELECT COALESCE(SUM(r.amount_minor),0) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy r WHERE r.order_id=o.id) AS state FROM orders o WHERE o.id='rpc-order-association-remainder';");
  if (!/^fulfilled\|1\|0\|1\|1\|fractional_minor_unit_remainder\|budget-surplus:[^|]+\|0\|2$/.test(associationRemainderState)) {
    throw new Error("Association fractional-minor-unit remainder was not conserved exactly once with its stable Budget Surplus idempotency key: " + associationRemainderState);
  }
  const repeatedAssociationRemainder = await postServerFunction(id, { orderId: "rpc-order-association-remainder", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (repeatedAssociationRemainder.response.status >= 500 || !isRejectedServerFunctionResult(repeatedAssociationRemainder)) {
    throw new Error("Repeated Association remainder fulfillment was not rejected as a terminal-state replay: HTTP " + repeatedAssociationRemainder.response.status + " " + repeatedAssociationRemainder.body.slice(0, 1000));
  }
  const associationRemainderStateAfterRetry = runD1ScalarValue("SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT COALESCE(SUM(b.amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association' LIMIT 1)||'|'||(SELECT idempotency_key FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association' LIMIT 1)||'|'||(SELECT COALESCE(SUM(r.amount_minor),0) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy r WHERE r.order_id=o.id) AS state FROM orders o WHERE o.id='rpc-order-association-remainder';");
  const remainderState = (output) => output.match(/fulfilled\|1\|0\|1\|1\|fractional_minor_unit_remainder\|budget-surplus:[^|]+\|0\|2/)?.[0];
  if (!remainderState(associationRemainderStateAfterRetry) || remainderState(associationRemainderStateAfterRetry) !== remainderState(associationRemainderState)) {
    throw new Error("Repeated fulfillment changed the conserved Association remainder or its idempotency key: before=" + associationRemainderState + " after=" + associationRemainderStateAfterRetry);
  }
  console.log("[http-rpc-security] Association remainder survived a repeated terminal request without duplicate surplus or TAHAWY entries.");


  const noEligibleAssociation = await postServerFunction(id, { orderId: "rpc-order-association-no-eligible", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (noEligibleAssociation.response.status >= 500 || !isSuccessfulServerFunctionResult(noEligibleAssociation)) {
    throw new Error("Association no-eligible fulfillment failed: HTTP " + noEligibleAssociation.response.status + " " + noEligibleAssociation.body.slice(0, 1000));
  }
  const noEligibleAssociationState = runD1ScalarValue("SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT COALESCE(SUM(b.amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association' LIMIT 1)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy r WHERE r.order_id=o.id) AS state FROM orders o WHERE o.id='rpc-order-association-no-eligible';");
  if (noEligibleAssociationState !== "fulfilled|1|0|1|1|no_eligible_merchants|0") {
    throw new Error("Association pool without eligible merchants was not transferred to Budget Surplus exactly once: " + noEligibleAssociationState);
  }
  const repeatedNoEligibleAssociation = await postServerFunction(id, { orderId: "rpc-order-association-no-eligible", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (repeatedNoEligibleAssociation.response.status >= 500 || !isRejectedServerFunctionResult(repeatedNoEligibleAssociation)) {
    throw new Error("Terminal replay of no-eligible Association order was not safely rejected: HTTP " + repeatedNoEligibleAssociation.response.status + " " + repeatedNoEligibleAssociation.body.slice(0, 1000));
  }
  const noEligibleAssociationStateAfterRetry = runD1ScalarValue("SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT COALESCE(SUM(b.amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association' LIMIT 1)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy r WHERE r.order_id=o.id) AS state FROM orders o WHERE o.id='rpc-order-association-no-eligible';");
  if (noEligibleAssociationStateAfterRetry !== noEligibleAssociationState) {
    throw new Error("Terminal replay changed the no-eligible Association surplus state: before=" + noEligibleAssociationState + " after=" + noEligibleAssociationStateAfterRetry);
  }
  console.log("[http-rpc-security] Association pool with no eligible merchants is conserved in the separate Budget Surplus ledger.");

  const associationRace = await postServerFunction(id, { orderId: "rpc-order-association-race", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (associationRace.response.status >= 500 || !isRejectedServerFunctionResult(associationRace)) {
    throw new Error("Association eligibility race was not failed closed: HTTP " + associationRace.response.status + " " + associationRace.body.slice(0, 1000));
  }
  const associationRaceState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT status FROM merchant_association_memberships WHERE merchant_id='rpc-merchant-b') AS state FROM orders o WHERE o.id='rpc-order-association-race';"]);
  if (!associationRaceState.includes("accepted|0|0|0|active")) {
    throw new Error("Association eligibility race created an incomplete ledger or failed to roll back: " + associationRaceState);
  }
  console.log("[http-rpc-security] Association membership changed during allocation; fulfillment rolled back with no reward/reserve and membership state restored.");

  // Exercise the exact opt-in production handler branch through a second local
  // Worker process. This config is test-only, uses the same disposable local D1
  // store, and is never used by preview/production deployments.
  const v3ConfigPath = resolve(root, "wrangler.http-rpc-v3-test.jsonc");
  const v3Config = readFileSync(v3ConfigPath, "utf8");
  if (!v3Config.includes('"name": "swenetr-http-rpc-v3-test"')
    || !v3Config.includes('"database_id": "' + expectedDatabaseId + '"')
    || !v3Config.includes('"SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED": "true"')
    || !v3Config.includes('"main": "scripts/http-rpc-race-worker.mjs"')) {
    throw new Error("Refusing V3 Worker RPC test: opt-in config is not the expected disposable local-only binding.");
  }

  const v3SeedSqlPath = join(persistDir, "seed-v3-rpc.sql");
  writeFileSync(v3SeedSqlPath, `
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-customer-v3','RPC V3 Customer','rpc-customer-v3@example.invalid','unused','unused','customer');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-referrer-v3','RPC V3 Referrer','rpc-referrer-v3@example.invalid','unused','unused','customer');
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-referrer-v3','rpc-referrer-v3',datetime('now','+1 day'));
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-v3-replay','rpc-merchant-a','RPC V3 replay fixture',1000,'EGP',4,'active');
INSERT INTO referral_tree_edges (
  id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,
  rule_version,verified_at,parent_role_at_creation,child_role_at_creation
) VALUES (
  'rpc-v3-referral-edge','rpc-referrer-v3','rpc-customer-v3','RPC-V3-TEST-CODE','verified',
  '{"source":"isolated_worker_rpc_test"}','registration-tree-v2-parent-double-child',
  datetime('now'),'customer','customer'
);
INSERT INTO orders (
  id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
  quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
  customer_user_id,referral_tree_rule_version,commission_snapshot_required,
  commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
  commission_rate_basis_points,commission_payer_rule_version,commission_payer,
  commission_split_rule_version,commission_total_minor,buyer_commission_minor,
  seller_commission_minor,buyer_payable_total_minor,seller_net_minor
) VALUES (
  'rpc-order-v3-replay','rpc-product-v3-replay','rpc-merchant-a','RPC V3 Customer',
  '01000000077','Local test only',1,1000,1000,1000,'EGP','accepted','pending',
  'rpc-customer-v3','registration-tree-v2-parent-double-child',1,
  'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
  'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
  'commission-split-v2-50-20-20-10',25,12,12,1012,988
);
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-customer-v3-concurrent','RPC V3 Concurrent Customer','rpc-customer-v3-concurrent@example.invalid','unused','unused','customer');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-referrer-v3-concurrent','RPC V3 Concurrent Referrer','rpc-referrer-v3-concurrent@example.invalid','unused','unused','customer');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-v3-concurrent','rpc-merchant-a','RPC V3 concurrent fixture',1000,'EGP',4,'active');
INSERT INTO referral_tree_edges (
  id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,
  rule_version,verified_at,parent_role_at_creation,child_role_at_creation
) VALUES (
  'rpc-v3-concurrent-referral-edge','rpc-referrer-v3-concurrent','rpc-customer-v3-concurrent',
  'RPC-V3-CONCURRENT-TEST-CODE','verified','{"source":"isolated_worker_rpc_concurrency_test"}',
  'registration-tree-v2-parent-double-child',datetime('now'),'customer','customer'
);
INSERT INTO orders (
  id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
  quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
  customer_user_id,referral_tree_rule_version,commission_snapshot_required,
  commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
  commission_rate_basis_points,commission_payer_rule_version,commission_payer,
  commission_split_rule_version,commission_total_minor,buyer_commission_minor,
  seller_commission_minor,buyer_payable_total_minor,seller_net_minor
) VALUES (
  'rpc-order-v3-concurrent','rpc-product-v3-concurrent','rpc-merchant-a',
  'RPC V3 Concurrent Customer','01000000078','Local test only',1,1000,1000,1000,'EGP',
  'accepted','pending','rpc-customer-v3-concurrent','registration-tree-v2-parent-double-child',1,
  'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
  'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
  'commission-split-v2-50-20-20-10',25,12,12,1012,988
);
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-customer-v3-cashless','RPC V3 Cashless Customer','rpc-customer-v3-cashless@example.invalid','unused','unused','customer');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-referrer-v3-cashless','RPC V3 Cashless Referrer','rpc-referrer-v3-cashless@example.invalid','unused','unused','customer');
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-referrer-v3-cashless','rpc-referrer-v3-cashless',datetime('now','+1 day'));
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-v3-cashless','rpc-merchant-a','RPC V3 cashless precision fixture',1,'EGP',4,'active');
INSERT INTO referral_tree_edges (
  id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,
  rule_version,verified_at,parent_role_at_creation,child_role_at_creation
) VALUES (
  'rpc-v3-cashless-referral-edge','rpc-referrer-v3-cashless','rpc-customer-v3-cashless',
  'RPC-V3-CASHLESS-TEST-CODE','verified','{"source":"isolated_worker_rpc_cashless_test"}',
  'registration-tree-v2-parent-double-child',datetime('now'),'customer','customer'
);
INSERT INTO orders (
  id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
  quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
  customer_user_id,referral_tree_rule_version,commission_snapshot_required,
  commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
  commission_rate_basis_points,commission_payer_rule_version,commission_payer,
  commission_split_rule_version,commission_total_minor,buyer_commission_minor,
  seller_commission_minor,buyer_payable_total_minor,seller_net_minor
) VALUES (
  'rpc-order-v3-cashless','rpc-product-v3-cashless','rpc-merchant-a','RPC V3 Cashless Customer',
  '01000000079','Local cashless TAHAWY test',1,1,1,1,'EGP','accepted','pending',
  'rpc-customer-v3-cashless','registration-tree-v2-parent-double-child',1,
  'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
  'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
  'commission-split-v2-50-20-20-10',0,0,0,1,1
);
`);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--file", v3SeedSqlPath]);

  if (worker && worker.exitCode === null) {
    const v2Worker = worker;
    await stopChild(v2Worker, "V2 local Worker");
  }
  workerSpawnError = null;
  worker = spawn("bunx", ["wrangler", "dev", "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--ip", "127.0.0.1", "--port", "8803", "--log-level", "info"], {
    cwd: root,
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  worker.once("error", (error) => {
    workerSpawnError = error;
  });
  worker.stdout.on("data", (chunk) => logStream.push(chunk.toString()));
  worker.stderr.on("data", (chunk) => logStream.push(chunk.toString()));
  const v3StartedAt = Date.now();
  let v3Ready = false;
  while (Date.now() - v3StartedAt < 45000) {
    if (workerSpawnError || worker.exitCode !== null) break;
    try {
      const response = await fetch(baseUrl + "/", { signal: AbortSignal.timeout(2000) });
      if (response.status === 200) { v3Ready = true; break; }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!v3Ready) throw new Error("Opt-in V3 local Worker did not become ready."
    + (workerSpawnError ? " Spawn error: " + workerSpawnError.message : "")
    + " Logs: " + logStream.join("").slice(-12000));

  const v3Fulfillment = await postServerFunction(id, {
    orderId: "rpc-order-v3-replay", status: "fulfilled",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (v3Fulfillment.response.status >= 500 || !isSuccessfulServerFunctionResult(v3Fulfillment)) {
    throw new Error("Opt-in V3 Worker fulfillment did not succeed: HTTP " + v3Fulfillment.response.status + " " + v3Fulfillment.body.slice(0, 1400));
  }

  const v3ReplayStateQuery = "SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_referral_v3_policy_enrollments e WHERE e.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_referral_v3_evidence_snapshots s WHERE s.order_id=o.id)||'|'||(SELECT referral_tree_share_minor||':'||transaction_referral_share_minor FROM commission_allocations WHERE order_id=o.id)||'|'||(SELECT vertical_source_pool_minor||':'||horizontal_source_pool_minor FROM commission_referral_v3_policy_enrollments WHERE order_id=o.id)||'|'||(SELECT amount_minor||':'||status FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id=o.id AND r.bucket_key='referral')||'|'||(SELECT json_extract(snapshot_json,'$.evidence.verticalMerchant.state')||':'||json_extract(snapshot_json,'$.evidence.verticalCustomer.state')||':'||json_extract(snapshot_json,'$.evidence.horizontalMerchant.state') FROM commission_referral_v3_evidence_snapshots s WHERE s.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='referral')||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.component_key IN ('referral_tree','transaction_referral'))||'|'||(SELECT COUNT(*) FROM commission_referral_v3_settlements s WHERE s.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca JOIN commission_allocations a ON a.id=ca.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM order_events e WHERE e.order_id=o.id AND e.event_type='commission_allocated') AS state FROM orders o WHERE o.id='rpc-order-v3-replay';";
  const v3StateBeforeReplay = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command", v3ReplayStateQuery]);
  const expectedV3State = "fulfilled|1|1|1|5:5|5:5|10:reserved|verified_absent:verified_present:verified_absent|0|0|0|0|0|0|0|4|1";
  if (!v3StateBeforeReplay.includes(expectedV3State)) {
    throw new Error("Opt-in V3 Worker did not preserve original 5/5 source pools, role-bound evidence, single reserve, and V2/V3 ledger isolation: " + v3StateBeforeReplay);
  }

  const v3FulfillmentReplay = await postServerFunction(id, {
    orderId: "rpc-order-v3-replay", status: "fulfilled",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (v3FulfillmentReplay.response.status >= 500 || !isSuccessfulServerFunctionResult(v3FulfillmentReplay)) {
    throw new Error("V3 fulfilled-order retry did not validate the original source pools: HTTP " + v3FulfillmentReplay.response.status + " " + v3FulfillmentReplay.body.slice(0, 1400));
  }
  const v3StateAfterReplay = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command", v3ReplayStateQuery]);
  if (!v3StateAfterReplay.includes(expectedV3State)) {
    throw new Error("V3 fulfilled-order retry changed the immutable source pools, evidence snapshot, reserve, or ledger counts: " + v3StateAfterReplay);
  }

  const concurrentV3Attempts = await Promise.allSettled([
    postServerFunction(id, { orderId: "rpc-order-v3-concurrent", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
    postServerFunction(id, { orderId: "rpc-order-v3-concurrent", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ]);
  const concurrentV3TransportErrors = concurrentV3Attempts
    .filter((attempt) => attempt.status === "rejected")
    .map((attempt) => String(attempt.reason));
  if (concurrentV3TransportErrors.length) {
    throw new Error("Concurrent V3 fulfillment requests failed at Worker transport: " + JSON.stringify(concurrentV3TransportErrors));
  }
  const concurrentV3Results = concurrentV3Attempts.map((attempt) => attempt.value);
  if (concurrentV3Results.some((result) => result.response.status >= 500
    || !(result.okValue?.t === 2 && [2, 3].includes(result.okValue?.s)))
    || concurrentV3Results.filter((result) => isSuccessfulServerFunctionResult(result)).length !== 1) {
    throw new Error("Concurrent V3 fulfillment did not produce exactly one successful terminal transition: "
      + JSON.stringify(concurrentV3Results.map((result) => ({
        status: result.response.status, body: result.body.slice(0, 900), ok: result.okValue,
      }))));
  }
  const concurrentV3State = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", v3ConfigPath, "--command",
    v3ReplayStateQuery.replaceAll("rpc-order-v3-replay", "rpc-order-v3-concurrent"),
  ]);
  if (!concurrentV3State.includes(expectedV3State)) {
    throw new Error("Concurrent V3 fulfillment duplicated or partially wrote allocation, enrollment, reserve, evidence, components, or audit rows: " + concurrentV3State);
  }
  const prepareV3SettlementId = findRpcId("prepareOwnerReferralV3Settlement");
  const prepareV3Settlement = await postServerFunction(
    prepareV3SettlementId, { orderId: "rpc-order-v3-replay" },
    { cookie: "swenetr_session=rpc-session-owner-policy" },
  );
  if (prepareV3Settlement.response.status >= 500 || prepareV3Settlement.okValue?.s !== 2) {
    throw new Error("Owner-only V3 settlement preparation failed: HTTP " + prepareV3Settlement.response.status + " " + prepareV3Settlement.body.slice(0, 1200));
  }

  // Exercise the actual Worker/D1 V3 writer's final commit boundary. The
  // fulfillment and immutable evidence snapshot must survive, while every
  // settlement destination in the failed follow-up batch must roll back.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command", `
    INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
    VALUES ('rpc-product-v3-commit-fault','rpc-merchant-a','RPC V3 final commit fault fixture',1000,'EGP',4,'active');
    INSERT INTO orders (
      id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
      quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
      customer_user_id,referral_tree_rule_version,commission_snapshot_required,
      commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
      commission_rate_basis_points,commission_payer_rule_version,commission_payer,
      commission_split_rule_version,commission_total_minor,buyer_commission_minor,
      seller_commission_minor,buyer_payable_total_minor,seller_net_minor
    ) VALUES (
      'rpc-order-v3-commit-fault','rpc-product-v3-commit-fault','rpc-merchant-a',
      'RPC V3 commit fault customer','01000000081','Local test only',1,1000,1000,1000,'EGP',
      'accepted','pending','rpc-customer-v3','registration-tree-v2-parent-double-child',1,
      'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
      'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
      'commission-split-v2-50-20-20-10',25,12,12,1012,988
    );
  `]);
  const commitFaultFulfillment = await postServerFunction(id, {
    orderId: "rpc-order-v3-commit-fault", status: "fulfilled",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (commitFaultFulfillment.response.status >= 500
    || !isSuccessfulServerFunctionResult(commitFaultFulfillment)) {
    throw new Error("V3 commit-fault fixture did not fulfill before the injected settlement failure: HTTP " + commitFaultFulfillment.response.status + " " + commitFaultFulfillment.body.slice(0, 1200));
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command",
    "CREATE TRIGGER rpc_fail_v3_final_settlement_commit BEFORE UPDATE OF status ON commission_referral_v3_settlements WHEN NEW.order_id='rpc-order-v3-commit-fault' AND NEW.status='committed' BEGIN SELECT RAISE(ABORT,'injected V3 final settlement commit failure'); END;"]);
  const failedV3SettlementPreparation = await postServerFunction(
    prepareV3SettlementId, { orderId: "rpc-order-v3-commit-fault" },
    { cookie: "swenetr_session=rpc-session-owner-policy" },
  );
  if (failedV3SettlementPreparation.response.status >= 500 || !isRejectedServerFunctionResult(failedV3SettlementPreparation)) {
    throw new Error("Injected final V3 settlement commit failure did not fail closed through the owner Worker RPC: HTTP " + failedV3SettlementPreparation.response.status + " " + failedV3SettlementPreparation.body.slice(0, 1400));
  }
  const failedV3SettlementState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command",
    "SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='referral')||'|'||(SELECT status FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='referral' LIMIT 1)||'|'||(SELECT COUNT(*) FROM commission_referral_v3_settlements s WHERE s.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_referral_v3_pool_transfers t JOIN commission_referral_v3_settlements s ON s.id=t.settlement_id WHERE s.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_referral_v3_settlement_lines l JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id WHERE s.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_referral_v3_tahawy_holds h WHERE h.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_referral_v3_evidence_snapshots e WHERE e.order_id=o.id) FROM orders o JOIN commission_allocations a ON a.order_id=o.id WHERE o.id='rpc-order-v3-commit-fault';"]);
  if (!failedV3SettlementState.includes("fulfilled|1|reserved|0|0|0|0|1")) {
    throw new Error("Failed V3 settlement batch did not preserve fulfilled order/reserve and roll back every destination while retaining the independent evidence snapshot: " + failedV3SettlementState);
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command",
    "DROP TRIGGER rpc_fail_v3_final_settlement_commit;"]);
  const retriedV3SettlementPreparation = await postServerFunction(
    prepareV3SettlementId, { orderId: "rpc-order-v3-commit-fault" },
    { cookie: "swenetr_session=rpc-session-owner-policy" },
  );
  if (retriedV3SettlementPreparation.response.status >= 500 || retriedV3SettlementPreparation.okValue?.s !== 2) {
    throw new Error("Removing the injected fault did not allow the same allocation-scoped V3 settlement retry to commit: HTTP " + retriedV3SettlementPreparation.response.status + " " + retriedV3SettlementPreparation.body.slice(0, 1200));
  }
  const retriedV3SettlementState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command",
    "SELECT o.status||'|'||(SELECT status FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='referral')||'|'||(SELECT status FROM commission_referral_v3_settlements s WHERE s.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_referral_v3_settlement_lines l JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id WHERE s.order_id=o.id)||'|'||(SELECT status FROM commission_referral_v3_tahawy_holds h WHERE h.order_id=o.id) FROM orders o JOIN commission_allocations a ON a.order_id=o.id WHERE o.id='rpc-order-v3-commit-fault';"]);
  if (!/fulfilled\|reserved\|committed\|[1-9][0-9]*\|held/.test(retriedV3SettlementState)) {
    throw new Error("Same allocation retry after injected failure did not create one committed held settlement while preserving reserve and TAHAWY hold: " + retriedV3SettlementState);
  }
  const committedV3Replay = await postServerFunction(
    prepareV3SettlementId, { orderId: "rpc-order-v3-commit-fault" },
    { cookie: "swenetr_session=rpc-session-owner-policy" },
  );
  if (committedV3Replay.response.status >= 500
    || committedV3Replay.okValue?.s !== 2
    || committedV3Replay.okValue?.v?.repeated !== true) {
    throw new Error("Committed V3 settlement replay did not return the exact existing settlement as repeated: HTTP " + committedV3Replay.response.status + " " + committedV3Replay.body.slice(0, 1200));
  }
  const committedV3ReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command",
    "SELECT (SELECT COUNT(*) FROM commission_referral_v3_settlements WHERE order_id='rpc-order-v3-commit-fault')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_pool_transfers t JOIN commission_referral_v3_settlements s ON s.id=t.settlement_id WHERE s.order_id='rpc-order-v3-commit-fault')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_settlement_lines l JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id WHERE s.order_id='rpc-order-v3-commit-fault')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_tahawy_holds WHERE order_id='rpc-order-v3-commit-fault');"]);
  if (!/1\|[0-9]+\|[1-9][0-9]*\|1/.test(committedV3ReplayState)) {
    throw new Error("Committed V3 settlement replay duplicated or lost a settlement destination/TAHAWY hold: " + committedV3ReplayState);
  }

  // Lose the acknowledgement after the V3 settlement commit itself, then
  // replay the exact owner RPC and prove it resolves to the single durable write.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command", `
    INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
    VALUES ('rpc-product-v3-lost-ack','rpc-merchant-a','RPC V3 lost acknowledgement fixture',1000,'EGP',4,'active');
    INSERT INTO orders (
      id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
      quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
      customer_user_id,referral_tree_rule_version,commission_snapshot_required,
      commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
      commission_rate_basis_points,commission_payer_rule_version,commission_payer,
      commission_split_rule_version,commission_total_minor,buyer_commission_minor,
      seller_commission_minor,buyer_payable_total_minor,seller_net_minor
    ) VALUES (
      'rpc-order-v3-lost-ack','rpc-product-v3-lost-ack','rpc-merchant-a',
      'RPC V3 lost acknowledgement customer','01000000083','Local test only',1,1000,1000,1000,'EGP',
      'accepted','pending','rpc-customer-v3','registration-tree-v2-parent-double-child',1,
      'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
      'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
      'commission-split-v2-50-20-20-10',25,12,12,1012,988
    );
  `]);
  const lostAckV3Fulfillment = await postServerFunction(id, {
    orderId: "rpc-order-v3-lost-ack", status: "fulfilled",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (lostAckV3Fulfillment.response.status >= 500
    || !isSuccessfulServerFunctionResult(lostAckV3Fulfillment)) {
    throw new Error("V3 lost-ack fixture did not fulfill: HTTP " + lostAckV3Fulfillment.response.status + " " + lostAckV3Fulfillment.body.slice(0, 1200));
  }
  const lostAckV3Settlement = await postServerFunctionDropResponseAfterHeaders(
    prepareV3SettlementId, { orderId: "rpc-order-v3-lost-ack" },
    { cookie: "swenetr_session=rpc-session-owner-policy" },
  );
  if (!lostAckV3Settlement.responseHeadersReceived || lostAckV3Settlement.status >= 500) {
    throw new Error("V3 settlement acknowledgement-loss simulation did not complete the owner Worker RPC: " + JSON.stringify(lostAckV3Settlement));
  }
  const lostAckV3SettlementRetry = await postServerFunction(
    prepareV3SettlementId, { orderId: "rpc-order-v3-lost-ack" },
    { cookie: "swenetr_session=rpc-session-owner-policy" },
  );
  if (lostAckV3SettlementRetry.response.status >= 500
    || lostAckV3SettlementRetry.okValue?.s !== 2
    || lostAckV3SettlementRetry.okValue?.v?.repeated !== true) {
    throw new Error("Exact V3 settlement retry after lost acknowledgement did not return the committed settlement: HTTP "
      + lostAckV3SettlementRetry.response.status + " " + lostAckV3SettlementRetry.body.slice(0, 1200));
  }
  const lostAckV3State = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command",
    "SELECT (SELECT COUNT(*) FROM commission_referral_v3_settlements WHERE order_id='rpc-order-v3-lost-ack')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_pool_transfers t JOIN commission_referral_v3_settlements s ON s.id=t.settlement_id WHERE s.order_id='rpc-order-v3-lost-ack')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_settlement_lines l JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id WHERE s.order_id='rpc-order-v3-lost-ack')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_tahawy_holds WHERE order_id='rpc-order-v3-lost-ack')||'|'||(SELECT status FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-v3-lost-ack' AND r.bucket_key='referral' LIMIT 1);"]);
  if (!/1\|[0-9]+\|[1-9][0-9]*\|1\|reserved/.test(lostAckV3State)) {
    throw new Error("Lost-ack V3 settlement retry duplicated or partially wrote destinations or released the reserve: " + lostAckV3State);
  }
  console.log("[http-rpc-security] V3 settlement committed, its HTTP acknowledgement was discarded, and exact owner-RPC replay returned the existing held settlement with reserve unchanged.");

  // Race two independent authenticated Worker RPC requests against the same
  // newly fulfilled allocation before either settlement has been prepared.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command", `
    INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
    VALUES ('rpc-product-v3-settlement-race','rpc-merchant-a','RPC V3 settlement race fixture',1000,'EGP',4,'active');
    INSERT INTO orders (
      id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
      quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
      customer_user_id,referral_tree_rule_version,commission_snapshot_required,
      commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
      commission_rate_basis_points,commission_payer_rule_version,commission_payer,
      commission_split_rule_version,commission_total_minor,buyer_commission_minor,
      seller_commission_minor,buyer_payable_total_minor,seller_net_minor
    ) VALUES (
      'rpc-order-v3-settlement-race','rpc-product-v3-settlement-race','rpc-merchant-a',
      'RPC V3 settlement race customer','01000000082','Local test only',1,1000,1000,1000,'EGP',
      'accepted','pending','rpc-customer-v3','registration-tree-v2-parent-double-child',1,
      'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
      'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
      'commission-split-v2-50-20-20-10',25,12,12,1012,988
    );
  `]);
  const raceFulfillment = await postServerFunction(id, {
    orderId: "rpc-order-v3-settlement-race", status: "fulfilled",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (raceFulfillment.response.status >= 500
    || !isSuccessfulServerFunctionResult(raceFulfillment)) {
    throw new Error("V3 settlement-race fixture did not fulfill before concurrent preparation: HTTP " + raceFulfillment.response.status + " " + raceFulfillment.body.slice(0, 1200));
  }
  const concurrentV3SettlementResults = await Promise.all([
    postServerFunction(prepareV3SettlementId, { orderId: "rpc-order-v3-settlement-race" }, { cookie: "swenetr_session=rpc-session-owner-policy" }),
    postServerFunction(prepareV3SettlementId, { orderId: "rpc-order-v3-settlement-race" }, { cookie: "swenetr_session=rpc-session-owner-policy" }),
  ]);
  if (concurrentV3SettlementResults.some(result => result.response.status >= 500 || result.okValue?.s !== 2)) {
    throw new Error("Concurrent same-allocation V3 settlement RPCs did not converge successfully: "
      + JSON.stringify(concurrentV3SettlementResults.map(result => ({ status: result.response.status, body: result.body.slice(0, 1000), ok: result.okValue }))));
  }
  const concurrentV3SettlementState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command",
    "SELECT (SELECT COUNT(*) FROM commission_referral_v3_settlements WHERE order_id='rpc-order-v3-settlement-race')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_pool_transfers t JOIN commission_referral_v3_settlements s ON s.id=t.settlement_id WHERE s.order_id='rpc-order-v3-settlement-race')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_settlement_lines l JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id WHERE s.order_id='rpc-order-v3-settlement-race')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_tahawy_holds WHERE order_id='rpc-order-v3-settlement-race')||'|'||(SELECT status FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-v3-settlement-race' AND r.bucket_key='referral' LIMIT 1);"]);
  if (!/1\|[0-9]+\|[1-9][0-9]*\|1\|reserved/.test(concurrentV3SettlementState)) {
    throw new Error("Concurrent V3 settlement RPCs duplicated/partially wrote destinations or released the reserve: " + concurrentV3SettlementState);
  }


  // Two owner RPCs race to prepare the same already-fulfilled allocation.
  // The unique allocation identity and exact readback must converge to one
  // committed settlement and one set of held destinations.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command", `
    INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
    VALUES ('rpc-product-v3-concurrent-settlement','rpc-merchant-a','RPC V3 concurrent settlement fixture',1000,'EGP',4,'active');
    INSERT INTO orders (
      id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
      quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,
      customer_user_id,referral_tree_rule_version,commission_snapshot_required,
      commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
      commission_rate_basis_points,commission_payer_rule_version,commission_payer,
      commission_split_rule_version,commission_total_minor,buyer_commission_minor,
      seller_commission_minor,buyer_payable_total_minor,seller_net_minor
    ) VALUES (
      'rpc-order-v3-concurrent-settlement','rpc-product-v3-concurrent-settlement','rpc-merchant-a',
      'RPC V3 concurrent settlement customer','01000000082','Local test only',1,1000,1000,1000,'EGP',
      'accepted','pending','rpc-customer-v3','registration-tree-v2-parent-double-child',1,
      'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale',
      'commission-rate-v2-250bp',250,'commission-payer-v2-shared-125bp','shared',
      'commission-split-v2-50-20-20-10',25,12,12,1012,988
    );
  `]);
  const concurrentSettlementFulfillment = await postServerFunction(id, {
    orderId: "rpc-order-v3-concurrent-settlement", status: "fulfilled",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (concurrentSettlementFulfillment.response.status >= 500
    || !isSuccessfulServerFunctionResult(concurrentSettlementFulfillment)) {
    throw new Error("Concurrent V3 settlement fixture did not fulfill: HTTP " + concurrentSettlementFulfillment.response.status + " " + concurrentSettlementFulfillment.body.slice(0, 1200));
  }
  const concurrentSettlementResults = await Promise.all([
    postServerFunction(prepareV3SettlementId, { orderId: "rpc-order-v3-concurrent-settlement" }, { cookie: "swenetr_session=rpc-session-owner-policy" }),
    postServerFunction(prepareV3SettlementId, { orderId: "rpc-order-v3-concurrent-settlement" }, { cookie: "swenetr_session=rpc-session-owner-policy" }),
  ]);
  if (concurrentSettlementResults.some((result) => result.response.status >= 500 || result.okValue?.s !== 2)) {
    throw new Error("Concurrent owner V3 settlement preparation did not converge to successful exact settlement responses: "
      + JSON.stringify(concurrentSettlementResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 900), ok: result.okValue }))));
  }
  const concurrentSettlementState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", v3ConfigPath, "--command",
    "SELECT (SELECT COUNT(*) FROM commission_referral_v3_settlements WHERE order_id='rpc-order-v3-concurrent-settlement')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_settlement_lines l JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id WHERE s.order_id='rpc-order-v3-concurrent-settlement')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_pool_transfers t JOIN commission_referral_v3_settlements s ON s.id=t.settlement_id WHERE s.order_id='rpc-order-v3-concurrent-settlement')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_tahawy_holds WHERE order_id='rpc-order-v3-concurrent-settlement')||'|'||(SELECT status FROM commission_reserves WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='rpc-order-v3-concurrent-settlement') AND bucket_key='referral');"]);
  if (!/^1\\|[1-9][0-9]*\\|[0-9]+\\|1\\|reserved/.test(concurrentSettlementState)) {
    throw new Error("Concurrent owner settlement RPCs created duplicate or partial V3 destinations or changed the held reserve: " + concurrentSettlementState);
  }

  const v3LineLookup = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", v3ConfigPath, "--command",
    "SELECT 'V3SOURCE:'||hex(l.id)||':END' FROM commission_referral_v3_settlement_lines l JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id WHERE s.order_id='rpc-order-v3-replay' AND l.disposition='reward' AND l.subpath='vertical_customer' AND l.recipient_id='rpc-referrer-v3' ORDER BY l.id LIMIT 1;",
  ]);
  const encodedV3LineId = v3LineLookup.match(/V3SOURCE:([0-9A-F]+):END/)?.[1];
  if (!encodedV3LineId) {
    throw new Error("Owner V3 settlement preparation did not create a claimable customer referral line: " + v3LineLookup);
  }
  const v3LineId = Buffer.from(encodedV3LineId, "hex").toString("utf8");
  const v3AggregationPayload = {
    sourceEntitlementType: "referral_v3_settlement_line",
    sourceEntitlementId: v3LineId,
    routeChoice: "swenetr_threshold",
    idempotencyKey: "rpc:aggregation:v3-referral-line",
  };
  const v3AggregationChoice = await postServerFunction(
    aggregationChoiceId, v3AggregationPayload,
    { cookie: "swenetr_session=rpc-session-referrer-v3" },
  );
  if (v3AggregationChoice.response.status >= 500 || v3AggregationChoice.okValue?.s !== 2) {
    throw new Error("Beneficiary V3 referral-line aggregation claim failed: HTTP " + v3AggregationChoice.response.status + " " + v3AggregationChoice.body.slice(0, 1200));
  }
  const v3AggregationReplay = await postServerFunction(
    aggregationChoiceId, v3AggregationPayload,
    { cookie: "swenetr_session=rpc-session-referrer-v3" },
  );
  if (v3AggregationReplay.response.status >= 500 || v3AggregationReplay.okValue?.s !== 2) {
    throw new Error("V3 referral-line aggregation idempotent replay failed: HTTP " + v3AggregationReplay.response.status + " " + v3AggregationReplay.body.slice(0, 1200));
  }
  const v3CompetingKeyClaim = await postServerFunction(
    aggregationChoiceId,
    { ...v3AggregationPayload, idempotencyKey: "rpc:aggregation:v3-referral-line-competing-key" },
    { cookie: "swenetr_session=rpc-session-referrer-v3" },
  );
  if (v3CompetingKeyClaim.response.status >= 500 || !isRejectedServerFunctionResult(v3CompetingKeyClaim)) {
    throw new Error("A competing idempotency key claimed an already-claimed cash-backed V3 referral line: HTTP " + v3CompetingKeyClaim.response.status + " " + v3CompetingKeyClaim.body.slice(0, 1200));
  }
  const v3AggregationIsolation = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", v3ConfigPath, "--command",
    "SELECT (SELECT COUNT(*) FROM tahawy_aggregation_book_entries WHERE source_entitlement_type='referral_v3_settlement_line' AND source_entitlement_id=(SELECT id FROM commission_referral_v3_settlement_lines WHERE settlement_id=(SELECT id FROM commission_referral_v3_settlements WHERE order_id='rpc-order-v3-replay') AND recipient_id='rpc-referrer-v3' AND disposition='reward' LIMIT 1))||'|'||(SELECT status FROM commission_reserves WHERE allocation_id=(SELECT allocation_id FROM commission_referral_v3_settlements WHERE order_id='rpc-order-v3-replay') AND bucket_key='referral')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca JOIN commission_allocations a ON a.id=ca.allocation_id WHERE a.order_id='rpc-order-v3-replay' AND ca.status<>'held')||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='rpc-order-v3-replay' AND b.component_key IN ('referral_tree','transaction_referral'));",
  ]);
  if (!v3AggregationIsolation.includes("1|reserved|0|0")) {
    throw new Error("V3 aggregation claim duplicated or released the referral reserve/component accruals or touched Budget Surplus: " + v3AggregationIsolation);
  }
  const crossAccountV3Aggregation = await postServerFunction(
    aggregationChoiceId,
    { ...v3AggregationPayload, idempotencyKey: "rpc:aggregation:v3-cross-account" },
    { cookie: "swenetr_session=rpc-session-merchant-a" },
  );
  if (crossAccountV3Aggregation.response.status >= 500 || !isRejectedServerFunctionResult(crossAccountV3Aggregation)) {
    throw new Error("Cross-account V3 referral-line aggregation was not denied: " + crossAccountV3Aggregation.body.slice(0, 1000));
  }

  const v3ClaimLookup = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", v3ConfigPath, "--command",
    "SELECT 'V3CLAIM:'||hex(id)||':END' FROM tahawy_aggregation_book_entries WHERE source_entitlement_type='referral_v3_settlement_line' AND source_entitlement_id='" + v3LineId + "' AND entry_kind='claim' LIMIT 1;",
  ]);
  const encodedV3ClaimId = v3ClaimLookup.match(/V3CLAIM:([0-9A-F]+):END/)?.[1];
  if (!encodedV3ClaimId) throw new Error("Could not locate the persisted V3 claim for compensation: " + v3ClaimLookup);
  const v3ClaimId = Buffer.from(encodedV3ClaimId,"hex").toString("utf8");
  const v3CompensationRequestPayload = {
    claimEntryId:v3ClaimId,reasonCode:"user_requested",
    idempotencyKey:"rpc:compensation:v3-cash-backed-request",
  };
  const crossAccountV3CompensationRequest = await postServerFunction(
    requestTahawyCompensationId,v3CompensationRequestPayload,
    {cookie:"swenetr_session=rpc-session-merchant-a"},
  );
  if (crossAccountV3CompensationRequest.response.status>=500 || !isRejectedServerFunctionResult(crossAccountV3CompensationRequest)) {
    throw new Error("A different account opened compensation for another user's V3 claim: "+crossAccountV3CompensationRequest.body.slice(0,1000));
  }
  const v3BudgetStateBeforeCompensation = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries);", v3ConfigPath);
  const v3CompensationRequest = await postServerFunction(
    requestTahawyCompensationId,v3CompensationRequestPayload,
    {cookie:"swenetr_session=rpc-session-referrer-v3"},
  );
  if (v3CompensationRequest.response.status>=500 || v3CompensationRequest.okValue?.s!==2) {
    throw new Error("Beneficiary could not request compensation for their V3 claim: "+v3CompensationRequest.body.slice(0,1200));
  }
  const v3CompensationRequestReplay = await postServerFunction(
    requestTahawyCompensationId,v3CompensationRequestPayload,
    {cookie:"swenetr_session=rpc-session-referrer-v3"},
  );
  if (v3CompensationRequestReplay.response.status>=500 || v3CompensationRequestReplay.okValue?.s!==2) {
    throw new Error("Exact V3 compensation request replay did not return the same case: "+v3CompensationRequestReplay.body.slice(0,1000));
  }
  const v3CompensationCaseLookup = runWrangler([
    "d1","execute",databaseName,"--local","--persist-to",persistDir,
    "--config",v3ConfigPath,"--command",
    "SELECT 'V3CASE:'||hex(id)||':END' FROM tahawy_aggregation_compensation_cases WHERE claim_entry_id='"+v3ClaimId+"' LIMIT 1;",
  ]);
  const encodedV3CaseId=v3CompensationCaseLookup.match(/V3CASE:([0-9A-F]+):END/)?.[1];
  if(!encodedV3CaseId) throw new Error("V3 compensation request did not persist its case: "+v3CompensationCaseLookup);
  const v3CaseId=Buffer.from(encodedV3CaseId,"hex").toString("utf8");
  const nonOwnerV3CompensationApproval=await postServerFunction(
    approveOwnerTahawyCompensationId,
    {caseId:v3CaseId,idempotencyKey:"rpc:compensation:v3-cash-backed-nonowner"},
    {cookie:"swenetr_session=rpc-session-merchant-a"},
  );
  if(nonOwnerV3CompensationApproval.response.status>=500 || !isRejectedServerFunctionResult(nonOwnerV3CompensationApproval)) {
    throw new Error("Non-owner approved a TAHAWY V3 compensation case: "+nonOwnerV3CompensationApproval.body.slice(0,1000));
  }
  const beneficiaryV3CompensationApproval=await postServerFunction(
    approveOwnerTahawyCompensationId,
    {caseId:v3CaseId,idempotencyKey:"rpc:compensation:v3-cash-backed-beneficiary"},
    {cookie:"swenetr_session=rpc-session-referrer-v3"},
  );
  if(beneficiaryV3CompensationApproval.response.status>=500 || !isRejectedServerFunctionResult(beneficiaryV3CompensationApproval)) {
    throw new Error("Beneficiary self-approved a TAHAWY V3 compensation case: "+beneficiaryV3CompensationApproval.body.slice(0,1000));
  }
  const v3CompensationApprovalPayload={
    caseId:v3CaseId,idempotencyKey:"rpc:compensation:v3-cash-backed-owner-approval",
  };
  const v3CompensationApproval=await postServerFunction(
    approveOwnerTahawyCompensationId,v3CompensationApprovalPayload,
    {cookie:"swenetr_session=rpc-session-owner-policy"},
  );
  if(v3CompensationApproval.response.status>=500 || v3CompensationApproval.okValue?.s!==2) {
    throw new Error("Configured owner could not approve and atomically execute cash-backed V3 compensation: "+v3CompensationApproval.body.slice(0,1500));
  }
  const v3CompensationApprovalReplay=await postServerFunction(
    approveOwnerTahawyCompensationId,v3CompensationApprovalPayload,
    {cookie:"swenetr_session=rpc-session-owner-policy"},
  );
  if(v3CompensationApprovalReplay.response.status>=500 || v3CompensationApprovalReplay.okValue?.s!==2) {
    throw new Error("Exact owner compensation approval replay was not idempotent: "+v3CompensationApprovalReplay.body.slice(0,1000));
  }
  const v3CashAmountState=runWrangler(["d1","execute",databaseName,"--local","--persist-to",persistDir,"--config",v3ConfigPath,"--command","SELECT 'CASHAMOUNT:'||amount_minor||':END' FROM commission_referral_v3_settlement_lines WHERE id='"+v3LineId+"';"]);
  const v3ExpectedCashReturnCount=Number(v3CashAmountState.match(/(?:^|\s)([0-9]+)(?:\s|$)/)?.[1]??"0")>0?1:0;
  const v3CompensationState=runWrangler([
    "d1","execute",databaseName,"--local","--persist-to",persistDir,
    "--config",v3ConfigPath,"--command",
    "SELECT (SELECT COUNT(*) FROM tahawy_aggregation_compensation_cases WHERE claim_entry_id='"+v3ClaimId+"')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_compensation_approvals WHERE case_id='"+v3CaseId+"')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_compensation_case_events WHERE case_id='"+v3CaseId+"' AND event_type='completed')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_book_entries WHERE id='"+v3ClaimId+"' AND entry_kind='claim')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_book_entries WHERE entry_kind='reversal' AND compensates_entry_id='"+v3ClaimId+"')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_compensation_return_entries WHERE claim_entry_id='"+v3ClaimId+"' AND instrument_kind='cash_entitlement')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_compensation_return_entries WHERE claim_entry_id='"+v3ClaimId+"' AND instrument_kind='tahawy_source_pool')||'|'||(SELECT status FROM commission_reserves WHERE id=(SELECT reserve_id FROM commission_referral_v3_settlements WHERE id=(SELECT settlement_id FROM commission_referral_v3_settlement_lines WHERE id='"+v3LineId+"')))||'|'||(SELECT status FROM commission_referral_v3_tahawy_holds WHERE id=(SELECT tahawy_hold_id FROM commission_referral_v3_settlements WHERE id=(SELECT settlement_id FROM commission_referral_v3_settlement_lines WHERE id='"+v3LineId+"')))||'|'||(CASE WHEN (SELECT remaining_reserved_minor FROM commission_referral_v3_compensation_reserve_balances WHERE reserve_id=(SELECT reserve_id FROM commission_referral_v3_settlements WHERE id=(SELECT settlement_id FROM commission_referral_v3_settlement_lines WHERE id='"+v3LineId+"')))=(SELECT r.amount_minor-l.amount_minor FROM commission_reserves r JOIN commission_referral_v3_settlements s ON s.reserve_id=r.id JOIN commission_referral_v3_settlement_lines l ON l.settlement_id=s.id WHERE l.id='"+v3LineId+"') THEN 1 ELSE 0 END)||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca JOIN commission_allocations a ON a.id=ca.allocation_id WHERE a.order_id='rpc-order-v3-replay' AND ca.status<>'held');",
  ]);
  const v3CompensationFields=v3CompensationState.trim().split("|");
  if(v3CompensationFields.length!==11 || v3CompensationFields[0]!=="1" || v3CompensationFields[1]!=="1" || v3CompensationFields[2]!=="1" || v3CompensationFields[3]!=="1" || v3CompensationFields[4]!=="1" || v3CompensationFields[5]!==String(v3ExpectedCashReturnCount) || v3CompensationFields[6]!=="1" || v3CompensationFields[7]!=="reserved" || v3CompensationFields[8]!=="held" || v3CompensationFields[9]!=="1" || v3CompensationFields[10]!=="0") {
    throw new Error("Cash-backed V3 compensation did not atomically reverse the claim, return only its exact line amounts, and preserve remaining reserve/hold backing: "+v3CompensationState+"; source amount="+v3CashAmountState);
  }
  const v3BudgetStateAfterCompensation = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries);", v3ConfigPath);
  const compactBudgetState=(output)=>output.match(/([0-9]+\|[0-9]+\|[0-9]+)/)?.[1];
  if(!compactBudgetState(v3BudgetStateBeforeCompensation) || compactBudgetState(v3BudgetStateBeforeCompensation)!==compactBudgetState(v3BudgetStateAfterCompensation)) {
    throw new Error("V3 compensation changed Budget Surplus: before="+v3BudgetStateBeforeCompensation+" after="+v3BudgetStateAfterCompensation);
  }
  const v3CompensationRequestConflict=await postServerFunction(
    requestTahawyCompensationId,
    {...v3CompensationRequestPayload,idempotencyKey:"rpc:compensation:v3-cash-backed-conflicting-request"},
    {cookie:"swenetr_session=rpc-session-referrer-v3"},
  );
  if(v3CompensationRequestConflict.response.status>=500 || !isRejectedServerFunctionResult(v3CompensationRequestConflict)) {
    throw new Error("A second compensation request opened for the same V3 claim: "+v3CompensationRequestConflict.body.slice(0,1000));
  }
  const v3ClaimAfterCompensation=await postServerFunction(
    aggregationChoiceId,v3AggregationPayload,
    {cookie:"swenetr_session=rpc-session-referrer-v3"},
  );
  if(v3ClaimAfterCompensation.response.status>=500 || !isRejectedServerFunctionResult(v3ClaimAfterCompensation)) {
    throw new Error("Original V3 source claim became claimable again after compensation: "+v3ClaimAfterCompensation.body.slice(0,1000));
  }
  console.log("[http-rpc-security] cash-backed V3 compensation passed beneficiary ownership, owner-only approval, exact replay, atomic reversal + line-level cash/TAHAWY returns, reserve/hold preservation, and source-claim uniqueness.");

  console.log("[http-rpc-security] owner-only V3 settlement preparation exposed an immutable held reward line; beneficiary claimed it into the same TAHAWY aggregation book, exact replay was idempotent, and cross-account access was denied without reserve release.");

  // A one-minor-unit sale produces zero rounded cash commission but a positive
  // exact TAHAWY commission. It must follow the dedicated cashless hold/settlement
  // route without inventing a one-minor-unit reserve.
  const cashlessV3Fulfillment = await postServerFunction(id,
    { orderId: "rpc-order-v3-cashless", status: "fulfilled" },
    { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (cashlessV3Fulfillment.response.status >= 500
    || !isSuccessfulServerFunctionResult(cashlessV3Fulfillment)) {
    throw new Error("TAHAWY-only V3 fulfillment did not complete: HTTP " + cashlessV3Fulfillment.response.status + " " + cashlessV3Fulfillment.body.slice(0, 1400));
  }
  const cashlessState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", v3ConfigPath, "--command",
    "SELECT o.status||'|'||a.referral_share_minor||'|'||a.referral_tree_share_minor||':'||a.transaction_referral_share_minor||'|'||a.referral_tree_share_tahawy||':'||a.transaction_referral_share_tahawy||'|'||(SELECT COUNT(*) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='referral')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_policy_enrollments e WHERE e.allocation_id=a.id) FROM orders o JOIN commission_allocations a ON a.order_id=o.id WHERE o.id='rpc-order-v3-cashless';",
  ]);
  if (!cashlessState.includes("fulfilled|0|0:0|500000:500000|0|1")) {
    throw new Error("TAHAWY-only fulfillment did not preserve zero cash/positive exact source pools without a cash reserve: " + cashlessState);
  }
  const prepareCashlessV3 = await postServerFunction(
    prepareV3SettlementId, { orderId: "rpc-order-v3-cashless" },
    { cookie: "swenetr_session=rpc-session-owner-policy" },
  );
  if (prepareCashlessV3.response.status >= 500 || prepareCashlessV3.okValue?.s !== 2
    || prepareCashlessV3.okValue?.v?.financialBoundary?.liveCurrencyMoved !== false) {
    throw new Error("Owner-only cashless V3 TAHAWY settlement preparation failed: HTTP " + prepareCashlessV3.response.status + " " + prepareCashlessV3.body.slice(0, 1400));
  }
  const cashlessLineLookup = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", v3ConfigPath, "--command",
    "SELECT 'CASHLESSSOURCE:'||hex(l.id)||':END' FROM commission_referral_v3_tahawy_only_settlement_lines l JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id WHERE s.order_id='rpc-order-v3-cashless' AND l.disposition='reward' AND l.subpath='vertical_customer' AND l.recipient_id='rpc-referrer-v3-cashless' ORDER BY l.id LIMIT 1;",
  ]);
  const encodedCashlessLineId = cashlessLineLookup.match(/CASHLESSSOURCE:([0-9A-F]+):END/)?.[1];
  if (!encodedCashlessLineId) {
    throw new Error("Cashless V3 settlement did not materialize the verified customer referral line: " + cashlessLineLookup);
  }
  const cashlessLineId = Buffer.from(encodedCashlessLineId, "hex").toString("utf8");
  const cashlessAggregationPayload = {
    sourceEntitlementType: "referral_v3_tahawy_only_settlement_line",
    sourceEntitlementId: cashlessLineId,
    routeChoice: "swenetr_threshold",
    idempotencyKey: "rpc:aggregation:v3-cashless-referral-line",
  };
  const cashlessDirectLiveAttempt = await postServerFunction(
    aggregationChoiceId,
    { ...cashlessAggregationPayload, routeChoice: "direct_live_currency", idempotencyKey: "rpc:aggregation:v3-cashless-direct-live-denied" },
    { cookie: "swenetr_session=rpc-session-referrer-v3-cashless" },
  );
  if (cashlessDirectLiveAttempt.response.status >= 500 || !isRejectedServerFunctionResult(cashlessDirectLiveAttempt)) {
    throw new Error("Cashless TAHAWY-only direct-live-currency choice was not denied: " + cashlessDirectLiveAttempt.body.slice(0, 1200));
  }
  const [cashlessClaim, cashlessConcurrentClaim] = await Promise.all([
    postServerFunction(aggregationChoiceId, cashlessAggregationPayload,
      { cookie: "swenetr_session=rpc-session-referrer-v3-cashless" }),
    postServerFunction(aggregationChoiceId, cashlessAggregationPayload,
      { cookie: "swenetr_session=rpc-session-referrer-v3-cashless" }),
  ]);
  for (const result of [cashlessClaim, cashlessConcurrentClaim]) {
    if (result.response.status >= 500 || result.okValue?.s !== 2) {
      throw new Error("Concurrent cashless TAHAWY-only beneficiary claims did not converge safely: HTTP " + result.response.status + " " + result.body.slice(0, 1400));
    }
  }
  if (cashlessClaim.okValue?.v?.entryId !== cashlessConcurrentClaim.okValue?.v?.entryId) {
    throw new Error("Concurrent cashless TAHAWY-only claims did not resolve to the same immutable claim entry.");
  }
  const cashlessClaimReplay = await postServerFunction(
    aggregationChoiceId, cashlessAggregationPayload,
    { cookie: "swenetr_session=rpc-session-referrer-v3-cashless" },
  );
  if (cashlessClaimReplay.response.status >= 500 || cashlessClaimReplay.okValue?.s !== 2
    || cashlessClaimReplay.okValue?.v?.entryId !== cashlessClaim.okValue?.v?.entryId) {
    throw new Error("Cashless TAHAWY-only claim replay was not idempotent: HTTP " + cashlessClaimReplay.response.status + " " + cashlessClaimReplay.body.slice(0, 1200));
  }
  const cashlessDifferentKeyClaim = await postServerFunction(
    aggregationChoiceId,
    { ...cashlessAggregationPayload, idempotencyKey: "rpc:aggregation:v3-cashless-competing-key" },
    { cookie: "swenetr_session=rpc-session-referrer-v3-cashless" },
  );
  if (cashlessDifferentKeyClaim.response.status >= 500 || !isRejectedServerFunctionResult(cashlessDifferentKeyClaim)) {
    throw new Error("A second key claimed an already-claimed cashless source: " + cashlessDifferentKeyClaim.body.slice(0, 1200));
  }
  const cashlessCrossAccount = await postServerFunction(
    aggregationChoiceId,
    { ...cashlessAggregationPayload, idempotencyKey: "rpc:aggregation:v3-cashless-cross-account" },
    { cookie: "swenetr_session=rpc-session-merchant-a" },
  );
  if (cashlessCrossAccount.response.status >= 500 || !isRejectedServerFunctionResult(cashlessCrossAccount)) {
    throw new Error("Cross-account cashless TAHAWY-only claim was not denied: " + cashlessCrossAccount.body.slice(0, 1200));
  }
  const cashlessClaimState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", v3ConfigPath, "--command",
    "SELECT (SELECT COUNT(*) FROM tahawy_aggregation_book_entries WHERE source_entitlement_type='referral_v3_tahawy_only_settlement_line' AND source_entitlement_id='" + cashlessLineId + "' AND entry_kind='claim')||'|'||(SELECT source_amount_minor||':'||source_currency FROM tahawy_aggregation_book_entries WHERE source_entitlement_type='referral_v3_tahawy_only_settlement_line' AND source_entitlement_id='" + cashlessLineId + "' AND entry_kind='claim' LIMIT 1)||'|'||(SELECT status FROM commission_referral_v3_tahawy_holds WHERE allocation_id='rpc-order-v3-cashless' OR allocation_id=(SELECT id FROM commission_allocations WHERE order_id='rpc-order-v3-cashless'))||'|'||(SELECT COUNT(*) FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-v3-cashless' AND r.bucket_key='referral')||'|'||(SELECT COUNT(*) FROM commission_referral_v3_tahawy_only_settlements s WHERE s.order_id='rpc-order-v3-cashless' AND s.status='committed');",
  ]);
  if (!cashlessClaimState.includes("1|0:EGP|held|0|1")) {
    throw new Error("Cashless V3 claim changed cash reserves or failed exact TAHAWY book persistence: " + cashlessClaimState);
  }

  const changedCashlessReplay = await postServerFunction(
    aggregationChoiceId,
    { ...cashlessAggregationPayload, sourceEntitlementId: cashlessLineId + "-altered" },
    { cookie: "swenetr_session=rpc-session-referrer-v3-cashless" },
  );
  if (changedCashlessReplay.response.status >= 500 || !isRejectedServerFunctionResult(changedCashlessReplay)) {
    throw new Error("Changed cashless claim payload reused an existing idempotency key: " + changedCashlessReplay.body.slice(0, 1200));
  }


  const cashlessClaimLookup = runWrangler([
    "d1","execute",databaseName,"--local","--persist-to",persistDir,
    "--config",v3ConfigPath,"--command",
    "SELECT 'CASHLESSCLAIM:'||hex(id)||':END' FROM tahawy_aggregation_book_entries WHERE source_entitlement_type='referral_v3_tahawy_only_settlement_line' AND source_entitlement_id='"+cashlessLineId+"' AND entry_kind='claim' LIMIT 1;",
  ]);
  const encodedCashlessClaimId=cashlessClaimLookup.match(/CASHLESSCLAIM:([0-9A-F]+):END/)?.[1];
  if(!encodedCashlessClaimId) throw new Error("Could not locate cashless V3 claim for compensation: "+cashlessClaimLookup);
  const cashlessClaimId=Buffer.from(encodedCashlessClaimId,"hex").toString("utf8");
  const cashlessCompensationRequestPayload={
    claimEntryId:cashlessClaimId,reasonCode:"user_requested",
    idempotencyKey:"rpc:compensation:v3-cashless-request",
  };
  const cashlessCompensationRequest=await postServerFunction(
    requestTahawyCompensationId,cashlessCompensationRequestPayload,
    {cookie:"swenetr_session=rpc-session-referrer-v3-cashless"},
  );
  if(cashlessCompensationRequest.response.status>=500 || cashlessCompensationRequest.okValue?.s!==2) {
    throw new Error("Cashless V3 beneficiary could not request compensation: "+cashlessCompensationRequest.body.slice(0,1200));
  }
  const cashlessCompensationCaseLookup=runWrangler([
    "d1","execute",databaseName,"--local","--persist-to",persistDir,
    "--config",v3ConfigPath,"--command",
    "SELECT 'CASHLESSCASE:'||hex(id)||':END' FROM tahawy_aggregation_compensation_cases WHERE claim_entry_id='"+cashlessClaimId+"' LIMIT 1;",
  ]);
  const encodedCashlessCaseId=cashlessCompensationCaseLookup.match(/CASHLESSCASE:([0-9A-F]+):END/)?.[1];
  if(!encodedCashlessCaseId) throw new Error("Cashless V3 compensation case was not persisted: "+cashlessCompensationCaseLookup);
  const cashlessCaseId=Buffer.from(encodedCashlessCaseId,"hex").toString("utf8");
  const cashlessNonOwnerApproval=await postServerFunction(
    approveOwnerTahawyCompensationId,
    {caseId:cashlessCaseId,idempotencyKey:"rpc:compensation:v3-cashless-nonowner"},
    {cookie:"swenetr_session=rpc-session-merchant-a"},
  );
  if(cashlessNonOwnerApproval.response.status>=500 || !isRejectedServerFunctionResult(cashlessNonOwnerApproval)) {
    throw new Error("Non-owner approved cashless V3 compensation: "+cashlessNonOwnerApproval.body.slice(0,1000));
  }
  const cashlessCompensationApprovalPayload={
    caseId:cashlessCaseId,idempotencyKey:"rpc:compensation:v3-cashless-owner-approval",
  };
  const cashlessCompensationApproval=await postServerFunction(
    approveOwnerTahawyCompensationId,cashlessCompensationApprovalPayload,
    {cookie:"swenetr_session=rpc-session-owner-policy"},
  );
  if(cashlessCompensationApproval.response.status>=500 || cashlessCompensationApproval.okValue?.s!==2) {
    throw new Error("Owner could not approve and execute cashless V3 compensation: "+cashlessCompensationApproval.body.slice(0,1400));
  }
  const cashlessCompensationApprovalReplay=await postServerFunction(
    approveOwnerTahawyCompensationId,cashlessCompensationApprovalPayload,
    {cookie:"swenetr_session=rpc-session-owner-policy"},
  );
  if(cashlessCompensationApprovalReplay.response.status>=500 || cashlessCompensationApprovalReplay.okValue?.s!==2) {
    throw new Error("Cashless V3 compensation approval replay was not idempotent: "+cashlessCompensationApprovalReplay.body.slice(0,1000));
  }
  const replayAfterCashlessReversal = await postServerFunction(
    aggregationChoiceId, cashlessAggregationPayload,
    { cookie: "swenetr_session=rpc-session-referrer-v3-cashless" },
  );
  if (replayAfterCashlessReversal.response.status >= 500 || !isRejectedServerFunctionResult(replayAfterCashlessReversal)) {
    throw new Error("Reversed cashless claim replay was incorrectly reported as a successful active claim: " + replayAfterCashlessReversal.body.slice(0, 1200));
  }
  const newKeyAfterCashlessReversal = await postServerFunction(
    aggregationChoiceId,
    { ...cashlessAggregationPayload, idempotencyKey: "rpc:aggregation:v3-cashless-after-reversal-new-key" },
    { cookie: "swenetr_session=rpc-session-referrer-v3-cashless" },
  );
  if (newKeyAfterCashlessReversal.response.status >= 500 || !isRejectedServerFunctionResult(newKeyAfterCashlessReversal)) {
    throw new Error("A new idempotency key reopened a source after its claim had been reversed: " + newKeyAfterCashlessReversal.body.slice(0, 1200));
  }
  const cashlessReversalState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", v3ConfigPath, "--command",
    "SELECT (SELECT COUNT(*) FROM tahawy_aggregation_book_entries WHERE source_entitlement_type='referral_v3_tahawy_only_settlement_line' AND source_entitlement_id='" + cashlessLineId + "' AND entry_kind='claim')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_book_entries WHERE entry_kind='reversal' AND compensates_entry_id='" + cashlessClaimId + "')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_compensation_cases WHERE claim_entry_id='" + cashlessClaimId + "')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_compensation_case_events WHERE case_id='" + cashlessCaseId + "' AND event_type='completed')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_compensation_return_entries WHERE claim_entry_id='" + cashlessClaimId + "' AND instrument_kind='cash_entitlement')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_compensation_return_entries WHERE claim_entry_id='" + cashlessClaimId + "' AND instrument_kind='tahawy_source_pool')||'|'||(SELECT COUNT(*) FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-v3-cashless' AND r.bucket_key='referral')||'|'||(SELECT status FROM commission_referral_v3_tahawy_holds WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='rpc-order-v3-cashless'))||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_book_entries WHERE idempotency_key='rpc:aggregation:v3-cashless-direct-live-denied')||'|'||(CASE WHEN (SELECT amount_tahawy FROM tahawy_aggregation_compensation_return_entries WHERE claim_entry_id='"+cashlessClaimId+"' AND instrument_kind='tahawy_source_pool')=(SELECT amount_tahawy FROM commission_referral_v3_tahawy_only_settlement_lines WHERE id='"+cashlessLineId+"') THEN 1 ELSE 0 END);",
  ]);
  if (!cashlessReversalState.includes("1|1|1|1|0|1|0|held|0|1")) {
    throw new Error("Cashless compensation did not create one exact reversal and TAHAWY-only return while preserving its hold and creating no cash reserve: " + cashlessReversalState);
  }

  console.log("[http-rpc-security] cashless TAHAWY-only fulfillment and settlement used independent holds, denied direct-live settlement without a write, converged concurrent claims, rejected altered/reversed replays, and preserved exact compensation without creating a cash reserve.");

  const restockPayload = {
    productId: "rpc-product-restock-owner",
    quantity: 5,
    idempotencyKey: "7f1b4c1a-0d55-4c7b-9f5a-1b2d3c4e5f60",
  };
  const [restockResult, concurrentRestockReplay] = await Promise.all([
    postServerFunction(restockMerchantProductId, restockPayload,
      { cookie: "swenetr_session=rpc-session-merchant-a" }),
    postServerFunction(restockMerchantProductId, restockPayload,
      { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ]);
  for (const result of [restockResult, concurrentRestockReplay]) {
    if (result.response.status >= 500 || result.okValue?.s !== 2) {
      throw new Error("Concurrent exact owner-restock requests did not converge idempotently: HTTP " + result.response.status + " " + result.body.slice(0, 1200));
    }
  }
  const restockReplay = await postServerFunction(
    restockMerchantProductId, restockPayload,
    { cookie: "swenetr_session=rpc-session-merchant-a" },
  );
  if (restockReplay.response.status >= 500 || restockReplay.okValue?.s !== 2) {
    throw new Error("Exact merchant restock replay was not idempotent: " + restockReplay.body.slice(0, 1200));
  }
  const restockChangedReplay = await postServerFunction(
    restockMerchantProductId, { ...restockPayload, quantity: 6 },
    { cookie: "swenetr_session=rpc-session-merchant-a" },
  );
  if (restockChangedReplay.response.status >= 500 || !isRejectedServerFunctionResult(restockChangedReplay)) {
    throw new Error("Changed merchant restock payload reused an idempotency key: " + restockChangedReplay.body.slice(0, 1200));
  }
  const restockWrongOwner = await postServerFunction(
    restockMerchantProductId,
    { ...restockPayload, idempotencyKey: "8f2c5d2b-1e66-4d8c-8a6b-2c3e4d5f6071" },
    { cookie: "swenetr_session=rpc-session-merchant-b" },
  );
  if (restockWrongOwner.response.status >= 500 || !isRejectedServerFunctionResult(restockWrongOwner)) {
    throw new Error("Non-owner merchant was able to restock another merchant's listing: " + restockWrongOwner.body.slice(0, 1200));
  }
  const restockState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT p.stock||'|'||e.status||'|'||e.closed_by_restock_event_id||'|'||(SELECT COUNT(*) FROM merchant_product_restock_events r WHERE r.product_id=p.id) FROM products p JOIN merchant_product_stockout_episodes e ON e.merchant_id=p.owner_id AND e.canonical_product_id=p.canonical_product_id WHERE p.id='rpc-product-restock-owner';",
  ]);
  if (!restockState.includes("5|closed|") || !restockState.includes("|1")) {
    throw new Error("Restock did not atomically add stock, close the exact episode, and preserve one event: " + restockState);
  }
  console.log("[http-rpc-security] authenticated merchant restock closed its exact stockout episode, exact replay was idempotent, altered replay was rejected, and cross-merchant restock was denied.");

  const partialCancellationPayload = {
    orderId: "rpc-order-partial-customer",
    quantity: 1,
    reason: "Customer requested one-unit cancellation",
    idempotencyKey: "rpc-partial-customer-0001",
  };
  const unauthenticatedPartialCancellation = await postServerFunction(
    partiallyCancelOrderId, partialCancellationPayload,
  );
  if (unauthenticatedPartialCancellation.response.status >= 500
    || !isRejectedServerFunctionResult(unauthenticatedPartialCancellation)) {
    throw new Error("Unauthenticated caller was not denied partial cancellation: "
      + unauthenticatedPartialCancellation.body.slice(0, 1000));
  }
  const foreignMerchantPartialCancellation = await postServerFunction(
    partiallyCancelOrderId,
    { ...partialCancellationPayload, idempotencyKey: "rpc-partial-foreign-0001" },
    { cookie: "swenetr_session=rpc-session-merchant-b" },
  );
  if (foreignMerchantPartialCancellation.response.status >= 500
    || !isRejectedServerFunctionResult(foreignMerchantPartialCancellation)) {
    throw new Error("A non-owning merchant was allowed to partially cancel another merchant's order: "
      + foreignMerchantPartialCancellation.body.slice(0, 1000));
  }
  // Guest checkout remains unclaimed until the separately verified account-linking flow.
  // An authenticated customer must not gain cancellation authority merely by knowing the order ID.
  const guestPartialCancellationBefore = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT p.stock||'|'||o.status||'|'||o.quantity||'|'||o.total_minor||'|'||(SELECT COUNT(*) FROM order_quantity_adjustments WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id=o.id AND event_type='partially_cancelled') FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id='rpc-order-own' AND o.customer_user_id IS NULL;",
  ]);
  if (!guestPartialCancellationBefore.includes("5|accepted|1|1000|0|0")) {
    throw new Error("Dedicated guest-checkout fixture must remain unclaimed and untouched before the account-ownership denial case: "
      + guestPartialCancellationBefore);
  }
  const authenticatedCustomerCannotCancelUnclaimedGuestOrder = await postServerFunction(
    partiallyCancelOrderId,
    {
      orderId: "rpc-order-own",
      quantity: 1,
      reason: "Unclaimed guest order ownership denial",
      idempotencyKey: "rpc-partial-guest-account-denial-0001",
    },
    { cookie: "swenetr_session=rpc-session-customer-a" },
  );
  if (authenticatedCustomerCannotCancelUnclaimedGuestOrder.response.status >= 500
    || !isRejectedServerFunctionResult(authenticatedCustomerCannotCancelUnclaimedGuestOrder)
    || !serverFunctionPayloadText(authenticatedCustomerCannotCancelUnclaimedGuestOrder).includes("الطلب غير موجود ضمن الطلبات التي يحق لهذا الحساب إدارتها")) {
    throw new Error("Authenticated customer gained access to an unclaimed guest-checkout order: "
      + authenticatedCustomerCannotCancelUnclaimedGuestOrder.body.slice(0, 1000));
  }
  const guestPartialCancellationAfter = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT p.stock||'|'||o.status||'|'||o.quantity||'|'||o.total_minor||'|'||(SELECT COUNT(*) FROM order_quantity_adjustments WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id=o.id AND event_type='partially_cancelled') FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id='rpc-order-own' AND o.customer_user_id IS NULL;",
  ]);
  if (!guestPartialCancellationAfter.includes("5|accepted|1|1000|0|0")) {
    throw new Error("Denied guest-order cancellation changed order facts, stock, or append-only evidence: "
      + guestPartialCancellationAfter);
  }

  const partialCancellation = await postServerFunction(
    partiallyCancelOrderId, partialCancellationPayload,
    { cookie: "swenetr_session=rpc-session-customer-a" },
  );
  if (partialCancellation.response.status >= 500
    || !isSuccessfulServerFunctionResult(partialCancellation)) {
    throw new Error("Authenticated customer partial cancellation failed through Worker RPC: HTTP "
      + partialCancellation.response.status + " " + partialCancellation.body.slice(0, 1200));
  }
  const partialCancellationState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT p.stock||'|'||o.quantity||'|'||o.total_minor||'|'||(SELECT COUNT(*) FROM order_quantity_adjustments a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM order_events e WHERE e.order_id=o.id AND e.event_type='partially_cancelled')||'|'||(SELECT remaining_quantity FROM order_quantity_adjustments WHERE order_id=o.id)||'|'||(SELECT remaining_gross_minor FROM order_quantity_adjustments WHERE order_id=o.id)||'|'||(SELECT cancelled_gross_minor FROM order_quantity_adjustments WHERE order_id=o.id)||'|'||(SELECT CASE WHEN original_commission_minor=remaining_commission_minor+cancelled_commission_minor AND original_buyer_commission_minor>=remaining_buyer_commission_minor+cancelled_buyer_commission_minor AND original_seller_commission_minor>=remaining_seller_commission_minor+cancelled_seller_commission_minor THEN 1 ELSE 0 END FROM order_quantity_adjustments WHERE order_id=o.id)||'|'||(SELECT CASE WHEN CAST(original_payer_commission_total_tahawy AS INTEGER)=CAST(remaining_payer_commission_total_tahawy AS INTEGER)+CAST(cancelled_payer_commission_total_tahawy AS INTEGER) AND CAST(original_payer_buyer_commission_tahawy AS INTEGER)=CAST(remaining_payer_buyer_commission_tahawy AS INTEGER)+CAST(cancelled_payer_buyer_commission_tahawy AS INTEGER) AND CAST(original_payer_seller_commission_tahawy AS INTEGER)=CAST(remaining_payer_seller_commission_tahawy AS INTEGER)+CAST(cancelled_payer_seller_commission_tahawy AS INTEGER) THEN 1 ELSE 0 END FROM order_quantity_adjustments WHERE order_id=o.id) FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id='rpc-order-partial-customer';",
  ]);
  if (!partialCancellationState.includes("3|3|3000|1|1|2|2000|1000|1|1")) {
    throw new Error("Partial cancellation did not preserve immutable order facts, restore exactly one unit, and append one conserving adjustment/event: "
      + partialCancellationState);
  }
  const partialCancellationReplay = await postServerFunction(
    partiallyCancelOrderId, partialCancellationPayload,
    { cookie: "swenetr_session=rpc-session-customer-a" },
  );
  if (partialCancellationReplay.response.status >= 500
    || !isSuccessfulServerFunctionResult(partialCancellationReplay)) {
    throw new Error("Exact partial-cancellation replay was not idempotently acknowledged: "
      + partialCancellationReplay.body.slice(0, 1000));
  }
  const partialCancellationForeignActorReplay = await postServerFunction(
    partiallyCancelOrderId, partialCancellationPayload,
    { cookie: "swenetr_session=rpc-session-merchant-a" },
  );
  if (partialCancellationForeignActorReplay.response.status >= 500
    || !isRejectedServerFunctionResult(partialCancellationForeignActorReplay)) {
    throw new Error("A different authenticated actor reused another user's partial-cancellation idempotency key: "
      + partialCancellationForeignActorReplay.body.slice(0, 1000));
  }
  const partialCancellationChangedReplay = await postServerFunction(
    partiallyCancelOrderId,
    { ...partialCancellationPayload, quantity: 2 },
    { cookie: "swenetr_session=rpc-session-customer-a" },
  );
  if (partialCancellationChangedReplay.response.status >= 500
    || !isRejectedServerFunctionResult(partialCancellationChangedReplay)) {
    throw new Error("Changed partial-cancellation payload reused a committed idempotency key: "
      + partialCancellationChangedReplay.body.slice(0, 1000));
  }
  const partialCancellationReplayState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT p.stock||'|'||(SELECT COUNT(*) FROM order_quantity_adjustments WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id=o.id AND event_type='partially_cancelled') FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id='rpc-order-partial-customer';",
  ]);
  if (!partialCancellationReplayState.includes("3|1|1")) {
    throw new Error("Partial-cancellation replay or altered-payload denial changed stock or append-only evidence: "
      + partialCancellationReplayState);
  }
  const partialCancellationWouldCloseOrder = await postServerFunction(
    partiallyCancelOrderId,
    {
      orderId: "rpc-order-partial-customer",
      quantity: 2,
      reason: "Must leave one unit open",
      idempotencyKey: "rpc-partial-close-guard-0001",
    },
    { cookie: "swenetr_session=rpc-session-customer-a" },
  );
  if (partialCancellationWouldCloseOrder.response.status >= 500
    || !isRejectedServerFunctionResult(partialCancellationWouldCloseOrder)) {
    throw new Error("Partial cancellation accepted a quantity that would cancel the entire remaining order: "
      + partialCancellationWouldCloseOrder.body.slice(0, 1000));
  }
  const partialCancellationCloseGuardState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT p.stock||'|'||(SELECT COUNT(*) FROM order_quantity_adjustments WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id=o.id AND event_type='partially_cancelled') FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id='rpc-order-partial-customer';",
  ]);
  if (!partialCancellationCloseGuardState.includes("3|1|1")) {
    throw new Error("Rejected full-remainder partial cancellation changed stock or adjustment evidence: "
      + partialCancellationCloseGuardState);
  }

  const concurrentPartialPayload = {
    orderId: "rpc-order-partial-concurrent",
    quantity: 1,
    reason: "Concurrent exact retry",
    idempotencyKey: "rpc-partial-concurrent-0001",
  };
  const concurrentPartialAttempts = await Promise.all([
    postServerFunction(partiallyCancelOrderId, concurrentPartialPayload,
      { cookie: "swenetr_session=rpc-session-merchant-a" }),
    postServerFunction(partiallyCancelOrderId, concurrentPartialPayload,
      { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ]);
  if (concurrentPartialAttempts.some(result => result.response.status >= 500
    || !isSuccessfulServerFunctionResult(result))) {
    throw new Error("Concurrent exact partial-cancellation requests did not converge through Worker RPC: "
      + JSON.stringify(concurrentPartialAttempts.map(result => ({
        status: result.response.status, body: result.body.slice(0, 900),
      }))));
  }
  const concurrentPartialState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT p.stock||'|'||(SELECT COUNT(*) FROM order_quantity_adjustments WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id=o.id AND event_type='partially_cancelled') FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id='rpc-order-partial-concurrent';",
  ]);
  if (!concurrentPartialState.includes("3|1|1")) {
    throw new Error("Concurrent partial-cancellation replay duplicated stock restoration or adjustment evidence: "
      + concurrentPartialState);
  }

  // Different idempotency keys must still serialize against the same remaining quantity.
  // With two units left, only one of two concurrent one-unit cancellations may commit.
  const competingPartialPayloads = [
    {
      orderId: "rpc-order-partial-concurrent",
      quantity: 1,
      reason: "Competing distinct-key cancellation A",
      idempotencyKey: "rpc-partial-competing-key-a-0001",
    },
    {
      orderId: "rpc-order-partial-concurrent",
      quantity: 1,
      reason: "Competing distinct-key cancellation B",
      idempotencyKey: "rpc-partial-competing-key-b-0001",
    },
  ];
  const competingPartialAttempts = await Promise.all(competingPartialPayloads.map(payload =>
    postServerFunction(partiallyCancelOrderId, payload,
      { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ));
  const competingPartialSuccesses = competingPartialAttempts.filter(isSuccessfulServerFunctionResult);
  const competingPartialRejections = competingPartialAttempts.filter(isRejectedServerFunctionResult);
  if (competingPartialSuccesses.length !== 1 || competingPartialRejections.length !== 1
    || competingPartialAttempts.some(result => result.response.status >= 500)) {
    throw new Error("Concurrent distinct-key partial cancellations did not produce exactly one winner and one safe rejection: "
      + JSON.stringify(competingPartialAttempts.map(result => ({
        status: result.response.status, body: result.body.slice(0, 900),
      }))));
  }
  const competingPartialState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT p.stock||'|'||o.quantity||'|'||o.total_minor||'|'||(SELECT COUNT(*) FROM order_quantity_adjustments a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM order_events e WHERE e.order_id=o.id AND e.event_type='partially_cancelled')||'|'||(SELECT remaining_quantity FROM order_quantity_adjustments WHERE order_id=o.id ORDER BY sequence_number DESC LIMIT 1)||'|'||(SELECT CASE WHEN COUNT(*)=2 AND MIN(sequence_number)=1 AND MAX(sequence_number)=2 AND SUM(CASE WHEN original_commission_minor=remaining_commission_minor+cancelled_commission_minor AND original_buyer_commission_minor=remaining_buyer_commission_minor+cancelled_buyer_commission_minor AND original_seller_commission_minor=remaining_seller_commission_minor+cancelled_seller_commission_minor AND CAST(original_payer_commission_total_tahawy AS INTEGER)=CAST(remaining_payer_commission_total_tahawy AS INTEGER)+CAST(cancelled_payer_commission_total_tahawy AS INTEGER) AND CAST(original_payer_buyer_commission_tahawy AS INTEGER)=CAST(remaining_payer_buyer_commission_tahawy AS INTEGER)+CAST(cancelled_payer_buyer_commission_tahawy AS INTEGER) AND CAST(original_payer_seller_commission_tahawy AS INTEGER)=CAST(remaining_payer_seller_commission_tahawy AS INTEGER)+CAST(cancelled_payer_seller_commission_tahawy AS INTEGER) THEN 1 ELSE 0 END)=2 THEN 1 ELSE 0 END FROM order_quantity_adjustments WHERE order_id=o.id) FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id='rpc-order-partial-concurrent';",
  ]);
  if (!competingPartialState.includes("4|3|3000|2|2|1|1")) {
    throw new Error("Concurrent distinct-key partial cancellations over-cancelled, duplicated stock restoration, or broke append-only sequence evidence: "
      + competingPartialState);
  }

  const failedPartialCancellation = await postServerFunction(
    partiallyCancelOrderId,
    {
      orderId: "rpc-order-partial-failure",
      quantity: 1,
      reason: "Injected atomic rollback",
      idempotencyKey: "rpc-partial-failure-0001",
    },
    { cookie: "swenetr_session=rpc-session-merchant-a" },
  );
  if (failedPartialCancellation.response.status >= 500
    || !isRejectedServerFunctionResult(failedPartialCancellation)) {
    throw new Error("Injected partial-cancellation stock failure was not returned as a safe denial: "
      + failedPartialCancellation.body.slice(0, 1000));
  }
  const failedPartialState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT p.stock||'|'||(SELECT COUNT(*) FROM order_quantity_adjustments WHERE order_id=o.id)||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id=o.id AND event_type='partially_cancelled') FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id='rpc-order-partial-failure';",
  ]);
  if (!failedPartialState.includes("2|0|0")) {
    throw new Error("Injected partial-cancellation failure left a partial adjustment, event, or stock mutation: "
      + failedPartialState);
  }
  console.log("[http-rpc-security] partial cancellation covered customer/merchant ownership, unclaimed guest-order denial, unauthenticated denial, exact and altered replay, same-key replay and distinct-key competing races, immutable order snapshots, one-time stock restoration, and atomic D1 rollback.");

  // Exercise the partial-cancellation attempt limiter through the real Worker RPC.
  // A unique actor/IP pair isolates this boundary from the other scenarios above.
  const partialCancellationRateLimitIp = "2001:db8:ca11:ca11::21";
  const partialCancellationRateLimitDigest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode("partial-order-cancellation:rpc-customer-a:" + partialCancellationRateLimitIp),
  );
  const partialCancellationRateLimitKey = btoa(String.fromCharCode(...new Uint8Array(partialCancellationRateLimitDigest)));
  const partialCancellationRateLimitBaseline = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT 'PARTIAL_RATE_BASELINE='||COALESCE((SELECT attempt_count FROM rate_limits WHERE rate_key='"
      + partialCancellationRateLimitKey + "'),0)||'=END';",
  ]);
  if (!partialCancellationRateLimitBaseline.includes("PARTIAL_RATE_BASELINE=0=END")) {
    throw new Error("Partial-cancellation limiter fixture actor/IP bucket was not clean before the isolated boundary case: "
      + partialCancellationRateLimitBaseline);
  }
  for (let attempt = 1; attempt <= 20; attempt++) {
    const result = await postServerFunction(partiallyCancelOrderId, {
      orderId: "rpc-order-partial-rate-limit-missing",
      quantity: 1,
      reason: "Partial-cancellation rate-limit boundary",
      idempotencyKey: "rpc-partial-rate-" + String(attempt).padStart(4, "0"),
    }, {
      cookie: "swenetr_session=rpc-session-customer-a",
      clientIp: partialCancellationRateLimitIp,
    });
    if (result.response.status >= 500 || !isRejectedServerFunctionResult(result)
      || !serverFunctionPayloadText(result).includes("الطلب غير موجود ضمن الطلبات التي يحق لهذا الحساب إدارتها")) {
      throw new Error("Partial-cancellation limiter blocked before attempt 21 or failed to reach the ownership-scoped order lookup at attempt "
        + attempt + ": HTTP " + result.response.status + " " + result.body.slice(0, 900));
    }
  }
  const partialCancellationRateLimitBlocked = await postServerFunction(partiallyCancelOrderId, {
    orderId: "rpc-order-partial-rate-limit-missing",
    quantity: 1,
    reason: "Partial-cancellation rate-limit boundary",
    idempotencyKey: "rpc-partial-rate-0021",
  }, {
    cookie: "swenetr_session=rpc-session-customer-a",
    clientIp: partialCancellationRateLimitIp,
  });
  if (partialCancellationRateLimitBlocked.response.status >= 500
    || !isRejectedServerFunctionResult(partialCancellationRateLimitBlocked)
    || !serverFunctionPayloadText(partialCancellationRateLimitBlocked).includes("تم تجاوز عدد محاولات الإلغاء الجزئي مؤقتًا")) {
    throw new Error("Partial-cancellation limiter did not fail closed on attempt 21: HTTP "
      + partialCancellationRateLimitBlocked.response.status + " "
      + partialCancellationRateLimitBlocked.body.slice(0, 1000));
  }
  // A committed exact replay must remain recoverable even after this actor/IP bucket is exhausted.
  // Reuse the successful customer cancellation from the earlier scenario with this limiter's IP.
  const partialCancellationRateLimitReplay = await postServerFunction(
    partiallyCancelOrderId, partialCancellationPayload,
    {
      cookie: "swenetr_session=rpc-session-customer-a",
      clientIp: partialCancellationRateLimitIp,
    },
  );
  if (partialCancellationRateLimitReplay.response.status >= 500
    || !isSuccessfulServerFunctionResult(partialCancellationRateLimitReplay)) {
    throw new Error("Exact committed partial-cancellation replay was blocked after the actor/IP attempt limit: HTTP "
      + partialCancellationRateLimitReplay.response.status + " "
      + partialCancellationRateLimitReplay.body.slice(0, 1000));
  }

  const partialCancellationRateLimitCount = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT 'PARTIAL_RATE_COUNT='||(SELECT attempt_count FROM rate_limits WHERE rate_key='"
      + partialCancellationRateLimitKey + "')||'=END';",
  ]);
  if (!partialCancellationRateLimitCount.includes("PARTIAL_RATE_COUNT=21=END")) {
    throw new Error("Exact committed replay consumed an extra limiter attempt or the 21-attempt boundary was not persisted: "
      + partialCancellationRateLimitCount);
  }

  const partialCancellationRateLimitSideEffects = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM order_quantity_adjustments WHERE order_id='rpc-order-partial-rate-limit-missing')||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-partial-rate-limit-missing' AND event_type='partially_cancelled');",
  ]);
  if (!partialCancellationRateLimitSideEffects.includes("0|0")) {
    throw new Error("Partial-cancellation rate-limit boundary created order adjustment/event evidence for a missing order: "
      + partialCancellationRateLimitSideEffects);
  }
  console.log("[http-rpc-security] partial-cancellation IP limiter allowed attempts 1-20, rejected attempt 21, and created no order/stock/evidence side effects.");


  console.log("[http-rpc-security] opt-in V3 Worker RPC preserved source pools and replay state, and two synchronized fulfillment requests produced one winner with no duplicate or partial writes.");


  // Budget Surplus correction API: exercise the real authenticated Worker RPC
  // against the disposable local D1 database after the commerce fixtures exist.
  const correctionSourceLookup = runWrangler([
    "d1","execute",databaseName,"--local","--persist-to",persistDir,
    "--config",configPath,"--command",
    "SELECT 'CORRECTION_SOURCES:'||group_concat(hex(id)||':'||CAST(amount_minor AS TEXT),'|')||':END' FROM (SELECT id,amount_minor FROM budget_surplus_entries WHERE amount_minor>=1 ORDER BY created_at,id LIMIT 2) HAVING COUNT(*)=2;",
  ]);
  const correctionSourceMatch = correctionSourceLookup.match(/CORRECTION_SOURCES:([0-9A-F]+:[0-9]+\|[0-9A-F]+:[0-9]+):END/);
  if (!correctionSourceMatch) {
    throw new Error("Two positive cash Budget Surplus source entries are required for isolated correction RPC and rollback tests: " + correctionSourceLookup);
  }
  const [firstCorrectionSource,secondCorrectionSource] = correctionSourceMatch[1].split("|");
  const [firstCorrectionSourceHex,correctionSourceAmount] = firstCorrectionSource.split(":");
  const [secondCorrectionSourceHex] = secondCorrectionSource.split(":");
  const correctionSourceId = Buffer.from(firstCorrectionSourceHex,"hex").toString("utf8");
  const rollbackSourceId = Buffer.from(secondCorrectionSourceHex,"hex").toString("utf8");
  const correctionRequestPayload = {
    sourceKind:"cash_minor",
    sourceEntryId:correctionSourceId,
    correctionAmountText:"1",
    requestReason:"Isolated Worker RPC correction regression",
    idempotencyKey:"a37f3c3d-78c1-4a11-9e3f-7b6e5d4c3a21",
  };
  const ownerCannotRequestCorrection = await postServerFunction(
    correctionRequestId,
    {...correctionRequestPayload,idempotencyKey:"b48a4d4e-89d2-4b22-af40-8c7f6e5d4b32"},
    {cookie:"swenetr_session=rpc-session-owner-policy"},
  );
  if (ownerCannotRequestCorrection.response.status>=500 || !isRejectedServerFunctionResult(ownerCannotRequestCorrection)) {
    throw new Error("Configured owner was able to submit their own correction request: "+ownerCannotRequestCorrection.body.slice(0,1200));
  }
  const correctionRequest = await postServerFunction(
    correctionRequestId,correctionRequestPayload,
    {cookie:"swenetr_session=rpc-session-merchant-a"},
  );
  if (correctionRequest.response.status>=500 || correctionRequest.okValue?.s!==2 || !correctionRequest.okValue?.v?.caseId) {
    throw new Error("Authenticated non-owner correction request failed: "+correctionRequest.body.slice(0,1400));
  }
  const correctionCaseId=correctionRequest.okValue.v.caseId;
  const correctionRequestReplay=await postServerFunction(
    correctionRequestId,correctionRequestPayload,
    {cookie:"swenetr_session=rpc-session-merchant-a"},
  );
  if(correctionRequestReplay.response.status>=500 || correctionRequestReplay.okValue?.s!==2
    || correctionRequestReplay.okValue?.v?.caseId!==correctionCaseId) {
    throw new Error("Correction request replay was not idempotent: "+correctionRequestReplay.body.slice(0,1200));
  }

  const requestedCorrectionStatus=await getServerFunction(myCorrectionRequestsId,{cookie:"swenetr_session=rpc-session-merchant-a"});
  const otherAccountBeforeApproval=await getServerFunction(myCorrectionRequestsId,{cookie:"swenetr_session=rpc-session-merchant-b"});
  if(requestedCorrectionStatus.response.status>=500 || requestedCorrectionStatus.okValue?.s!==2
    || requestedCorrectionStatus.okValue?.v?.requests?.find(x=>x.id===correctionCaseId)?.status!=="requested"
    || requestedCorrectionStatus.okValue.v.requests.find(x=>x.id===correctionCaseId)?.reversal_id!==null
    || otherAccountBeforeApproval.response.status>=500 || otherAccountBeforeApproval.okValue?.s!==2
    || otherAccountBeforeApproval.okValue?.v?.requests?.length!==0) {
    throw new Error("New correction request status was not immediately visible only to its requester: "+requestedCorrectionStatus.body.slice(0,1000)+" | "+otherAccountBeforeApproval.body.slice(0,1000));
  }
  const correctionChangedReplay=await postServerFunction(
    correctionRequestId,{...correctionRequestPayload,correctionAmountText:"2"},
    {cookie:"swenetr_session=rpc-session-merchant-a"},
  );
  if(correctionChangedReplay.response.status>=500 || !isRejectedServerFunctionResult(correctionChangedReplay)) {
    throw new Error("Changed correction request payload reused an idempotency key: "+correctionChangedReplay.body.slice(0,1200));
  }
  const nonOwnerCorrectionApproval=await postServerFunction(
    correctionApprovalId,
    {caseId:correctionCaseId,approvalReason:"Independent owner approval regression",idempotencyKey:"c59b5e5f-90e3-4c33-b051-9d807f6e5c43",confirmationPhrase:"اعتماد تصحيح فائض الميزانية"},
    {cookie:"swenetr_session=rpc-session-merchant-b"},
  );
  if(nonOwnerCorrectionApproval.response.status>=500 || !isRejectedServerFunctionResult(nonOwnerCorrectionApproval)) {
    throw new Error("Non-owner account was able to approve a Budget Surplus correction: "+nonOwnerCorrectionApproval.body.slice(0,1200));
  }
  const concurrentCorrectionApprovals=await Promise.all([
    postServerFunction(correctionApprovalId,
      {caseId:correctionCaseId,approvalReason:"Independent owner approval regression",idempotencyKey:"d60c6f60-a1f4-4d44-8162-ae9180716d54",confirmationPhrase:"اعتماد تصحيح فائض الميزانية"},
      {cookie:"swenetr_session=rpc-session-owner-policy"}),
    postServerFunction(correctionApprovalId,
      {caseId:correctionCaseId,approvalReason:"Independent owner approval regression",idempotencyKey:"e71d7071-b205-4e55-9273-bf0291827e65",confirmationPhrase:"اعتماد تصحيح فائض الميزانية"},
      {cookie:"swenetr_session=rpc-session-owner-policy"}),
  ]);
  const concurrentCorrectionSuccesses=concurrentCorrectionApprovals.filter(x => x.response.status < 500 && isSuccessfulServerFunctionResult(x) && x.okValue?.v?.ok === true).length;
  const concurrentCorrectionDenials=concurrentCorrectionApprovals.filter(x => isRejectedServerFunctionResult(x)).length;
  if(concurrentCorrectionSuccesses!==1 || concurrentCorrectionDenials!==1) {
    throw new Error("Concurrent correction approvals did not converge to exactly one approval: "+concurrentCorrectionApprovals.map(x=>x.body.slice(0,700)).join(" | "));
  }
  const correctionLedgerState=runWrangler([
    "d1","execute",databaseName,"--local","--persist-to",persistDir,
    "--config",configPath,"--command",
    "SELECT (SELECT COUNT(*) FROM budget_surplus_correction_approvals WHERE case_id='"+correctionCaseId+"')||'|'||(SELECT COUNT(*) FROM budget_surplus_correction_reversal_entries WHERE case_id='"+correctionCaseId+"')||'|'||(SELECT COUNT(*) FROM budget_surplus_correction_events WHERE case_id='"+correctionCaseId+"' AND event_type='reversed')||'|'||(SELECT CAST(amount_minor AS TEXT) FROM budget_surplus_entries WHERE id='"+correctionSourceId+"')||'|'||(SELECT amount_text FROM budget_surplus_correction_reversal_entries WHERE case_id='"+correctionCaseId+"' LIMIT 1);",
  ]);
  if(!correctionLedgerState.includes("1|1|1|"+correctionSourceAmount+"|1")) {
    throw new Error("Concurrent correction approval changed the source row or produced an inconsistent reversal ledger: "+correctionLedgerState);
  }

  // Force a failure inside the atomic approval/reversal/event batch. All three
  // writes must roll back, after which the same approval key must be retryable.
  const rollbackRequestPayload={...correctionRequestPayload,sourceEntryId:rollbackSourceId,idempotencyKey:"f82e8182-c316-4f66-a384-c01392838f76"};
  const rollbackRequest=await postServerFunction(
    correctionRequestId,rollbackRequestPayload,
    {cookie:"swenetr_session=rpc-session-merchant-a"},
  );
  if(rollbackRequest.response.status>=500 || rollbackRequest.okValue?.s!==2 || !rollbackRequest.okValue?.v?.caseId) {
    throw new Error("Could not create isolated rollback correction request: "+rollbackRequest.body.slice(0,1200));
  }
  const rollbackCaseId=rollbackRequest.okValue.v.caseId;
  const rollbackApprovalPayload={caseId:rollbackCaseId,approvalReason:"Atomic rollback correction regression",idempotencyKey:"091f9293-d427-4077-8495-d124a9498f87",confirmationPhrase:"اعتماد تصحيح فائض الميزانية"};
  runWrangler(["d1","execute",databaseName,"--local","--persist-to",persistDir,"--config",configPath,"--command",
    "CREATE TRIGGER rpc_force_budget_surplus_correction_rollback BEFORE INSERT ON budget_surplus_correction_reversal_entries WHEN NEW.case_id='"+rollbackCaseId+"' BEGIN SELECT RAISE(ABORT,'forced isolated correction rollback'); END;"]);
  const forcedCorrectionFailure=await postServerFunction(
    correctionApprovalId,rollbackApprovalPayload,
    {cookie:"swenetr_session=rpc-session-owner-policy"},
  );
  if(forcedCorrectionFailure.response.status>=500 || !isRejectedServerFunctionResult(forcedCorrectionFailure)) {
    throw new Error("Forced correction batch failure was not returned as a controlled denial: "+forcedCorrectionFailure.body.slice(0,1200));
  }
  const correctionRollbackState=runWrangler([
    "d1","execute",databaseName,"--local","--persist-to",persistDir,
    "--config",configPath,"--command",
    "SELECT (SELECT COUNT(*) FROM budget_surplus_correction_approvals WHERE case_id='"+rollbackCaseId+"')||'|'||(SELECT COUNT(*) FROM budget_surplus_correction_reversal_entries WHERE case_id='"+rollbackCaseId+"')||'|'||(SELECT COUNT(*) FROM budget_surplus_correction_events WHERE case_id='"+rollbackCaseId+"' AND event_type IN ('approved','reversed'));",
  ]);
  if(!correctionRollbackState.includes("0|0|0")) {
    throw new Error("Failed correction batch left partial approval/reversal/terminal evidence: "+correctionRollbackState);
  }
  runWrangler(["d1","execute",databaseName,"--local","--persist-to",persistDir,"--config",configPath,"--command",
    "DROP TRIGGER rpc_force_budget_surplus_correction_rollback;"]);
  const correctionRollbackRetry=await postServerFunction(
    correctionApprovalId,rollbackApprovalPayload,
    {cookie:"swenetr_session=rpc-session-owner-policy"},
  );
  if(correctionRollbackRetry.response.status>=500 || correctionRollbackRetry.okValue?.s!==2) {
    throw new Error("Correction approval did not recover after confirmed atomic rollback: "+correctionRollbackRetry.body.slice(0,1200));
  }

  // Simulate corrupted terminal attribution in the disposable D1 fixture.
  // Read APIs and idempotent request replay must not report a completed reversal.
  runWrangler(["d1","execute",databaseName,"--local","--persist-to",persistDir,"--config",configPath,"--command",
    "DROP TRIGGER trg_budget_surplus_correction_events_immutable; UPDATE budget_surplus_correction_events SET actor_user_id='unrelated-test-actor' WHERE case_id='"+correctionCaseId+"' AND event_type='reversed';"]);
  const mismatchedTerminalReplay=await postServerFunction(
    correctionRequestId,correctionRequestPayload,
    {cookie:"swenetr_session=rpc-session-merchant-a"},
  );
  if(mismatchedTerminalReplay.response.status>=500 || mismatchedTerminalReplay.okValue?.s!==2
    || mismatchedTerminalReplay.okValue?.v?.status!=="approved") {
    throw new Error("Correction request replay misreported a terminal event attributed to a non-approver: "+mismatchedTerminalReplay.body.slice(0,1200));
  }

  // Restore the legitimate terminal actor, then corrupt the linked reversal amount.
  // Status must still fail closed because the reversal no longer matches the approved case snapshot.
  runWrangler(["d1","execute",databaseName,"--local","--persist-to",persistDir,"--config",configPath,"--command",
    "UPDATE budget_surplus_correction_events SET actor_user_id=(SELECT approver_user_id FROM budget_surplus_correction_approvals WHERE case_id='"+correctionCaseId+"') WHERE case_id='"+correctionCaseId+"' AND event_type='reversed'; DROP TRIGGER trg_budget_surplus_correction_reversals_immutable; UPDATE budget_surplus_correction_reversal_entries SET amount_text='2' WHERE case_id='"+correctionCaseId+"';"]);
  const mismatchedReversalReplay=await postServerFunction(
    correctionRequestId,correctionRequestPayload,
    {cookie:"swenetr_session=rpc-session-merchant-a"},
  );
  const mismatchedReversalStatus=await getServerFunction(myCorrectionRequestsId,{cookie:"swenetr_session=rpc-session-merchant-a"});
  if(mismatchedReversalReplay.response.status>=500 || mismatchedReversalReplay.okValue?.s!==2
    || mismatchedReversalReplay.okValue?.v?.status!=="approved"
    || mismatchedReversalStatus.response.status>=500 || mismatchedReversalStatus.okValue?.s!==2
    || mismatchedReversalStatus.okValue?.v?.requests?.find(x=>x.id===correctionCaseId)?.status!=="approved"
    || mismatchedReversalStatus.okValue?.v?.requests?.find(x=>x.id===correctionCaseId)?.reversal_id!==null) {
    throw new Error("Correction status misreported a reversal whose amount no longer matches its approved source snapshot: "+mismatchedReversalReplay.body.slice(0,1000)+" | "+mismatchedReversalStatus.body.slice(0,1000));
  }

  const requesterCorrectionStatus=await getServerFunction(myCorrectionRequestsId,{cookie:"swenetr_session=rpc-session-merchant-a"});
  const crossAccountCorrectionStatus=await getServerFunction(myCorrectionRequestsId,{cookie:"swenetr_session=rpc-session-merchant-b"});
  if(requesterCorrectionStatus.response.status>=500 || requesterCorrectionStatus.okValue?.s!==2
    || !Array.isArray(requesterCorrectionStatus.okValue?.v?.requests)
    || requesterCorrectionStatus.okValue.v.requests.length!==2
    || requesterCorrectionStatus.okValue.v.requests.find(x=>x.id===correctionCaseId)?.status!=="approved"
    || requesterCorrectionStatus.okValue.v.requests.find(x=>x.id===correctionCaseId)?.reversal_id!==null
    || crossAccountCorrectionStatus.response.status>=500 || crossAccountCorrectionStatus.okValue?.s!==2
    || !Array.isArray(crossAccountCorrectionStatus.okValue?.v?.requests)
    || crossAccountCorrectionStatus.okValue.v.requests.length!==0) {
    throw new Error("Correction request status was not scoped to the authenticated requester: "+requesterCorrectionStatus.body.slice(0,1000)+" | "+crossAccountCorrectionStatus.body.slice(0,1000));
  }
  console.log("[http-rpc-security] Budget Surplus correction RPC passed non-owner intake, owner/non-owner authorization, request replay/conflict, concurrent single-winner approval, immutable source preservation, atomic batch rollback/retry, and requester-scoped status checks.");

  const crossOrigin = await postServerFunction(id, { orderId: "rpc-order-own", status: "fulfilled" }, { origin: "https://attacker.invalid", includeReferer: false, cookie: "swenetr_session=rpc-session-merchant-a" });
  if (crossOrigin.response.status < 400 || crossOrigin.response.status >= 500) {
    throw new Error("Cross-origin server-function request was not rejected with a client error (HTTP " + crossOrigin.response.status + "): " + crossOrigin.body.slice(0, 800));
  }
  console.log("[http-rpc-security] authenticated cross-origin mutation rejected with HTTP " + crossOrigin.response.status + ".");

  const missingOrigin = await postServerFunction(id, { orderId: "rpc-order-own", status: "fulfilled" }, { includeOrigin: false, includeReferer: false, cookie: "swenetr_session=rpc-session-merchant-a" });
  if (missingOrigin.response.status < 400 || missingOrigin.response.status >= 500) {
    throw new Error("Authenticated request without Origin/Referer was not rejected with a client error (HTTP " + missingOrigin.response.status + "): " + missingOrigin.body.slice(0, 800));
  }
  console.log("[http-rpc-security] authenticated request with no Origin/Referer rejected with HTTP " + missingOrigin.response.status + ".");

  const finalState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-own')||'|'||(SELECT stock FROM products WHERE id='rpc-product-own')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-own') AS state FROM orders WHERE id='rpc-order-own';"]);
  if (!finalState.includes("accepted|1|5|0")) throw new Error("Unauthorized/CSRF requests changed the order, stock, event, or allocation state: " + finalState);
  // Final isolated production Worker regression: a merchant whose third route hides its listing
  // must remain traversable as an intermediate node in an earlier A -> B -> C path.
  const hiddenIntermediateRoute = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-receiver",
    receivingProductId: thirdAttemptReceiver,
    idempotencyKey: "10000000-0000-4000-8000-000000000066",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (hiddenIntermediateRoute.response.status >= 500
    || !isSuccessfulServerFunctionResult(hiddenIntermediateRoute)) {
    throw new Error("Intermediate merchant B could not commit its third route and terminal hidden state: "
      + hiddenIntermediateRoute.body.slice(0, 1000));
  }
  const hiddenIntermediateRouteIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ROUTE_ID='||id||'=END' FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000066';"]);
  const hiddenIntermediateRouteId = hiddenIntermediateRouteIdOutput.match(/ROUTE_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!hiddenIntermediateRouteId) throw new Error("Could not recover B's third hidden-terminal route ID: " + hiddenIntermediateRouteIdOutput);
  const hiddenIntermediateState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT r.route_status||'|'||r.attempt_no||'|'||p.status||'|'||(p.deleted_at IS NOT NULL)||'|'||p.stock FROM stockout_referral_routes r JOIN products p ON p.id=r.original_product_id WHERE r.id='" + hiddenIntermediateRouteId + "';"]);
  if (!hiddenIntermediateState.includes("listing_hidden|3|paused|0|0")) {
    throw new Error("B was not durably hidden by its third route before the intermediate-journey regression: " + hiddenIntermediateState);
  }
  const hiddenAppendWithoutReceiverStock = await postServerFunction(findRpcId("appendStockoutRouteJourneyHop"), {
    journeyId: hiddenAppendJourneyId,
    predecessorHopId: hiddenAppendPredecessorId,
    routeId: downstreamRouteId,
    idempotencyKey: "10000000-0000-4000-8000-000000000074",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (hiddenAppendWithoutReceiverStock.response.status >= 500 || !isRejectedServerFunctionResult(hiddenAppendWithoutReceiverStock)) {
    throw new Error("Hidden intermediate B appended a downstream edge while final receiver C had no available stock: "
      + hiddenAppendWithoutReceiverStock.body.slice(0, 900));
  }
  const hiddenAppendWithoutStockState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + hiddenAppendJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE append_idempotency_key='stockout-journey-hop:10000000-0000-4000-8000-000000000074')||'|'||(SELECT COUNT(*) FROM stockout_route_order_intents WHERE journey_id='" + hiddenAppendJourneyId + "');"]);
  if (!hiddenAppendWithoutStockState.includes("1|0|0")) {
    throw new Error("Rejected hidden-intermediate append with unavailable final stock left partial hop/order-intent state: "
      + hiddenAppendWithoutStockState);
  }

  const hiddenIntermediateFinalRestock = await postServerFunction(restockMerchantProductId, {
    productId: "rpc-product-stockout-receiver-c",
    quantity: 5,
    idempotencyKey: "10000000-0000-4000-8000-000000000069",
  }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (hiddenIntermediateFinalRestock.response.status >= 500
    || hiddenIntermediateFinalRestock.okValue?.s !== 2) {
    throw new Error("Final receiver C could not be restocked through its authenticated Worker endpoint before the hidden-intermediate journey: "
      + hiddenIntermediateFinalRestock.body.slice(0, 1000));
  }
  const hiddenIntermediateRestockEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT p.stock||'|'||e.status||'|'||(SELECT COUNT(*) FROM merchant_product_restock_events r WHERE r.product_id=p.id) FROM products p JOIN merchant_product_stockout_episodes e ON e.merchant_id=p.owner_id AND e.canonical_product_id=p.canonical_product_id WHERE p.id='rpc-product-stockout-receiver-c';"]);
  if (!hiddenIntermediateRestockEvidence.includes("5|closed|1")) {
    throw new Error("Final receiver C did not have a verified restock and closed stockout episode before the hidden-intermediate journey: "
      + hiddenIntermediateRestockEvidence);
  }

  const hiddenIntermediatePublicOptions = await getServerFunction(publicRouteOptionsId);
  if (hiddenIntermediatePublicOptions.response.status >= 500
    || !serverFunctionPayloadText(hiddenIntermediatePublicOptions).includes(persistedRouteId)
    || !serverFunctionPayloadText(hiddenIntermediatePublicOptions).includes(downstreamRouteId)
    || !serverFunctionPayloadText(hiddenIntermediatePublicOptions).includes("rpc-product-stockout-receiver-c")) {
    throw new Error("Public route discovery did not retain the earlier A -> hidden B -> active C path after B's third route hid its listing: HTTP "
      + hiddenIntermediatePublicOptions.response.status + " " + hiddenIntermediatePublicOptions.body.slice(0, 1200));
  }

  const hiddenIntermediateAppendKey = "10000000-0000-4000-8000-000000000072";
  const hiddenIntermediateAppend = await postServerFunction(findRpcId("appendStockoutRouteJourneyHop"), {
    journeyId: hiddenAppendJourneyId,
    predecessorHopId: hiddenAppendPredecessorId,
    routeId: downstreamRouteId,
    idempotencyKey: hiddenIntermediateAppendKey,
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (hiddenIntermediateAppend.response.status >= 500
    || !isSuccessfulServerFunctionResult(hiddenIntermediateAppend)
    || hiddenIntermediateAppend.okValue?.v?.hopIndex !== 2) {
    throw new Error("Authenticated merchant B could not append B -> C after B reached its third-route listing_hidden state: "
      + hiddenIntermediateAppend.body.slice(0, 1100));
  }
  const hiddenIntermediateAppendEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE id='" + hiddenAppendJourneyId + "' AND status='resolved' AND order_id IS NULL)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + hiddenAppendJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h1 JOIN stockout_route_chain_hops h2 ON h2.journey_id=h1.journey_id AND h2.hop_index=2 WHERE h1.journey_id='" + hiddenAppendJourneyId + "' AND h1.hop_index=1 AND h2.predecessor_hop_id=h1.id AND h1.receiving_product_id=h2.original_product_id AND h1.receiving_merchant_id=h2.original_merchant_id AND h2.route_id='" + downstreamRouteId + "' AND h2.original_product_id='rpc-product-stockout-receiver' AND h2.receiving_product_id='rpc-product-stockout-receiver-c' AND h2.route_status_snapshot IN ('restock_notified','listing_hidden'))||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + hiddenAppendJourneyId + "' AND append_idempotency_key='stockout-journey-hop:" + hiddenIntermediateAppendKey + "')||'|'||(SELECT COUNT(*) FROM products WHERE id='rpc-product-stockout-receiver' AND status='paused' AND deleted_at IS NULL AND stock=0);"]);
  if (!hiddenIntermediateAppendEvidence.includes("1|2|1|1|1")) {
    throw new Error("Hidden-intermediate append did not persist a continuous A -> hidden B -> active C chain with one append idempotency record: "
      + hiddenIntermediateAppendEvidence);
  }
  const hiddenIntermediateAppendReplay = await postServerFunction(findRpcId("appendStockoutRouteJourneyHop"), {
    journeyId: hiddenAppendJourneyId,
    predecessorHopId: hiddenAppendPredecessorId,
    routeId: downstreamRouteId,
    idempotencyKey: hiddenIntermediateAppendKey,
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (hiddenIntermediateAppendReplay.response.status >= 500
    || !isSuccessfulServerFunctionResult(hiddenIntermediateAppendReplay)
    || !hiddenIntermediateAppendReplay.okValue?.v?.repeated) {
    throw new Error("Exact retry of the hidden-intermediate append did not return its original hop: "
      + hiddenIntermediateAppendReplay.body.slice(0, 900));
  }
  const hiddenIntermediateAppendMismatch = await postServerFunction(findRpcId("appendStockoutRouteJourneyHop"), {
    journeyId: hiddenAppendJourneyId,
    predecessorHopId: hiddenAppendPredecessorId,
    routeId: persistedRouteId,
    idempotencyKey: hiddenIntermediateAppendKey,
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (hiddenIntermediateAppendMismatch.response.status >= 500 || !isRejectedServerFunctionResult(hiddenIntermediateAppendMismatch)) {
    throw new Error("Hidden-intermediate append key reuse with a different route was not rejected: "
      + hiddenIntermediateAppendMismatch.body.slice(0, 900));
  }
  const hiddenIntermediateAppendFinalState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + hiddenAppendJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + hiddenAppendJourneyId + "' AND append_idempotency_key='stockout-journey-hop:" + hiddenIntermediateAppendKey + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE journey_id='" + hiddenAppendJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_order_intents WHERE journey_id='" + hiddenAppendJourneyId + "');"]);
  if (!hiddenIntermediateAppendFinalState.includes("2|1|1|0")) {
    throw new Error("Exact or mismatched hidden-intermediate append replay changed the durable hop/event/order state: "
      + hiddenIntermediateAppendFinalState);
  }

  const foreignHiddenIntermediateAppend = await postServerFunction(findRpcId("appendStockoutRouteJourneyHop"), {
    journeyId: hiddenAppendJourneyId,
    predecessorHopId: hiddenAppendPredecessorId,
    routeId: downstreamRouteId,
    idempotencyKey: "10000000-0000-4000-8000-000000000073",
  }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (foreignHiddenIntermediateAppend.response.status >= 500 || !isRejectedServerFunctionResult(foreignHiddenIntermediateAppend)) {
    throw new Error("A non-owning merchant was allowed to append from hidden B's inventory/route: "
      + foreignHiddenIntermediateAppend.body.slice(0, 900));
  }
  const foreignHiddenAppendState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + hiddenAppendJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE append_idempotency_key='stockout-journey-hop:10000000-0000-4000-8000-000000000073')||'|'||(SELECT COUNT(*) FROM stockout_route_order_intents WHERE journey_id='" + hiddenAppendJourneyId + "');"]);
  if (!foreignHiddenAppendState.includes("2|0|0")) {
    throw new Error("Foreign-merchant hidden-intermediate append changed the journey or created an append/order-intent record: "
      + foreignHiddenAppendState);
  }

  console.log("[http-rpc-security] hidden B accepted as an intermediate source for authenticated B -> C append; exact retry stable and mismatched route rejected.");

  // A hidden node is traversable only as an intermediate; it must not be
  // accepted as the terminal purchase destination through the real Worker RPC.
  const hiddenFinalDestinationKey = "10000000-0000-4000-8000-000000000070";
  const hiddenFinalDestinationAttempt = await postServerFunction(startJourneyId, {
    routeId: persistedRouteId,
    terminalRouteId: persistedRouteId,
    idempotencyKey: hiddenFinalDestinationKey,
  });
  if (hiddenFinalDestinationAttempt.response.status >= 500
    || !isRejectedServerFunctionResult(hiddenFinalDestinationAttempt)) {
    throw new Error("Worker journey resolver accepted hidden B as a final destination instead of failing closed: "
      + hiddenFinalDestinationAttempt.body.slice(0, 1000));
  }
  const hiddenFinalDestinationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + hiddenFinalDestinationKey + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h JOIN stockout_route_chain_sessions s ON s.id=h.journey_id WHERE s.idempotency_key='stockout-journey-start:" + hiddenFinalDestinationKey + "');"]);
  if (!hiddenFinalDestinationState.includes("0|0")) {
    throw new Error("Rejected hidden final destination left a partial journey session or hop: " + hiddenFinalDestinationState);
  }

  const hiddenIntermediateJourneyKey = "10000000-0000-4000-8000-000000000067";
  const hiddenIntermediateJourney = await postServerFunction(startJourneyId, {
    routeId: persistedRouteId,
    terminalRouteId: downstreamRouteId,
    idempotencyKey: hiddenIntermediateJourneyKey,
  });
  if (hiddenIntermediateJourney.response.status >= 500
    || !isSuccessfulServerFunctionResult(hiddenIntermediateJourney)) {
    throw new Error("Worker could not resolve A -> hidden B -> active C after B's third route: "
      + hiddenIntermediateJourney.body.slice(0, 1200));
  }
  const hiddenIntermediateJourneyIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'JOURNEY_ID='||id||'=END' FROM stockout_route_chain_sessions WHERE idempotency_key='stockout-journey-start:" + hiddenIntermediateJourneyKey + "';"]);
  const hiddenIntermediateJourneyId = hiddenIntermediateJourneyIdOutput.match(/JOURNEY_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!hiddenIntermediateJourneyId) throw new Error("Could not recover the hidden-intermediate journey ID: " + hiddenIntermediateJourneyIdOutput);
  const hiddenIntermediateJourneyEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||MIN(hop_index)||'|'||MAX(hop_index)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h WHERE h.journey_id='" + hiddenIntermediateJourneyId + "' AND h.hop_index=1 AND h.route_id='" + persistedRouteId + "' AND h.receiving_product_id='rpc-product-stockout-receiver')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h WHERE h.journey_id='" + hiddenIntermediateJourneyId + "' AND h.hop_index=2 AND h.route_id='" + downstreamRouteId + "' AND h.original_product_id='rpc-product-stockout-receiver' AND h.receiving_product_id='rpc-product-stockout-receiver-c')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h JOIN stockout_referral_routes r ON r.id=h.route_id WHERE h.journey_id='" + hiddenIntermediateJourneyId + "' AND h.hop_index=2 AND h.route_status_snapshot=r.route_status)||'|'||(SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE id='" + hiddenIntermediateJourneyId + "' AND status='resolved' AND order_id IS NULL);"]);
  if (!hiddenIntermediateJourneyEvidence.includes("2|1|2|1|1|1|1")) {
    throw new Error("Production Worker did not persist the complete immutable A -> hidden B -> active C two-hop journey: "
      + hiddenIntermediateJourneyEvidence);
  }
  console.log("[http-rpc-security] third-route hidden intermediate B remained traversable in the actual Worker/D1 journey resolver; exact two-hop A -> B -> C evidence persisted while final C stayed active and in stock.");
  const hiddenIntermediateStockBeforeOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'STOCK='||stock||'=END' FROM products WHERE id='rpc-product-stockout-receiver-c';"]);
  const hiddenIntermediateStockBefore = Number(hiddenIntermediateStockBeforeOutput.match(/STOCK=([0-9]+)=END/)?.[1]);
  if (!Number.isSafeInteger(hiddenIntermediateStockBefore) || hiddenIntermediateStockBefore < 1) {
    throw new Error("Hidden-intermediate journey final product C was not in stock before checkout: " + hiddenIntermediateStockBeforeOutput);
  }
  const hiddenIntermediateOrderKey = "10000000-0000-4000-8000-000000000068";
  const hiddenIntermediateCheckout = await postOrder({
    productId: "rpc-product-stockout-receiver-c",
    stockoutRouteId: persistedRouteId,
    journeyId: hiddenIntermediateJourneyId,
    customerName: "Hidden Intermediate Journey Checkout",
    phone: "01000000068",
    address: "Local hidden intermediate Worker test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: hiddenIntermediateOrderKey,
  });
  if (hiddenIntermediateCheckout.response.status >= 500
    || !isSuccessfulServerFunctionResult(hiddenIntermediateCheckout)) {
    throw new Error("Checkout could not bind final C to the journey traversing hidden B: "
      + hiddenIntermediateCheckout.body.slice(0, 1200));
  }
  const hiddenIntermediateOrderIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='" + hiddenIntermediateOrderKey + "';"]);
  const hiddenIntermediateOrderId = hiddenIntermediateOrderIdOutput.match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!hiddenIntermediateOrderId) throw new Error("Could not recover hidden-intermediate journey order ID: " + hiddenIntermediateOrderIdOutput);
  const hiddenIntermediateOrderEvidence = runD1ScalarValue("SELECT (SELECT COUNT(*) FROM stockout_route_order_intents i WHERE i.order_id='" + hiddenIntermediateOrderId + "' AND i.journey_id='" + hiddenIntermediateJourneyId + "' AND i.receiving_product_id='rpc-product-stockout-receiver-c')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + hiddenIntermediateJourneyId + "' AND hop_index IN (1,2))||'|'||(SELECT json_array_length(json_extract(path_snapshot_json,'$.hops')) FROM stockout_route_chain_sessions WHERE id='" + hiddenIntermediateJourneyId + "')||'|'||(SELECT status FROM orders WHERE id='" + hiddenIntermediateOrderId + "')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver-c');");
  const expectedHiddenIntermediateStockAfter = hiddenIntermediateStockBefore - 1;
  if (hiddenIntermediateOrderEvidence !== "1|2|2|pending|" + expectedHiddenIntermediateStockAfter) {
    throw new Error("Hidden-intermediate checkout did not persist the two-hop immutable snapshot and reserve exactly one unit from final C: " + hiddenIntermediateOrderEvidence);
  }
  const hiddenIntermediateAccepted = await postServerFunction(id, { orderId: hiddenIntermediateOrderId, status: "accepted" }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (hiddenIntermediateAccepted.response.status >= 500
    || !isSuccessfulServerFunctionResult(hiddenIntermediateAccepted)) {
    throw new Error("Final merchant C could not accept the hidden-intermediate journey order: " + hiddenIntermediateAccepted.body.slice(0, 900));
  }
  const hiddenIntermediateFulfilled = await postServerFunction(id, { orderId: hiddenIntermediateOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (hiddenIntermediateFulfilled.response.status >= 500
    || !isSuccessfulServerFunctionResult(hiddenIntermediateFulfilled)) {
    throw new Error("Final merchant C could not fulfill the hidden-intermediate journey order: " + hiddenIntermediateFulfilled.body.slice(0, 900));
  }
  const hiddenIntermediateTerminalEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT status FROM stockout_route_chain_sessions WHERE id='" + hiddenIntermediateJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_vault_fulfilled_evidence WHERE order_id='" + hiddenIntermediateOrderId + "' AND route_id='" + downstreamRouteId + "' AND journey_id='" + hiddenIntermediateJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE journey_id='" + hiddenIntermediateJourneyId + "' AND to_status='fulfilled')||'|'||(SELECT status FROM orders WHERE id='" + hiddenIntermediateOrderId + "')||'|'||(SELECT COUNT(*) FROM commission_pending_vault WHERE order_id='" + hiddenIntermediateOrderId + "' AND state='policy_review');"]);
  if (!hiddenIntermediateTerminalEvidence.includes("fulfilled|1|1|fulfilled|1")) {
    throw new Error("Hidden-intermediate journey fulfillment did not close the exact route, persist terminal-edge evidence, and create one immutable pending-vault anchor: " + hiddenIntermediateTerminalEvidence);
  }
  const hiddenIntermediateJourneyReplay = await postServerFunction(startJourneyId, {
    routeId: persistedRouteId,
    terminalRouteId: downstreamRouteId,
    idempotencyKey: hiddenIntermediateJourneyKey,
  });
  if (hiddenIntermediateJourneyReplay.response.status >= 500
    || !isSuccessfulServerFunctionResult(hiddenIntermediateJourneyReplay)
    || hiddenIntermediateJourneyReplay.okValue?.v?.journeyId !== hiddenIntermediateJourneyId
    || !hiddenIntermediateJourneyReplay.okValue?.v?.repeated) {
    throw new Error("Exact replay of the fulfilled hidden-intermediate journey did not return its original durable result: HTTP "
      + hiddenIntermediateJourneyReplay.response.status + " " + hiddenIntermediateJourneyReplay.body.slice(0, 1000));
  }
  const hiddenIntermediateJourneyMismatchReplay = await postServerFunction(startJourneyId, {
    routeId: persistedRouteId,
    terminalRouteId: persistedRouteId,
    idempotencyKey: hiddenIntermediateJourneyKey,
  });
  if (hiddenIntermediateJourneyMismatchReplay.response.status >= 500
    || !isRejectedServerFunctionResult(hiddenIntermediateJourneyMismatchReplay)) {
    throw new Error("Reusing a fulfilled journey-start idempotency key with a different terminal route was not rejected: HTTP "
      + hiddenIntermediateJourneyMismatchReplay.response.status + " " + hiddenIntermediateJourneyMismatchReplay.body.slice(0, 1000));
  }
  const hiddenIntermediateReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE id='"
      + hiddenIntermediateJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='"
      + hiddenIntermediateJourneyId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events WHERE journey_id='"
      + hiddenIntermediateJourneyId + "')||'|'||(SELECT COUNT(*) FROM orders WHERE id='"
      + hiddenIntermediateOrderId + "')||'|'||(SELECT COUNT(*) FROM commission_pending_vault WHERE order_id='"
      + hiddenIntermediateOrderId + "' AND state='policy_review');"]);
  if (!hiddenIntermediateReplayState.includes("1|2|3|1|1")) {
    throw new Error("Exact or mismatched journey replay changed the fulfilled journey, order, or commission allocation: "
      + hiddenIntermediateReplayState);
  }
  console.log("[http-rpc-security] fulfilled hidden-intermediate journey exact replay is stable; mismatched terminal-route key reuse fails closed.");

  // Verify that a journey extended by the authenticated intermediate merchant remains
  // eligible for checkout and that checkout snapshots both persisted hops.
  const hiddenAppendStockBeforeOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'STOCK='||stock||'=END' FROM products WHERE id='rpc-product-stockout-receiver-c';"]);
  const hiddenAppendStockBefore = Number(hiddenAppendStockBeforeOutput.match(/STOCK=([0-9]+)=END/)?.[1]);
  if (!Number.isSafeInteger(hiddenAppendStockBefore) || hiddenAppendStockBefore < 1) {
    throw new Error("Final receiver C had no stock for appended hidden-intermediate checkout: " + hiddenAppendStockBeforeOutput);
  }
  const hiddenAppendCheckoutKey = "10000000-0000-4000-8000-000000000076";
  const hiddenAppendCheckout = await postOrder({
    productId: "rpc-product-stockout-receiver-c",
    stockoutRouteId: persistedRouteId,
    journeyId: hiddenAppendJourneyId,
    customerName: "Hidden Intermediate Appended Checkout",
    phone: "01000000076",
    address: "Local hidden intermediate appended checkout test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: hiddenAppendCheckoutKey,
  });
  if (hiddenAppendCheckout.response.status >= 500
    || !isSuccessfulServerFunctionResult(hiddenAppendCheckout)) {
    throw new Error("Checkout could not bind the appended hidden-intermediate journey: "
      + hiddenAppendCheckout.body.slice(0, 1200));
  }
  const hiddenAppendCheckoutOrder = runD1ScalarValue("SELECT (SELECT status FROM orders WHERE idempotency_key='" + hiddenAppendCheckoutKey + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops h JOIN orders o ON o.idempotency_key='" + hiddenAppendCheckoutKey + "' WHERE h.journey_id=(SELECT journey_id FROM stockout_route_order_intents WHERE order_id=o.id) AND h.hop_index IN (1,2))||'|'||(SELECT json_array_length(json_extract(s.path_snapshot_json,'$.hops')) FROM stockout_route_chain_sessions s JOIN stockout_route_order_intents i ON i.journey_id=s.id JOIN orders o ON o.id=i.order_id WHERE o.idempotency_key='" + hiddenAppendCheckoutKey + "')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver-c');");
  if (hiddenAppendCheckoutOrder !== "pending|2|2|" + (hiddenAppendStockBefore - 1)) {
    throw new Error("Checkout did not bind the appended two-hop snapshot and reserve exactly one final-C unit: "
      + hiddenAppendCheckoutOrder);
  }
  const hiddenAppendCheckoutOrderIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='" + hiddenAppendCheckoutKey + "';"]);
  const hiddenAppendCheckoutOrderId = hiddenAppendCheckoutOrderIdOutput.match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!hiddenAppendCheckoutOrderId) {
    throw new Error("Could not recover the order ID for appended hidden-intermediate cancellation coverage: "
      + hiddenAppendCheckoutOrderIdOutput);
  }
  console.log("[http-rpc-security] appended hidden-intermediate journey successfully bound a pending order with a two-hop immutable snapshot.");

  const hiddenAppendCancellation = await postServerFunction(id, {
    orderId: hiddenAppendCheckoutOrderId,
    status: "cancelled",
  }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (hiddenAppendCancellation.response.status >= 500
    || !isSuccessfulServerFunctionResult(hiddenAppendCancellation)) {
    throw new Error("Merchant C could not cancel the pending order bound to the appended hidden-intermediate journey: "
      + hiddenAppendCancellation.body.slice(0, 1100));
  }
  const hiddenAppendCancelledState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT status FROM orders WHERE idempotency_key='" + hiddenAppendCheckoutKey + "')||'|'||(SELECT status FROM stockout_route_chain_sessions WHERE id='" + hiddenAppendJourneyId + "')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver-c')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + hiddenAppendJourneyId + "')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id=(SELECT id FROM orders WHERE idempotency_key='" + hiddenAppendCheckoutKey + "'));"]);
  if (!hiddenAppendCancelledState.includes("cancelled|cancelled|" + hiddenAppendStockBefore + "|2|0")) {
    throw new Error("Cancellation did not restore final-C stock and cancel the appended two-hop journey without a commission allocation: "
      + hiddenAppendCancelledState);
  }
  console.log("[http-rpc-security] cancellation of appended hidden-intermediate journey restored final receiver stock and cancelled the bound journey.");

  const hiddenAppendCancellationReplay = await postServerFunction(id, {
    orderId: hiddenAppendCheckoutOrderId,
    status: "cancelled",
  }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (hiddenAppendCancellationReplay.response.status >= 500
    || !isSuccessfulServerFunctionResult(hiddenAppendCancellationReplay)) {
    throw new Error("Exact replay of the appended hidden-intermediate order cancellation did not return success: "
      + hiddenAppendCancellationReplay.body.slice(0, 900));
  }
  const hiddenAppendCancellationReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT status FROM orders WHERE idempotency_key='" + hiddenAppendCheckoutKey + "')||'|'||(SELECT status FROM stockout_route_chain_sessions WHERE id='" + hiddenAppendJourneyId + "')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver-c')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_hops WHERE journey_id='" + hiddenAppendJourneyId + "')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id=(SELECT id FROM orders WHERE idempotency_key='" + hiddenAppendCheckoutKey + "'))||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id=(SELECT id FROM orders WHERE idempotency_key='" + hiddenAppendCheckoutKey + "') AND event_type='cancelled');"]);
  if (!hiddenAppendCancellationReplayState.includes("cancelled|cancelled|" + hiddenAppendStockBefore + "|2|0|1")) {
    throw new Error("Cancellation replay changed restored stock, terminal journey/order state, hop history, commission allocation, or cancellation-event count: "
      + hiddenAppendCancellationReplayState);
  }
  console.log("[http-rpc-security] D1 state after cancellation replay proves stock restoration and cancellation event were not duplicated.");







  // The terminally hidden origin is permanently retired. A distinct listing for
  // the same verified canonical identity must close that exact episode through
  // new_listing_stock, and the HTTP/RPC path must persist the sequenced evidence.
  runWrangler(["d1","execute",databaseName,"--local","--persist-to",persistDir,"--config",configPath,
    "--command",
    "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id,currency_minor_unit_precision,currency_definition_version_id) SELECT 'rpc-product-stockout-replacement','rpc-merchant-b','RPC replacement listing',price_minor,currency,0,'active',canonical_product_id,currency_minor_unit_precision,currency_definition_version_id FROM products WHERE id='rpc-product-stockout-receiver';"]);
  const replacementListingRestockPayload = {
    productId: "rpc-product-stockout-replacement",
    quantity: 5,
    idempotencyKey: "10000000-0000-4000-8000-000000000091",
  };
  const [replacementListingRestock,replacementListingConcurrentReplay] = await Promise.all([
    postServerFunction(restockMerchantProductId,replacementListingRestockPayload,
      {cookie:"swenetr_session=rpc-session-merchant-b"}),
    postServerFunction(restockMerchantProductId,replacementListingRestockPayload,
      {cookie:"swenetr_session=rpc-session-merchant-b"}),
  ]);
  if([replacementListingRestock,replacementListingConcurrentReplay].some(result =>
    result.response.status>=500 || result.okValue?.s!==2)) {
    throw new Error("Concurrent exact replacement-listing restocks did not converge through Worker RPC: "
      + [replacementListingRestock,replacementListingConcurrentReplay].map(result =>
        "HTTP "+result.response.status+" "+result.body.slice(0,700)).join(" | "));
  }
  const replacementListingRestockReplay = await postServerFunction(
    restockMerchantProductId,replacementListingRestockPayload,
    {cookie:"swenetr_session=rpc-session-merchant-b"},
  );
  if(replacementListingRestockReplay.response.status>=500 || replacementListingRestockReplay.okValue?.s!==2) {
    throw new Error("Exact new_listing_stock replay was not acknowledged idempotently: "
      + replacementListingRestockReplay.body.slice(0,900));
  }
  const replacementListingRestockChangedReplay = await postServerFunction(
    restockMerchantProductId,{...replacementListingRestockPayload,quantity:6},
    {cookie:"swenetr_session=rpc-session-merchant-b"},
  );
  if(replacementListingRestockChangedReplay.response.status>=500
    || !isRejectedServerFunctionResult(replacementListingRestockChangedReplay)) {
    throw new Error("Changed new_listing_stock payload reused a committed idempotency key: "
      + replacementListingRestockChangedReplay.body.slice(0,900));
  }
  const retiredOriginRestock = await postServerFunction(
    restockMerchantProductId,
    {productId:"rpc-product-stockout-receiver",quantity:5,idempotencyKey:"10000000-0000-4000-8000-000000000092"},
    {cookie:"swenetr_session=rpc-session-merchant-b"},
  );
  if(retiredOriginRestock.response.status>=500 || !isRejectedServerFunctionResult(retiredOriginRestock)) {
    throw new Error("Permanently retired terminal origin listing accepted an HTTP/RPC restock: "
      + retiredOriginRestock.body.slice(0,900));
  }
  const replacementListingRestockState = runWrangler([
    "d1","execute",databaseName,"--local","--persist-to",persistDir,"--config",configPath,
    "--command",
    "SELECT p.stock||'|'||e.status||'|'||r.event_kind||'|'||r.stock_before||'|'||r.stock_after||'|'||(SELECT COUNT(*) FROM merchant_product_restock_events exact_event WHERE exact_event.product_id=p.id AND exact_event.idempotency_key='10000000-0000-4000-8000-000000000091')||'|'||(SELECT status FROM products WHERE id='rpc-product-stockout-receiver')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver') FROM products p JOIN merchant_product_stockout_episodes e ON e.merchant_id=p.owner_id AND e.canonical_product_id=p.canonical_product_id JOIN merchant_product_restock_events r ON r.id=e.closed_by_restock_event_id WHERE p.id='rpc-product-stockout-replacement';",
  ]);
  if(!replacementListingRestockState.includes("5|closed|new_listing_stock|0|5|1|paused|0")) {
    throw new Error("Replacement-listing restock did not persist one exact new_listing_stock event, close the prior episode, and preserve the retired origin: "
      + replacementListingRestockState);
  }
  console.log("[http-rpc-security] terminal stockout recovery used a distinct verified replacement listing and one sequenced new_listing_stock event through Worker RPC.");

  // A terminal route from the closed first episode must not force a distinct
  // replacement listing to use new_listing_stock during its later stockout cycle.
  runWrangler(["d1","execute",databaseName,"--local","--persist-to",persistDir,"--config",configPath,
    "--command",
    "UPDATE products SET stock=0 WHERE id IN ('rpc-product-stockout-extra-b','rpc-product-stockout-replacement');"]);
  const laterEpisodeOpened = runWrangler(["d1","execute",databaseName,"--local","--persist-to",persistDir,"--config",configPath,
    "--command",
    "SELECT episode_number||'|'||status FROM merchant_product_stockout_episodes WHERE merchant_id='rpc-merchant-b' AND canonical_product_id=(SELECT canonical_product_id FROM products WHERE id='rpc-product-stockout-replacement') ORDER BY episode_number DESC LIMIT 1;"]);
  if(!laterEpisodeOpened.includes("2|open")) {
    throw new Error("Replacement listing depletion did not open the next stockout episode after terminal-cycle recovery: "
      + laterEpisodeOpened);
  }
  const laterCycleOrdinaryRestock = await postServerFunction(restockMerchantProductId,{
    productId:"rpc-product-stockout-replacement",
    quantity:3,
    idempotencyKey:"10000000-0000-4000-8000-000000000093",
  },{cookie:"swenetr_session=rpc-session-merchant-b"});
  if(laterCycleOrdinaryRestock.response.status>=500 || laterCycleOrdinaryRestock.okValue?.s!==2) {
    throw new Error("A closed historical terminal route incorrectly blocked ordinary merchant_restock in the later episode: "
      + laterCycleOrdinaryRestock.body.slice(0,1000));
  }
  const laterCycleRestockState = runWrangler(["d1","execute",databaseName,"--local","--persist-to",persistDir,"--config",configPath,
    "--command",
    "SELECT p.stock||'|'||e.episode_number||'|'||e.status||'|'||r.event_kind||'|'||r.stock_before||'|'||r.stock_after||'|'||(SELECT COUNT(*) FROM merchant_product_restock_events exact_event WHERE exact_event.product_id=p.id AND exact_event.idempotency_key='10000000-0000-4000-8000-000000000093')||'|'||(SELECT COUNT(*) FROM stockout_referral_routes terminal JOIN merchant_product_stockout_episodes old_episode ON old_episode.id=terminal.stockout_episode_id WHERE terminal.original_merchant_id=p.owner_id AND terminal.canonical_product_id=p.canonical_product_id AND terminal.attempt_no=3 AND terminal.route_status='listing_hidden' AND old_episode.status='closed') FROM products p JOIN merchant_product_stockout_episodes e ON e.merchant_id=p.owner_id AND e.canonical_product_id=p.canonical_product_id JOIN merchant_product_restock_events r ON r.id=e.closed_by_restock_event_id WHERE p.id='rpc-product-stockout-replacement' ORDER BY e.episode_number DESC LIMIT 1;"]);
  if(!laterCycleRestockState.includes("3|2|closed|merchant_restock|0|3|1|1")) {
    throw new Error("Later episode did not close through one ordinary merchant_restock event independent of the historical terminal route: "
      + laterCycleRestockState);
  }
  console.log("[http-rpc-security] a closed historical terminal route did not interfere with ordinary replenishment and closure in episode 2 through Worker RPC.");

  // Exercise the real order limiter on one isolated IP after all other checkout
  // scenarios. The first 20 invalid-product attempts must reach product validation;
  // attempt 21 must be blocked, and no order/event may be written.
  const orderRateLimitIp = "203.0.113.231";
  const orderRateLimitDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("order:" + orderRateLimitIp));
  const orderRateLimitKey = btoa(String.fromCharCode(...new Uint8Array(orderRateLimitDigest)));
  const orderRateLimitBaseline = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT 'BASELINE='||(SELECT COUNT(*) FROM rate_limits WHERE rate_key='" + orderRateLimitKey + "')||'=END';"]);
  const orderRateLimitBaselineCount = orderRateLimitBaseline.match(/BASELINE=(\d+)=END/)?.[1];
  if (orderRateLimitBaselineCount !== "0") {
    throw new Error("Order-rate-limit fixture IP was not clean before the isolated 21-attempt security case: " + orderRateLimitBaseline);
  }
  for (let attempt = 1; attempt <= 20; attempt++) {
    const key = "20000000-0000-4000-8000-" + String(attempt).padStart(12, "0");
    const result = await postOrder({
      productId: "rpc-product-rate-limit-nonexistent",
      customerName: "Order Rate Limit Customer " + attempt,
      phone: "01000000999",
      address: "Local order rate-limit test",
      quantity: 1,
      referralCode: "",
      idempotencyKey: key,
    }, { clientIp: orderRateLimitIp });
    if (result.response.status >= 500 || !isRejectedServerFunctionResult(result)
      || !serverFunctionPayloadText(result).includes("المنتج غير متاح للطلب حاليًا")
      || serverFunctionPayloadText(result).includes("تم تجاوز عدد الطلبات المسموح بها مؤقتًا")) {
      throw new Error("Order limiter blocked before attempt 21 or returned an unexpected result at attempt "
        + attempt + ": HTTP " + result.response.status + " " + result.body.slice(0, 900));
    }
  }
  const orderRateLimitBlocked = await postOrder({
    productId: "rpc-product-rate-limit-nonexistent",
    customerName: "Order Rate Limit Attempt 21",
    phone: "01000000999",
    address: "Local order rate-limit test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: "20000000-0000-4000-8000-000000000021",
  }, { clientIp: orderRateLimitIp });
  if (orderRateLimitBlocked.response.status >= 500 || !isRejectedServerFunctionResult(orderRateLimitBlocked)
    || !serverFunctionPayloadText(orderRateLimitBlocked).includes("تم تجاوز عدد الطلبات المسموح بها مؤقتًا")) {
    throw new Error("Order IP limiter did not block attempt 21 after 20 allowed attempts: HTTP "
      + orderRateLimitBlocked.response.status + " " + orderRateLimitBlocked.body.slice(0, 900));
  }
  const orderRateLimitState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT 'STATE='||(SELECT attempt_count FROM rate_limits WHERE rate_key='" + orderRateLimitKey + "')||'|'||(SELECT COUNT(*) FROM orders WHERE idempotency_key LIKE '20000000-0000-4000-8000-%')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.idempotency_key LIKE '20000000-0000-4000-8000-%')||'=END';"]);
  const orderRateLimitStateValue = orderRateLimitState.match(/STATE=(\d+\|\d+\|\d+)=END/)?.[1];
  if (orderRateLimitStateValue !== "21|0|0") {
    throw new Error("Order IP limiter did not persist exactly 21 attempts without creating orders or events: " + orderRateLimitState);
  }
  console.log("[http-rpc-security] order IP limiter allowed 20 attempts, blocked attempt 21, and created no order or event.");

  console.log("[http-rpc-security] hidden-terminal intermediate A -> B -> C path completed checkout and merchant-C fulfillment with full snapshot and terminal route evidence.");

  console.log("[http-rpc-security] passed: real Worker RPC exercised session, role, ownership and CSRF checks; denied requests left order state accepted, stock unchanged, and no commission allocation.");
} finally {
  try {
    await closeServer(responseDropProxy);
  } finally {
    try {
      await stopChild(worker, "Local HTTP/RPC Worker");
    } finally {
      rmSync(persistDir, { recursive: true, force: true });
    }
  }
}