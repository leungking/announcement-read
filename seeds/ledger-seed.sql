-- Public-ledger seed entries from two existing evidence posts.
-- Run once after the extension migrations, on the forum database.
-- Idempotent: skips a post that already has a ledger entry, and
-- does nothing when the post does not exist. Title and creator are
-- taken from the post itself; responsible party, promised deadline
-- and progress stay empty (not invented) for managers to fill in
-- from the actual replies. Status starts at 待回复 (pending).
-- Adjust the two discussion ids / categories if your posts differ.

INSERT INTO hooey_ledger_entries
    (title, category, status, responsible, deadline, progress,
     discussion_id, created_by, updated_by, status_changed_at, created_at, updated_at)
SELECT d.title, '电梯', 'pending', NULL, NULL, NULL,
       d.id, d.user_id, d.user_id, UTC_TIMESTAMP(), UTC_TIMESTAMP(), UTC_TIMESTAMP()
FROM discussions d
WHERE d.id = 35
  AND NOT EXISTS (SELECT 1 FROM hooey_ledger_entries e WHERE e.discussion_id = d.id);

INSERT INTO hooey_ledger_entries
    (title, category, status, responsible, deadline, progress,
     discussion_id, created_by, updated_by, status_changed_at, created_at, updated_at)
SELECT d.title, '公区', 'pending', NULL, NULL, NULL,
       d.id, d.user_id, d.user_id, UTC_TIMESTAMP(), UTC_TIMESTAMP(), UTC_TIMESTAMP()
FROM discussions d
WHERE d.id = 32
  AND NOT EXISTS (SELECT 1 FROM hooey_ledger_entries e WHERE e.discussion_id = d.id);

-- Audit rows for the seeded entries (only when none exist yet).
INSERT INTO hooey_ledger_logs (entry_id, user_id, action, from_status, to_status, note, created_at)
SELECT e.id, e.created_by, 'created', NULL, e.status, NULL, UTC_TIMESTAMP()
FROM hooey_ledger_entries e
WHERE e.discussion_id IN (35, 32)
  AND NOT EXISTS (SELECT 1 FROM hooey_ledger_logs l WHERE l.entry_id = e.id);
