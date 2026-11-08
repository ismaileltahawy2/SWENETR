export type FxDisplaySourceId =
  | "cbe_official_page"
  | "frankfurter_cbe_provider"
  | "frankfurter_blended_egp"
  | "allratestoday_cbe_mirror"
  | "daleelak_free_tier"
  | "exchangerate_api_open"
  | "exchangerate_dev_free"
  | "fawaz_exchange_api_cc0"
  | "afrirate_free"
  | "fexant_free";

export type FxDisplaySourcePolicy = {
  id: FxDisplaySourceId;
  status: "blocked" | "approved";
  reason:
    | "commercial_reuse_not_confirmed"
    | "upstream_provider_terms_apply"
    | "blended_egp_provenance_rights_unconfirmed"
    | "non_commercial_data_license"
    | "commercial_license_not_included_in_free_tier"
    | "no_redistribution_or_automated_access"
    | "egp_upstream_provenance_and_cache_terms_unconfirmed"
    | "upstream_rate_data_license_and_provenance_unknown"
    | "production_commercial_use_requires_paid_plan"
    | "source_series_cache_and_lossless_rate_representation_unconfirmed"
    | "owner_accepted_limited_indicative_display_risk";
  evidence: string;
};

/**
 * Runtime allowlist for commercial display-source activation.
 * Keep every source blocked until a reviewed, explicit commercial-use grant
 * and attribution/storage conditions are recorded in the architecture docs.
 * An open-source client/SDK license does not clear the underlying rate data.
 */
export const FX_DISPLAY_SOURCE_POLICIES: Readonly<Record<FxDisplaySourceId, FxDisplaySourcePolicy>> =
  Object.freeze({
    cbe_official_page: Object.freeze({
      id: "cbe_official_page",
      status: "approved",
      reason: "owner_accepted_limited_indicative_display_risk",
      evidence: "docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md",
    }),
    frankfurter_cbe_provider: Object.freeze({
      id: "frankfurter_cbe_provider",
      status: "blocked",
      reason: "upstream_provider_terms_apply",
      evidence: "docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md",
    }),
    frankfurter_blended_egp: Object.freeze({
      id: "frankfurter_blended_egp",
      status: "blocked",
      reason: "blended_egp_provenance_rights_unconfirmed",
      evidence: "docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md",
    }),
    allratestoday_cbe_mirror: Object.freeze({
      id: "allratestoday_cbe_mirror",
      status: "blocked",
      reason: "non_commercial_data_license",
      evidence: "docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md",
    }),
    daleelak_free_tier: Object.freeze({
      id: "daleelak_free_tier",
      status: "blocked",
      reason: "commercial_license_not_included_in_free_tier",
      evidence: "docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md",
    }),
    exchangerate_api_open: Object.freeze({
      id: "exchangerate_api_open",
      status: "blocked",
      reason: "no_redistribution_or_automated_access",
      evidence: "docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md",
    }),
    exchangerate_dev_free: Object.freeze({
      id: "exchangerate_dev_free",
      status: "blocked",
      reason: "egp_upstream_provenance_and_cache_terms_unconfirmed",
      evidence: "docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md",
    }),
    fawaz_exchange_api_cc0: Object.freeze({
      id: "fawaz_exchange_api_cc0",
      status: "blocked",
      reason: "upstream_rate_data_license_and_provenance_unknown",
      evidence: "docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md",
    }),
    afrirate_free: Object.freeze({
      id: "afrirate_free",
      status: "blocked",
      reason: "production_commercial_use_requires_paid_plan",
      evidence: "docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md",
    }),
    fexant_free: Object.freeze({
      id: "fexant_free",
      status: "blocked",
      reason: "source_series_cache_and_lossless_rate_representation_unconfirmed",
      evidence: "docs/P0-A-CBE-PUBLIC-PAGE-ACCESS-AUDIT.md",
    }),
  });

export function resolveFxDisplaySourcePolicy(
  sourceId: string,
): FxDisplaySourcePolicy | null {
  if (!Object.prototype.hasOwnProperty.call(FX_DISPLAY_SOURCE_POLICIES, sourceId)) {
    return null;
  }
  return FX_DISPLAY_SOURCE_POLICIES[sourceId as FxDisplaySourceId];
}

export function assertFxDisplaySourceApproved(sourceId: string): void {
  const policy = resolveFxDisplaySourcePolicy(sourceId);
  if (!policy || policy.status !== "approved") {
    throw new RangeError("FX display source is not approved for commercial activation");
  }
}
