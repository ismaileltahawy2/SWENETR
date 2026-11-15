-- Trusted verifier registry and exact-scope grants.
-- Registration is metadata only: no verifier credential is provisioned and no provider is queried.
CREATE TABLE agent_verifier_registry (
  verifier_id TEXT NOT NULL,
  verifier_version TEXT NOT NULL CHECK(length(trim(verifier_version))>0),
  source_system TEXT NOT NULL CHECK(length(trim(source_system))>0),
  implementation_sha256 TEXT NOT NULL CHECK(length(implementation_sha256)=64
    AND implementation_sha256 NOT GLOB '*[^0-9a-f]*'),
  independence_domain TEXT NOT NULL CHECK(length(trim(independence_domain))>0),
  verification_mode TEXT NOT NULL CHECK(verification_mode='authoritative_read_only'),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','active','suspended','retired')),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  updated_at_epoch_seconds INTEGER NOT NULL CHECK(updated_at_epoch_seconds>=created_at_epoch_seconds),
  PRIMARY KEY(verifier_id,verifier_version),
  UNIQUE(verifier_id,verifier_version,source_system)
);

CREATE TABLE agent_verifier_capability_grants (
  verifier_grant_id TEXT PRIMARY KEY,
  verifier_id TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  source_system TEXT NOT NULL,
  tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id))>0 AND tenant_id<>'*'),
  resource_type TEXT NOT NULL CHECK(length(trim(resource_type))>0),
  resource_id TEXT NOT NULL CHECK(length(trim(resource_id))>0 AND resource_id<>'*'),
  operation TEXT NOT NULL CHECK(length(trim(operation))>0),
  effect_type TEXT NOT NULL CHECK(length(trim(effect_type))>0),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')),
  not_before_epoch_seconds INTEGER NOT NULL CHECK(not_before_epoch_seconds>=0),
  expires_at_epoch_seconds INTEGER NOT NULL CHECK(expires_at_epoch_seconds>not_before_epoch_seconds),
  issued_by_user_id TEXT NOT NULL CHECK(length(trim(issued_by_user_id))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  FOREIGN KEY(verifier_id,verifier_version,source_system)
    REFERENCES agent_verifier_registry(verifier_id,verifier_version,source_system)
);

CREATE INDEX idx_agent_verifier_grants_scope
  ON agent_verifier_capability_grants(tenant_id,resource_type,resource_id,operation,effect_type,status);

ALTER TABLE agent_effect_verification_evidence
  ADD COLUMN verifier_grant_id TEXT REFERENCES agent_verifier_capability_grants(verifier_grant_id);

CREATE TRIGGER trg_agent_verifier_insert_guard
BEFORE INSERT ON agent_verifier_registry
WHEN NEW.status<>'draft'
  OR NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.updated_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
BEGIN
  SELECT RAISE(ABORT,'new verifier versions must start as draft and cannot be future-dated');
END;

-- Verifier implementation identity is immutable; lifecycle can only be narrowed or suspended.
CREATE TRIGGER trg_agent_verifier_identity_immutable
BEFORE UPDATE ON agent_verifier_registry
WHEN NEW.verifier_id IS NOT OLD.verifier_id
  OR NEW.verifier_version IS NOT OLD.verifier_version
  OR NEW.source_system IS NOT OLD.source_system
  OR NEW.implementation_sha256 IS NOT OLD.implementation_sha256
  OR NEW.independence_domain IS NOT OLD.independence_domain
  OR NEW.verification_mode IS NOT OLD.verification_mode
  OR NEW.created_at_epoch_seconds IS NOT OLD.created_at_epoch_seconds
  OR NEW.updated_at_epoch_seconds<OLD.updated_at_epoch_seconds
  OR NEW.updated_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NOT (
    NEW.status=OLD.status
    OR (OLD.status='draft' AND NEW.status IN ('active','suspended','retired'))
    OR (OLD.status='active' AND NEW.status IN ('suspended','retired'))
    OR (OLD.status='suspended' AND NEW.status IN ('active','retired'))
  )
BEGIN
  SELECT RAISE(ABORT,'verifier identity is immutable and lifecycle transitions are constrained');
END;

CREATE TRIGGER trg_agent_verifier_no_delete
BEFORE DELETE ON agent_verifier_registry
BEGIN
  SELECT RAISE(ABORT,'verifier registry entries are retained as audit evidence');
END;

