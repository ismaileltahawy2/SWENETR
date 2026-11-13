import { describe, expect, test } from "bun:test";
import {
  getVerifiedMoneyGroupKey,
  minorAmountToExactDecimal,
  validateCanonicalMinorAmount,
  validateMoneyAmountContext,
} from "../src/lib/commerce/money-amount";

describe("validateCanonicalMinorAmount", () => {
  test("accepts canonical non-negative integer strings, including zero", () => {
    expect(validateCanonicalMinorAmount("0")).toBe("0");
    expect(validateCanonicalMinorAmount("1")).toBe("1");
    expect(validateCanonicalMinorAmount("90071992547409931234567890")).toBe(
      "90071992547409931234567890",
    );
  });

  test("rejects non-strings, signs by default, leading zeros, exponent notation and whitespace", () => {
    for (const value of [0, 1, null, undefined, "-1", "+1", "00", "01", "1e3", " 1", "1 ", "1\n", "1\r", "1\r\n"]) {
      expect(() => validateCanonicalMinorAmount(value)).toThrow();
    }
  });

  test("rejects malformed runtime options instead of coercing them", () => {
    for (const options of [null, [], "allow", { allowNegative: "true" }, { allowNegative: true, extra: 1 }]) {
      expect(() => validateCanonicalMinorAmount("-1", options as never)).toThrow();
    }
    expect(() => validateCanonicalMinorAmount("-1", Object.create({ allowNegative: true }) as never)).toThrow();
  });


  test("does not execute an accessor while validating runtime options", () => {
    let getterCalled = false;
    const options = Object.defineProperty({}, "allowNegative", {
      enumerable: true,
      get() {
        getterCalled = true;
        throw new Error("allowNegative getter must not execute");
      },
    });

    expect(() => validateCanonicalMinorAmount("-1", options as never)).toThrow();
    expect(getterCalled).toBe(false);
  });

  test("does not read an inherited option getter", () => {
    let getterCalled = false;
    const options = Object.create({
      get allowNegative() {
        getterCalled = true;
        throw new Error("inherited option getter must not execute");
      },
    });

    expect(validateCanonicalMinorAmount("1", options)).toBe("1");
    expect(getterCalled).toBe(false);
  });

  test("accepts empty and explicit options records with a null prototype", () => {
    const emptyOptions = Object.create(null);
    const signedOptions = Object.assign(Object.create(null), { allowNegative: true });

    expect(validateCanonicalMinorAmount("1", emptyOptions)).toBe("1");
    expect(validateCanonicalMinorAmount("-1", signedOptions)).toBe("-1");
  });

  test("rejects symbol, accessor and non-enumerable option properties", () => {
    const symbolOption = { allowNegative: true, [Symbol("hidden")]: true };
    const accessorOption = Object.defineProperty({}, "allowNegative", {
      enumerable: true,
      get() {
        throw new Error("getter must not execute");
      },
    });
    const hiddenOption = Object.defineProperty({}, "allowNegative", {
      enumerable: false,
      value: true,
    });

    for (const options of [symbolOption, accessorOption, hiddenOption]) {
      expect(() => validateCanonicalMinorAmount("-1", options as never)).toThrow();
    }
  });

  test("snapshots Proxy option keys only once", () => {
    let ownKeysCalls = 0;
    const options = new Proxy({ allowNegative: true }, {
      ownKeys(target) {
        ownKeysCalls += 1;
        return Reflect.ownKeys(target);
      },
    });

    expect(validateCanonicalMinorAmount("-5", options)).toBe("-5");
    expect(ownKeysCalls).toBe(1);
  });

  test("validates option values without invoking a Proxy get trap", () => {
    let getTrapCalled = false;
    const options = new Proxy({ allowNegative: true }, {
      get() {
        getTrapCalled = true;
        throw new Error("option get trap must not execute");
      },
    });

    expect(validateCanonicalMinorAmount("-5", options)).toBe("-5");
    expect(getTrapCalled).toBe(false);
  });

  test("allows signed canonical values only with an explicit domain option", () => {
    expect(validateCanonicalMinorAmount("-12", { allowNegative: true })).toBe("-12");
    expect(() => validateCanonicalMinorAmount("-12")).toThrow();
    expect(() => validateCanonicalMinorAmount("-0", { allowNegative: true })).toThrow();
  });
});

