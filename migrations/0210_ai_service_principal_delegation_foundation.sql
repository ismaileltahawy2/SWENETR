-- V2 workload identity and persisted delegation foundation.
-- This migration persists identity/delegation evidence only. It does not add a
-- credential verifier, dispatcher, execution lease or executable capability.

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
  occurred_at TEXT NOT NULL CHECK (julianday(occurred_at) IS NOT NULL),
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
  CHECK (julianday(not_before) IS NOT NULL),
  CHECK (julianday(expires_at) IS NOT NULL),
  CHECK (julianday(created_at) IS NOT NULL),
  CHECK (julianday(expires_at) > julianday(not_before))
);

CREATE TABLE IF NOT EXISTS ai_service_credential_revocations (
  revocation_id TEXT PRIMARY KEY CHECK (length(trim(revocation_id)) BETWEEN 1 AND 160),
  credential_id TEXT NOT NULL REFERENCES ai_service_principal_credentials(credential_id),
  reason_code TEXT NOT NULL CHECK (length(trim(reason_code)) BETWEEN 1 AND 128),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('human','system')),
  actor_id TEXT NOT NULL CHECK (length(trim(actor_id)) BETWEEN 1 AND 128),
  revoked_at TEXT NOT NULL CHECK (julianday(revoked_at) IS NOT NULL),
  UNIQUE (credential_id)
);

-- Persisted grant columns intentionally mirror AgentDelegationGrantV2. The
-- extra principal IDs bind agent names to separately authenticated workloads.
CREATE TABLE IF NOT EXISTS ai_delegation_grants (
  grant_id TEXT PRIMARY KEY CHECK (length(trim(grant_id))=36),
  schema_version INTEGER NOT NULL CHECK (schema_version=2),
  mission_id TEXT NOT NULL CHECK (length(trim(mission_id))=36),
  parent_task_id TEXT NOT NULL REFERENCES ai_task_runs(task_id),
  child_task_id TEXT NOT NULL UNIQUE REFERENCES ai_task_runs(task_id),
  delegated_by_agent_id TEXT NOT NULL CHECK (length(trim(delegated_by_agent_id)) BETWEEN 1 AND 128),
  delegate_agent_id TEXT NOT NULL CHECK (length(trim(delegate_agent_id)) BETWEEN 1 AND 128),
  delegated_by_principal_id TEXT NOT NULL REFERENCES ai_service_principals(principal_id),
  delegate_principal_id TEXT NOT NULL REFERENCES ai_service_principals(principal_id),
  requester_kind TEXT NOT NULL CHECK (requester_kind IN ('human','system','agent')),
  requester_id TEXT NOT NULL CHECK (length(trim(requester_id)) BETWEEN 1 AND 128),
  tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) BETWEEN 1 AND 128),
  resources_json TEXT NOT NULL CHECK (json_valid(resources_json) AND json_type(resources_json)='array'),
  capability_ids_json TEXT NOT NULL CHECK (json_valid(capability_ids_json) AND json_type(capability_ids_json)='array'),
  mode_ceiling TEXT NOT NULL CHECK (mode_ceiling IN ('read','prepare')),
  risk_ceiling TEXT NOT NULL CHECK (risk_ceiling IN ('low','material')),
  policy_version TEXT NOT NULL CHECK (length(trim(policy_version)) BETWEEN 1 AND 128),
  parent_task_version INTEGER NOT NULL CHECK (parent_task_version>=0),
  correlation_id TEXT NOT NULL CHECK (length(trim(correlation_id))=36),
  nonce TEXT NOT NULL UNIQUE CHECK (length(trim(nonce)) BETWEEN 16 AND 160),
  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revocation_ref TEXT NOT NULL UNIQUE CHECK (length(trim(revocation_ref)) BETWEEN 1 AND 128),
  grant_digest TEXT NOT NULL CHECK (length(grant_digest)=71 AND substr(grant_digest,1,7)='sha256:'),
  CHECK (julianday(issued_at) IS NOT NULL),
  CHECK (julianday(expires_at) IS NOT NULL),
  CHECK (delegated_by_agent_id<>delegate_agent_id),
  CHECK (julianday(expires_at)>julianday(issued_at)),
  CHECK (parent_task_version<=9007199254740991),
  CHECK (json_array_length(resources_json) BETWEEN 1 AND 50),
  CHECK (json_array_length(capability_ids_json) BETWEEN 1 AND 30)
);

