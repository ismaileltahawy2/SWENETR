-- Prevent referral ancestry cycles at the database boundary.
-- Held edges count as potential ancestry; rejected/reversed edges are excluded
-- because they can no longer contribute to a verified referral path.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_edge_no_cycle
BEFORE INSERT ON referral_tree_edges
WHEN NEW.parent_user_id <> NEW.child_user_id
  AND EXISTS (
    WITH RECURSIVE descendants(user_id) AS (
      SELECT NEW.child_user_id
      UNION
      SELECT edge.child_user_id
      FROM referral_tree_edges AS edge
      JOIN descendants AS current_node
        ON edge.parent_user_id = current_node.user_id
      WHERE edge.status NOT IN ('rejected', 'reversed')
    )
    SELECT 1
    FROM descendants
    WHERE user_id = NEW.parent_user_id
  )
BEGIN
  SELECT RAISE(ABORT, 'referral ancestry cannot contain a cycle');
END;
