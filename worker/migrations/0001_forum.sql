-- Only hashes of browser secrets are persisted. The public API never exposes actors.
CREATE TABLE forum_sessions (
  token_hash TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('local', 'unigun')),
  name TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX forum_sessions_expiry ON forum_sessions(expires);

CREATE TABLE forum_messages (
  id TEXT PRIMARY KEY,
  parent_id TEXT REFERENCES forum_messages(id),
  board TEXT NOT NULL CHECK (board IN ('home', 'links', 'feedback', 'chat')),
  actor TEXT NOT NULL,
  author_type TEXT NOT NULL CHECK (author_type IN ('local', 'unigun', 'system')),
  author TEXT NOT NULL,
  title TEXT,
  body TEXT NOT NULL,
  site TEXT,
  url TEXT,
  created_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1))
);
CREATE INDEX forum_by_board ON forum_messages(parent_id, deleted, board, created_at);
CREATE INDEX forum_by_date ON forum_messages(parent_id, deleted, created_at);
CREATE INDEX forum_by_actor ON forum_messages(actor, created_at);

CREATE TABLE forum_likes (
  message_id TEXT NOT NULL REFERENCES forum_messages(id),
  actor TEXT NOT NULL,
  PRIMARY KEY (message_id, actor)
) WITHOUT ROWID;
