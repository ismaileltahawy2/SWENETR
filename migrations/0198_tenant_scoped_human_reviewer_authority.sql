-- Tenant-scoped human reviewers are explicit grants, not global user roles.
-- Every grant is bound to one tenant, capability, resource, operation and policy.
CREATE TABLE agent_reviewer_grants (
  grant_id TEXT PRIMARY KEY,
  reviewer_user_id TEXT NOT NULL REFERENCES users(id),
  tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id))>0 AND tenant_id<>'*'),
  capability_id TEXT NOT NULL REFERENCES agent_capability_definitions(capability_id),
  resource_type TEXT NOT NULL CHECK(length(trim(resource_type))>0),
  resource_id TEXT NOT NULL CHECK(length(trim(resource_id))>0 AND resource_id<>'*'),
  operation TEXT NOT NULL CHECK(length(trim(operation))>0),
  policy_version TEXT NOT NULL CHECK(length(trim(policy_version))>0),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')),
  not_before_epoch_seconds INTEGER NOT NULL CHECK(not_before_epoch_seconds>=0),
  expires_at_epoch_seconds INTEGER NOT NULL CHECK(expires_at_epoch_seconds>not_before_epoch_seconds),
  issued_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  revoked_at_epoch_seconds INTEGER,
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  CHECK((status='active' AND revoked_at_epoch_seconds IS NULL)
     OR (status='revoked' AND revoked_at_epoch_seconds>=created_at_epoch_seconds))
);

CREATE INDEX idx_agent_reviewer_grants_scope
  ON agent_reviewer_grants(reviewer_user_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,status,expires_at_epoch_seconds);

CREATE TABLE agent_reviewer_grant_events (
  event_id TEXT PRIMARY KEY,
  grant_id TEXT NOT NULL REFERENCES agent_reviewer_grants(grant_id),
  event_type TEXT NOT NULL CHECK(event_type='revoked'),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  UNIQUE(grant_id,event_type)
);

ALTER TABLE agent_approval_records
  ADD COLUMN reviewer_grant_id TEXT REFERENCES agent_reviewer_grants(grant_id);

CREATE INDEX idx_agent_approval_reviewer_grant
  ON agent_approval_records(reviewer_grant_id);



-- Immutable evidence for each effect invalidated by a reviewer-grant revocation.
CREATE TABLE agent_effect_events (
  event_id TEXT PRIMARY KEY,
  effect_id TEXT NOT NULL REFERENCES agent_effect_intents(effect_id),
  event_type TEXT NOT NULL CHECK(event_type='reviewer_grant_revoked'),
  from_status TEXT NOT NULL CHECK(from_status='authorized'),
  to_status TEXT NOT NULL CHECK(to_status='rejected'),
  reviewer_grant_id TEXT NOT NULL REFERENCES agent_reviewer_grants(grant_id),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  UNIQUE(effect_id,event_type)
);

CREATE TRIGGER trg_agent_effect_event_no_update
BEFORE UPDATE ON agent_effect_events
BEGIN
  SELECT RAISE(ABORT,'effect events are immutable');
END;

CREATE TRIGGER trg_agent_effect_event_no_delete
BEFORE DELETE ON agent_effect_events
BEGIN
  SELECT RAISE(ABORT,'effect events are retained as audit evidence');
END;

-- Grant issuance can only describe an active human-review capability with an exact scope.
CREATE TRIGGER trg_agent_reviewer_grant_insert_guard
BEFORE INSERT ON agent_reviewer_grants
WHEN NOT EXISTS (
  SELECT 1 FROM agent_capability_definitions c
  WHERE c.capability_id=NEW.capability_id
    AND c.status='active'
    AND c.approval_class='human'
    AND c.resource_type=NEW.resource_type
    AND c.operation=NEW.operation
    AND c.policy_version=NEW.policy_version
    AND NEW.not_before_epoch_seconds>=NEW.created_at_epoch_seconds
    AND NEW.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
    AND NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds+7776000
)
BEGIN
  SELECT RAISE(ABORT,'reviewer grant must match an active human capability and exact scope');
