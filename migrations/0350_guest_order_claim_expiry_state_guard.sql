-- Enforce challenge expiry at the database state-transition boundary as well
-- as in the HTTP handler. Expired challenges may neither consume an attempt nor
-- transition to consumed; evidence remains separately bound to an unexpired,
-- unexhausted consumed challenge by the 0348 evidence guard.
DROP TRIGGER IF EXISTS trg_guest_order_claim_challenge_state;
CREATE TRIGGER trg_guest_order_claim_challenge_state
BEFORE UPDATE OF attempts,consumed_at ON guest_order_claim_challenges
WHEN NOT (
  (NEW.attempts=OLD.attempts AND NEW.consumed_at IS OLD.consumed_at)
  OR (
    OLD.consumed_at IS NULL
    AND NEW.attempts=OLD.attempts+1
    AND NEW.attempts<=5
    AND NEW.consumed_at IS NULL
    AND OLD.expires_at>datetime('now')
  )
  OR (
    NEW.attempts=OLD.attempts
    AND OLD.attempts<5
    AND OLD.consumed_at IS NULL
    AND NEW.consumed_at IS NOT NULL
    AND NEW.consumed_at<OLD.expires_at
    AND NEW.consumed_at<=datetime('now')
  )
)
BEGIN
  SELECT RAISE(ABORT,'guest claim challenge state may only advance before expiry and before the attempt limit');
END;
