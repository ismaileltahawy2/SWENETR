-- HR3j cleanup: remove unreachable revision triggers on sources whose schema already forbids re-parenting/deletion.
-- Allowed UPDATEs and INSERTs remain revision-bound by migration 0216; forbidden mutations abort before commit.
DROP TRIGGER IF EXISTS trg_cancel_request_revision_task_move_old;
DROP TRIGGER IF EXISTS trg_cancel_request_revision_dispatch_move_old;
DROP TRIGGER IF EXISTS trg_cancel_request_revision_lease_move_old;
DROP TRIGGER IF EXISTS trg_cancel_request_revision_effect_move_old;
DROP TRIGGER IF EXISTS trg_cancel_request_revision_attempt_move_old;
DROP TRIGGER IF EXISTS trg_cancel_request_revision_task_delete;
DROP TRIGGER IF EXISTS trg_cancel_request_revision_dispatch_delete;
DROP TRIGGER IF EXISTS trg_cancel_request_revision_lease_delete;
DROP TRIGGER IF EXISTS trg_cancel_request_revision_effect_delete;
DROP TRIGGER IF EXISTS trg_cancel_request_revision_attempt_delete;
DROP TRIGGER IF EXISTS trg_cancel_request_revision_verification_delete;