END;

CREATE TRIGGER trg_agent_reviewer_grant_event_insert_guard
BEFORE INSERT ON agent_reviewer_grant_events
WHEN NEW.event_type<>'revoked'
  OR NOT EXISTS (
    SELECT 1 FROM agent_reviewer_grants g
    WHERE g.grant_id=NEW.grant_id
      AND g.status='active'
      AND NEW.created_at_epoch_seconds>=g.created_at_epoch_seconds
  )
BEGIN
  SELECT RAISE(ABORT,'reviewer grant revocation must reference an active grant');
END;

CREATE TRIGGER trg_agent_reviewer_grant_event_revoke
AFTER INSERT ON agent_reviewer_grant_events
WHEN NEW.event_type='revoked'
BEGIN
  UPDATE agent_reviewer_grants
  SET status='revoked',revoked_at_epoch_seconds=NEW.created_at_epoch_seconds
  WHERE grant_id=NEW.grant_id AND status='active';
END;

CREATE TRIGGER trg_agent_reviewer_grant_update_guard
BEFORE UPDATE ON agent_reviewer_grants
WHEN NOT (
  OLD.status='active' AND NEW.status='revoked'
  AND NEW.grant_id=OLD.grant_id
  AND NEW.reviewer_user_id=OLD.reviewer_user_id
  AND NEW.tenant_id=OLD.tenant_id
  AND NEW.capability_id=OLD.capability_id
  AND NEW.resource_type=OLD.resource_type
  AND NEW.resource_id=OLD.resource_id
  AND NEW.operation=OLD.operation
  AND NEW.policy_version=OLD.policy_version
  AND NEW.not_before_epoch_seconds=OLD.not_before_epoch_seconds
  AND NEW.expires_at_epoch_seconds=OLD.expires_at_epoch_seconds
  AND NEW.issued_by_user_id=OLD.issued_by_user_id
  AND NEW.created_at_epoch_seconds=OLD.created_at_epoch_seconds
  AND NEW.idempotency_key=OLD.idempotency_key
  AND EXISTS (
    SELECT 1 FROM agent_reviewer_grant_events e
    WHERE e.grant_id=OLD.grant_id AND e.event_type='revoked'
      AND e.created_at_epoch_seconds=NEW.revoked_at_epoch_seconds
  )
)
BEGIN
  SELECT RAISE(ABORT,'reviewer grants are immutable except event-backed revocation');
END;

CREATE TRIGGER trg_agent_reviewer_grant_no_delete
BEFORE DELETE ON agent_reviewer_grants
BEGIN
  SELECT RAISE(ABORT,'reviewer grants are retained as audit evidence');
END;

CREATE TRIGGER trg_agent_reviewer_grant_event_no_update
BEFORE UPDATE ON agent_reviewer_grant_events
BEGIN
  SELECT RAISE(ABORT,'reviewer grant events are immutable');
END;

CREATE TRIGGER trg_agent_reviewer_grant_event_no_delete
BEFORE DELETE ON agent_reviewer_grant_events
BEGIN
  SELECT RAISE(ABORT,'reviewer grant events are retained as audit evidence');
END;

-- Bootstrap-only row-shape guards. The full correlated owner and human
-- authority proofs are installed by migrations 0326-0329. Keeping the
-- original combined joins here makes SQLite exceed D1's expression-depth
-- limit before the bounded, exact-effect replacements can be applied.
-- These shape guards fail closed for malformed approval records and are
-- replaced by the complete authority proofs later in this same migration chain.
CREATE TRIGGER trg_agent_approval_requires_live_owner_authority
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class<>'owner'
  OR NEW.reviewer_grant_id IS NOT NULL
  OR NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds
  OR NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
  OR NEW.requester_principal_type<>'agent'
BEGIN
  SELECT RAISE(ABORT,'owner approval requires a valid live approval record shape');
END;

CREATE TRIGGER trg_agent_approval_requires_live_human_reviewer_authority
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class<>'human'
  OR NEW.reviewer_grant_id IS NULL
  OR NEW.authority_evidence_sha256 IS NOT NULL
  OR NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds
  OR NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
  OR NEW.requester_principal_type<>'agent'
