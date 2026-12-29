-- Optional, only for the shared Home / Forum database. Never copy delete_hash.
-- Keep Home's deletion authority. The prefixed actor cannot be a forum account.
CREATE TRIGGER IF NOT EXISTS forum_archive_on_hide
AFTER UPDATE OF hidden ON messages WHEN NEW.hidden <> 0
BEGIN
  UPDATE forum_messages
     SET deleted = 1, author = '', title = NULL, body = '', site = NULL, url = NULL
   WHERE id = OLD.id AND actor = 'home:' || OLD.id;
  DELETE FROM forum_likes WHERE message_id = OLD.id
    AND EXISTS (SELECT 1 FROM forum_messages WHERE id = OLD.id AND actor = 'home:' || OLD.id);
END;

CREATE TRIGGER IF NOT EXISTS forum_archive_on_remove
AFTER DELETE ON messages
BEGIN
  UPDATE forum_messages
     SET deleted = 1, author = '', title = NULL, body = '', site = NULL, url = NULL
   WHERE id = OLD.id AND actor = 'home:' || OLD.id;
  DELETE FROM forum_likes WHERE message_id = OLD.id
    AND EXISTS (SELECT 1 FROM forum_messages WHERE id = OLD.id AND actor = 'home:' || OLD.id);
END;

-- Re-running this import will never overwrite forum activity or resurrect a tombstone.
INSERT INTO forum_messages (id, parent_id, board, actor, author_type, author, title, body, created_at)
SELECT id, NULL, 'home', 'home:' || id, 'local', author, title, body, created_at
  FROM messages WHERE hidden = 0 AND parent_id IS NULL
ON CONFLICT(id) DO NOTHING;

INSERT INTO forum_messages (id, parent_id, board, actor, author_type, author, title, body, created_at)
SELECT r.id, r.parent_id, 'home', 'home:' || r.id, 'local', r.author, NULL, r.body, r.created_at
  FROM messages r
  JOIN messages p ON p.id = r.parent_id AND p.parent_id IS NULL AND p.hidden = 0
  JOIN forum_messages f ON f.id = p.id AND f.actor = 'home:' || p.id AND f.deleted = 0
 WHERE r.hidden = 0
ON CONFLICT(id) DO NOTHING;
