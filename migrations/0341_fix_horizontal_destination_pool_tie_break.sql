-- Forward-only correction to migration 0340's horizontal largest-remainder tie rank.
-- Project, Association, and vertical retain their existing deterministic priority.
-- Since vertical and horizontal are both 20%, horizontal must count vertical's
-- equal remainder as an earlier-priority competitor before receiving a residual unit.
-- This prevents a forged vault plan from receiving both sides of a tied residual.
DROP TRIGGER IF EXISTS trg_commission_pending_vault_destination_pool_weights_guard;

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
      -- Vertical has the same 20% remainder and precedes horizontal in tie order.
      + 1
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
