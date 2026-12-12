import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { applyTestMigration } from "./helpers/apply-test-migration";
import {
  resolveReferralChannelMinorShares,
  resolveReferralChannelTahawyShares,
  resolveReferralMechanismPoolsV3Minor,
  resolveReferralMechanismPoolsV3Tahawy,
  resolveReferralPolicyV3Minor,
  resolveReferralPolicyV3Tahawy,
  resolveReferralSubpathMinorShares,
  resolveReferralSubpathTahawyShares,
  REFERRAL_DISTRIBUTION_POLICY_V2,
  resolveReferralDistributionMinorShares,
  resolveReferralDistributionTahawyShares,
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
      const sql = readFileSync(join(migrationDir, migration), "utf8");
      // Some historical migration files contain comments only. Bun SQLite
      // rejects db.exec() for an empty/comment-only query, so skip those files.
      const executableSql = sql
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/--.*$/gm, "")
        .trim();
      if (executableSql) applyTestMigration(db, migration, sql);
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


describe("V3 broad-mechanism sole-available-path transfer", () => {
  const present = {
    verticalMerchant: "verified_present" as const,
    verticalCustomer: "verified_present" as const,
    horizontalMerchant: "verified_present" as const,
  };
  const verticalAbsent = {
    verticalMerchant: "verified_absent" as const,
    verticalCustomer: "verified_absent" as const,
    horizontalMerchant: "verified_present" as const,
  };

  test("transfers the absent horizontal pool into the verified vertical mechanism", () => {
    expect(resolveReferralMechanismPoolsV3Minor(10, 10, {
      ...present, horizontalMerchant: "verified_absent",
    })).toMatchObject({ verticalPoolMinor: 20, horizontalPoolMinor: 0 });
  });

  test("transfers the absent vertical pool into the verified horizontal mechanism", () => {
    expect(resolveReferralMechanismPoolsV3Minor(10, 10, verticalAbsent))
      .toMatchObject({ verticalPoolMinor: 0, horizontalPoolMinor: 20 });
  });

  test("keeps both pools separately identifiable when both mechanisms are absent", () => {
    expect(resolveReferralMechanismPoolsV3Minor(10, 10, {
      verticalMerchant: "verified_absent",
      verticalCustomer: "verified_absent",
      horizontalMerchant: "verified_absent",
    })).toMatchObject({ verticalPoolMinor: 10, horizontalPoolMinor: 10 });
  });

  test("transfers into an unverified remaining mechanism without treating it as payable", () => {
    expect(resolveReferralMechanismPoolsV3Minor(10, 10, {
      verticalMerchant: "verified_absent",
      verticalCustomer: "verified_absent",
      horizontalMerchant: "unverified",
    })).toMatchObject({ verticalPoolMinor: 0, horizontalPoolMinor: 20, horizontalState: "unverified" });
  });

  test("does not transfer across mechanisms when both are present or one is merely unverified", () => {
    expect(resolveReferralMechanismPoolsV3Minor(10, 10, present))
      .toMatchObject({ verticalPoolMinor: 10, horizontalPoolMinor: 10 });
    expect(resolveReferralMechanismPoolsV3Minor(10, 10, {
      ...present, horizontalMerchant: "unverified",
    })).toMatchObject({ verticalPoolMinor: 10, horizontalPoolMinor: 10 });
  });

  test("policy projections use the full transferred pool for present horizontal recipients", () => {
    const absentVertical = {
      verticalMerchant: "verified_absent" as const,
      verticalCustomer: "verified_absent" as const,
      horizontalMerchant: "verified_present" as const,
    };
    const minor = resolveReferralPolicyV3Minor(10, 10, absentVertical);
    expect(minor.horizontal.merchantShareMinor).toBe(20);
    expect(minor.poolTransfers).toEqual([{
      sourceMechanism: "vertical", destinationMechanism: "horizontal", amountMinor: 10,
    }]);
    const tahawy = resolveReferralPolicyV3Tahawy(10n, 10n, absentVertical);
    expect(tahawy.horizontal.merchantShareTahawy).toBe(20n);
    expect(tahawy.poolTransfers).toEqual([{
      sourceMechanism: "vertical", destinationMechanism: "horizontal", amountTahawy: "10",
    }]);
  });

  test("applies the same exact transfer rule to TAHAWY", () => {
    expect(resolveReferralMechanismPoolsV3Tahawy(100n, 200n, verticalAbsent))
      .toMatchObject({ verticalPoolTahawy: 0n, horizontalPoolTahawy: 300n });
  });

  test("rejects invalid pool amounts and evidence states", () => {
    expect(() => resolveReferralMechanismPoolsV3Minor(-1, 0, present)).toThrow(RangeError);
    expect(() => resolveReferralMechanismPoolsV3Tahawy(-1n, 0n, verticalAbsent)).toThrow(RangeError);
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
      merchantShareTahawy: 5n, customerShareTahawy: 5n, surplusTahawy: 1n, heldTahawy: 0n,
    });
  });

  test("rejects invalid subpath evidence states and amounts", () => {
    expect(() => resolveReferralSubpathMinorShares(-1, "verified_absent", "verified_absent")).toThrow(RangeError);
    expect(() => resolveReferralSubpathMinorShares(1, "unknown" as never, "verified_absent")).toThrow(TypeError);
    expect(() => resolveReferralSubpathTahawyShares(-1n, "verified_absent", "verified_absent")).toThrow(RangeError);
  });
});


