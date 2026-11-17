-- SWENETR AI control-plane identity, capability, decision, approval and audit foundation.
-- Credentials are references only: never persist private keys, bearer tokens or secret values here.
-- This migration creates no workers, queue bindings, external effects or financial permissions.

CREATE TABLE agent_registry (
  agent_id TEXT PRIMARY KEY,
  agent_key TEXT NOT NULL CHECK(length(trim(agent_key))>0),
  display_name TEXT NOT NULL CHECK(length(trim(display_name))>0),
  domain_key TEXT NOT NULL CHECK(length(trim(domain_key))>0),
  purpose TEXT NOT NULL CHECK(length(trim(purpose))>0),
  agent_version TEXT NOT NULL CHECK(length(trim(agent_version))>0),
  lifecycle_state TEXT NOT NULL DEFAULT 'draft'
    CHECK(lifecycle_state IN ('draft','active','suspended','retired')),
  input_schema_version TEXT NOT NULL CHECK(length(trim(input_schema_version))>0),
  output_schema_version TEXT NOT NULL CHECK(length(trim(output_schema_version))>0),
  risk_ceiling INTEGER NOT NULL CHECK(risk_ceiling BETWEEN 0 AND 5),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  updated_at TEXT NOT NULL DEFAULT(datetime('now')),
  activated_at TEXT,
  retired_at TEXT,
  UNIQUE(agent_key,agent_version),
  CHECK(
    (lifecycle_state='active' AND activated_at IS NOT NULL AND retired_at IS NULL)
    OR (lifecycle_state='retired' AND retired_at IS NOT NULL)
    OR (lifecycle_state IN ('draft','suspended') AND retired_at IS NULL)
  )
);

CREATE TABLE agent_workload_identities (
  workload_id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agent_registry(agent_id),
  issuer TEXT NOT NULL CHECK(length(trim(issuer))>0),
  audience TEXT NOT NULL CHECK(length(trim(audience))>0),
  credential_reference TEXT NOT NULL CHECK(length(trim(credential_reference))>0),
  credential_version INTEGER NOT NULL CHECK(credential_version>=1),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','suspended','revoked')),
  not_before_epoch_seconds INTEGER NOT NULL CHECK(not_before_epoch_seconds>=0),
  expires_at_epoch_seconds INTEGER NOT NULL CHECK(expires_at_epoch_seconds>not_before_epoch_seconds),
  revoked_at_epoch_seconds INTEGER,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(agent_id,credential_version),
  CHECK(
    (status='revoked' AND revoked_at_epoch_seconds IS NOT NULL)
    OR (status IN ('active','suspended') AND revoked_at_epoch_seconds IS NULL)
  )
);

CREATE TABLE agent_capability_definitions (
  capability_id TEXT PRIMARY KEY,
  capability_key TEXT NOT NULL CHECK(length(trim(capability_key))>0),
  resource_type TEXT NOT NULL CHECK(length(trim(resource_type))>0),
  operation TEXT NOT NULL CHECK(length(trim(operation))>0),
  data_classification TEXT NOT NULL
    CHECK(data_classification IN ('public','internal','confidential','restricted')),
  risk_tier INTEGER NOT NULL CHECK(risk_tier BETWEEN 0 AND 5),
  approval_class TEXT NOT NULL CHECK(approval_class IN ('none','human','owner')),
  policy_version TEXT NOT NULL CHECK(length(trim(policy_version))>0),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','active','deprecated')),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  updated_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(capability_key,policy_version)
);

CREATE TABLE agent_capability_grants (
  grant_id TEXT PRIMARY KEY,
  workload_id TEXT NOT NULL REFERENCES agent_workload_identities(workload_id),
  capability_id TEXT NOT NULL REFERENCES agent_capability_definitions(capability_id),
  tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id))>0),
  resource_type TEXT NOT NULL CHECK(length(trim(resource_type))>0),
  resource_id TEXT NOT NULL CHECK(length(trim(resource_id))>0),
  operation TEXT NOT NULL CHECK(length(trim(operation))>0),
  policy_version TEXT NOT NULL CHECK(length(trim(policy_version))>0),
  not_before_epoch_seconds INTEGER NOT NULL CHECK(not_before_epoch_seconds>=0),
  expires_at_epoch_seconds INTEGER NOT NULL CHECK(expires_at_epoch_seconds>not_before_epoch_seconds),
  parent_grant_id TEXT REFERENCES agent_capability_grants(grant_id),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')),
  revoked_at_epoch_seconds INTEGER,
  issued_by_principal_id TEXT NOT NULL CHECK(length(trim(issued_by_principal_id))>0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  CHECK(
    (status='active' AND revoked_at_epoch_seconds IS NULL)
    OR (status='revoked' AND revoked_at_epoch_seconds IS NOT NULL)
  ),
  CHECK(parent_grant_id IS NULL OR parent_grant_id<>grant_id)
);


