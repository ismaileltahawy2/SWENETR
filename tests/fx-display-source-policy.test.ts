import { describe, expect, test } from "bun:test";
import {
  FX_DISPLAY_SOURCE_POLICIES,
  assertFxDisplaySourceApproved,
  resolveFxDisplaySourcePolicy,
} from "../src/lib/commerce/fx-display-source-policy";

describe("commercial FX display source policy", () => {
  test("allows only the owner-approved limited CBE display source", () => {
    expect(FX_DISPLAY_SOURCE_POLICIES.cbe_official_page.status).toBe("approved");
    expect(FX_DISPLAY_SOURCE_POLICIES.cbe_official_page.reason)
      .toBe("owner_accepted_limited_indicative_display_risk");
    expect(() => assertFxDisplaySourceApproved("cbe_official_page")).not.toThrow();
    for (const [sourceId, policy] of Object.entries(FX_DISPLAY_SOURCE_POLICIES)) {
      expect(policy.evidence).toBe("docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md");
      if (sourceId === "cbe_official_page") continue;
      expect(policy.status).toBe("blocked");
      expect(() => assertFxDisplaySourceApproved(policy.id)).toThrow(RangeError);
    }
  });

  test("explains each source-specific rights blocker", () => {
    expect(resolveFxDisplaySourcePolicy("cbe_official_page")?.reason)
      .toBe("owner_accepted_limited_indicative_display_risk");
    expect(resolveFxDisplaySourcePolicy("frankfurter_cbe_provider")?.reason)
      .toBe("upstream_provider_terms_apply");
    expect(resolveFxDisplaySourcePolicy("frankfurter_blended_egp")?.reason)
      .toBe("blended_egp_provenance_rights_unconfirmed");
    expect(resolveFxDisplaySourcePolicy("allratestoday_cbe_mirror")?.reason)
      .toBe("non_commercial_data_license");
    expect(resolveFxDisplaySourcePolicy("daleelak_free_tier")?.reason)
      .toBe("commercial_license_not_included_in_free_tier");
    expect(resolveFxDisplaySourcePolicy("exchangerate_api_open")?.reason)
      .toBe("no_redistribution_or_automated_access");
    expect(resolveFxDisplaySourcePolicy("exchangerate_dev_free")?.reason)
      .toBe("egp_upstream_provenance_and_cache_terms_unconfirmed");
    expect(resolveFxDisplaySourcePolicy("fawaz_exchange_api_cc0")?.reason)
      .toBe("upstream_rate_data_license_and_provenance_unknown");
    expect(resolveFxDisplaySourcePolicy("afrirate_free")?.reason)
      .toBe("production_commercial_use_requires_paid_plan");
    expect(resolveFxDisplaySourcePolicy("fexant_free")?.reason)
      .toBe("source_series_cache_and_lossless_rate_representation_unconfirmed");
  });

  test("fails closed for unknown provider identifiers", () => {
    expect(resolveFxDisplaySourcePolicy("unreviewed-provider")).toBeNull();
    expect(() => assertFxDisplaySourceApproved("unreviewed-provider")).toThrow(RangeError);
  });

  test("does not allow callers to mutate the source policy", () => {
    expect(Object.isFrozen(FX_DISPLAY_SOURCE_POLICIES)).toBe(true);
    for (const policy of Object.values(FX_DISPLAY_SOURCE_POLICIES)) {
      expect(Object.isFrozen(policy)).toBe(true);
    }
  });
});
