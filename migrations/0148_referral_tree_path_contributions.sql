-- Append-only evidence ledger for every independently attributable tree path.
-- The aggregate reward remains the single financial destination; these child rows
-- preserve path lineage and are never payout destinations.

CREATE TABLE referral_tree_reward_path_contributions (
  id TEXT PRIMARY KEY,
  settlement_id TEXT NOT NULL REFERENCES commission_referral_settlements(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  aggregate_reward_id TEXT NOT NULL REFERENCES referral_tree_rewards(id),
  beneficiary_user_id TEXT NOT NULL REFERENCES users(id),
  path_kind TEXT NOT NULL CHECK (path_kind IN ('customer','merchant')),
  subject_merchant_id TEXT REFERENCES users(id),
  subject_path_key TEXT NOT NULL,
  child_user_id TEXT NOT NULL REFERENCES users(id),
  depth_from_root INTEGER NOT NULL CHECK (depth_from_root BETWEEN 0 AND 52),
  weight_numerator INTEGER NOT NULL CHECK (
    weight_numerator BETWEEN 1 AND 4503599627370496
    AND weight_numerator=(1 << depth_from_root)
  ),
  amount_minor INTEGER NOT NULL CHECK (
    amount_minor BETWEEN 1 AND 9007199254740991
  ),
  currency TEXT NOT NULL CHECK (length(currency)=3 AND currency=upper(currency)),
  rule_version TEXT NOT NULL,
  ordered_edge_ids_json TEXT NOT NULL CHECK (
    json_valid(ordered_edge_ids_json) AND json_type(ordered_edge_ids_json)='array'
  ),
  ordered_rule_versions_json TEXT NOT NULL CHECK (
    json_valid(ordered_rule_versions_json) AND json_type(ordered_rule_versions_json)='array'
  ),
  path_snapshot_json TEXT NOT NULL CHECK (
    json_valid(path_snapshot_json)
    AND json_type(path_snapshot_json)='object'
    AND json_extract(path_snapshot_json,'$.schemaVersion')=1
    AND json_extract(path_snapshot_json,'$.pathKind')=path_kind
    AND json_extract(path_snapshot_json,'$.beneficiaryUserId')=beneficiary_user_id
    AND json_extract(path_snapshot_json,'$.childUserId')=child_user_id
    AND json_extract(path_snapshot_json,'$.depthFromRoot')=depth_from_root
    AND json_extract(path_snapshot_json,'$.weightNumerator')=CAST(weight_numerator AS TEXT)
    AND json(json_extract(path_snapshot_json,'$.edgeIds'))=json(ordered_edge_ids_json)
    AND json(json_extract(path_snapshot_json,'$.ruleVersions'))=json(ordered_rule_versions_json)
  ),
  path_identity TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (path_kind='customer' AND subject_merchant_id IS NULL AND subject_path_key='')
    OR
    (path_kind='merchant' AND subject_merchant_id IS NOT NULL AND subject_path_key=subject_merchant_id)
  ),
  CHECK (
    path_identity=json_array(allocation_id,path_kind,subject_path_key,beneficiary_user_id)
    AND idempotency_key=path_identity
  ),
  CHECK (
    json_array_length(ordered_edge_ids_json)>0
    AND json_array_length(ordered_edge_ids_json)=json_array_length(ordered_rule_versions_json)
  ),
  UNIQUE (allocation_id,beneficiary_user_id,path_kind,subject_path_key)
);

CREATE INDEX idx_referral_tree_path_contributions_aggregate
  ON referral_tree_reward_path_contributions(aggregate_reward_id,depth_from_root);
CREATE INDEX idx_referral_tree_path_contributions_allocation
  ON referral_tree_reward_path_contributions(allocation_id,beneficiary_user_id);
CREATE INDEX idx_referral_tree_path_contributions_subject
  ON referral_tree_reward_path_contributions(allocation_id,path_kind,subject_path_key);