CREATE UNIQUE INDEX idx_agent_active_grant_exact_scope
  ON agent_capability_grants(
    workload_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version
  ) WHERE status='active';

CREATE INDEX idx_agent_capability_grants_workload_status
  ON agent_capability_grants(workload_id,status,expires_at_epoch_seconds);
CREATE INDEX idx_agent_capability_grants_tenant_resource
  ON agent_capability_grants(tenant_id,resource_type,resource_id,status);
CREATE INDEX idx_agent_workload_identity_agent_status
  ON agent_workload_identities(agent_id,status,expires_at_epoch_seconds);

CREATE TRIGGER trg_agent_workload_requires_active_agent
BEFORE INSERT ON agent_workload_identities
WHEN NOT EXISTS (
  SELECT 1 FROM agent_registry a
  WHERE a.agent_id=NEW.agent_id AND a.lifecycle_state='active'
)
BEGIN
  SELECT RAISE(ABORT,'agent workload identity requires an active registered agent');
END;

CREATE TRIGGER trg_agent_workload_identity_update_guard
BEFORE UPDATE ON agent_workload_identities
WHEN
  NEW.workload_id IS NOT OLD.workload_id
  OR NEW.agent_id IS NOT OLD.agent_id
  OR NEW.issuer IS NOT OLD.issuer
  OR NEW.audience IS NOT OLD.audience
  OR NEW.credential_reference IS NOT OLD.credential_reference
  OR NEW.credential_version IS NOT OLD.credential_version
  OR NEW.not_before_epoch_seconds IS NOT OLD.not_before_epoch_seconds
  OR NEW.expires_at_epoch_seconds IS NOT OLD.expires_at_epoch_seconds
  OR NEW.created_at IS NOT OLD.created_at
  OR NOT (
    (OLD.status='active' AND NEW.status IN ('suspended','revoked'))
    OR (OLD.status='suspended' AND NEW.status IN ('active','revoked'))
  )
  OR (NEW.status='revoked' AND NEW.revoked_at_epoch_seconds IS NULL)
  OR (NEW.status<>'revoked' AND NEW.revoked_at_epoch_seconds IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT,'workload identity facts are immutable; only valid status transitions are allowed');
END;

CREATE TRIGGER trg_agent_workload_identity_no_delete
BEFORE DELETE ON agent_workload_identities
BEGIN
  SELECT RAISE(ABORT,'workload identities are retained as security evidence');
END;

CREATE TRIGGER trg_agent_capability_grant_insert_guard
BEFORE INSERT ON agent_capability_grants
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_workload_identities w
  JOIN agent_registry a ON a.agent_id=w.agent_id
  JOIN agent_capability_definitions c ON c.capability_id=NEW.capability_id
  WHERE w.workload_id=NEW.workload_id
    AND w.status='active'
    AND w.not_before_epoch_seconds<=NEW.not_before_epoch_seconds
    AND w.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
    AND a.lifecycle_state='active'
    AND a.risk_ceiling>=c.risk_tier
    AND c.status='active'
    AND c.resource_type=NEW.resource_type
    AND c.operation=NEW.operation
    AND c.policy_version=NEW.policy_version
    AND NEW.expires_at_epoch_seconds>NEW.not_before_epoch_seconds
    AND (
      NEW.parent_grant_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM agent_capability_grants p
        WHERE p.grant_id=NEW.parent_grant_id
          AND p.status='active'
          AND p.revoked_at_epoch_seconds IS NULL
          AND p.tenant_id=NEW.tenant_id
          AND p.capability_id=NEW.capability_id
          AND p.resource_type=NEW.resource_type
          AND p.resource_id=NEW.resource_id
          AND p.operation=NEW.operation
          AND p.policy_version=NEW.policy_version
          AND p.not_before_epoch_seconds<=NEW.not_before_epoch_seconds
          AND p.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
          AND p.workload_id<>NEW.workload_id
      )
    )
)
BEGIN
  SELECT RAISE(ABORT,'capability grant must match an active workload, active policy and exact non-escalating parent scope');
