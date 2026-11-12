import { getRequestHeader } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";

type TestAppEnv = {
  DB?: D1Database;
  STORAGE?: unknown;
  KV?: unknown;
  CONTAINER?: unknown;
  HF_ENV?: string;
  APP_SLUG?: string;
  SWENETR_ADMIN_USER_ID?: string;
  SWENETR_OWNER_USER_ID?: string;
  SWENETR_TEST_FAULT_INJECTION?: string;
};

let injectedCommitThenThrow = false;
let injectedTahawyClaimCommitThenThrow = false;
const requestBatchCounts = new Map<string, number>();
let originalDatabase: D1Database | undefined;
let wrappedDatabase: D1Database | undefined;

function wrapTahawyClaimStatement(statement: D1PreparedStatement): D1PreparedStatement {
  return new Proxy(statement, {
    get(target, property) {
      const value = Reflect.get(target, property, target);
      if (property === "bind" && typeof value === "function") {
        return (...args: Parameters<D1PreparedStatement["bind"]>) =>
          wrapTahawyClaimStatement(Reflect.apply(value, target, args) as D1PreparedStatement);
      }
      if (property === "run" && typeof value === "function") {
        return async (...args: Parameters<D1PreparedStatement["run"]>) => {
          const result = await Reflect.apply(value, target, args);
          const localTestEnabled =
            (env as unknown as TestAppEnv).SWENETR_TEST_FAULT_INJECTION ===
            "commit-then-throw-local-only";
          const faultMode = getRequestHeader("x-swenetr-test-d1-statement-fault");
          if (
            localTestEnabled &&
            faultMode === "commit-then-throw-tahawy-claim" &&
            !injectedTahawyClaimCommitThenThrow
          ) {
            injectedTahawyClaimCommitThenThrow = true;
            console.error("[swenetr-test] SWENETR_TEST_D1_STATEMENT_COMMIT_THEN_THROW_TAHAWY_CLAIM");
            throw new Error("Injected local-test D1 claim statement acknowledgement loss after commit.");
          }
          return result;
        };
      }
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as D1PreparedStatement;
}

function wrapBatchTarget(database: D1Database): D1Database {
  return new Proxy(database, {
    get(target, property) {
      const value = Reflect.get(target, property, target);
      if (property === "withSession" && typeof value === "function") {
        return (consistency: Parameters<D1Database["withSession"]>[0]) => {
          const session = Reflect.apply(value, target, [consistency]) as D1Database;
          return wrapBatchTarget(session);
        };
      }
      if (property === "prepare" && typeof value === "function") {
        return (query: string) => {
          const statement = Reflect.apply(value, target, [query]) as D1PreparedStatement;
          return /INSERT\\s+INTO\\s+tahawy_aggregation_book_entries/i.test(query)
            ? wrapTahawyClaimStatement(statement)
            : statement;
        };
      }
      if (property === "batch" && typeof value === "function") {
        return async (statements: Parameters<D1Database["batch"]>[0]) => {
          const result = await Reflect.apply(value, target, [statements]);
          const localTestEnabled =
            (env as unknown as TestAppEnv).SWENETR_TEST_FAULT_INJECTION ===
            "commit-then-throw-local-only";
          const faultMode = getRequestHeader("x-swenetr-test-d1-batch-fault");
          if (localTestEnabled && faultMode === "commit-then-throw" && !injectedCommitThenThrow) {
            injectedCommitThenThrow = true;
            console.error("[swenetr-test] SWENETR_TEST_D1_BATCH_COMMIT_THEN_THROW");
            throw new Error("Injected local-test D1 batch acknowledgement loss after commit.");
          }
          const requestId = getRequestHeader("x-swenetr-test-request-id");
          if (localTestEnabled && faultMode === "commit-then-throw-at:2" && requestId) {
            const batchCount = (requestBatchCounts.get(requestId) ?? 0) + 1;
            requestBatchCounts.set(requestId, batchCount);
            if (batchCount === 2) {
              requestBatchCounts.delete(requestId);
              console.error("[swenetr-test] SWENETR_TEST_D1_BATCH_COMMIT_THEN_THROW_SECOND");
              throw new Error("Injected local-test D1 second-batch acknowledgement loss after commit.");
            }
          }
          return result;
        };
      }
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as D1Database;
}

function withOneShotBatchAcknowledgementFault(database: D1Database): D1Database {
  if (originalDatabase === database && wrappedDatabase) return wrappedDatabase;
  originalDatabase = database;
  wrappedDatabase = wrapBatchTarget(database);
  return wrappedDatabase;
}

/**
 * Test-build-only replacement for bindings.server.ts.
 * The production build never aliases this module. The injected fault is gated
 * by a local-only Wrangler variable, an explicit request header, and one-shot
 * isolate state; each injected fault occurs only after the real D1 write commits.
 */
export function bindings(): TestAppEnv {
  const source = env as unknown as TestAppEnv;
  return {
    ...source,
    DB: source.DB ? withOneShotBatchAcknowledgementFault(source.DB) : undefined,
  };
}
