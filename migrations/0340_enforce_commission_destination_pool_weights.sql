-- Enforce the immutable 50/10/20/20 destination split at the D1 boundary.
-- The application planner and ledger writer already calculate and conserve these
-- components. This bounded guard prevents a forged direct vault insert from
-- relabelling a fully conserved but policy-invalid component allocation.
--
-- Keep this trigger free of WITH clauses: SQLite does not allow a WITH clause
-- directly inside trigger programs. The four explicit checks below implement
-- the planner's deterministic largest-remainder ordering:
-- project, association, vertical, horizontal. The two 20% remainders are equal,
-- so vertical receives the earlier tie-break over horizontal.
CREATE TRIGGER trg_commission_pending_vault_destination_pool_weights_guard
BEFORE INSERT ON commission_pending_vault
WHEN NEW.destination_plan_status IS 'snapshot_approved_pending'
 AND (
  json_type(NEW.payload_json,'$.destinationPolicy.plan.projectShareMinor') IS NOT 'integer'
  OR CAST(json_extract(NEW.payload_json,'$.destinationPolicy.plan.projectShareMinor') AS INTEGER) IS NOT (
    (NEW.commission_total_minor*50)/100
    + CASE WHEN
      ((NEW.commission_total_minor*10)%100 > (NEW.commission_total_minor*50)%100)
      + 2*((NEW.commission_total_minor*20)%100 > (NEW.commission_total_minor*50)%100)
      < NEW.commission_total_minor
        - ((NEW.commission_total_minor*50)/100)
        - ((NEW.commission_total_minor*10)/100)
        - 2*((NEW.commission_total_minor*20)/100)
      THEN 1 ELSE 0 END
  )
  OR json_type(NEW.payload_json,'$.destinationPolicy.plan.associationPoolMinor') IS NOT 'integer'
  OR CAST(json_extract(NEW.payload_json,'$.destinationPolicy.plan.associationPoolMinor') AS INTEGER) IS NOT (
    (NEW.commission_total_minor*10)/100
    + CASE WHEN
      ((NEW.commission_total_minor*50)%100 >= (NEW.commission_total_minor*10)%100)
      + 2*((NEW.commission_total_minor*20)%100 > (NEW.commission_total_minor*10)%100)
      < NEW.commission_total_minor
        - ((NEW.commission_total_minor*50)/100)
        - ((NEW.commission_total_minor*10)/100)
        - 2*((NEW.commission_total_minor*20)/100)
      THEN 1 ELSE 0 END
  )
  OR json_type(NEW.payload_json,'$.destinationPolicy.plan.verticalPoolMinor') IS NOT 'integer'
  OR CAST(json_extract(NEW.payload_json,'$.destinationPolicy.plan.verticalPoolMinor') AS INTEGER) IS NOT (
    (NEW.commission_total_minor*20)/100
    + CASE WHEN
      ((NEW.commission_total_minor*50)%100 >= (NEW.commission_total_minor*20)%100)
      + ((NEW.commission_total_minor*10)%100 >= (NEW.commission_total_minor*20)%100)
      < NEW.commission_total_minor
        - ((NEW.commission_total_minor*50)/100)
        - ((NEW.commission_total_minor*10)/100)
        - 2*((NEW.commission_total_minor*20)/100)
      THEN 1 ELSE 0 END
  )
  OR json_type(NEW.payload_json,'$.destinationPolicy.plan.horizontalPoolMinor') IS NOT 'integer'
  OR CAST(json_extract(NEW.payload_json,'$.destinationPolicy.plan.horizontalPoolMinor') AS INTEGER) IS NOT (
    (NEW.commission_total_minor*20)/100
    + CASE WHEN
      ((NEW.commission_total_minor*50)%100 >= (NEW.commission_total_minor*20)%100)
      + ((NEW.commission_total_minor*10)%100 >= (NEW.commission_total_minor*20)%100)
      -- Vertical wins a tie over horizontal; rv>=rh already counts that priority.
      < NEW.commission_total_minor
        - ((NEW.commission_total_minor*50)/100)
        - ((NEW.commission_total_minor*10)/100)
        - 2*((NEW.commission_total_minor*20)/100)
      THEN 1 ELSE 0 END
  )
 )
BEGIN
 SELECT RAISE(ABORT,'pending vault destination component pools do not match the approved 50/10/20/20 policy');
END;
