-- Current owner policy: vertical and horizontal referral pools are independent.
-- This is an additive guard. It does not rewrite V3 historical enrollment or settlement rows.
-- New V3 settlement plans must bind the independent-pools sub-policy and contain no
-- cross-mechanism transfers. Missing beneficiaries are resolved within their own pool.

CREATE TRIGGER trg_referral_v3_settlement_requires_independent_pool_policy
BEFORE INSERT ON commission_referral_v3_settlements
WHEN COALESCE(json_extract(NEW.plan_json,'$.poolAllocationRuleVersion'),'')
       <> 'referral-mechanism-pools-v2-independent'
  OR COALESCE(json_type(NEW.plan_json,'$.transfers'),'') <> 'array'
  OR json_array_length(NEW.plan_json,'$.transfers') <> 0
BEGIN
  SELECT RAISE(ABORT, 'new referral settlement must preserve independent vertical and horizontal source pools');
END;

CREATE TRIGGER trg_referral_v3_tahawy_only_requires_independent_pool_policy
BEFORE INSERT ON commission_referral_v3_tahawy_only_settlements
WHEN COALESCE(json_extract(NEW.plan_json,'$.poolAllocationRuleVersion'),'')
       <> 'referral-mechanism-pools-v2-independent'
  OR COALESCE(json_type(NEW.plan_json,'$.transfers'),'') <> 'array'
  OR json_array_length(NEW.plan_json,'$.transfers') <> 0
BEGIN
  SELECT RAISE(ABORT, 'new TAHAWY-only referral settlement must preserve independent vertical and horizontal source pools');
END;
