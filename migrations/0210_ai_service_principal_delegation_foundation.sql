-- Narrow workload identity and revocable delegation foundation.
-- This migration persists identity/delegation evidence only. It does not add a
-- dispatcher, credential verifier, execution lease, or executable capability.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ai_service_principals (
  principal_id TEXT PRIMARY KEY CHECK (length(trim(principal_id)) BETWEEN 1 AND 128),
  tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) BETWEEN 1 AND 128),
  agent_id TEXT NOT NULL CHECK (length(trim(agent_id)) BETWEEN 1 AND 128),
  agent_version TEXT NOT NULL CHECK (length(trim(agent_version)) BETWEEN 1 AND 64),
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, agent_id, agent_version)
);

CREATE TABLE IF NOT EXISTS ai_service_principal_status_events (
  event_id TEXT PRIMARY KEY CHECK (length(trim(event_id)) BETWEEN 1 AND 160),
  principal_id TEXT NOT NULL REFERENCES ai_service_principals(principal_id),
  sequence INTEGER NOT NULL CHECK (sequence >= 0),
  status TEXT NOT NULL CHECK (status IN ('active','suspended','revoked')),
  reason_code TEXT NOT NULL CHECK (length(trim(reason_code)) BETWEEN 1 AND 128),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('human','system')),
  actor_id TEXT NOT NULL CHECK (length(trim(actor_id)) BETWEEN 1 AND 128),
  occurred_at TEXT NOT NULL,
  UNIQUE (principal_id, sequence)
);

CREATE TABLE IF NOT EXISTS ai_service_principal_credentials (
  credential_id TEXT PRIMARY KEY CHECK (length(trim(credential_id)) BETWEEN 1 AND 160),
  principal_id TEXT NOT NULL REFERENCES ai_service_principals(principal_id),
  credential_digest TEXT NOT NULL UNIQUE
    CHECK (length(credential_digest)=71 AND substr(credential_digest,1,7)='sha256:'),
  not_before TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK (julianday(expires_at) > julianday(not_before))
);

CREATE TABLE IF NOT EXISTS ai_service_credential_revocations (
  revocation_id TEXT PRIMARY KEY CHECK (length(trim(revocation_id)) BETWEEN 1 AND 160),
  credential_id TEXT NOT NULL REFERENCES ai_service_principal_credentials(credential_id),
  reason_code TEXT NOT NULL CHECK (length(trim(reason_code)) BETWEEN 1 AND 128),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('human','system')),
  actor_id TEXT NOT NULL CHECK (length(trim(actor_id)) BETWEEN 1 AND 128),
  revoked_at TEXT NOT NULL,
  UNIQUE (credential_id)
);

CREATE TABLE IF NOT EXISTS ai_delegation_grants (
  grant_id TEXT PRIMARY KEY CHECK (length(trim(grant_id)) BETWEEN 1 AND 160),
  tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) BETWEEN 1 AND 128),
  parent_grant_id TEXT REFERENCES ai_delegation_grants(grant_id),
  parent_task_id TEXT NOT NULL REFERENCES ai_task_runs(task_id),
  child_task_id TEXT NOT NULL UNIQUE REFERENCES ai_task_runs(task_id),
  issuer_kind TEXT NOT NULL CHECK (issuer_kind IN ('human','agent')),
  issuer_id TEXT NOT NULL CHECK (length(trim(issuer_id)) BETWEEN 1 AND 128),
  subject_principal_id TEXT NOT NULL REFERENCES ai_service_principals(principal_id),
  capability_ids_json TEXT NOT NULL CHECK (json_valid(capability_ids_json) AND json_type(capability_ids_json)='array'),
  resource_scope_json TEXT NOT NULL CHECK (json_valid(resource_scope_json) AND json_type(resource_scope_json)='array'),
  mode TEXT NOT NULL CHECK (mode IN ('read','prepare','execute')),
  risk_tier TEXT NOT NULL CHECK (risk_tier IN ('R0','R1','R2','R3','R4','R5')),
  policy_version TEXT NOT NULL CHECK (length(trim(policy_version)) BETWEEN 1 AND 128),
  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  nonce TEXT NOT NULL UNIQUE CHECK (length(trim(nonce)) BETWEEN 16 AND 128),
  grant_digest TEXT NOT NULL CHECK (length(grant_digest)=71 AND substr(grant_digest,1,7)='sha256:'),
  CHECK (julianday(expires_at) > julianday(issued_at)),
  CHECK (json_array_length(capability_ids_json) > 0),
  CHECK (json_array_length(resource_scope_json) > 0),
  CHECK ((mode='execute' AND risk_tier IN ('R3','R4','R5')) OR mode IN ('read','prepare'))
);

