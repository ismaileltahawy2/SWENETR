import { describe, expect, test } from "bun:test";
import type { D1Database } from "@cloudflare/workers-types";
import { resolveOrderReferral } from "../src/lib/commerce/order-referral";

function fakeDb(owner: { id: string; referral_code: string } | null, observed: { code?: string }) {
  return {
    prepare(sql: string) {
      expect(sql).toBe("SELECT id,referral_code FROM users WHERE referral_code=?");
      return {
        bind(code: string) {
          observed.code = code;
          return {
            async first() {
              return owner;
            },
          };
        },
      };
    },
  } as unknown as D1Database;
}

describe("order referral resolution used by checkout", () => {
  test("normalizes the submitted code and returns the database-resolved owner", async () => {
    const observed: { code?: string } = {};
    const db = fakeDb({ id: "owner-42", referral_code: "SWN-42" }, observed);

    await expect(resolveOrderReferral(db, "  swn-42  ")).resolves.toEqual({
      ok: true,
      referralCode: "SWN-42",
      referralUserId: "owner-42",
    });
    expect(observed.code).toBe("SWN-42");
  });

  test("rejects a non-empty code when no database owner exists", async () => {
    const observed: { code?: string } = {};
    const result = await resolveOrderReferral(fakeDb(null, observed), "SWN-NOT-FOUND");

    expect(result.ok).toBe(false);
    expect(observed.code).toBe("SWN-NOT-FOUND");
  });

  test("omitted or whitespace-only code creates no attribution lookup or owner", async () => {
    const db = {
      prepare() {
        throw new Error("empty referral must not query the owner table");
      },
    } as unknown as D1Database;

    await expect(resolveOrderReferral(db, undefined)).resolves.toEqual({
      ok: true,
      referralCode: null,
      referralUserId: null,
    });
    await expect(resolveOrderReferral(db, "   ")).resolves.toEqual({
      ok: true,
      referralCode: null,
      referralUserId: null,
    });
  });
});
