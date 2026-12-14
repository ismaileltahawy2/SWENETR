import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const routeApi = readFileSync(
  new URL("../src/lib/api/route.functions.ts", import.meta.url),
  "utf8",
);

function section(startName: string, endName: string) {
  const start = routeApi.indexOf("export const " + startName);
  const end = routeApi.indexOf("export const " + endName, start + 1);
  if (start < 0 || end < 0) throw new Error("Missing route API section: " + startName);
  return routeApi.slice(start, end);
}

function expectActiveCurrencyJoin(sql: string, alias: string) {
  expect(sql).toContain("JOIN currency_definition_registry_current " + alias);
  expect(sql).toContain(alias + ".currency_code=");
  expect(sql).toContain(alias + ".registry_status='active'");
  expect(sql).toContain(alias + ".definition_version_id=");
}

function expectEpisodeScopedTerminalFallbacks(sql: string) {
  const marker = "terminal.route_status='listing_hidden'";
  let offset = 0;
  let checked = 0;
  while (true) {
    const statusIndex = sql.indexOf(marker, offset);
    if (statusIndex < 0) break;
    const queryStart = sql.lastIndexOf("SELECT 1 FROM stockout_referral_routes terminal", statusIndex);
    expect(queryStart).toBeGreaterThanOrEqual(0);
    const predicate = sql.slice(queryStart, statusIndex);
    expect(
      predicate.includes("terminal.stockout_episode_id=")
      || predicate.includes("terminal_episode.status='open'"),
    ).toBe(true);
    checked++;
    offset = statusIndex + marker.length;
  }
  expect(checked).toBeGreaterThan(0);
}

test("public stockout route discovery excludes stale origin, intermediate and receiving listings", () => {
  const api = section("listPublicStockoutRouteOptions", "createStockoutReferral");
  for (const alias of [
    "origin_currency",
    "receiving_currency",
    "source_currency",
    "next_receiving_currency",
    "final_currency",
  ]) expectActiveCurrencyJoin(api, alias);
});

test("new stockout referral creation validates active currency versions for both listings", () => {
  const api = section("createStockoutReferral", "startStockoutRouteJourney");
  expectActiveCurrencyJoin(api, "origin_currency");
  expectActiveCurrencyJoin(api, "receiver_currency");

  const routeInsertStart = api.indexOf("INSERT INTO stockout_referral_routes");
  const routeInsertEnd = api.indexOf("INSERT INTO user_notifications", routeInsertStart);
  const atomicInsert = api.slice(routeInsertStart, routeInsertEnd);
  expect(atomicInsert).toContain("SELECT ?,?,?,?,?,?,?,?,1,0,?,?,?");
  expect(atomicInsert).toContain("origin_currency.registry_status='active'");
  expect(atomicInsert).toContain("receiver_currency.registry_status='active'");
  expect(atomicInsert).toContain("origin_currency.definition_version_id=origin.currency_definition_version_id");
  expect(atomicInsert).toContain("receiver_currency.definition_version_id=receiver.currency_definition_version_id");
  expect((api.match(/JOIN currency_definition_registry_current origin_currency/g) ?? []).length).toBe(2);
  expect((api.match(/JOIN currency_definition_registry_current receiver_currency/g) ?? []).length).toBe(2);
});

test("journey resolution and its atomic hop writes revalidate active currency versions", () => {
  const api = section("startStockoutRouteJourney", "appendStockoutRouteJourneyHop");
  for (const alias of [
    "origin_currency",
    "initial_receiving_currency",
    "source_currency",
    "receiving_currency",
    "final_currency",
  ]) expectActiveCurrencyJoin(api, alias);
});

test("appending a journey hop revalidates active currency versions in preflight and batch", () => {
  const api = section("appendStockoutRouteJourneyHop", "listStockoutReferralCandidates");
  expectActiveCurrencyJoin(api, "source_currency");
  expectActiveCurrencyJoin(api, "receiving_currency");
  expect((api.match(/JOIN currency_definition_registry_current source_currency/g) ?? []).length).toBe(2);
  expect((api.match(/JOIN currency_definition_registry_current receiving_currency/g) ?? []).length).toBe(2);
});

test("merchant candidate discovery retains active currency-version filtering", () => {
  const api = section("listStockoutReferralCandidates", "listMyStockoutReferrals");
  expectActiveCurrencyJoin(api, "currency_current");
});

test("historical terminal routes cannot authorize hidden listings outside their own open episode", () => {
  const publicApi = section("listPublicStockoutRouteOptions", "createStockoutReferral");
  expect(publicApi).toContain("terminal.stockout_episode_id=route_episode.id");
  expect(publicApi).toContain("terminal.stockout_episode_id=next_episode.id");
  expect(publicApi).toContain("terminal_episode.status='open'");

  const journeyApi = section("startStockoutRouteJourney", "appendStockoutRouteJourneyHop");
  expect(journeyApi).toContain("terminal.stockout_episode_id=route_episode.id");
  expect(journeyApi).toContain("terminal.stockout_episode_id=next_episode.id");
  expect(journeyApi).toContain("terminal_episode.status='open'");

  const appendApi = section("appendStockoutRouteJourneyHop", "listStockoutReferralCandidates");
  expect(appendApi).toContain("terminal_episode.id=terminal.stockout_episode_id");
  expect(appendApi).toContain("terminal_episode.status='open'");

  expectEpisodeScopedTerminalFallbacks(publicApi);
  expectEpisodeScopedTerminalFallbacks(journeyApi);
  expectEpisodeScopedTerminalFallbacks(appendApi);
});
