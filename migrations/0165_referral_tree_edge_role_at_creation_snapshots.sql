-- Preserve immutable account-role provenance on registration referral edges.
-- Legacy edges remain NULL and must stay unverified for V3 role-bound attribution.
ALTER TABLE referral_tree_edges
  ADD COLUMN parent_role_at_creation TEXT
  CHECK (parent_role_at_creation IS NULL OR parent_role_at_creation IN ('customer','merchant','supplier'));

ALTER TABLE referral_tree_edges
  ADD COLUMN child_role_at_creation TEXT
  CHECK (child_role_at_creation IS NULL OR child_role_at_creation IN ('customer','merchant','supplier'));

CREATE TRIGGER trg_referral_tree_edge_role_snapshot_insert_guard
BEFORE INSERT ON referral_tree_edges
WHEN NEW.parent_user_id IS NOT NULL AND (
  NEW.parent_role_at_creation IS NULL
  OR NEW.child_role_at_creation IS NULL
  OR NOT EXISTS (
    SELECT 1 FROM users parent
    JOIN users child ON child.id=NEW.child_user_id
    WHERE parent.id=NEW.parent_user_id
      AND parent.role=NEW.parent_role_at_creation
      AND child.role=NEW.child_role_at_creation
  )
)
BEGIN
  SELECT RAISE(ABORT,'new referral ancestry edges require immutable role-at-creation snapshots matching both accounts');
END;

CREATE TRIGGER trg_referral_tree_edge_role_snapshot_immutable
BEFORE UPDATE OF parent_role_at_creation,child_role_at_creation ON referral_tree_edges
WHEN NEW.parent_role_at_creation IS NOT OLD.parent_role_at_creation
  OR NEW.child_role_at_creation IS NOT OLD.child_role_at_creation
BEGIN
  SELECT RAISE(ABORT,'referral ancestry role-at-creation snapshots are immutable');
END;
