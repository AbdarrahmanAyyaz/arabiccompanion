CREATE TABLE learning_accounts (
  user_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  version_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE learning_versions (
  user_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  version_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, revision),
  UNIQUE (user_id, version_id)
);
--> statement-breakpoint
CREATE TABLE learning_chunks (
  user_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  payload BLOB NOT NULL,
  PRIMARY KEY (user_id, version_id, chunk_index)
);
--> statement-breakpoint
CREATE TABLE request_limits (
  user_id TEXT NOT NULL,
  bucket TEXT NOT NULL,
  window INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (user_id, bucket)
);
--> statement-breakpoint
CREATE TABLE learning_backups (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
