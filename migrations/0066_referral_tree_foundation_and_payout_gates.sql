-- Registration-code ancestry foundation and fail-closed payout controls.
-- A referral edge is created only by an authenticated server flow after code
-- validation. This migration does not infer ancestry from an order's referral_code.
CREATE TABLE IF NOT EXISTS user_referral_codes (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  referral_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO user_referral_codes (user_id,referral_code)
SELECT id, 'SW' || substr(replace(id,'-',''),1,16)
FROM users;

CREATE TRIGGER IF NOT EXISTS trg_user_referral_code_on_user_insert
AFTER INSERT ON users
BEGIN
  INSERT INTO user_referral_codes (user_id,referral_code)
  VALUES (NEW.id, 'SW' || substr(replace(NEW.id,'-',''),1,16));
END;

CREATE TRIGGER IF NOT EXISTS trg_user_referral_code_owner_immutable
BEFORE UPDATE OF user_id,referral_code,created_at ON user_referral_codes
BEGIN SELECT RAISE(ABORT, 'referral code identity is immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_user_referral_code_no_delete
BEFORE DELETE ON user_referral_codes
BEGIN SELECT RAISE(ABORT, 'referral codes cannot be deleted; disable them instead'); END;

CREATE TABLE IF NOT EXISTS referral_tree_edges (
  id TEXT PRIMARY KEY,
  parent_user_id TEXT NOT NULL REFERENCES users(id),
  child_user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  referral_code_snapshot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held','verified','rejected','reversed')),
  verification_evidence TEXT,
  rule_version TEXT NOT NULL DEFAULT 'referral-tree-v1-parent-half-child',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  verified_at TEXT,
  CHECK (parent_user_id <> child_user_id)
);
CREATE INDEX IF NOT EXISTS idx_referral_tree_edges_parent_status
  ON referral_tree_edges(parent_user_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_referral_tree_edges_status
  ON referral_tree_edges(status,created_at);

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_edge_facts_immutable
BEFORE UPDATE OF parent_user_id,child_user_id,referral_code_snapshot,verification_evidence,
  rule_version,created_at ON referral_tree_edges
BEGIN SELECT RAISE(ABORT, 'referral ancestry facts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_edge_no_delete
BEFORE DELETE ON referral_tree_edges
BEGIN SELECT RAISE(ABORT, 'referral ancestry edges cannot be deleted; use reviewed reversal'); END;

-- Payouts remain disabled: merely creating a ledger row cannot grant eligibility
-- or bypass the existing review and payout gates.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_no_payout_insert
BEFORE INSERT ON referral_tree_rewards
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN SELECT RAISE(ABORT, 'referral tree payout is disabled until attribution and reconciliation controls pass'); END;
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_no_payout_update
BEFORE UPDATE OF status ON referral_tree_rewards
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN SELECT RAISE(ABORT, 'referral tree payout is disabled until attribution and reconciliation controls pass'); END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_no_payout_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN SELECT RAISE(ABORT, 'transaction referral payout is disabled until reroute proof and reconciliation controls pass'); END;
CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_no_payout_update
BEFORE UPDATE OF status ON transaction_referral_rewards
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN SELECT RAISE(ABORT, 'transaction referral payout is disabled until reroute proof and reconciliation controls pass'); END;
