import { describe, expect, test } from "bun:test";
import {
  resolveActiveCurrencyDefinition,
  resolveHistoricalCurrencyDefinition,
  type CurrencyRegistrySnapshot,
} from "../src/lib/commerce/currency-definition-registry";
import { getVerifiedMoneyGroupKey } from "../src/lib/commerce/money-amount";

const SHA = "a".repeat(64);

function snapshot(overrides: Partial<CurrencyRegistrySnapshot> = {}): CurrencyRegistrySnapshot {
  return {
    releases: [
      {
        id: "release-2026-09",
        registryKey: "ISO4217_LIST_ONE",
        sourceArtifactSha256: SHA,
        sourcePublicationDate: "2026-09-17",
      },
    ],
    definitions: [
      {
        releaseId: "release-2026-09",
        currencyCode: "EGP",
        numericCode: "818",
        currencyName: "Egyptian Pound",
        minorDigits: 2,
        classification: "ordinary_currency",
      },
    ],
    purposePolicies: [
      {
        releaseId: "release-2026-09",
        currencyCode: "EGP",
        purpose: "commerce_transaction",
        eligibility: "eligible",
      },
    ],
    releaseEvents: [
      { sequence: 10, releaseId: "release-2026-09", eventType: "review_approved" },
    ],
    activationEvents: [
      {
        sequence: 1,
        purpose: "commerce_transaction",
        releaseId: "release-2026-09",
        action: "activate",
        approvalEventSequence: 10,
      },
    ],
    ...overrides,
  };
}

