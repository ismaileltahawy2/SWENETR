import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import {
  resolveReferralChannelMinorShares,
  resolveReferralChannelTahawyShares,
  resolveIndependentReferralMechanismMinorShares,
  resolveIndependentReferralMechanismTahawyShares,
  resolveReferralSubpathMinorShares,
  resolveReferralSubpathTahawyShares,
} from "../src/lib/commerce/referral-channel-allocation";

describe("referral channel allocation", () => {
  test("preserves the configured 10% + 10% split when both paths exist", () => {
    expect(resolveReferralChannelMinorShares(5, 5, {
      treeAvailable: true, transactionAvailable: true, evidenceVerified: true,
    })).toEqual({ referralTreeShareMinor: 5, transactionReferralShareMinor: 5 });
  });

  test("moves the complete referral 20% to the only verified registration-tree path", () => {
    expect(resolveReferralChannelMinorShares(5, 5, {
      treeAvailable: true, transactionAvailable: false, evidenceVerified: true,
    })).toEqual({ referralTreeShareMinor: 10, transactionReferralShareMinor: 0 });
  });

  test("moves the complete referral 20% to the only verified horizontal merchant path", () => {
    expect(resolveReferralChannelMinorShares(5, 5, {
      treeAvailable: false, transactionAvailable: true, evidenceVerified: true,
    })).toEqual({ referralTreeShareMinor: 0, transactionReferralShareMinor: 10 });
  });

  test("keeps both components separately identifiable when neither path exists", () => {
    expect(resolveReferralChannelMinorShares(5, 5, {
      treeAvailable: false, transactionAvailable: false, evidenceVerified: true,
    })).toEqual({ referralTreeShareMinor: 5, transactionReferralShareMinor: 5 });
  });

  test("does not reallocate when attribution evidence is invalid or unverified", () => {
    expect(resolveReferralChannelMinorShares(5, 5, {
      treeAvailable: false, transactionAvailable: true, evidenceVerified: false,
    })).toEqual({ referralTreeShareMinor: 5, transactionReferralShareMinor: 5 });
  });

  test("applies the same single-path rule to TAHAWY accounting units", () => {
    expect(resolveReferralChannelTahawyShares(500n, 500n, {
      treeAvailable: false, transactionAvailable: true, evidenceVerified: true,
    })).toEqual({ referralTreeShareTahawy: 0n, transactionReferralShareTahawy: 1000n });
  });

  test("rejects invalid minor-unit amounts", () => {
    expect(() => resolveReferralChannelMinorShares(-1, 5, {
      treeAvailable: true, transactionAvailable: false, evidenceVerified: true,
    })).toThrow(RangeError);
  });
});


test("migration 0155 preserves legacy fixed-channel version for existing allocations", () => {
  const db = new Database(":memory:");
  try {
    const migrationDir = fileURLToPath(new URL("../migrations/", import.meta.url));
    const migrations = readdirSync(migrationDir)
      .filter((name) => /^\d+_.*\.sql$/.test(name))
      .sort();
    for (const migration of migrations) {
      db.exec(readFileSync(join(migrationDir,migration),"utf8"));
    }
    const column = (db.query("PRAGMA table_info(commission_allocations)").all() as Array<{
      name:string;notnull:number;dflt_value:string|null;
    }>).find((item)=>item.name==="referral_channel_rule_version");
    expect(column).toEqual({
      cid: expect.any(Number),
      name: "referral_channel_rule_version",
      type: "TEXT",
      notnull: 1,
      dflt_value: "'referral-channel-v1-fixed-10-10'",
      pk: 0,
    });
    const schema = db.query(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='commission_allocations'",
    ).get() as {sql:string};
    expect(schema.sql).toContain("referral-channel-v2-full-share-to-sole-verified-path");
  } finally {
    db.close();
  }
});


describe("V3 independent vertical and horizontal referral mechanisms", () => {
  test("does not transfer a missing horizontal pool into the vertical pool", () => {
    expect(resolveIndependentReferralMechanismMinorShares(10, 0, true)).toEqual({
      referralTreeShareMinor: 10,
      transactionReferralShareMinor: 0,
    });
  });

  test("does not transfer a missing vertical pool into the horizontal pool", () => {
    expect(resolveIndependentReferralMechanismMinorShares(0, 10, true)).toEqual({
      referralTreeShareMinor: 0,
      transactionReferralShareMinor: 10,
    });
  });

  test("keeps both independent 20% mechanisms unchanged when both are present", () => {
    expect(resolveIndependentReferralMechanismMinorShares(10, 10, true)).toEqual({
      referralTreeShareMinor: 10,
      transactionReferralShareMinor: 10,
    });
  });

  test("unverified evidence is not interpreted as absence or reallocated", () => {
    expect(resolveIndependentReferralMechanismMinorShares(10, 10, false)).toEqual({
      referralTreeShareMinor: 10,
      transactionReferralShareMinor: 10,
    });
  });

  test("preserves exact independent TAHAWY mechanism pools", () => {
    expect(resolveIndependentReferralMechanismTahawyShares(100n, 200n, true)).toEqual({
      referralTreeShareTahawy: 100n,
      transactionReferralShareTahawy: 200n,
    });
  });

  test("rejects invalid independent mechanism amounts", () => {
    expect(() => resolveIndependentReferralMechanismMinorShares(-1, 0, true)).toThrow(RangeError);
    expect(() => resolveIndependentReferralMechanismTahawyShares(-1n, 0n, true)).toThrow(RangeError);
  });
});


describe("V3 merchant/customer subpath redistribution within one mechanism", () => {
  test("splits a verified mechanism pool evenly when both subpaths exist", () => {
    expect(resolveReferralSubpathMinorShares(11, "verified_present", "verified_present")).toEqual({
      merchantShareMinor: 5, customerShareMinor: 6, surplusMinor: 0, heldMinor: 0,
    });
  });

  test("moves the complete mechanism pool to its sole verified subpath", () => {
    expect(resolveReferralSubpathMinorShares(11, "verified_absent", "verified_present")).toEqual({
      merchantShareMinor: 0, customerShareMinor: 11, surplusMinor: 0, heldMinor: 0,
    });
  });

  test("sends a mechanism pool to surplus only when both subpaths are proven absent", () => {
    expect(resolveReferralSubpathMinorShares(11, "verified_absent", "verified_absent")).toEqual({
      merchantShareMinor: 0, customerShareMinor: 0, surplusMinor: 11, heldMinor: 0,
    });
  });

  test("holds the whole mechanism when either subpath evidence is unverified", () => {
    expect(resolveReferralSubpathMinorShares(11, "verified_present", "unverified")).toEqual({
      merchantShareMinor: 0, customerShareMinor: 0, surplusMinor: 0, heldMinor: 11,
    });
  });

  test("applies the same isolated redistribution to TAHAWY without losing odd units", () => {
    expect(resolveReferralSubpathTahawyShares(11n, "verified_present", "verified_present")).toEqual({
      merchantShareTahawy: 5n, customerShareTahawy: 6n, surplusTahawy: 0n, heldTahawy: 0n,
    });
  });

  test("rejects invalid subpath evidence states and amounts", () => {
    expect(() => resolveReferralSubpathMinorShares(-1, "verified_absent", "verified_absent")).toThrow(RangeError);
    expect(() => resolveReferralSubpathMinorShares(1, "unknown" as never, "verified_absent")).toThrow(TypeError);
    expect(() => resolveReferralSubpathTahawyShares(-1n, "verified_absent", "verified_absent")).toThrow(RangeError);
  });
});
