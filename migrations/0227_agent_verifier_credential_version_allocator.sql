-- Atomic monotonic allocation for independent-verifier credentials.
-- Allocation may leave gaps after failed provisioning, but can never reuse a version.
CREATE TABLE agent_verifier_credential_version_allocators (
  verifier_id TEXT NOT NULL CHECK(length(verifier_id)>0 AND length(verifier_id)<=160),
  verifier_version TEXT NOT NULL CHECK(length(verifier_version)>0 AND length(verifier_version)<=80),
  last_version INTEGER NOT NULL CHECK(last_version>=1),
  PRIMARY KEY(verifier_id,verifier_version)
);

CREATE INDEX idx_agent_verifier_credential_version_allocator_version
  ON agent_verifier_credential_version_allocators(last_version);