CREATE TABLE IF NOT EXISTS ai_delegation_grant_revocations (
  revocation_id TEXT PRIMARY KEY CHECK (length(trim(revocation_id)) BETWEEN 1 AND 160),
  grant_id TEXT NOT NULL UNIQUE REFERENCES ai_delegation_grants(grant_id),
  revocation_ref TEXT NOT NULL UNIQUE,
  reason_code TEXT NOT NULL CHECK (length(trim(reason_code)) BETWEEN 1 AND 128),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('human','system','agent')),
  actor_id TEXT NOT NULL CHECK (length(trim(actor_id)) BETWEEN 1 AND 128),
  revoked_at TEXT NOT NULL CHECK (julianday(revoked_at) IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_ai_service_credentials_principal
  ON ai_service_principal_credentials(principal_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_ai_delegation_grants_parent_task
  ON ai_delegation_grants(parent_task_id);
CREATE INDEX IF NOT EXISTS idx_ai_delegation_grants_delegate
  ON ai_delegation_grants(delegate_principal_id, tenant_id, expires_at);

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_no_update
BEFORE UPDATE ON ai_service_principals
BEGIN SELECT RAISE(ABORT, 'service principal identity is immutable'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_no_delete
BEFORE DELETE ON ai_service_principals
BEGIN SELECT RAISE(ABORT, 'service principal identity is retained'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_status_sequence
BEFORE INSERT ON ai_service_principal_status_events
WHEN NEW.sequence<>COALESCE((
  SELECT MAX(sequence)+1 FROM ai_service_principal_status_events WHERE principal_id=NEW.principal_id
),0)
BEGIN SELECT RAISE(ABORT, 'service principal status sequence must be contiguous'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_status_time_monotonic
BEFORE INSERT ON ai_service_principal_status_events
WHEN EXISTS (
  SELECT 1 FROM ai_service_principal_status_events previous
  WHERE previous.principal_id=NEW.principal_id
    AND previous.sequence=(SELECT MAX(latest.sequence) FROM ai_service_principal_status_events latest WHERE latest.principal_id=NEW.principal_id)
    AND julianday(NEW.occurred_at)<julianday(previous.occurred_at)
)
BEGIN SELECT RAISE(ABORT, 'service principal status timestamp must be monotonic'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_revoked_is_terminal
BEFORE INSERT ON ai_service_principal_status_events
WHEN EXISTS (
  SELECT 1 FROM ai_service_principal_status_events previous
  WHERE previous.principal_id=NEW.principal_id
    AND previous.sequence=(SELECT MAX(latest.sequence) FROM ai_service_principal_status_events latest WHERE latest.principal_id=NEW.principal_id)
    AND previous.status='revoked'
)
BEGIN SELECT RAISE(ABORT, 'revoked service principal identity cannot be reactivated'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_status_no_update
BEFORE UPDATE ON ai_service_principal_status_events
BEGIN SELECT RAISE(ABORT, 'service principal status events are append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_principal_status_no_delete
BEFORE DELETE ON ai_service_principal_status_events
BEGIN SELECT RAISE(ABORT, 'service principal status events are append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_credential_requires_active_principal
BEFORE INSERT ON ai_service_principal_credentials
WHEN NOT EXISTS (
  SELECT 1 FROM ai_service_principal_status_events s
  WHERE s.principal_id=NEW.principal_id
    AND s.sequence=(SELECT MAX(latest.sequence) FROM ai_service_principal_status_events latest WHERE latest.principal_id=NEW.principal_id)
    AND s.status='active'
)
BEGIN SELECT RAISE(ABORT, 'credential requires an active service principal'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_credential_no_update
BEFORE UPDATE ON ai_service_principal_credentials
BEGIN SELECT RAISE(ABORT, 'service principal credentials are immutable; rotate by adding a new credential'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_credential_no_delete
BEFORE DELETE ON ai_service_principal_credentials
BEGIN SELECT RAISE(ABORT, 'service principal credentials are retained for audit'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_credential_revocation_binding
BEFORE INSERT ON ai_service_credential_revocations
WHEN NOT EXISTS (
  SELECT 1 FROM ai_service_principal_credentials credential
  WHERE credential.credential_id=NEW.credential_id
    AND julianday(NEW.revoked_at)>=julianday(credential.created_at)
)
BEGIN SELECT RAISE(ABORT, 'credential revocation must not predate credential creation'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_credential_revocation_no_update
BEFORE UPDATE ON ai_service_credential_revocations
BEGIN SELECT RAISE(ABORT, 'credential revocations are append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_service_credential_revocation_no_delete
BEFORE DELETE ON ai_service_credential_revocations
BEGIN SELECT RAISE(ABORT, 'credential revocations are append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_grant_v2_task_binding
BEFORE INSERT ON ai_delegation_grants
WHEN NOT EXISTS (
  SELECT 1
  FROM ai_task_runs parent
  JOIN ai_task_runs child ON child.task_id=NEW.child_task_id
  JOIN ai_service_principals issuer ON issuer.principal_id=NEW.delegated_by_principal_id
  JOIN ai_service_principals delegate ON delegate.principal_id=NEW.delegate_principal_id
  JOIN ai_service_principal_status_events issuer_status ON issuer_status.principal_id=issuer.principal_id
  JOIN ai_service_principal_status_events delegate_status ON delegate_status.principal_id=delegate.principal_id
  WHERE parent.task_id=NEW.parent_task_id
    AND parent.tenant_id=NEW.tenant_id
    AND parent.version=NEW.parent_task_version
    AND parent.state IN ('queued','policy_checked','dispatched','awaiting_approval','executing')
    AND child.state='queued'
    AND child.tenant_id=NEW.tenant_id
    AND child.principal_kind='agent'
    AND child.principal_id=NEW.delegate_agent_id
    AND parent.principal_kind='agent'
    AND parent.principal_id=NEW.delegated_by_agent_id
    AND json_extract(child.envelope_json,'$.parentTaskId')=parent.task_id
    AND NOT EXISTS (
      WITH RECURSIVE task_ancestors(task_id,parent_task_id,path,cycle) AS (
        SELECT parent.task_id,json_extract(parent.envelope_json,'$.parentTaskId'),
          '|' || parent.task_id || '|',0
        UNION ALL
        SELECT ancestor.task_id,json_extract(ancestor.envelope_json,'$.parentTaskId'),
          current.path || ancestor.task_id || '|',
          instr(current.path,'|' || ancestor.task_id || '|')>0
        FROM ai_task_runs ancestor
        JOIN task_ancestors current ON ancestor.task_id=current.parent_task_id
        WHERE current.cycle=0
      )
      SELECT 1 FROM task_ancestors
      WHERE cycle=1 OR task_id=child.task_id
    )
    AND json_extract(parent.envelope_json,'$.policyVersion')=NEW.policy_version
    AND json_extract(child.envelope_json,'$.policyVersion')=NEW.policy_version
    AND json_extract(parent.envelope_json,'$.correlationId')=NEW.correlation_id
    AND json_extract(child.envelope_json,'$.correlationId')=NEW.correlation_id
    AND issuer.agent_id=NEW.delegated_by_agent_id AND issuer.tenant_id=NEW.tenant_id
    AND delegate.agent_id=NEW.delegate_agent_id AND delegate.tenant_id=NEW.tenant_id
    AND issuer_status.sequence=(SELECT MAX(s.sequence) FROM ai_service_principal_status_events s WHERE s.principal_id=issuer.principal_id)
    AND issuer_status.status='active'
    AND delegate_status.sequence=(SELECT MAX(s.sequence) FROM ai_service_principal_status_events s WHERE s.principal_id=delegate.principal_id)
    AND delegate_status.status='active'
    AND json_array_length(NEW.capability_ids_json)=(SELECT COUNT(DISTINCT value) FROM json_each(NEW.capability_ids_json))
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.capability_ids_json) capability
      WHERE capability.type<>'text' OR length(trim(capability.value))=0
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.resources_json) resource
      WHERE json_type(resource.value) IS NOT 'object'
         OR json_type(resource.value,'$.type') IS NOT 'text'
         OR length(trim(json_extract(resource.value,'$.type')))=0
         OR json_type(resource.value,'$.id') IS NOT 'text'
         OR length(trim(json_extract(resource.value,'$.id')))=0
         OR json_type(resource.value,'$.tenantId') IS NOT 'text'
         OR length(trim(json_extract(resource.value,'$.tenantId')))=0
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.resources_json) resource
      GROUP BY json_extract(resource.value,'$.type'),json_extract(resource.value,'$.id'),json_extract(resource.value,'$.tenantId')
      HAVING COUNT(*)>1
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.resources_json) resource
      WHERE json_extract(resource.value,'$.tenantId')<>NEW.tenant_id
    )
    AND NEW.mode_ceiling<>'execute'
    AND parent.mode<>'execute' AND child.mode<>'execute'
    AND ((NEW.mode_ceiling='read' AND parent.mode='read')
      OR (NEW.mode_ceiling IN ('read','prepare') AND parent.mode='prepare'))
    AND ((child.mode='read') OR (child.mode='prepare' AND NEW.mode_ceiling='prepare'))
    AND julianday(NEW.issued_at)>=julianday(parent.created_at)
    AND julianday(NEW.expires_at)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
    AND julianday(child.created_at)>=julianday(NEW.issued_at)
    AND julianday(child.expires_at)<=julianday(NEW.expires_at)
    AND julianday(child.expires_at)>julianday(child.created_at)
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.capability_ids_json) requested
      WHERE NOT EXISTS (
        SELECT 1 FROM json_each(json_extract(parent.envelope_json,'$.capabilityIds')) allowed
        WHERE allowed.value=requested.value
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.resources_json) requested
      WHERE NOT EXISTS (
        SELECT 1 FROM json_each(json_extract(parent.envelope_json,'$.resourceScope')) allowed
        WHERE json(allowed.value)=json(requested.value)
      )
    )
)
BEGIN SELECT RAISE(ABORT, 'V2 delegation grant must bind exact active tasks, agents, tenant, policy, mode and parent scope'); END;

-- The child task must itself remain inside the grant's resource/capability set.
CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_grant_v2_child_scope
BEFORE INSERT ON ai_delegation_grants
WHEN EXISTS (
  SELECT 1 FROM ai_task_runs child
  WHERE child.task_id=NEW.child_task_id
    AND (
      EXISTS (
        SELECT 1 FROM json_each(json_extract(child.envelope_json,'$.capabilityIds')) requested
        WHERE NOT EXISTS (
          SELECT 1 FROM json_each(NEW.capability_ids_json) allowed WHERE allowed.value=requested.value
        )
      )
      OR EXISTS (
        SELECT 1 FROM json_each(json_extract(child.envelope_json,'$.resourceScope')) requested
        WHERE NOT EXISTS (
          SELECT 1 FROM json_each(NEW.resources_json) allowed
          WHERE json(allowed.value)=json(requested.value)
        )
      )
    )
)
BEGIN SELECT RAISE(ABORT, 'V2 child task exceeds persisted grant capability or resource scope'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_grant_v2_parent_chain
BEFORE INSERT ON ai_delegation_grants
WHEN EXISTS (
  SELECT 1 FROM ai_delegation_grants parent_grant
  WHERE parent_grant.child_task_id=NEW.parent_task_id
    AND (
      parent_grant.mission_id<>NEW.mission_id
      OR parent_grant.requester_kind<>NEW.requester_kind
      OR parent_grant.requester_id<>NEW.requester_id
      OR parent_grant.delegate_principal_id<>NEW.delegated_by_principal_id
      OR parent_grant.mode_ceiling='read' AND NEW.mode_ceiling='prepare'
      OR parent_grant.risk_ceiling='low' AND NEW.risk_ceiling='material'
      OR julianday(NEW.expires_at)>julianday(parent_grant.expires_at)
      OR EXISTS (
        WITH RECURSIVE ancestors(grant_id,parent_task_id,parent_task_version,child_task_id,delegated_by_principal_id,delegate_principal_id,expires_at,revocation_ref) AS (
          SELECT parent_grant.grant_id,parent_grant.parent_task_id,parent_grant.parent_task_version,parent_grant.child_task_id,parent_grant.delegated_by_principal_id,parent_grant.delegate_principal_id,parent_grant.expires_at,parent_grant.revocation_ref
          UNION ALL
          SELECT ancestor.grant_id,ancestor.parent_task_id,ancestor.parent_task_version,ancestor.child_task_id,ancestor.delegated_by_principal_id,ancestor.delegate_principal_id,ancestor.expires_at,ancestor.revocation_ref
          FROM ai_delegation_grants ancestor
          JOIN ancestors child ON ancestor.child_task_id=child.parent_task_id
        )
        SELECT 1 FROM ancestors a
        WHERE julianday(NEW.issued_at)>=julianday(a.expires_at)
           OR NOT EXISTS (SELECT 1 FROM ai_task_runs parent_task WHERE parent_task.task_id=a.parent_task_id AND parent_task.version=a.parent_task_version AND parent_task.state IN ('queued','policy_checked','dispatched','awaiting_approval','executing'))
           OR EXISTS (SELECT 1 FROM ai_delegation_grant_revocations revoked WHERE revoked.revocation_ref=a.revocation_ref)
           OR NOT EXISTS (SELECT 1 FROM ai_service_principal_status_events status WHERE status.principal_id=a.delegated_by_principal_id AND status.sequence=(SELECT MAX(latest.sequence) FROM ai_service_principal_status_events latest WHERE latest.principal_id=a.delegated_by_principal_id) AND status.status='active')
           OR NOT EXISTS (SELECT 1 FROM ai_service_principal_status_events status WHERE status.principal_id=a.delegate_principal_id AND status.sequence=(SELECT MAX(latest.sequence) FROM ai_service_principal_status_events latest WHERE latest.principal_id=a.delegate_principal_id) AND status.status='active')
      )

      OR EXISTS (
        SELECT 1 FROM json_each(NEW.capability_ids_json) requested
        WHERE NOT EXISTS (
          SELECT 1 FROM json_each(parent_grant.capability_ids_json) allowed
          WHERE allowed.value=requested.value
        )
      )
      OR EXISTS (
        SELECT 1 FROM json_each(NEW.resources_json) requested
        WHERE NOT EXISTS (
          SELECT 1 FROM json_each(parent_grant.resources_json) allowed
          WHERE json(allowed.value)=json(requested.value)
        )
      )
    )
)
BEGIN SELECT RAISE(ABORT, 'V2 child delegation exceeds its parent grant authority'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_grants_no_update
BEFORE UPDATE ON ai_delegation_grants
BEGIN SELECT RAISE(ABORT, 'delegation grants are immutable; revoke and issue a new grant'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_grants_no_delete
BEFORE DELETE ON ai_delegation_grants
BEGIN SELECT RAISE(ABORT, 'delegation grants are append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_revocation_binding
BEFORE INSERT ON ai_delegation_grant_revocations
WHEN NOT EXISTS (
  SELECT 1 FROM ai_delegation_grants g
  WHERE g.grant_id=NEW.grant_id AND g.revocation_ref=NEW.revocation_ref
    AND julianday(NEW.revoked_at)>=julianday(g.issued_at)
)
BEGIN SELECT RAISE(ABORT, 'revocation must bind the grant reserved revocation reference'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_revocation_no_update
BEFORE UPDATE ON ai_delegation_grant_revocations
BEGIN SELECT RAISE(ABORT, 'delegation grant revocations are append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_ai_delegation_revocation_no_delete
BEFORE DELETE ON ai_delegation_grant_revocations
BEGIN SELECT RAISE(ABORT, 'delegation grant revocations are append-only'); END;

CREATE VIEW IF NOT EXISTS ai_active_service_principals AS
SELECT p.*
FROM ai_service_principals p
JOIN ai_service_principal_status_events s ON s.principal_id=p.principal_id
WHERE s.sequence=(SELECT MAX(latest.sequence) FROM ai_service_principal_status_events latest WHERE latest.principal_id=p.principal_id)
  AND s.status='active';

CREATE VIEW IF NOT EXISTS ai_active_service_credentials AS
SELECT c.*
FROM ai_service_principal_credentials c
JOIN ai_active_service_principals p ON p.principal_id=c.principal_id
WHERE julianday('now')>=julianday(c.not_before)
  AND julianday('now')<julianday(c.expires_at)
  AND NOT EXISTS (SELECT 1 FROM ai_service_credential_revocations r WHERE r.credential_id=c.credential_id);

CREATE VIEW IF NOT EXISTS ai_active_delegation_grants AS
SELECT g.*
FROM ai_delegation_grants g
WHERE EXISTS (
  SELECT 1 FROM ai_task_runs parent
  WHERE parent.task_id=g.parent_task_id
    AND parent.version=g.parent_task_version
    AND parent.state IN ('queued','policy_checked','dispatched','awaiting_approval','executing')
)
AND EXISTS (
  SELECT 1 FROM ai_task_runs child
  WHERE child.task_id=g.child_task_id
    AND child.state IN ('queued','policy_checked','dispatched','awaiting_approval','executing')
)
AND NOT EXISTS (
  WITH RECURSIVE ancestors(grant_id,parent_task_id,parent_task_version,child_task_id,delegated_by_principal_id,delegate_principal_id,expires_at,revocation_ref) AS (
    SELECT g.grant_id,g.parent_task_id,g.parent_task_version,g.child_task_id,g.delegated_by_principal_id,g.delegate_principal_id,g.expires_at,g.revocation_ref
    UNION ALL
    SELECT parent.grant_id,parent.parent_task_id,parent.parent_task_version,parent.child_task_id,parent.delegated_by_principal_id,parent.delegate_principal_id,parent.expires_at,parent.revocation_ref
    FROM ai_delegation_grants parent
    JOIN ancestors child ON parent.child_task_id=child.parent_task_id
  )
  SELECT 1 FROM ancestors a
  WHERE julianday('now')>=julianday(a.expires_at)
     OR NOT EXISTS (
       SELECT 1 FROM ai_task_runs parent_task
       WHERE parent_task.task_id=a.parent_task_id
         AND parent_task.version=a.parent_task_version
         AND parent_task.state IN ('queued','policy_checked','dispatched','awaiting_approval','executing')
     )
     OR EXISTS (SELECT 1 FROM ai_delegation_grant_revocations revoked WHERE revoked.revocation_ref=a.revocation_ref)
     OR NOT EXISTS (SELECT 1 FROM ai_active_service_principals active WHERE active.principal_id=a.delegated_by_principal_id)
     OR NOT EXISTS (SELECT 1 FROM ai_active_service_principals active WHERE active.principal_id=a.delegate_principal_id)
);