describe("minorAmountToExactDecimal", () => {
  test("scales exact values at every supported precision", () => {
    expect(minorAmountToExactDecimal("0", 0)).toBe("0");
    expect(minorAmountToExactDecimal("123", 0)).toBe("123");
    expect(minorAmountToExactDecimal("1", 1)).toBe("0.1");
    expect(minorAmountToExactDecimal("123", 2)).toBe("1.23");
    expect(minorAmountToExactDecimal("123", 3)).toBe("0.123");
    expect(minorAmountToExactDecimal("123", 4)).toBe("0.0123");
  });

  test("preserves very large values without floating-point conversion", () => {
    expect(minorAmountToExactDecimal("90071992547409931234567890", 2)).toBe(
      "900719925474099312345678.90",
    );
  });

  test("formats explicitly permitted negative values exactly", () => {
    expect(minorAmountToExactDecimal("-123", 2, { allowNegative: true })).toBe("-1.23");
    expect(() => minorAmountToExactDecimal("-123", 2)).toThrow();
  });

  test("rejects invalid precision", () => {
    for (const digits of [-1, 5, 1.5, NaN, "2", null]) {
      expect(() => minorAmountToExactDecimal("100", digits)).toThrow();
    }
  });
});

describe("validateMoneyAmountContext", () => {
  test("accepts verified and invalid records with a null prototype", () => {
    const verified = Object.assign(Object.create(null), {
      state: "verified",
      currency: "EGP",
      minorDigits: 2,
      definitionReleaseId: "release-1",
    });
    const invalid = Object.assign(Object.create(null), {
      state: "invalid",
      reason: "source_conflict",
    });

    expect(validateMoneyAmountContext(verified)).toEqual({
      state: "verified",
      currency: "EGP",
      minorDigits: 2,
      definitionReleaseId: "release-1",
    });
    expect(validateMoneyAmountContext(invalid)).toEqual({
      state: "invalid",
      reason: "source_conflict",
    });
  });

  test("validates provenance without invoking a Proxy get trap", () => {
    let getTrapCalled = false;
    const context = new Proxy({
      state: "verified",
      currency: "EGP",
      minorDigits: 2,
      definitionReleaseId: "release-1",
    }, {
      get() {
        getTrapCalled = true;
        throw new Error("context get trap must not execute");
      },
    });

    expect(validateMoneyAmountContext(context)).toEqual({
      state: "verified",
      currency: "EGP",
      minorDigits: 2,
      definitionReleaseId: "release-1",
    });
    expect(getTrapCalled).toBe(false);
  });

  test("requires the complete verified tuple", () => {
    expect(
      validateMoneyAmountContext({
        state: "verified",
        currency: "EGP",
        minorDigits: 2,
        definitionReleaseId: "iso4217-release-2026-01",
      }),
    ).toEqual({
      state: "verified",
      currency: "EGP",
      minorDigits: 2,
      definitionReleaseId: "iso4217-release-2026-01",
    });
  });

  test("rejects currency codes with trailing line terminators", () => {
    for (const currency of ["EGP\n", "EGP\r", "EGP\r\n"]) {
      expect(() => validateMoneyAmountContext({
        state: "verified",
        currency,
        minorDigits: 2,
        definitionReleaseId: "release-1",
      })).toThrow();
    }
  });

  test("rejects missing release identity and malformed verified precision", () => {
    expect(() =>
      validateMoneyAmountContext({
        state: "verified",
        currency: "EGP",
        minorDigits: 2,
        definitionReleaseId: "",
      }),
    ).toThrow();
    expect(() =>
      validateMoneyAmountContext({
        state: "verified",
        currency: "EGP",
        minorDigits: null,
        definitionReleaseId: "release-1",
      }),
    ).toThrow();
  });

  test("accepts a complete legacy wire record with a null prototype", () => {
    const legacy = Object.assign(Object.create(null), {
      state: "legacy_unknown",
      currency: "EGP",
      minorDigits: null,
      definitionReleaseId: "release-1",
      reason: "legacy_missing_precision",
    });

    expect(validateMoneyAmountContext(legacy)).toEqual({
      state: "legacy_unknown",
      currency: "EGP",
      minorDigits: null,
      definitionReleaseId: "release-1",
      reason: "legacy_missing_precision",
    });
  });

  test("preserves partial legacy context without upgrading it to verified", () => {
    expect(
      validateMoneyAmountContext({
        state: "legacy_unknown",
        currency: "EGP",
        minorDigits: 2,
        definitionReleaseId: null,
        reason: "legacy_missing_release",
      }),
    ).toEqual({
      state: "legacy_unknown",
      currency: "EGP",
      minorDigits: 2,
      definitionReleaseId: null,
      reason: "legacy_missing_release",
    });
  });

  test("rejects conflicting or malformed legacy context instead of repairing it", () => {
    expect(() =>
      validateMoneyAmountContext({
        state: "legacy_unknown",
        currency: "egp",
        minorDigits: 2,
        reason: "legacy_missing_release",
      }),
    ).toThrow();
    expect(() =>
      validateMoneyAmountContext({
        state: "legacy_unknown",
        currency: "EGP",
        minorDigits: 7,
        reason: "invalid_source_context",
      }),
    ).toThrow();
  });


  test("requires explicit nullable fields in the legacy wire shape", () => {
    expect(() =>
      validateMoneyAmountContext({
        state: "legacy_unknown",
        currency: "EGP",
        minorDigits: null,
        reason: "legacy_missing_precision",
      }),
    ).toThrow();
    expect(() =>
      validateMoneyAmountContext({
        state: "legacy_unknown",
        minorDigits: null,
        definitionReleaseId: null,
        reason: "legacy_missing_precision",
      }),
    ).toThrow();
  });

  test("rejects legacy reason codes that contradict the retained partial facts", () => {
    expect(() =>
      validateMoneyAmountContext({
        state: "legacy_unknown",
        currency: "EGP",
        minorDigits: 2,
        definitionReleaseId: "release-1",
        reason: "legacy_missing_precision",
      }),
    ).toThrow();
    expect(() =>
      validateMoneyAmountContext({
        state: "legacy_unknown",
        currency: "EGP",
        minorDigits: 2,
        definitionReleaseId: "release-1",
        reason: "legacy_missing_release",
      }),
    ).toThrow();
    expect(() =>
      validateMoneyAmountContext({
        state: "legacy_unknown",
        currency: "EGP",
        minorDigits: 2,
        definitionReleaseId: null,
        reason: "legacy_missing_precision_and_release",
      }),
    ).toThrow();
    expect(() =>
      validateMoneyAmountContext({
        state: "legacy_unknown",
        currency: "EGP",
        minorDigits: null,
        definitionReleaseId: null,
        reason: "legacy_missing_precision",
      }),
    ).toThrow();
    expect(() =>
      validateMoneyAmountContext({
        state: "legacy_unknown",
        currency: "EGP",
        minorDigits: null,
        definitionReleaseId: null,
        reason: "legacy_missing_release",
      }),
    ).toThrow();
  });

  test("allows legacy_missing_precision while retaining independently proven release identity", () => {
    expect(
      validateMoneyAmountContext({
        state: "legacy_unknown",
        currency: "EGP",
        minorDigits: null,
        definitionReleaseId: "release-1",
        reason: "legacy_missing_precision",
      }),
    ).toEqual({
      state: "legacy_unknown",
      currency: "EGP",
      minorDigits: null,
      definitionReleaseId: "release-1",
      reason: "legacy_missing_precision",
    });
  });

  test("rejects unexpected fields in every provenance discriminant", () => {
    expect(() => validateMoneyAmountContext({
      state: "verified",
      currency: "EGP",
      minorDigits: 2,
      definitionReleaseId: "release-1",
      source: "untrusted",
    })).toThrow(/unsupported fields/);

    expect(() => validateMoneyAmountContext({
      state: "legacy_unknown",
      currency: "EGP",
      minorDigits: 2,
      definitionReleaseId: null,
      reason: "legacy_missing_release",
      inferred: true,
    })).toThrow(/unsupported fields/);

    expect(() => validateMoneyAmountContext({
      state: "invalid",
      reason: "conflicting_source",
      currency: "EGP",
    })).toThrow(/unsupported fields/);
  });


  test("does not read an inherited provenance discriminant getter", () => {
    let getterCalled = false;
    const context = Object.create({
      get state() {
        getterCalled = true;
        throw new Error("inherited state getter must not execute");
      },
    });

    expect(() => validateMoneyAmountContext(context)).toThrow();
    expect(getterCalled).toBe(false);
  });

  test("does not execute an accessor used as the provenance discriminant", () => {
    let getterCalled = false;
    const context = Object.defineProperty({}, "state", {
      enumerable: true,
      get() {
        getterCalled = true;
        throw new Error("state getter must not execute");
      },
    });

    expect(() => validateMoneyAmountContext(context)).toThrow();
    expect(getterCalled).toBe(false);
  });

  test("rejects symbol, accessor and inherited provenance fields", () => {
    const symbolContext = {
      state: "verified",
      currency: "EGP",
      minorDigits: 2,
      definitionReleaseId: "release-1",
      [Symbol("hidden")]: true,
    };
    const accessorContext = Object.defineProperty({
      state: "verified",
      currency: "EGP",
      minorDigits: 2,
    }, "definitionReleaseId", {
      enumerable: true,
      get() {
        throw new Error("getter must not execute");
      },
    });
    const inheritedContext = Object.assign(
      Object.create({ source: "inherited" }),
      {
        state: "verified",
        currency: "EGP",
        minorDigits: 2,
        definitionReleaseId: "release-1",
      },
    );

    for (const context of [symbolContext, accessorContext, inheritedContext]) {
      expect(() => validateMoneyAmountContext(context)).toThrow();
    }
  });

  test("retains explicit invalid provenance as a distinct state", () => {
    expect(
      validateMoneyAmountContext({ state: "invalid", reason: "currency_precision_conflict" }),
    ).toEqual({ state: "invalid", reason: "currency_precision_conflict" });
    expect(
      validateMoneyAmountContext({ state: "invalid", reason: "invalid_source_context" }),
    ).toEqual({ state: "invalid", reason: "invalid_source_context" });
    expect(() =>
      validateMoneyAmountContext({
        state: "legacy_unknown",
        currency: "EGP",
        minorDigits: 2,
        definitionReleaseId: null,
        reason: "invalid_source_context",
      }),
    ).toThrow();
  });

  test("rejects unknown states and missing legacy reasons", () => {
    expect(() => validateMoneyAmountContext({ state: "known" })).toThrow();
    expect(() =>
      validateMoneyAmountContext({ state: "legacy_unknown", currency: "EGP", minorDigits: null, definitionReleaseId: null }),
    ).toThrow();
  });
});