test("V3 broad-mechanism transfer truth table conserves the complete referral envelope", () => {
  const states = ["verified_present", "verified_absent", "unverified"] as const;
  for (const verticalMerchant of states) {
    for (const verticalCustomer of states) {
      for (const horizontalMerchant of states) {
        const result = resolveReferralMechanismPoolsV3Minor(10, 10, {
          verticalMerchant, verticalCustomer, horizontalMerchant,
        });
        const expectedVerticalState = verticalMerchant === "unverified" || verticalCustomer === "unverified"
          ? "unverified"
          : verticalMerchant === "verified_present" || verticalCustomer === "verified_present"
            ? "verified_present" : "verified_absent";
        expect(result.verticalState).toBe(expectedVerticalState);
        expect(result.horizontalState).toBe(horizontalMerchant);
        expect(result.verticalPoolMinor + result.horizontalPoolMinor).toBe(20);
        if (expectedVerticalState === "verified_absent" && horizontalMerchant !== "verified_absent") {
          expect(result).toMatchObject({ verticalPoolMinor: 0, horizontalPoolMinor: 20 });
        } else if (horizontalMerchant === "verified_absent" && expectedVerticalState !== "verified_absent") {
          expect(result).toMatchObject({ verticalPoolMinor: 20, horizontalPoolMinor: 0 });
        } else {
          expect(result).toMatchObject({ verticalPoolMinor: 10, horizontalPoolMinor: 10 });
        }
      }
    }
  }
});


test("V3 TAHAWY broad-mechanism transfer truth table conserves the complete referral envelope", () => {
  const states = ["verified_present", "verified_absent", "unverified"] as const;
  for (const verticalMerchant of states) {
    for (const verticalCustomer of states) {
      for (const horizontalMerchant of states) {
        const result = resolveReferralMechanismPoolsV3Tahawy(10n, 10n, {
          verticalMerchant, verticalCustomer, horizontalMerchant,
        });
        const expectedVerticalState = verticalMerchant === "unverified" || verticalCustomer === "unverified"
          ? "unverified"
          : verticalMerchant === "verified_present" || verticalCustomer === "verified_present"
            ? "verified_present" : "verified_absent";
        expect(result.verticalState).toBe(expectedVerticalState);
        expect(result.horizontalState).toBe(horizontalMerchant);
        expect(result.verticalPoolTahawy + result.horizontalPoolTahawy).toBe(20n);
        if (expectedVerticalState === "verified_absent" && horizontalMerchant !== "verified_absent") {
          expect(result).toMatchObject({ verticalPoolTahawy: 0n, horizontalPoolTahawy: 20n });
        } else if (horizontalMerchant === "verified_absent" && expectedVerticalState !== "verified_absent") {
          expect(result).toMatchObject({ verticalPoolTahawy: 20n, horizontalPoolTahawy: 0n });
        } else {
          expect(result).toMatchObject({ verticalPoolTahawy: 10n, horizontalPoolTahawy: 10n });
        }
      }
    }
  }
});


describe("V2 independent referral distribution policy", () => {
  test("preserves both source pools regardless of the other channel's availability", () => {
    const availabilityStates = [false, true];
    for (const treeAvailable of availabilityStates) {
      for (const transactionAvailable of availabilityStates) {
        for (const evidenceVerified of availabilityStates) {
          expect(resolveReferralDistributionMinorShares(
            REFERRAL_DISTRIBUTION_POLICY_V2, 200, 200,
            { treeAvailable, transactionAvailable, evidenceVerified },
          )).toEqual({ referralTreeShareMinor: 200, transactionReferralShareMinor: 200 });
        }
      }
    }
  });

  test("preserves both TAHAWY source pools without cross-channel transfer", () => {
    const availabilityStates = [false, true];
    for (const treeAvailable of availabilityStates) {
      for (const transactionAvailable of availabilityStates) {
        for (const evidenceVerified of availabilityStates) {
          expect(resolveReferralDistributionTahawyShares(
            REFERRAL_DISTRIBUTION_POLICY_V2, 20_000_000_000n, 20_000_000_000n,
            { treeAvailable, transactionAvailable, evidenceVerified },
          )).toEqual({
            referralTreeShareTahawy: 20_000_000_000n,
            transactionReferralShareTahawy: 20_000_000_000n,
          });
        }
      }
    }
  });

  test("rejects unsafe minor-unit pools instead of allowing lossy arithmetic", () => {
    expect(() => resolveReferralDistributionMinorShares(
      REFERRAL_DISTRIBUTION_POLICY_V2, Number.MAX_SAFE_INTEGER, 1,
      { treeAvailable: true, transactionAvailable: false, evidenceVerified: true },
    )).toThrow(RangeError);
  });
});