END;

CREATE TRIGGER trg_agent_capability_grant_update_guard
BEFORE UPDATE ON agent_capability_grants
WHEN
  NEW.grant_id IS NOT OLD.grant_id
  OR NEW.workload_id IS NOT OLD.workload_id
  OR NEW.capability_id IS NOT OLD.capability_id
  OR NEW.tenant_id IS NOT OLD.tenant_id
  OR NEW.resource_type IS NOT OLD.resource_type
  OR NEW.resource_id IS NOT OLD.resource_id
  OR NEW.operation IS NOT OLD.operation
  OR NEW.policy_version IS NOT OLD.policy_version
  OR NEW.not_before_epoch_seconds IS NOT OLD.not_before_epoch_seconds
  OR NEW.expires_at_epoch_seconds IS NOT OLD.expires_at_epoch_seconds
  OR NEW.parent_grant_id IS NOT OLD.parent_grant_id
  OR NEW.issued_by_principal_id IS NOT OLD.issued_by_principal_id
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.created_at IS NOT OLD.created_at
  OR OLD.status<>'active'
  OR NEW.status<>'revoked'
  OR NEW.revoked_at_epoch_seconds IS NULL
BEGIN
  SELECT RAISE(ABORT,'capability grant facts are immutable; active grants may only be revoked once');
END;

CREATE TRIGGER trg_agent_capability_grant_no_delete
BEFORE DELETE ON agent_capability_grants
BEGIN
  SELECT RAISE(ABORT,'capability grants are retained as security evidence');
END;

CREATE TABLE agent_policy_decisions (
  decision_id TEXT PRIMARY KEY,
  principal_type TEXT NOT NULL CHECK(principal_type IN ('agent','service','user')),
  principal_id TEXT NOT NULL CHECK(length(trim(principal_id))>0),
  workload_id TEXT REFERENCES agent_workload_identities(workload_id),
  grant_id TEXT REFERENCES agent_capability_grants(grant_id),
  tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id))>0),
  capability_id TEXT NOT NULL REFERENCES agent_capability_definitions(capability_id),
  resource_type TEXT NOT NULL CHECK(length(trim(resource_type))>0),
  resource_id TEXT NOT NULL CHECK(length(trim(resource_id))>0),
  operation TEXT NOT NULL CHECK(length(trim(operation))>0),
  policy_version TEXT NOT NULL CHECK(length(trim(policy_version))>0),
  decision TEXT NOT NULL CHECK(decision IN ('allow','deny','needs_approval')),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  request_sha256 TEXT NOT NULL CHECK(
    length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  expires_at_epoch_seconds INTEGER CHECK(
    expires_at_epoch_seconds IS NULL OR expires_at_epoch_seconds>created_at_epoch_seconds
  ),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0)
);