BEGIN
  SELECT RAISE(ABORT,'human approval requires a valid live reviewer approval record shape');
END;

DROP TRIGGER trg_agent_approval_decision_transitions_effect;

CREATE TRIGGER trg_agent_approval_owner_decision_transitions_effect
AFTER INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
BEGIN
  UPDATE agent_effect_intents
  SET status=CASE WHEN NEW.decision='approved' THEN 'authorized' ELSE 'rejected' END,
      approval_id=CASE WHEN NEW.decision='approved' THEN NEW.approval_id ELSE NULL END
  WHERE effect_sha256=NEW.effect_sha256
    AND policy_version=NEW.policy_version
    AND approval_class='owner'
    AND status='approval_pending'
    AND approval_id IS NULL;
END;

CREATE TRIGGER trg_agent_approval_human_decision_transitions_effect
AFTER INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
BEGIN
  UPDATE agent_effect_intents
  SET status=CASE WHEN NEW.decision='approved' THEN 'authorized' ELSE 'rejected' END,
      approval_id=CASE WHEN NEW.decision='approved' THEN NEW.approval_id ELSE NULL END
  WHERE effect_sha256=NEW.effect_sha256
    AND policy_version=NEW.policy_version
    AND approval_class='human'
    AND status='approval_pending'
    AND approval_id IS NULL;
END;


-- A reviewer grant revoked after approval must not authorize a later effect start.
CREATE TRIGGER trg_agent_human_effect_requires_live_reviewer_grant
BEFORE UPDATE OF status ON agent_effect_intents
WHEN NEW.status='executing'
  AND NEW.approval_class='human'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_approval_records approval
    JOIN agent_reviewer_grants reviewer
      ON reviewer.grant_id=approval.reviewer_grant_id
    WHERE approval.approval_id=NEW.approval_id
      AND approval.authority_class='human'
      AND approval.decision='approved'
      AND approval.effect_sha256=NEW.effect_sha256
      AND approval.policy_version=NEW.policy_version
      AND approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND reviewer.status='active'
      AND reviewer.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND NOT EXISTS (
        SELECT 1 FROM agent_approval_events revoked
        WHERE revoked.approval_id=approval.approval_id
          AND revoked.event_type='revoked'
      )
  )
BEGIN
  SELECT RAISE(ABORT,'human approval requires a live reviewer grant at execution start');
END;


-- Revoking a reviewer grant invalidates any approved-but-not-started effects
-- that depended on that grant. In-flight effects are not silently rewritten.
CREATE TRIGGER trg_agent_reviewer_grant_revocation_rejects_pending_effects
AFTER INSERT ON agent_reviewer_grant_events
WHEN NEW.event_type='revoked'
BEGIN
  INSERT INTO agent_effect_events
    (event_id,effect_id,event_type,from_status,to_status,reviewer_grant_id,
     actor_user_id,reason_code,idempotency_key,created_at_epoch_seconds)
  SELECT NEW.event_id || ':' || effect.effect_id,effect.effect_id,'reviewer_grant_revoked',
    'authorized','rejected',NEW.grant_id,NEW.actor_user_id,NEW.reason_code,
    NEW.idempotency_key || ':' || effect.effect_id,NEW.created_at_epoch_seconds
  FROM agent_effect_intents effect
  JOIN agent_approval_records approval ON approval.approval_id=effect.approval_id
  WHERE effect.status='authorized'
    AND effect.approval_class='human'
    AND approval.reviewer_grant_id=NEW.grant_id
    AND approval.authority_class='human'
    AND approval.decision='approved';

  UPDATE agent_effect_intents
  SET status='rejected'
  WHERE status='authorized'
    AND approval_class='human'
    AND approval_id IN (
      SELECT approval_id FROM agent_approval_records
      WHERE reviewer_grant_id=NEW.grant_id
        AND authority_class='human'
        AND decision='approved'
    );
END;