CREATE TRIGGER trg_agent_verifier_grant_insert_guard
BEFORE INSERT ON agent_verifier_capability_grants
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.not_before_epoch_seconds>NEW.created_at_epoch_seconds
  OR NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds
  OR NEW.expires_at_epoch_seconds-NEW.not_before_epoch_seconds>7776000
  OR NOT EXISTS (
    SELECT 1 FROM agent_verifier_registry verifier
    WHERE verifier.verifier_id=NEW.verifier_id
      AND verifier.verifier_version=NEW.verifier_version
      AND verifier.source_system=NEW.source_system
      AND verifier.status='active'
      AND verifier.verification_mode='authoritative_read_only'
  )
BEGIN
  SELECT RAISE(ABORT,'verifier grant requires an active read-only verifier and bounded exact scope');
END;

CREATE TRIGGER trg_agent_verifier_grant_update_guard
BEFORE UPDATE ON agent_verifier_capability_grants
WHEN NEW.verifier_grant_id IS NOT OLD.verifier_grant_id
  OR NEW.verifier_id IS NOT OLD.verifier_id
  OR NEW.verifier_version IS NOT OLD.verifier_version
  OR NEW.source_system IS NOT OLD.source_system
  OR NEW.tenant_id IS NOT OLD.tenant_id
  OR NEW.resource_type IS NOT OLD.resource_type
  OR NEW.resource_id IS NOT OLD.resource_id
  OR NEW.operation IS NOT OLD.operation
  OR NEW.effect_type IS NOT OLD.effect_type
  OR NEW.not_before_epoch_seconds IS NOT OLD.not_before_epoch_seconds
  OR NEW.expires_at_epoch_seconds IS NOT OLD.expires_at_epoch_seconds
  OR NEW.issued_by_user_id IS NOT OLD.issued_by_user_id
  OR NEW.created_at_epoch_seconds IS NOT OLD.created_at_epoch_seconds
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR OLD.status<>'active' OR NEW.status<>'revoked'
BEGIN
  SELECT RAISE(ABORT,'verifier grant may only be revoked; its identity and scope are immutable');
END;

CREATE TRIGGER trg_agent_verifier_grant_no_delete
BEFORE DELETE ON agent_verifier_capability_grants
BEGIN
  SELECT RAISE(ABORT,'verifier grants are retained as audit evidence');
END;

-- Evidence insertion is accepted only for an active, version-pinned verifier
-- with an exact tenant/resource/operation/effect grant. This still does not
-- authenticate a verifier process; that must be done by a trusted server resolver.
DROP TRIGGER trg_agent_effect_verification_insert_guard;
CREATE TRIGGER trg_agent_effect_verification_insert_guard
BEFORE INSERT ON agent_effect_verification_evidence
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.observed_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NOT EXISTS (
    SELECT 1
    FROM agent_effect_execution_attempts attempt
    JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
    JOIN agent_tasks task ON task.task_id=effect.task_id
    JOIN agent_workload_identities workload ON workload.workload_id=attempt.workload_id
    JOIN agent_verifier_registry verifier
      ON verifier.verifier_id=NEW.verifier_id
      AND verifier.verifier_version=NEW.verifier_version
      AND verifier.source_system=NEW.source_system
    JOIN agent_verifier_capability_grants grant_record
      ON grant_record.verifier_grant_id=NEW.verifier_grant_id
      AND grant_record.verifier_id=verifier.verifier_id
      AND grant_record.verifier_version=verifier.verifier_version
      AND grant_record.source_system=verifier.source_system
    WHERE attempt.attempt_id=NEW.attempt_id
      AND effect.effect_id=NEW.effect_id
      AND attempt.effect_sha256=NEW.effect_sha256
      AND attempt.payload_sha256=NEW.payload_sha256
      AND effect.effect_sha256=NEW.effect_sha256
      AND effect.payload_sha256=NEW.payload_sha256
      AND attempt.status IN ('started','outcome_unknown')
      AND effect.status IN ('executing','outcome_unknown')
      AND NEW.observed_at_epoch_seconds>=attempt.started_at_epoch_seconds
      AND verifier.status='active'
      AND verifier.verification_mode='authoritative_read_only'
      AND grant_record.status='active'
      AND grant_record.tenant_id=task.tenant_id
      AND grant_record.resource_type=effect.resource_type
      AND grant_record.resource_id=effect.resource_id
      AND grant_record.operation=effect.operation
      AND grant_record.effect_type=effect.effect_type
      AND grant_record.not_before_epoch_seconds<=NEW.observed_at_epoch_seconds
      AND grant_record.expires_at_epoch_seconds>=NEW.created_at_epoch_seconds
      AND NEW.verifier_id<>attempt.workload_id
      AND NEW.verifier_id<>workload.agent_id
  )
BEGIN
  SELECT RAISE(ABORT,'verification evidence requires an active independent verifier with exact live scope');
END;