describe("getVerifiedMoneyGroupKey", () => {
  const context = {
    state: "verified",
    currency: "EGP",
    minorDigits: 2,
    definitionReleaseId: "release-1",
  } as const;

  test("is stable for identical complete context and bucket", () => {
    const first = getVerifiedMoneyGroupKey(context, "available");
    expect(getVerifiedMoneyGroupKey({ ...context }, "available")).toBe(first);
  });

  test("separates every grouping dimension", () => {
    const base = getVerifiedMoneyGroupKey(context, "available");
    expect(getVerifiedMoneyGroupKey({ ...context, currency: "USD" }, "available")).not.toBe(base);
    expect(getVerifiedMoneyGroupKey({ ...context, minorDigits: 3 }, "available")).not.toBe(base);
    expect(
      getVerifiedMoneyGroupKey({ ...context, definitionReleaseId: "release-2" }, "available"),
    ).not.toBe(base);
    expect(getVerifiedMoneyGroupKey(context, "reserved")).not.toBe(base);
  });

  test("keeps tuple boundaries collision-safe when values contain separators", () => {
    const first = getVerifiedMoneyGroupKey(
      { ...context, definitionReleaseId: "release|part" },
      "bucket:one",
    );
    const second = getVerifiedMoneyGroupKey(
      { ...context, definitionReleaseId: "release" },
      "part|bucket:one",
    );

    expect(first).not.toBe(second);
    expect(first).toBe(JSON.stringify(["EGP", 2, "release|part", "bucket:one"]));
  });

  test("refuses unknown, invalid and malformed grouping contexts", () => {
    expect(() =>
      getVerifiedMoneyGroupKey(
        { state: "legacy_unknown", currency: "EGP", minorDigits: null, definitionReleaseId: null, reason: "legacy_missing_precision" },
        "available",
      ),
    ).toThrow();
    expect(() =>
      getVerifiedMoneyGroupKey({ state: "invalid", reason: "conflict" }, "available"),
    ).toThrow();
    expect(() => getVerifiedMoneyGroupKey(context, "")).toThrow();
    expect(() => getVerifiedMoneyGroupKey(context, "   ")).toThrow();
  });
});