CREATE TABLE agent_approval_records (
  approval_id TEXT PRIMARY KEY,
  requester_principal_type TEXT NOT NULL CHECK(requester_principal_type IN ('agent','service','user')),
  requester_principal_id TEXT NOT NULL CHECK(length(trim(requester_principal_id))>0),
  approver_user_id TEXT NOT NULL REFERENCES users(id),
  authority_class TEXT NOT NULL CHECK(authority_class IN ('human','owner')),
  authority_evidence_sha256 TEXT CHECK(
    authority_evidence_sha256 IS NULL OR
    (length(authority_evidence_sha256)=64 AND authority_evidence_sha256 NOT GLOB '*[^0-9a-f]*')
  ),
  effect_sha256 TEXT NOT NULL CHECK(
    length(effect_sha256)=64 AND effect_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  policy_version TEXT NOT NULL CHECK(length(trim(policy_version))>0),
  decision TEXT NOT NULL CHECK(decision IN ('approved','rejected')),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  expires_at_epoch_seconds INTEGER NOT NULL CHECK(expires_at_epoch_seconds>created_at_epoch_seconds),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  CHECK(
    (authority_class='owner' AND authority_evidence_sha256 IS NOT NULL)
    OR authority_class='human'
  ),
  CHECK(
    requester_principal_type<>'user'
    OR requester_principal_id<>approver_user_id
  )
);

CREATE TABLE agent_approval_events (
  event_id TEXT PRIMARY KEY,
  approval_id TEXT NOT NULL REFERENCES agent_approval_records(approval_id),
  event_type TEXT NOT NULL CHECK(event_type IN ('revoked')),
  actor_principal_id TEXT NOT NULL CHECK(length(trim(actor_principal_id))>0),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  UNIQUE(approval_id,event_type)
);

CREATE TRIGGER trg_agent_approval_event_revoke_guard
BEFORE INSERT ON agent_approval_events
WHEN NOT EXISTS (
  SELECT 1 FROM agent_approval_records a
  WHERE a.approval_id=NEW.approval_id
    AND a.decision='approved'
    AND NEW.event_type='revoked'
    AND NEW.created_at_epoch_seconds>=a.created_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'approval revocation must reference an existing approved record');
END;

CREATE TABLE agent_audit_events (
  event_id TEXT PRIMARY KEY,
  actor_principal_type TEXT NOT NULL CHECK(actor_principal_type IN ('agent','service','user','system')),
  actor_principal_id TEXT NOT NULL CHECK(length(trim(actor_principal_id))>0),
  event_type TEXT NOT NULL CHECK(length(trim(event_type))>0),
  entity_type TEXT NOT NULL CHECK(length(trim(entity_type))>0),
  entity_id TEXT NOT NULL CHECK(length(trim(entity_id))>0),
  details_json TEXT NOT NULL CHECK(json_valid(details_json)),
  payload_sha256 TEXT NOT NULL CHECK(
    length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0)
);

CREATE TRIGGER trg_agent_policy_decisions_no_update
BEFORE UPDATE ON agent_policy_decisions
BEGIN
  SELECT RAISE(ABORT,'agent policy decisions are append-only');
END;

CREATE TRIGGER trg_agent_policy_decisions_no_delete
BEFORE DELETE ON agent_policy_decisions
BEGIN
  SELECT RAISE(ABORT,'agent policy decisions are append-only');
END;

CREATE TRIGGER trg_agent_approval_records_no_update
BEFORE UPDATE ON agent_approval_records
BEGIN
  SELECT RAISE(ABORT,'agent approval records are immutable');
END;

CREATE TRIGGER trg_agent_approval_records_no_delete
BEFORE DELETE ON agent_approval_records
BEGIN
  SELECT RAISE(ABORT,'agent approval records are immutable');
END;

CREATE TRIGGER trg_agent_approval_events_no_update
BEFORE UPDATE ON agent_approval_events
BEGIN
  SELECT RAISE(ABORT,'agent approval events are append-only');
END;

CREATE TRIGGER trg_agent_approval_events_no_delete
BEFORE DELETE ON agent_approval_events
BEGIN
  SELECT RAISE(ABORT,'agent approval events are append-only');
END;

CREATE TRIGGER trg_agent_audit_events_no_update
BEFORE UPDATE ON agent_audit_events
BEGIN
  SELECT RAISE(ABORT,'agent audit events are append-only');
END;

CREATE TRIGGER trg_agent_audit_events_no_delete
BEFORE DELETE ON agent_audit_events
BEGIN
  SELECT RAISE(ABORT,'agent audit events are append-only');
END;

CREATE TRIGGER trg_agent_registry_update_guard
BEFORE UPDATE ON agent_registry
WHEN
  NEW.agent_id IS NOT OLD.agent_id
  OR NEW.agent_key IS NOT OLD.agent_key
  OR NEW.display_name IS NOT OLD.display_name
  OR NEW.domain_key IS NOT OLD.domain_key
  OR NEW.purpose IS NOT OLD.purpose
  OR NEW.agent_version IS NOT OLD.agent_version
  OR NEW.input_schema_version IS NOT OLD.input_schema_version
  OR NEW.output_schema_version IS NOT OLD.output_schema_version
  OR NEW.risk_ceiling IS NOT OLD.risk_ceiling
  OR NEW.created_at IS NOT OLD.created_at
  OR NOT (
    (OLD.lifecycle_state='draft' AND NEW.lifecycle_state IN ('active','retired'))
    OR (OLD.lifecycle_state='active' AND NEW.lifecycle_state IN ('suspended','retired'))
    OR (OLD.lifecycle_state='suspended' AND NEW.lifecycle_state IN ('active','retired'))
  )
  OR (NEW.lifecycle_state='active' AND NEW.activated_at IS NULL)
  OR (NEW.lifecycle_state='retired' AND NEW.retired_at IS NULL)
BEGIN
  SELECT RAISE(ABORT,'agent definition is versioned and immutable; only valid lifecycle transitions are allowed');
END;

CREATE TRIGGER trg_agent_registry_no_delete
BEFORE DELETE ON agent_registry
BEGIN
  SELECT RAISE(ABORT,'agent definitions are retained as audit evidence');
END;

CREATE TRIGGER trg_agent_capability_definition_update_guard
BEFORE UPDATE ON agent_capability_definitions
WHEN
  NEW.capability_id IS NOT OLD.capability_id
  OR NEW.capability_key IS NOT OLD.capability_key
  OR NEW.resource_type IS NOT OLD.resource_type
  OR NEW.operation IS NOT OLD.operation
  OR NEW.data_classification IS NOT OLD.data_classification
  OR NEW.risk_tier IS NOT OLD.risk_tier
  OR NEW.approval_class IS NOT OLD.approval_class
  OR NEW.policy_version IS NOT OLD.policy_version
  OR NEW.created_at IS NOT OLD.created_at
  OR NOT (
    (OLD.status='draft' AND NEW.status IN ('active','deprecated'))
    OR (OLD.status='active' AND NEW.status='deprecated')
  )
BEGIN
  SELECT RAISE(ABORT,'capability definitions are versioned and immutable; only activation/deprecation is allowed');
END;

CREATE TRIGGER trg_agent_capability_definition_no_delete
BEFORE DELETE ON agent_capability_definitions
BEGIN
  SELECT RAISE(ABORT,'capability definitions are retained as policy evidence');
END;

CREATE TRIGGER trg_agent_registry_suspend_revokes_authority
AFTER UPDATE OF lifecycle_state ON agent_registry
WHEN NEW.lifecycle_state IN ('suspended','retired')
BEGIN
  UPDATE agent_workload_identities
  SET status=CASE WHEN NEW.lifecycle_state='retired' THEN 'revoked' ELSE 'suspended' END,
      revoked_at_epoch_seconds=CASE
        WHEN NEW.lifecycle_state='retired' THEN CAST(strftime('%s','now') AS INTEGER)
        ELSE NULL
      END
  WHERE agent_id=NEW.agent_id
    AND (
      (NEW.lifecycle_state='suspended' AND status='active')
      OR (NEW.lifecycle_state='retired' AND status IN ('active','suspended'))
    );

  UPDATE agent_capability_grants
  SET status='revoked',
      revoked_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE status='active'
    AND workload_id IN (
      SELECT workload_id FROM agent_workload_identities WHERE agent_id=NEW.agent_id
    );
END;

CREATE TRIGGER trg_agent_workload_status_revokes_grants
AFTER UPDATE OF status ON agent_workload_identities
WHEN NEW.status IN ('suspended','revoked')
BEGIN
  UPDATE agent_capability_grants
  SET status='revoked',
      revoked_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE workload_id=NEW.workload_id AND status='active';
END;

CREATE TRIGGER trg_agent_capability_deprecation_revokes_grants
AFTER UPDATE OF status ON agent_capability_definitions
WHEN NEW.status='deprecated'
BEGIN
  UPDATE agent_capability_grants
  SET status='revoked',
      revoked_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE capability_id=NEW.capability_id AND status='active';
END;

CREATE TRIGGER trg_agent_capability_grant_revoke_descendants
AFTER UPDATE OF status ON agent_capability_grants
WHEN OLD.status='active' AND NEW.status='revoked'
BEGIN
  UPDATE agent_capability_grants
  SET status='revoked',
      revoked_at_epoch_seconds=CAST(strftime('%s','now') AS INTEGER)
  WHERE grant_id IN (
    WITH RECURSIVE descendants(grant_id) AS (
      SELECT grant_id
      FROM agent_capability_grants
      WHERE parent_grant_id=NEW.grant_id AND status='active'
      UNION ALL
      SELECT child.grant_id
      FROM agent_capability_grants child
      JOIN descendants parent ON child.parent_grant_id=parent.grant_id
      WHERE child.status='active'
    )
    SELECT grant_id FROM descendants
  );
END;
