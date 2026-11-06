import { gzipSync, gunzipSync } from "node:zlib";
import { readLearningBackup } from "../src/learning-merge.js";

export const MAX_LEARNING_BYTES = 8 * 1024 * 1024;
const CHUNK_BYTES = 256 * 1024;
export class LearningStoreError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function readAccountState(db, userId, revision) {
  const owner = await db
    .prepare(
      "SELECT revision, version_id, updated_at FROM learning_accounts WHERE user_id = ?",
    )
    .bind(userId)
    .first();
  if (!owner || owner.revision === 0) return { revision: 0, state: null };
  let version = owner;
  if (revision !== undefined && revision !== owner.revision) {
    version = await db
      .prepare(
        "SELECT revision, version_id, updated_at FROM learning_versions WHERE user_id = ? AND revision = ?",
      )
      .bind(userId, revision)
      .first();
    if (!version)
      throw new LearningStoreError(
        "That saved revision is no longer available. Your device copy is still kept.",
        404,
      );
  }
  const rows = await db
    .prepare(
      "SELECT payload FROM learning_chunks WHERE user_id = ? AND version_id = ? ORDER BY chunk_index",
    )
    .bind(userId, version.version_id)
    .all();
  const compressed = Buffer.concat(
    rows.results.map((row) => Buffer.from(row.payload)),
  );
  const raw = gunzipSync(compressed, { maxOutputLength: MAX_LEARNING_BYTES });
  const state = readLearningBackup(JSON.parse(raw.toString("utf8")));
  return { revision: version.revision, updatedAt: version.updated_at, state };
}

export async function writeAccountState(
  db,
  userId,
  expectedRevision,
  input,
  { now = Date.now(), versionId = crypto.randomUUID() } = {},
) {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
    throw new LearningStoreError("A valid saved revision is required.");
  const state = readLearningBackup(input);
  const raw = JSON.stringify(state);
  if (Buffer.byteLength(raw) > MAX_LEARNING_BYTES)
    throw new LearningStoreError(
      "This backup is too large. Export it before changing anything.",
      413,
    );
  const compressed = gzipSync(raw);
  const next = expectedRevision + 1;
  // The write token couples every chunk to this successful CAS, not another writer.
  const statements = [
    db
      .prepare(
        "INSERT OR IGNORE INTO learning_accounts (user_id, revision, version_id, updated_at) VALUES (?, 0, '', 0)",
      )
      .bind(userId),
    db
      .prepare(
        "UPDATE learning_accounts SET revision = ?, version_id = ?, updated_at = ? WHERE user_id = ? AND revision = ?",
      )
      .bind(next, versionId, now, userId, expectedRevision),
    db
      .prepare(
        "INSERT INTO learning_versions (user_id, revision, version_id, updated_at) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM learning_accounts WHERE user_id = ? AND version_id = ?)",
      )
      .bind(userId, next, versionId, now, userId, versionId),
  ];
  for (
    let offset = 0, index = 0;
    offset < compressed.length;
    offset += CHUNK_BYTES, index++
  ) {
    statements.push(
      db
        .prepare(
          "INSERT INTO learning_chunks (user_id, version_id, chunk_index, payload) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM learning_accounts WHERE user_id = ? AND version_id = ?)",
        )
        .bind(
          userId,
          versionId,
          index,
          compressed.subarray(offset, offset + CHUNK_BYTES),
          userId,
          versionId,
        ),
    );
  }
  statements.push(
    db
      .prepare(
        "DELETE FROM learning_chunks WHERE user_id = ? AND version_id IN (SELECT version_id FROM learning_versions WHERE user_id = ? AND revision <= ?) AND EXISTS (SELECT 1 FROM learning_accounts WHERE user_id = ? AND version_id = ?)",
      )
      .bind(userId, userId, next - 20, userId, versionId),
  );
  statements.push(
    db
      .prepare(
        "DELETE FROM learning_versions WHERE user_id = ? AND revision <= ? AND EXISTS (SELECT 1 FROM learning_accounts WHERE user_id = ? AND version_id = ?)",
      )
      .bind(userId, next - 20, userId, versionId),
  );
  const results = await db.batch(statements);
  if (!results[1].meta.changes)
    throw new LearningStoreError(
      "Another device saved first. Reload the account copy and merge your changes.",
      409,
    );
  return { revision: next, updatedAt: now, state };
}

export async function writeAccountBackup(
  db,
  userId,
  input,
  { now = Date.now(), id = crypto.randomUUID() } = {},
) {
  const state = readLearningBackup(input),
    raw = JSON.stringify(state);
  if (Buffer.byteLength(raw) > MAX_LEARNING_BYTES)
    throw new LearningStoreError("That backup is too large.", 413);
  const packed = gzipSync(raw);
  const statements = [
    db
      .prepare(
        "INSERT INTO learning_backups (user_id, id, created_at) VALUES (?, ?, ?)",
      )
      .bind(userId, id, now),
  ];
  for (
    let offset = 0, index = 0;
    offset < packed.length;
    offset += CHUNK_BYTES, index++
  )
    statements.push(
      db
        .prepare(
          "INSERT INTO learning_chunks (user_id, version_id, chunk_index, payload) VALUES (?, ?, ?, ?)",
        )
        .bind(userId, id, index, packed.subarray(offset, offset + CHUNK_BYTES)),
    );
  await db.batch(statements);
  return { id, createdAt: now };
}
export async function readAccountBackup(db, userId, id) {
  const row = await db
    .prepare("SELECT id FROM learning_backups WHERE user_id = ? AND id = ?")
    .bind(userId, id)
    .first();
  if (!row)
    throw new LearningStoreError("That recovery copy was not found.", 404);
  const chunks = await db
    .prepare(
      "SELECT payload FROM learning_chunks WHERE user_id = ? AND version_id = ? ORDER BY chunk_index",
    )
    .bind(userId, id)
    .all();
  return JSON.parse(
    gunzipSync(
      Buffer.concat(chunks.results.map((c) => Buffer.from(c.payload))),
      { maxOutputLength: MAX_LEARNING_BYTES },
    ).toString("utf8"),
  );
}