CREATE TABLE IF NOT EXISTS ai_delegation_grant_revocations (
  revocation_id TEXT PRIMARY KEY CHECK (length(trim(revocation_id)) BETWEEN 1 AND 160),
  grant_id TEXT NOT NULL REFERENCES ai_delegation_grants(grant_id),
  reason_code TEXT NOT NULL CHECK (length(trim(reason_code)) BETWEEN 1 AND 128),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('human','system')),
  actor_id TEXT NOT NULL CHECK (length(trim(actor_id)) BETWEEN 1 AND 128),
  revoked_at TEXT NOT NULL,
  UNIQUE (grant_id)
);

CREATE INDEX IF NOT EXISTS idx_ai_service_credentials_principal
  ON ai_service_principal_credentials(principal_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_ai_delegation_grants_parent
  ON ai_delegation_grants(parent_grant_id);
CREATE INDEX IF NOT EXISTS idx_ai_delegation_grants_subject
  ON ai_delegation_grants(subject_principal_id, tenant_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_ai_delegation_grants_tasks
  ON ai_delegation_grants(parent_task_id, child_task_id);

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_matches_tenant_agent
BEFORE INSERT ON ai_service_principals
WHEN length(trim(NEW.tenant_id))=0 OR length(trim(NEW.agent_id))=0
BEGIN
  SELECT RAISE(ABORT, 'service principal requires explicit tenant and agent identity');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_no_update
BEFORE UPDATE ON ai_service_principals
BEGIN
  SELECT RAISE(ABORT, 'service principal identity is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_no_delete
BEFORE DELETE ON ai_service_principals
BEGIN
  SELECT RAISE(ABORT, 'service principal identity is retained');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_status_sequence
BEFORE INSERT ON ai_service_principal_status_events
WHEN NEW.sequence <> COALESCE((
  SELECT MAX(sequence)+1 FROM ai_service_principal_status_events
  WHERE principal_id=NEW.principal_id
),0)
BEGIN
  SELECT RAISE(ABORT, 'service principal status sequence must be contiguous');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_revoked_is_terminal
BEFORE INSERT ON ai_service_principal_status_events
WHEN EXISTS (
  SELECT 1 FROM ai_service_principal_status_events previous
  WHERE previous.principal_id=NEW.principal_id
    AND previous.sequence=(SELECT MAX(latest.sequence) FROM ai_service_principal_status_events latest WHERE latest.principal_id=NEW.principal_id)
    AND previous.status='revoked'
)
BEGIN
  SELECT RAISE(ABORT, 'revoked service principal identity cannot be reactivated');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_status_no_update
BEFORE UPDATE ON ai_service_principal_status_events
BEGIN
  SELECT RAISE(ABORT, 'service principal status events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_status_no_delete
BEFORE DELETE ON ai_service_principal_status_events
BEGIN
  SELECT RAISE(ABORT, 'service principal status events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_credential_requires_active_principal
BEFORE INSERT ON ai_service_principal_credentials
WHEN NOT EXISTS (
  SELECT 1 FROM ai_service_principals p
  JOIN ai_service_principal_status_events s ON s.principal_id=p.principal_id
  WHERE p.principal_id=NEW.principal_id
    AND s.sequence=(SELECT MAX(s2.sequence) FROM ai_service_principal_status_events s2 WHERE s2.principal_id=p.principal_id)
    AND s.status='active'
)
BEGIN
  SELECT RAISE(ABORT, 'credential requires an active service principal');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_credential_no_update
BEFORE UPDATE ON ai_service_principal_credentials
BEGIN
  SELECT RAISE(ABORT, 'service principal credentials are immutable; rotate by adding a new credential');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_credential_no_delete
BEFORE DELETE ON ai_service_principal_credentials
BEGIN
  SELECT RAISE(ABORT, 'service principal credentials are retained for audit');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_credential_revocation_no_update
BEFORE UPDATE ON ai_service_credential_revocations
BEGIN
  SELECT RAISE(ABORT, 'credential revocations are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_credential_revocation_no_delete
BEFORE DELETE ON ai_service_credential_revocations
BEGIN
  SELECT RAISE(ABORT, 'credential revocations are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_grant_task_identity
BEFORE INSERT ON ai_delegation_grants
WHEN NOT EXISTS (
  SELECT 1
  FROM ai_task_runs parent
  JOIN ai_task_runs child ON child.task_id=NEW.child_task_id
  JOIN ai_service_principals principal ON principal.principal_id=NEW.subject_principal_id
  JOIN ai_service_principal_status_events status ON status.principal_id=principal.principal_id
  WHERE parent.task_id=NEW.parent_task_id
    AND parent.tenant_id=NEW.tenant_id
    AND parent.state IN ('queued','policy_checked','dispatched','awaiting_approval','executing')
    AND json_extract(child.envelope_json,'$.parentTaskId')=parent.task_id
    AND child.tenant_id=NEW.tenant_id
    AND child.state='queued'
    AND child.principal_kind='agent'
    AND child.principal_id=principal.principal_id
    AND json(NEW.capability_ids_json)=json(json_extract(child.envelope_json,'$.capabilityIds'))
    AND json(NEW.resource_scope_json)=json(json_extract(child.envelope_json,'$.resourceScope'))
    AND json_extract(child.envelope_json,'$.policyVersion')=NEW.policy_version
    AND ((NEW.parent_grant_id IS NULL AND parent.principal_kind='human'
          AND json_extract(parent.envelope_json,'$.parentTaskId') IS NULL
          AND NEW.issuer_kind='human' AND NEW.issuer_id=parent.principal_id)
      OR (NEW.parent_grant_id IS NOT NULL AND NEW.issuer_kind='agent'
          AND EXISTS (SELECT 1 FROM ai_delegation_grants issuing_parent
            WHERE issuing_parent.grant_id=NEW.parent_grant_id
              AND issuing_parent.subject_principal_id=NEW.issuer_id)))
    AND child.mode=NEW.mode
    AND principal.tenant_id=NEW.tenant_id
    AND status.sequence=(SELECT MAX(s.sequence) FROM ai_service_principal_status_events s WHERE s.principal_id=principal.principal_id)
    AND status.status='active'
    AND julianday(NEW.issued_at)>=julianday(parent.created_at)
    AND julianday(NEW.expires_at)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
    AND (NEW.parent_grant_id IS NOT NULL OR (
      NOT EXISTS (SELECT 1 FROM json_each(NEW.capability_ids_json) requested
        WHERE NOT EXISTS (SELECT 1 FROM json_each(json_extract(parent.envelope_json,'$.capabilityIds')) allowed WHERE allowed.value=requested.value))
      AND NOT EXISTS (SELECT 1 FROM json_each(NEW.resource_scope_json) requested
        WHERE NOT EXISTS (SELECT 1 FROM json_each(json_extract(parent.envelope_json,'$.resourceScope')) allowed WHERE json(allowed.value)=json(requested.value)))
    ))
)
BEGIN
  SELECT RAISE(ABORT, 'delegation grant must bind the exact active parent, child and service principal');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_grant_parent_scope
BEFORE INSERT ON ai_delegation_grants
WHEN NEW.parent_grant_id IS NOT NULL
AND NOT EXISTS (
  SELECT 1 FROM ai_delegation_grants parent
  WHERE parent.grant_id=NEW.parent_grant_id
    AND parent.tenant_id=NEW.tenant_id
    AND julianday(parent.expires_at)>julianday(NEW.issued_at)
    AND NOT EXISTS (SELECT 1 FROM ai_delegation_grant_revocations revoked WHERE revoked.grant_id=parent.grant_id)
    AND NOT EXISTS (
      WITH RECURSIVE ancestors(grant_id,parent_grant_id,subject_principal_id,expires_at) AS (
        SELECT parent.grant_id,parent.parent_grant_id,parent.subject_principal_id,parent.expires_at
        UNION ALL
        SELECT ancestor.grant_id,ancestor.parent_grant_id,ancestor.subject_principal_id,ancestor.expires_at
        FROM ai_delegation_grants ancestor
        JOIN ancestors child ON ancestor.grant_id=child.parent_grant_id
      )
      SELECT 1 FROM ancestors a
      WHERE julianday(NEW.issued_at)>=julianday(a.expires_at)
         OR EXISTS (SELECT 1 FROM ai_delegation_grant_revocations revoked WHERE revoked.grant_id=a.grant_id)
         OR NOT EXISTS (SELECT 1 FROM ai_service_principal_status_events active WHERE active.principal_id=a.subject_principal_id AND active.sequence=(SELECT MAX(latest.sequence) FROM ai_service_principal_status_events latest WHERE latest.principal_id=a.subject_principal_id) AND active.status='active')
    )
    AND parent.child_task_id=NEW.parent_task_id
    AND parent.mode=NEW.mode
    AND julianday(NEW.issued_at)<julianday(parent.expires_at)
    AND julianday(NEW.expires_at)<=julianday(parent.expires_at)
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.capability_ids_json) requested
      WHERE NOT EXISTS (
        SELECT 1 FROM json_each(parent.capability_ids_json) allowed
        WHERE allowed.value=requested.value
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.resource_scope_json) requested
      WHERE NOT EXISTS (
        SELECT 1 FROM json_each(parent.resource_scope_json) allowed
        WHERE json(allowed.value)=json(requested.value)
      )
    )
    AND (
      CASE parent.risk_tier
        WHEN 'R0' THEN 0 WHEN 'R1' THEN 1 WHEN 'R2' THEN 2
        WHEN 'R3' THEN 3 WHEN 'R4' THEN 4 ELSE 5
      END
    ) >= (
      CASE NEW.risk_tier
        WHEN 'R0' THEN 0 WHEN 'R1' THEN 1 WHEN 'R2' THEN 2
        WHEN 'R3' THEN 3 WHEN 'R4' THEN 4 ELSE 5
      END
    )
)
BEGIN
  SELECT RAISE(ABORT, 'child delegation must be a strict subset of its active parent grant');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_grants_no_update
BEFORE UPDATE ON ai_delegation_grants
BEGIN
  SELECT RAISE(ABORT, 'delegation grants are immutable; revoke and issue a new grant');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_grants_no_delete
BEFORE DELETE ON ai_delegation_grants
BEGIN
  SELECT RAISE(ABORT, 'delegation grants are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_revocation_no_update
BEFORE UPDATE ON ai_delegation_grant_revocations
BEGIN
  SELECT RAISE(ABORT, 'delegation grant revocations are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_revocation_no_delete
BEFORE DELETE ON ai_delegation_grant_revocations
BEGIN
  SELECT RAISE(ABORT, 'delegation grant revocations are append-only');
END;

CREATE VIEW IF NOT EXISTS ai_active_service_principals AS
SELECT p.*
FROM ai_service_principals p
JOIN ai_service_principal_status_events s ON s.principal_id=p.principal_id
WHERE s.sequence=(
  SELECT MAX(latest.sequence) FROM ai_service_principal_status_events latest
  WHERE latest.principal_id=p.principal_id
) AND s.status='active';

CREATE VIEW IF NOT EXISTS ai_active_service_credentials AS
SELECT c.*
FROM ai_service_principal_credentials c
JOIN ai_active_service_principals p ON p.principal_id=c.principal_id
WHERE julianday('now')>=julianday(c.not_before)
  AND julianday('now')<julianday(c.expires_at)
  AND NOT EXISTS (
    SELECT 1 FROM ai_service_credential_revocations r
    WHERE r.credential_id=c.credential_id
  );

CREATE VIEW IF NOT EXISTS ai_active_delegation_grants AS
SELECT g.*
FROM ai_delegation_grants g
WHERE NOT EXISTS (
  WITH RECURSIVE ancestors(grant_id,parent_grant_id,subject_principal_id,expires_at) AS (
    SELECT g.grant_id,g.parent_grant_id,g.subject_principal_id,g.expires_at
    UNION ALL
    SELECT parent.grant_id,parent.parent_grant_id,parent.subject_principal_id,parent.expires_at
    FROM ai_delegation_grants parent
    JOIN ancestors child ON parent.grant_id=child.parent_grant_id
  )
  SELECT 1
  FROM ancestors a
  WHERE julianday('now')>=julianday(a.expires_at)
     OR EXISTS (
       SELECT 1 FROM ai_delegation_grant_revocations revoked
       WHERE revoked.grant_id=a.grant_id
     )
     OR NOT EXISTS (
       SELECT 1 FROM ai_active_service_principals active
       WHERE active.principal_id=a.subject_principal_id
     )
);
