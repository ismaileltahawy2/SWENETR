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
    if (close < 0) continue;
    const columns = source.slice(open + 1, close);
    if (/currency_minor_unit_precision/i.test(columns) || /currency_definition_version_id/i.test(columns)) continue;
    const columnNames = splitSqlList(columns).map((column) => column.replace(/["`]/g, "").trim().toLowerCase());
    const currencyIndex = columnNames.indexOf("currency");
    if (currencyIndex < 0) continue;
    const valuesMatch = /^\s*VALUES\b/i.exec(source.slice(close + 1));
    if (!valuesMatch) continue;
    const valuesStart = close + 1 + valuesMatch[0].length;
    let cursor = valuesStart;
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
      if (tupleEnd < 0) break;
      const tupleValues = splitSqlList(source.slice(cursor + 1, tupleEnd));
      const currencyValue = tupleValues[currencyIndex];
      if (!currencyValue) throw new Error("Product test fixture is missing its currency value.");
      edits.push({
        at: tupleEnd,
        value: ",(SELECT d.minor_unit_precision FROM currency_definition_registry_current c JOIN currency_definition_versions d ON d.id=c.definition_version_id WHERE c.currency_code=" + currencyValue + " AND c.registry_status='active'),(SELECT c.definition_version_id FROM currency_definition_registry_current c WHERE c.currency_code=" + currencyValue + " AND c.registry_status='active')",
      });
      cursor = tupleEnd + 1;
      let next = cursor;
      while (/\s/.test(source[next] ?? "")) next++;
      if (source[next] !== ",") break;
      cursor = next + 1;
    }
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
    if (/customer_user_id/i.test(columns)) continue;
    const valuesMatch = /^\s*VALUES\b/i.exec(source.slice(close + 1));
    if (!valuesMatch) throw new Error("Stockout order fixture must use explicit VALUES rows.");
    const valuesStart = close + 1 + valuesMatch[0].length;
    let cursor = valuesStart;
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
      edits.push({ at: tupleEnd, value: ",'rpc-customer-a'" });
      cursor = tupleEnd + 1;
      let next = cursor;
      while (/\s/.test(source[next] ?? "")) next++;
      if (source[next] !== ",") break;
      cursor = next + 1;
    }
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
    if (typeof value.state === "string") rows.push(value.state);
    for (const item of Object.values(value)) collect(item);
  }
  collect(payload);
  if (rows.length !== 1) {
    throw new Error("D1 JSON state query expected exactly one scalar row; received " + rows.length);
  }
  return rows[0];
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
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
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
  if (resultIndex >= 0 && Array.isArray(envelopeValues)) {
    const result = envelopeValues[resultIndex];
    if (result?.t === 10) {
      const decoded = decodeSerovalValue(result);
      const errorIndex = envelopeKeys.indexOf("error");
      const transportError = errorIndex >= 0
        ? decodeSerovalValue(envelopeValues[errorIndex])
        : null;
      const status = transportError != null && transportError !== false ? 3 : 2;
      return { t: 2, s: status, v: decoded };
    }
    return result;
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

// Fail immediately if a Seroval upgrade or harness edit breaks reference decoding.
await assertSerovalReferenceDecoding();
assertRequestBoundaryHelpers();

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
  const response = await fetch(endpoint + "/_serverFn/" + id, {
    method: "POST",
    headers,
    body: JSON.stringify(await toJSONAsync({ data }, { plugins: rpcSerovalPlugins })),
    signal: AbortSignal.timeout(30000),
  });
  const body = await response.text();
  let wire;
  try { wire = JSON.parse(body); } catch { wire = null; }
  return { response, body, wire, okValue: decodeOkValue(wire) };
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
  return result?.response?.status < 400
    && result?.okValue?.s === 2
    && result?.okValue?.v?.ok !== false;
}

function isRejectedServerFunctionResult(result) {
  return result?.response?.status < 500
    && (result?.okValue?.s === 3
      || (result?.okValue?.s === 2 && result?.okValue?.v?.ok === false));
}