-- Replace the older customer-only beneficiary guard: merchant ancestry paths are
-- also valid verified sources for an aggregate tree beneficiary.
DROP TRIGGER IF EXISTS trg_referral_tree_reward_beneficiary_in_snapshot;
CREATE TRIGGER trg_referral_tree_reward_beneficiary_in_snapshot
BEFORE INSERT ON referral_tree_rewards
WHEN EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1
  FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='referral_tree_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='referral_tree'
    AND s.status='preparing'
    AND json_extract(s.attribution_snapshot,'$.schemaVersion')=2
    AND (
      EXISTS (
        SELECT 1 FROM json_each(s.attribution_snapshot,'$.ancestry.userIds') u
        WHERE u.type='text' AND u.value=NEW.beneficiary_user_id
      )
      OR EXISTS (
        SELECT 1
        FROM json_each(s.attribution_snapshot,'$.merchantAncestries') m
        JOIN json_each(m.value,'$.userIds') u
        WHERE json_extract(m.value,'$.merchantId') IS NOT NULL
          AND u.type='text' AND u.value=NEW.beneficiary_user_id
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'referral tree reward beneficiary must exist in a verified customer or merchant ancestry path');
END;

CREATE TRIGGER trg_referral_tree_path_contribution_source_guard
BEFORE INSERT ON referral_tree_reward_path_contributions
WHEN NOT EXISTS (
  SELECT 1
  FROM referral_tree_rewards reward
  JOIN commission_allocations a ON a.id=reward.allocation_id
  JOIN commission_referral_settlements s
    ON s.id=NEW.settlement_id
   AND s.allocation_id=a.id
   AND s.order_id=a.order_id
   AND s.status='preparing'
  JOIN commission_reserve_reclassifications rc
    ON rc.settlement_id=s.id
   AND rc.allocation_id=a.id
   AND rc.destination_kind='referral_tree_reward'
   AND rc.destination_id=reward.id
   AND rc.component_key='referral_tree'
   AND rc.amount_minor=reward.amount_minor
   AND rc.currency=reward.currency
  JOIN orders o ON o.id=a.order_id
  WHERE reward.id=NEW.aggregate_reward_id
    AND reward.allocation_id=NEW.allocation_id
    AND reward.order_id=NEW.order_id
    AND reward.beneficiary_user_id=NEW.beneficiary_user_id
    AND reward.currency=NEW.currency
    AND reward.rule_version=NEW.rule_version
    AND reward.status='held'
    AND a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency
    AND o.status='fulfilled'
    AND NEW.path_identity=json_array(NEW.allocation_id,NEW.path_kind,NEW.subject_path_key,NEW.beneficiary_user_id)
    AND NEW.idempotency_key=NEW.path_identity
    AND NEW.weight_numerator=(1 << NEW.depth_from_root)
    AND NEW.amount_minor<=reward.amount_minor
    AND json_extract(NEW.path_snapshot_json,'$.subjectId')=CASE
      WHEN NEW.path_kind='customer' THEN o.customer_user_id
      ELSE NEW.subject_merchant_id
    END
    AND (
      (
        NEW.path_kind='customer'
        AND NEW.subject_merchant_id IS NULL
        AND NEW.subject_path_key=''
        AND json(NEW.ordered_edge_ids_json)=json_extract(s.attribution_snapshot,'$.ancestry.edgeIds')
        AND json(NEW.ordered_rule_versions_json)=json_extract(s.attribution_snapshot,'$.ancestry.ruleVersions')
        AND json_extract(NEW.path_snapshot_json,'$.userIds')=json_extract(s.attribution_snapshot,'$.ancestry.userIds')
        AND json_extract(NEW.path_snapshot_json,'$.edgeIds')=json_extract(s.attribution_snapshot,'$.ancestry.edgeIds')
        AND json_extract(NEW.path_snapshot_json,'$.ruleVersions')=json_extract(s.attribution_snapshot,'$.ancestry.ruleVersions')
        AND NEW.depth_from_root<json_array_length(s.attribution_snapshot,'$.ancestry.userIds')
        AND NEW.beneficiary_user_id=json_extract(
          s.attribution_snapshot,'$.ancestry.userIds['||NEW.depth_from_root||']'
        )
        AND NEW.child_user_id=CASE
          WHEN NEW.depth_from_root+1<json_array_length(s.attribution_snapshot,'$.ancestry.userIds')
            THEN json_extract(s.attribution_snapshot,'$.ancestry.userIds['||(NEW.depth_from_root+1)||']')
          ELSE o.customer_user_id
        END
      )
      OR
      (
        NEW.path_kind='merchant'
        AND NEW.subject_merchant_id IS NOT NULL
        AND NEW.subject_path_key=NEW.subject_merchant_id
        AND EXISTS (
          SELECT 1
          FROM json_each(s.attribution_snapshot,'$.merchantAncestries') m
          WHERE json_extract(m.value,'$.merchantId')=NEW.subject_merchant_id
            AND json(NEW.ordered_edge_ids_json)=json_extract(m.value,'$.edgeIds')
            AND json(NEW.ordered_rule_versions_json)=json_extract(m.value,'$.ruleVersions')
            AND json_extract(NEW.path_snapshot_json,'$.userIds')=json_extract(m.value,'$.userIds')
            AND json_extract(NEW.path_snapshot_json,'$.edgeIds')=json_extract(m.value,'$.edgeIds')
            AND json_extract(NEW.path_snapshot_json,'$.ruleVersions')=json_extract(m.value,'$.ruleVersions')
            AND NEW.depth_from_root<json_array_length(m.value,'$.userIds')
            AND NEW.beneficiary_user_id=json_extract(
              m.value,'$.userIds['||NEW.depth_from_root||']'
            )
            AND NEW.child_user_id=CASE
              WHEN NEW.depth_from_root+1<json_array_length(m.value,'$.userIds')
                THEN json_extract(m.value,'$.userIds['||(NEW.depth_from_root+1)||']')
              ELSE NEW.subject_merchant_id
            END
        )
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'referral tree path contribution must match its exact held aggregate and verified ancestry snapshot');
END;

CREATE TRIGGER trg_referral_tree_path_contributions_immutable
BEFORE UPDATE ON referral_tree_reward_path_contributions
BEGIN
  SELECT RAISE(ABORT, 'referral tree path contribution facts are immutable');
END;

CREATE TRIGGER trg_referral_tree_path_contributions_no_delete
BEFORE DELETE ON referral_tree_reward_path_contributions
BEGIN
  SELECT RAISE(ABORT, 'referral tree path contributions are append-only');
END;

-- A settlement cannot commit unless every aggregate destination is exactly
-- explained by its independent path rows. The first ordered path remains a
-- compatibility projection for legacy child/depth columns on referral_tree_rewards.
CREATE TRIGGER trg_commission_referral_settlement_path_contributions_commit_guard
BEFORE UPDATE OF status ON commission_referral_settlements
WHEN OLD.status='preparing'
  AND NEW.status='committed'
  AND (
    EXISTS (
      SELECT 1
      FROM referral_tree_rewards reward
      WHERE reward.allocation_id=NEW.allocation_id
        AND reward.order_id=NEW.order_id
        AND (
          NOT EXISTS (
            SELECT 1
            FROM referral_tree_reward_path_contributions path
            WHERE path.settlement_id=NEW.id
              AND path.aggregate_reward_id=reward.id
          )
          OR COALESCE((
            SELECT SUM(path.amount_minor)
            FROM referral_tree_reward_path_contributions path
            WHERE path.settlement_id=NEW.id
              AND path.aggregate_reward_id=reward.id
          ),0)<>reward.amount_minor
          OR NOT EXISTS (
            SELECT 1
            FROM referral_tree_reward_path_contributions primary_path
            WHERE primary_path.settlement_id=NEW.id
              AND primary_path.aggregate_reward_id=reward.id
              AND primary_path.child_user_id=reward.child_user_id
              AND primary_path.depth_from_root=reward.depth_from_root
              AND primary_path.id=(
                SELECT ordered_path.id
                FROM referral_tree_reward_path_contributions ordered_path
                WHERE ordered_path.settlement_id=NEW.id
                  AND ordered_path.aggregate_reward_id=reward.id
                ORDER BY CASE ordered_path.path_kind WHEN 'customer' THEN 0 ELSE 1 END,
                         ordered_path.subject_path_key ASC
                LIMIT 1
              )
          )
        )
    )
    OR EXISTS (
      SELECT 1
      FROM referral_tree_reward_path_contributions path
      WHERE path.settlement_id=NEW.id
        AND (
          path.allocation_id<>NEW.allocation_id
          OR path.order_id<>NEW.order_id
          OR NOT EXISTS (
            SELECT 1 FROM referral_tree_rewards reward
            WHERE reward.id=path.aggregate_reward_id
              AND reward.allocation_id=NEW.allocation_id
              AND reward.order_id=NEW.order_id
              AND reward.beneficiary_user_id=path.beneficiary_user_id
              AND reward.currency=path.currency
          )
        )
    )
    OR COALESCE((
      SELECT SUM(path.amount_minor)
      FROM referral_tree_reward_path_contributions path
      WHERE path.settlement_id=NEW.id
    ),0)<>COALESCE((
      SELECT SUM(reward.amount_minor)
      FROM referral_tree_rewards reward
      WHERE reward.allocation_id=NEW.allocation_id
        AND reward.order_id=NEW.order_id
    ),0)
  )
BEGIN
  SELECT RAISE(ABORT, 'referral settlement requires exact aggregate-to-path contribution equality');
END;