describe("resolveActiveCurrencyDefinition", () => {
  test("resolves the complete verified tuple from an approved, purpose-eligible active release", () => {
    expect(
      resolveActiveCurrencyDefinition(snapshot(), "commerce_transaction", "EGP"),
    ).toEqual({
      state: "verified",
      currency: "EGP",
      numericCode: "818",
      currencyName: "Egyptian Pound",
      minorDigits: 2,
      definitionReleaseId: "release-2026-09",
      purpose: "commerce_transaction",
      sourceArtifactSha256: SHA,
      sourcePublicationDate: "2026-09-17",
    });
  });

  test("does not fall back when there is no activation event", () => {
    expect(() =>
      resolveActiveCurrencyDefinition(snapshot({ activationEvents: [] }), "commerce_transaction", "EGP"),
    ).toThrow("no active currency-definition release");
  });

  test("uses the latest purpose-scoped activation event", () => {
    const secondRelease = {
      id: "release-2026-10",
      registryKey: "ISO4217_LIST_ONE",
      sourceArtifactSha256: "b".repeat(64),
      sourcePublicationDate: "2026-10-01",
    };
    const result = resolveActiveCurrencyDefinition(
      snapshot({
        releases: [...snapshot().releases, secondRelease],
        definitions: [
          ...snapshot().definitions,
          {
            releaseId: "release-2026-10",
            currencyCode: "EGP",
            numericCode: "818",
            currencyName: "Egyptian Pound",
            minorDigits: 2,
            classification: "ordinary_currency",
          },
        ],
        purposePolicies: [
          ...snapshot().purposePolicies,
          {
            releaseId: "release-2026-10",
            currencyCode: "EGP",
            purpose: "commerce_transaction",
            eligibility: "eligible",
          },
        ],
        releaseEvents: [
          ...snapshot().releaseEvents,
          { sequence: 20, releaseId: "release-2026-10", eventType: "review_approved" },
        ],
        activationEvents: [
          ...snapshot().activationEvents,
          {
            sequence: 2,
            purpose: "commerce_transaction",
            releaseId: "release-2026-10",
            action: "activate",
            approvalEventSequence: 20,
          },
        ],
      }),
      "commerce_transaction",
      "EGP",
    );
    expect(result.definitionReleaseId).toBe("release-2026-10");
  });

  test("keeps equal currency/exponent values from distinct releases in separate money groups", () => {
    const secondReleaseSnapshot = snapshot({
      releases: [
        ...snapshot().releases,
        {
          id: "release-2026-10",
          registryKey: "ISO4217_LIST_ONE",
          sourceArtifactSha256: "b".repeat(64),
          sourcePublicationDate: "2026-10-01",
        },
      ],
      definitions: [
        ...snapshot().definitions,
        {
          releaseId: "release-2026-10",
          currencyCode: "EGP",
          numericCode: "818",
          currencyName: "Egyptian Pound",
          minorDigits: 2,
          classification: "ordinary_currency",
        },
      ],
      purposePolicies: [
        ...snapshot().purposePolicies,
        {
          releaseId: "release-2026-10",
          currencyCode: "EGP",
          purpose: "commerce_transaction",
          eligibility: "eligible",
        },
      ],
      releaseEvents: [
        ...snapshot().releaseEvents,
        { sequence: 20, releaseId: "release-2026-10", eventType: "review_approved" },
      ],
      activationEvents: [
        ...snapshot().activationEvents,
        {
          sequence: 2,
          purpose: "commerce_transaction",
          releaseId: "release-2026-10",
          action: "activate",
          approvalEventSequence: 20,
        },
      ],
    });
    const first = resolveActiveCurrencyDefinition(snapshot(), "commerce_transaction", "EGP");
    const second = resolveActiveCurrencyDefinition(
      secondReleaseSnapshot,
      "commerce_transaction",
      "EGP",
    );
    const firstKey = getVerifiedMoneyGroupKey({
      state: "verified",
      currency: first.currency,
      minorDigits: first.minorDigits,
      definitionReleaseId: first.definitionReleaseId,
    }, "merchant-sales");
    const secondKey = getVerifiedMoneyGroupKey({
      state: "verified",
      currency: second.currency,
      minorDigits: second.minorDigits,
      definitionReleaseId: second.definitionReleaseId,
    }, "merchant-sales");

    expect(first.currency).toBe(second.currency);
    expect(first.minorDigits).toBe(second.minorDigits);
    expect(firstKey).not.toBe(secondKey);
  });

  test("does not reactivate a suspended release merely because it was later re-approved", () => {
    const base = snapshot({
      releaseEvents: [
        { sequence: 10, releaseId: "release-2026-09", eventType: "review_approved" },
        { sequence: 11, releaseId: "release-2026-09", eventType: "suspended" },
        { sequence: 12, releaseId: "release-2026-09", eventType: "review_approved" },
      ],
    });
    expect(() =>
      resolveActiveCurrencyDefinition(base, "commerce_transaction", "EGP"),
    ).toThrow("explicit reactivation is required");

    const explicitlyReactivated = snapshot({
      releaseEvents: [
        { sequence: 10, releaseId: "release-2026-09", eventType: "review_approved" },
        { sequence: 11, releaseId: "release-2026-09", eventType: "suspended" },
        { sequence: 12, releaseId: "release-2026-09", eventType: "review_approved" },
      ],
      activationEvents: [
        {
          sequence: 2,
          purpose: "commerce_transaction",
          releaseId: "release-2026-09",
          action: "activate",
          approvalEventSequence: 12,
        },
      ],
    });
    expect(
      resolveActiveCurrencyDefinition(explicitlyReactivated, "commerce_transaction", "EGP")
        .definitionReleaseId,
    ).toBe("release-2026-09");
  });

  test("preserves historical interpretation after suspension, retirement or supersession", () => {
    const historicalSnapshot = snapshot({
      releases: [
        ...snapshot().releases,
        {
          id: "release-2026-10",
          registryKey: "ISO4217_LIST_ONE",
          sourceArtifactSha256: "b".repeat(64),
          sourcePublicationDate: "2026-10-01",
        },
      ],
      definitions: [
        ...snapshot().definitions,
        {
          releaseId: "release-2026-10",
          currencyCode: "EGP",
          numericCode: "818",
          currencyName: "Egyptian Pound",
          minorDigits: 2,
          classification: "ordinary_currency",
        },
      ],
      purposePolicies: [
        ...snapshot().purposePolicies,
        {
          releaseId: "release-2026-10",
          currencyCode: "EGP",
          purpose: "commerce_transaction",
          eligibility: "eligible",
        },
      ],
      releaseEvents: [
        { sequence: 10, releaseId: "release-2026-09", eventType: "review_approved" },
        { sequence: 11, releaseId: "release-2026-09", eventType: "suspended" },
        { sequence: 12, releaseId: "release-2026-09", eventType: "retired" },
        { sequence: 20, releaseId: "release-2026-10", eventType: "review_approved" },
      ],
      activationEvents: [
        {
          sequence: 1,
          purpose: "commerce_transaction",
          releaseId: "release-2026-09",
          action: "activate",
          approvalEventSequence: 10,
        },
        {
          sequence: 2,
          purpose: "commerce_transaction",
          releaseId: "release-2026-09",
          action: "deactivate",
          approvalEventSequence: null,
        },
        {
          sequence: 3,
          purpose: "commerce_transaction",
          releaseId: "release-2026-10",
          action: "activate",
          approvalEventSequence: 20,
        },
      ],
    });

    const historical = resolveHistoricalCurrencyDefinition(
      historicalSnapshot,
      "release-2026-09",
      "commerce_transaction",
      "EGP",
    );
    expect(historical.definitionReleaseId).toBe("release-2026-09");
    expect(historical.minorDigits).toBe(2);
    expect(
      resolveActiveCurrencyDefinition(historicalSnapshot, "commerce_transaction", "EGP")
        .definitionReleaseId,
    ).toBe("release-2026-10");
  });

  test("requires persisted release approval and prior purpose activation", () => {
    expect(() =>
      resolveHistoricalCurrencyDefinition(
        snapshot({ activationEvents: [] }),
        "release-2026-09",
        "commerce_transaction",
        "EGP",
      ),
    ).toThrow("never activated");

    expect(() =>
      resolveHistoricalCurrencyDefinition(
        snapshot({
          releaseEvents: [{ sequence: 10, releaseId: "release-2026-09", eventType: "submitted" }],
          activationEvents: [],
        }),
        "release-2026-09",
        "commerce_transaction",
        "EGP",
      ),
    ).toThrow("no approval evidence");
  });

  test("requires a historical activation to reference the exact approval event for the same release", () => {
    expect(() =>
      resolveHistoricalCurrencyDefinition(
        snapshot({
          activationEvents: [{
            sequence: 1,
            purpose: "commerce_transaction",
            releaseId: "release-2026-09",
            action: "activate",
            approvalEventSequence: 11,
          }],
        }),
        "release-2026-09",
        "commerce_transaction",
        "EGP",
      ),
    ).toThrow("no matching approved activation evidence");

    expect(() =>
      resolveHistoricalCurrencyDefinition(
        snapshot({
          releaseEvents: [
            { sequence: 10, releaseId: "release-2026-09", eventType: "review_approved" },
            { sequence: 11, releaseId: "release-2026-09", eventType: "suspended" },
          ],
          activationEvents: [{
            sequence: 1,
            purpose: "commerce_transaction",
            releaseId: "release-2026-09",
            action: "activate",
            approvalEventSequence: 11,
          }],
        }),
        "release-2026-09",
        "commerce_transaction",
        "EGP",
      ),
    ).toThrow("no matching approved activation evidence");
  });

  test("rejects a latest deactivation event", () => {
    const deactivated = snapshot({
      activationEvents: [
        ...snapshot().activationEvents,
        {
          sequence: 2,
          purpose: "commerce_transaction",
          releaseId: "release-2026-09",
          action: "deactivate",
          approvalEventSequence: null,
        },
      ],
    });
    expect(() =>
      resolveActiveCurrencyDefinition(deactivated, "commerce_transaction", "EGP"),
    ).toThrow("no active currency-definition release");
  });

  test("rejects funds and N.A. definitions even if malformed input marks them eligible", () => {
    const fund = snapshot({
      definitions: [{
        releaseId: "release-2026-09",
        currencyCode: "CLF",
        numericCode: "990",
        currencyName: "Unidad de Fomento",
        minorDigits: 4,
        classification: "fund",
      }],
      purposePolicies: [{
        releaseId: "release-2026-09",
        currencyCode: "CLF",
        purpose: "commerce_transaction",
        eligibility: "eligible",
      }],
    });
    expect(() =>
      resolveActiveCurrencyDefinition(fund, "commerce_transaction", "CLF"),
    ).toThrow("only ordinary precision-bearing currencies can be purpose-eligible");

    const notApplicable = snapshot({
      definitions: [{
        releaseId: "release-2026-09",
        currencyCode: "XAU",
        numericCode: "959",
        currencyName: "Gold",
        minorDigits: null,
        classification: "precision_not_applicable",
      }],
      purposePolicies: [{
        releaseId: "release-2026-09",
        currencyCode: "XAU",
        purpose: "commerce_transaction",
        eligibility: "excluded",
      }],
    });
    expect(() =>
      resolveActiveCurrencyDefinition(notApplicable, "commerce_transaction", "XAU"),
    ).toThrow("not an ordinary precision-bearing currency");
  });

  test("rejects historical fund definitions even when a malformed snapshot marks them eligible", () => {
    const fund = snapshot({
      definitions: [{
        releaseId: "release-2026-09",
        currencyCode: "CLF",
        numericCode: "990",
        currencyName: "Unidad de Fomento",
        minorDigits: 4,
        classification: "fund",
      }],
      purposePolicies: [{
        releaseId: "release-2026-09",
        currencyCode: "CLF",
        purpose: "commerce_transaction",
        eligibility: "eligible",
      }],
    });

    expect(() =>
      resolveHistoricalCurrencyDefinition(
        fund,
        "release-2026-09",
        "commerce_transaction",
        "CLF",
      ),
    ).toThrow("not an ordinary precision-bearing currency");
  });

  test("keeps zero-digit currencies distinct from missing precision", () => {
    const zeroDigit = snapshot({
      definitions: [{
        releaseId: "release-2026-09",
        currencyCode: "JPY",
        numericCode: "392",
        currencyName: "Yen",
        minorDigits: 0,
        classification: "ordinary_currency",
      }],
      purposePolicies: [{
        releaseId: "release-2026-09",
        currencyCode: "JPY",
        purpose: "commerce_transaction",
        eligibility: "eligible",
      }],
    });
    expect(
      resolveActiveCurrencyDefinition(zeroDigit, "commerce_transaction", "JPY").minorDigits,
    ).toBe(0);
  });

  test("rejects malformed calendar dates and duplicate numeric mappings", () => {
    expect(() =>
      resolveActiveCurrencyDefinition(
        snapshot({
          releases: [{
            id: "release-2026-09",
            registryKey: "ISO4217_LIST_ONE",
            sourceArtifactSha256: SHA,
            sourcePublicationDate: "2026-02-31",
          }],
        }),
        "commerce_transaction",
        "EGP",
      ),
    ).toThrow("real calendar date");

    expect(() =>
      resolveActiveCurrencyDefinition(
        snapshot({
          definitions: [
            ...snapshot().definitions,
            {
              releaseId: "release-2026-09",
              currencyCode: "AAA",
              numericCode: "818",
              currencyName: "Other Currency",
              minorDigits: 2,
              classification: "ordinary_currency",
            },
          ],
        }),
        "commerce_transaction",
        "EGP",
      ),
    ).toThrow("numeric code maps to multiple currencies");
  });

  test("keeps release and activation event sequence domains independent", () => {
    const independentlySequenced = snapshot({
      releaseEvents: [
        { sequence: 900, releaseId: "release-2026-09", eventType: "review_approved" },
      ],
      activationEvents: [
        {
          sequence: 2,
          purpose: "commerce_transaction",
          releaseId: "release-2026-09",
          action: "activate",
          approvalEventSequence: 900,
        },
      ],
    });

    expect(
      resolveActiveCurrencyDefinition(
        independentlySequenced,
        "commerce_transaction",
        "EGP",
      ).definitionReleaseId,
    ).toBe("release-2026-09");
    expect(
      resolveHistoricalCurrencyDefinition(
        independentlySequenced,
        "release-2026-09",
        "commerce_transaction",
        "EGP",
      ).minorDigits,
    ).toBe(2);
  });

  test("does not invoke caller getters while reading the snapshot", () => {
    let getterCalled = false;
    const source = snapshot();
    const hostile = Object.defineProperty({}, "releases", {
      enumerable: true,
      get() {
        getterCalled = true;
        throw new Error("getter must not execute");
      },
    });
    Object.assign(hostile, {
      definitions: source.definitions,
      purposePolicies: source.purposePolicies,
      releaseEvents: source.releaseEvents,
      activationEvents: source.activationEvents,
    });

    expect(() =>
      resolveActiveCurrencyDefinition(hostile, "commerce_transaction", "EGP"),
    ).toThrow();
    expect(getterCalled).toBe(false);
  });
});
