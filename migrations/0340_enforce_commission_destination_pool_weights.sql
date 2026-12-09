-- Enforce the immutable 50/10/20/20 destination split at the D1 boundary.
-- The application planner and ledger writer already calculate and conserve these
-- components. This bounded guard prevents a forged direct vault insert from
-- relabelling a fully conserved but policy-invalid component allocation.
CREATE TRIGGER trg_commission_pending_vault_destination_pool_weights_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending'
 AND EXISTS (
  WITH components(component,weight,priority) AS (
    VALUES ('project',50,0),('association',10,1),('vertical',20,2),('horizontal',20,3)
  ),
  base AS (
    SELECT component,weight,priority,
      (NEW.commission_total_minor*weight)/100 AS base_minor,
      (NEW.commission_total_minor*weight)%100 AS remainder
    FROM components
  ),
  ranked AS (
    SELECT b.component,b.base_minor,
      (SELECT COUNT(*) FROM base prior
       WHERE prior.remainder>b.remainder
          OR (prior.remainder=b.remainder AND prior.priority<b.priority)) AS remainder_rank,
      (SELECT NEW.commission_total_minor-SUM(base_minor) FROM base) AS leftover_units
    FROM base b
  )
  SELECT 1 FROM ranked r
  WHERE json_type(NEW.payload_json,
      '$.destinationPolicy.plan.' ||
      CASE r.component
        WHEN 'project' THEN 'projectShareMinor'
        WHEN 'association' THEN 'associationPoolMinor'
        WHEN 'vertical' THEN 'verticalPoolMinor'
        ELSE 'horizontalPoolMinor'
      END
    ) IS NOT 'integer'
    OR CAST(json_extract(NEW.payload_json,
      '$.destinationPolicy.plan.' ||
      CASE r.component
        WHEN 'project' THEN 'projectShareMinor'
        WHEN 'association' THEN 'associationPoolMinor'
        WHEN 'vertical' THEN 'verticalPoolMinor'
        ELSE 'horizontalPoolMinor'
      END
    ) AS INTEGER) IS NOT (
      r.base_minor + CASE WHEN r.remainder_rank<r.leftover_units THEN 1 ELSE 0 END
    )
 )
BEGIN
 SELECT RAISE(ABORT,'pending vault destination component pools do not match the approved 50/10/20/20 policy');
END;
