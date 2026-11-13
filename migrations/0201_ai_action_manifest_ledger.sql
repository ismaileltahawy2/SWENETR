-- Immutable action proposal ledger. Approval is bound to this exact manifest,
-- not merely to the broader task envelope. No dispatcher is introduced here.
CREATE TABLE IF NOT EXISTS ai_action_manifests (
  manifest_id TEXT PRIMARY KEY CHECK (length(trim(manifest_id)) BETWEEN 1 AND 160),
  task_id TEXT NOT NULL UNIQUE REFERENCES ai_task_runs(task_id),
  tenant_id TEXT NOT NULL,
  requester_id TEXT NOT NULL,
  capability_id TEXT NOT NULL,
  action_type TEXT NOT NULL CHECK (length(trim(action_type)) BETWEEN 3 AND 120),
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  expected_version TEXT NOT NULL CHECK (length(trim(expected_version)) BETWEEN 1 AND 128),
  policy_version TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (length(CAST(payload_json AS BLOB))<=24000),
  manifest_digest TEXT NOT NULL CHECK (length(manifest_digest)=71 AND substr(manifest_digest,1,7)='sha256:'),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_action_manifests_task
  ON ai_action_manifests(task_id);

CREATE TRIGGER IF NOT EXISTS trg_ai_action_manifest_task_guard
BEFORE INSERT ON ai_action_manifests
WHEN NOT EXISTS (
  SELECT 1 FROM ai_task_runs r
  WHERE r.task_id=NEW.task_id
    AND r.state='awaiting_approval'
    AND r.mode='execute'
    AND r.principal_kind='human'
    AND r.principal_id=NEW.requester_id
    AND r.tenant_id=NEW.tenant_id
    AND json_extract(r.envelope_json,'$.tenantId')=NEW.tenant_id
    AND json_extract(r.envelope_json,'$.policyVersion')=NEW.policy_version
    AND json_array_length(json_extract(r.envelope_json,'$.resourceScope'))=1
    AND json_extract(r.envelope_json,'$.resourceScope[0].type')=NEW.resource_type
    AND json_extract(r.envelope_json,'$.resourceScope[0].id')=NEW.resource_id
    AND json_extract(r.envelope_json,'$.resourceScope[0].expectedVersion') IS NEW.expected_version
    AND EXISTS (
      SELECT 1 FROM json_each(r.envelope_json,'$.capabilityIds') c
      WHERE c.value=NEW.capability_id
    )
    AND julianday(NEW.created_at)>=julianday(json_extract(r.envelope_json,'$.createdAt'))
    AND julianday(NEW.created_at)<=julianday(json_extract(r.envelope_json,'$.expiresAt'))
)
BEGIN
  SELECT RAISE(ABORT, 'action manifest must match its persisted awaiting-approval task');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_action_manifests_no_update
BEFORE UPDATE ON ai_action_manifests
BEGIN
  SELECT RAISE(ABORT, 'AI action manifests are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_action_manifests_no_delete
BEFORE DELETE ON ai_action_manifests
BEGIN
  SELECT RAISE(ABORT, 'AI action manifests are append-only');
END;

-- An approval is invalid unless its digest is the digest of the exact manifest.
CREATE TRIGGER IF NOT EXISTS trg_ai_approval_requires_action_manifest
BEFORE INSERT ON ai_human_approval_records
WHEN NOT EXISTS (
  SELECT 1 FROM ai_action_manifests m
  WHERE m.task_id=NEW.task_id
    AND m.tenant_id=NEW.tenant_id
    AND m.requester_id=NEW.requester_id
    AND m.resource_type=NEW.resource_type
    AND m.resource_id=NEW.resource_id
    AND m.policy_version=NEW.policy_version
    AND m.manifest_digest=NEW.action_digest
)
BEGIN
  SELECT RAISE(ABORT, 'human approval must bind to the persisted action manifest digest');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_approval_consumption_requires_manifest
BEFORE INSERT ON ai_human_approval_consumptions
WHEN NOT EXISTS (
  SELECT 1 FROM ai_action_manifests m
  WHERE m.task_id=NEW.task_id
    AND m.requester_id=NEW.requester_id
    AND m.resource_type=NEW.resource_type
    AND m.resource_id=NEW.resource_id
    AND m.policy_version=NEW.policy_version
    AND m.manifest_digest=NEW.action_digest
)
BEGIN
  SELECT RAISE(ABORT, 'approval consumption must bind to the persisted action manifest digest');
END;
