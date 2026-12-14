-- Compatibility marker: the exact-effect approval schema and bounded
-- owner/human proof triggers are installed atomically by migration 0327 so D1
-- never has to compile the oversized intermediate correlated trigger.
-- Retained as a forward-only migration sequence marker.
-- Keep a harmless executable statement: SQLite's Database.exec rejects a
-- comment-only script, and the migration is also applied directly by tests.
SELECT 1;