function isControlledBusinessDenial(result) {
  const payload = result?.okValue?.v;
  return result?.response?.status < 500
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
  const partialCancellationFixtureState = runWrangler([
    "d1", "execute", databaseName, "--local", "--persist-to", persistDir,
    "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||SUM(CASE WHEN o.customer_user_id='rpc-customer-a' AND o.quantity=3 AND o.unit_price_minor=1000 AND o.total_minor=3000 AND o.commission_snapshot_required=1 AND o.commission_total_minor=75 AND o.buyer_commission_minor=37 AND o.seller_commission_minor=37 AND o.commission_payer_tahawy_rule_version='commission-payer-v3-equal-125bp-tahawy' AND o.commission_total_tahawy IS NOT NULL AND o.commission_payer_tahawy_snapshot_sha256 IS NOT NULL THEN 1 ELSE 0 END)||'|'||SUM(CASE WHEN p.stock=2 THEN 1 ELSE 0 END) FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id IN ('rpc-order-partial-customer','rpc-order-partial-concurrent','rpc-order-partial-failure');",
  ]);
  if (!partialCancellationFixtureState.includes("3|3|3")) {
    throw new Error("Partial-cancellation Worker fixtures must have authenticated customer ownership, exact current minor/TAHAWY snapshots, and the expected reserved stock before Worker startup: "
      + partialCancellationFixtureState);
  }

  const restoredLegacyGuardState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT CASE WHEN COUNT(*)=8 THEN 'all-eight-commission-and-customer-claim-guards-present' ELSE 'missing-commission-or-customer-claim-guard' END FROM sqlite_master WHERE type='trigger' AND name IN ('trg_commission_allocations_new_rows_require_current_policy','trg_fulfilled_order_requires_buyer_paid_snapshot','trg_commission_allocation_matches_buyer_paid_order_snapshot','trg_orders_fulfillment_requires_buyer_commission_snapshot','trg_orders_unclaimed_guest_fulfillment_insert_guard','trg_orders_unclaimed_guest_fulfillment_guard','trg_commission_pending_vault_requires_claimed_customer','trg_commission_allocations_requires_claimed_customer');"]);
  if (!restoredLegacyGuardState.includes("all-eight-commission-and-customer-claim-guards-present")) {
    throw new Error("HTTP/RPC seed did not preserve all commission/snapshot/customer-claim guards before Worker startup: " + restoredLegacyGuardState);
  }
  const legacyFixtureState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT o.status||'|'||a.commission_rate_rule_version||'|'||a.rule_version||'|'||a.commission_minor FROM orders o JOIN commission_allocations a ON a.order_id=o.id WHERE o.id='rpc-order-legacy-restatement';"]);
  if (!legacyFixtureState.includes("fulfilled|commission-rate-v1-100bp|commission-split-v1-50-40-10|10")) {
    throw new Error("Historical v1 fixture is not a valid fulfilled 1% source allocation: " + legacyFixtureState);
  }

  const status = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT CASE WHEN COUNT(*)=18 THEN 'expected-order-fixtures' ELSE 'wrong-count' END AS state FROM orders;"]);
  if (!status.includes("expected-order-fixtures")) {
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
  const stockoutFixtureSnapshotState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||SUM(CASE WHEN customer_user_id='rpc-customer-a' THEN 1 ELSE 0 END)||'|'||SUM(CASE WHEN commission_snapshot_required=1 AND commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND commission_rate_rule_version='commission-rate-v2-250bp' AND commission_rate_basis_points=250 AND commission_payer_rule_version='commission-payer-v2-shared-125bp' AND commission_payer='shared' AND commission_split_rule_version='commission-split-v2-50-20-20-10' AND commission_total_minor=25 AND buyer_commission_minor=12 AND seller_commission_minor=12 AND buyer_payable_total_minor=1012 AND seller_net_minor=988 THEN 1 ELSE 0 END) FROM orders WHERE id IN ('rpc-stockout-sale-1','rpc-stockout-sale-2','rpc-stockout-sale-3','rpc-stockout-sale-b-1','rpc-stockout-sale-b-2','rpc-stockout-sale-c-1','rpc-stockout-sale-c-2','rpc-stockout-sale-d-1','rpc-stockout-sale-d-2','rpc-stockout-sale-d-3','rpc-stockout-sale-f-1','rpc-stockout-sale-f-2','rpc-stockout-sale-f-3');"]);
  if (!stockoutFixtureSnapshotState.includes("13|13|13")) {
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
  const logStream = [];
  worker.stdout.on("data", (chunk) => logStream.push(chunk.toString()));
  worker.stderr.on("data", (chunk) => logStream.push(chunk.toString()));
  const startedAt = Date.now();
  let ready = false;
  while (Date.now() - startedAt < 45000) {
    if (worker.exitCode !== null) break;
    try {
      const response = await fetch(baseUrl + "/", { signal: AbortSignal.timeout(2000) });
      if (response.status === 200) { ready = true; break; }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("Local Worker did not become ready. Logs: " + logStream.join("").slice(-12000));
  for (const stockoutSaleId of ["rpc-stockout-sale-1", "rpc-stockout-sale-2", "rpc-stockout-sale-3"]) {
    const stockoutSale = await postServerFunction(id, { orderId: stockoutSaleId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
    if (stockoutSale.response.status >= 500 || !isSuccessfulServerFunctionResult(stockoutSale)) {
      throw new Error("Stockout eligibility fixture could not complete a sale through the Worker fulfillment workflow for " + stockoutSaleId + ": HTTP " + stockoutSale.response.status + " " + stockoutSale.body.slice(0, 800) + "; Worker logs: " + logStream.join("").slice(-12000));
    }
  }
  const stockoutSaleEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT COUNT(*)||'|'||COALESCE(SUM(CASE WHEN status='fulfilled' THEN 1 ELSE 0 END),0)||'|'||COALESCE(SUM(CASE WHEN status='fulfilled' AND canonical_product_id='rpc-canonical-stockout' AND merchant_id='rpc-merchant-a' THEN 1 ELSE 0 END),0) FROM orders WHERE id IN ('rpc-stockout-sale-1','rpc-stockout-sale-2','rpc-stockout-sale-3');"]);
  if (!stockoutSaleEvidence.includes("3|3|3")) throw new Error("Stockout eligibility fixtures did not produce three Worker-fulfilled sales for the exact canonical identity: " + stockoutSaleEvidence);
  // The three historical orders are seeded directly, so Worker fulfillment does not reserve/decrement
  // this separate history listing. Drive its inventory through the real positive-to-zero transition
  // so the database trigger opens the merchant/canonical-identity stockout episode used by routing.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "UPDATE products SET stock=0 WHERE id='rpc-product-stockout-history' AND stock=3;"]);
  const stockoutEpisodeEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT COALESCE(SUM(stock),0) FROM products WHERE owner_id='rpc-merchant-a' AND canonical_product_id='rpc-canonical-stockout' AND deleted_at IS NULL)||'|'||(SELECT COUNT(*) FROM merchant_product_stockout_episodes WHERE merchant_id='rpc-merchant-a' AND canonical_product_id='rpc-canonical-stockout' AND status='open');"]);
  if (!stockoutEpisodeEvidence.includes("0|1")) {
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
  const expiredSessionPersistence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT id||'|'||CASE WHEN expires_at<=datetime('now') THEN 'expired' ELSE 'active' END FROM sessions WHERE id='rpc-session-expired';"]);
  if (!expiredSessionPersistence.includes("rpc-session-expired|expired")) {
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
  const registrationRollback = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT CASE WHEN (SELECT COUNT(*) FROM users WHERE email='rpc-register-failure@example.invalid')=0 AND (SELECT COUNT(*) FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email='rpc-register-failure@example.invalid')=0 THEN 'rolled-back' ELSE 'partial' END AS state;"]);
  if (!registrationRollback.includes("rolled-back")) throw new Error("Failed registration left an account/session behind: " + registrationRollback);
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
  const registrationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT CASE WHEN EXISTS (SELECT 1 FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.email='rpc-register@example.invalid' AND s.id='" + decodeURIComponent(registrationToken) + "') THEN 'account-session-ok' ELSE 'account-session-missing' END AS state;"]);
  if (!registrationState.includes("account-session-ok")) throw new Error("Registration cookie does not match the persisted account/session: " + registrationState);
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
  const unknownReferralState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM users WHERE email='rpc-register-invalid-referral@example.invalid')||'|'||(SELECT COUNT(*) FROM referral_tree_edges e JOIN users u ON u.id=e.child_user_id WHERE u.email='rpc-register-invalid-referral@example.invalid') AS state;"]);
  if (!unknownReferralState.includes("0|0")) {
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
  const referredRegistrationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.email='rpc-register-referred@example.invalid' AND s.id='" + decodeURIComponent(referredRegistrationToken) + "')||'|'||(SELECT COUNT(*) FROM referral_tree_edges e JOIN users child ON child.id=e.child_user_id JOIN users parent ON parent.id=e.parent_user_id JOIN user_referral_codes c ON c.user_id=parent.id WHERE child.email='rpc-register-referred@example.invalid' AND parent.id='rpc-merchant-a' AND e.status='verified' AND e.referral_code_snapshot=c.referral_code AND json_extract(e.verification_evidence,'$.method')='registration_code' AND json_extract(e.verification_evidence,'$.sessionId')='" + decodeURIComponent(referredRegistrationToken) + "' )||'|'||(SELECT COUNT(*) FROM referral_tree_edges e JOIN users child ON child.id=e.child_user_id JOIN users parent ON parent.id=e.parent_user_id WHERE child.email='rpc-register-referred@example.invalid' AND parent.id='rpc-merchant-a' AND e.parent_role_at_creation='merchant' AND e.child_role_at_creation='customer') AS state;"]);
  if (!referredRegistrationState.includes("1|1|1")) {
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
  const loginState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT CASE WHEN EXISTS (SELECT 1 FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.email='rpc-register@example.invalid' AND s.id='" + decodeURIComponent(loginToken) + "') THEN 'login-session-ok' ELSE 'login-session-missing' END AS state;"]);
  if (!loginState.includes("login-session-ok")) throw new Error("Login cookie does not match the persisted account/session: " + loginState);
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
  const rejectedPasswordState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT CASE WHEN COUNT(*)=2 THEN 'no-extra-session' ELSE 'unexpected-session' END AS state FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email='rpc-register@example.invalid';"]);
  if (!rejectedPasswordState.includes("no-extra-session")) {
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
  const rateLimitedSessionState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT CASE WHEN COUNT(*)=2 THEN 'rate-limit-no-session' ELSE 'rate-limit-created-session' END AS state FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email='rpc-register@example.invalid';"]);
  if (!rateLimitedSessionState.includes("rate-limit-no-session")) {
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
  const ipLimitedSessionState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT CASE WHEN COUNT(*)=3 THEN 'one-valid-session-only' ELSE 'unexpected-session-count' END AS state FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email='rpc-register@example.invalid';"]);
  if (!ipLimitedSessionState.includes("one-valid-session-only")) {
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
  const logoutPersistence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT CASE WHEN COUNT(*)=0 THEN 'session-revoked' ELSE 'session-still-active' END AS state FROM sessions WHERE id='" + decodeURIComponent(loginToken) + "';"]);
  if (!logoutPersistence.includes("session-revoked")) {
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
  const fulfilledRouteCancellationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT status FROM orders WHERE id='" + routedOrderId + "')||'|'||(SELECT COUNT(*) FROM commission_pending_vault v WHERE v.order_id='" + routedOrderId + "' AND v.state='policy_review')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_sessions s WHERE s.order_id='" + routedOrderId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_sessions s JOIN stockout_route_order_intents i ON i.journey_id=s.id WHERE i.order_id='" + routedOrderId + "' AND s.status='fulfilled')||'|'||(SELECT COUNT(*) FROM order_events e WHERE e.order_id='" + routedOrderId + "' AND e.event_type='cancelled')||'|'||(SELECT COUNT(*) FROM stockout_route_chain_events je WHERE je.order_id='" + routedOrderId + "' AND je.to_status='cancelled')||'|'||(SELECT COUNT(*) FROM stockout_route_order_intents i WHERE i.order_id='" + routedOrderId + "');"]);
  if (!fulfilledRouteCancellationState.includes("fulfilled|1|4|1|1|0|0|1")) {
    throw new Error("Rejected post-fulfillment cancellation mutated the order, pending vault, inventory or route journey: " + fulfilledRouteCancellationState);
  }
  console.log("[http-rpc-security] post-fulfillment routed cancellation was rejected without changing commission, stock or journey evidence.");
  const horizontalEntitlementEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT merchant_id||'|'||prior_fulfilled_sales||'|'||entitlement_count_before||'|'||entitlement_sequence||'|'||eligible||'|'||reason||'|'||(stockout_episode_id IS NOT NULL) FROM commission_pending_horizontal_referral_eligibility_decisions WHERE order_id='" + routedOrderId + "' ORDER BY merchant_id;"]);