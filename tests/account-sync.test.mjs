import test from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  STORAGE_KEY,
  persistState,
  loadStateResult,
} from "../src/storage.js";
import {
  mergeLearningStates,
  readLearningBackup,
} from "../src/learning-merge.js";
import { accountStorage } from "../src/account-storage.js";
import { readStorageEvent } from "../src/storage-sync.js";
import {
  writeAccountState,
  readAccountState,
  writeAccountBackup,
  readAccountBackup,
} from "../cloud/learning-store.mjs";
import { handleHostedRequest } from "../cloud/hosted-api.mjs";
import { createTestD1 } from "./helpers/d1.mjs";
import { startConversation } from "../src/conversations.js";
const copy = (value) => structuredClone(value);
const progress = (n) => ({
  status: "Practiced",
  reviewCount: n,
  lastReviewedAt: n * 100,
});
test("reimporting an identical legacy backup does not manufacture duplicate chat archives", () => {
  const old = defaults();
  old.chat = [
    { role: "user", content: "مرحبا" },
    { role: "assistant", content: "أهلا" },
  ];
  delete old.chatSession;
  const a = readLearningBackup(old),
    b = readLearningBackup(old);
  assert.equal(a.chatArchive[0].id, b.chatArchive[0].id);
  assert.equal(
    mergeLearningStates(defaults(), a, b).state.chatArchive.length,
    1,
  );
});
test("three-way merge unions disjoint senses and grades without doubling replayed counts", () => {
  const b = defaults(),
    l = copy(b),
    r = copy(b);
  l.entries.push({
    ...copy(b.entries[0]),
    id: "device-word",
    arabic: "عِلْمٌ",
    english: "knowledge",
  });
  l.collections[0].entryIds.push("device-word");
  r.entries.push({
    ...copy(b.entries[0]),
    id: "account-word",
    arabic: "عَلَمٌ",
    english: "flag",
  });
  r.collections[0].entryIds.push("account-word");
  l.progress.feel = progress(1);
  l.reviews = 1;
  r.progress.happy = progress(2);
  r.reviews = 2;
  const m = mergeLearningStates(b, l, r);
  assert.equal(m.conflicts.length, 0);
  assert.equal(m.state.entries.length, 14);
  assert.equal(m.state.reviews, 3);
  assert.equal(mergeLearningStates(b, m.state, m.state).state.reviews, 3);
});
test("competing counters, notes, and approval against an edited sense require choices", () => {
  const b = defaults();
  b.entries[0].reviewStatus = "pending";
  const l = copy(b),
    r = copy(b);
  l.progress.feel = progress(1);
  r.progress.feel = progress(2);
  l.notes = "Device notes";
  r.notes = "Account notes";
  l.entries[0].reviewStatus = "personal";
  r.entries[0].english = "changed sense";
  const m = mergeLearningStates(b, l, r);
  assert.ok(m.conflicts.some((c) => c.path === "progress/feel"));
  assert.ok(m.conflicts.some((c) => c.path === "notes"));
  assert.ok(m.conflicts.some((c) => c.path.startsWith("entries/")));
  const resolved = mergeLearningStates(
    b,
    l,
    r,
    Object.fromEntries(m.conflicts.map((c) => [c.path, "device"])),
  );
  assert.equal(resolved.conflicts.length, 0);
  assert.equal(resolved.state.progress.feel.reviewCount, 1);
});
test("provenance-only updates preserve acceptance while unilateral rejection is respected", () => {
  const b = defaults();
  b.entries[0].reviewStatus = "pending";
  const l = copy(b),
    r = copy(b);
  l.entries[0].reviewStatus = "personal";
  r.entries[0].source.revision = "2026-11-06";
  const m = mergeLearningStates(b, l, r);
  assert.equal(m.conflicts.length, 0);
  assert.equal(m.state.entries[0].reviewStatus, "personal");
  assert.equal(m.state.entries[0].source.revision, "2026-11-06");
  const next = copy(m.state);
  next.entries[0].reviewStatus = "rejected";
  assert.equal(
    mergeLearningStates(m.state, next, m.state).state.entries[0].reviewStatus,
    "rejected",
  );
});
test("local edits made during a cloud request rebase without undoing remote changes", () => {
  const b = defaults(),
    l = copy(b),
    r = copy(b);
  r.notes = "Remote notes";
  l.preferences.darkMode = true;
  const saved = mergeLearningStates(b, l, r).state;
  const later = copy(l);
  later.progress.happy = progress(1);
  later.reviews = 1;
  const rebase = mergeLearningStates(l, later, saved);
  assert.equal(rebase.conflicts.length, 0);
  assert.equal(rebase.state.notes, "Remote notes");
  assert.equal(rebase.state.reviews, 1);
});
test("starting a new chat while another device continues the old chat preserves both valid histories", () => {
  let b = defaults();
  const target = {
    provider: "anthropic",
    model: "test-model",
    collectionId: "personal-tutor",
    collectionTitle: "Arabic tutor",
  };
  b = { ...b, ...startConversation(b, target, { id: "old-chat", now: 1 }) };
  b.chat = [
    { role: "user", content: "مرحبا" },
    { role: "assistant", content: "أهلا" },
  ];
  const l = {
    ...copy(b),
    ...startConversation(b, target, { id: "new-chat", now: 2 }),
  };
  l.chat = [{ role: "user", content: "New topic" }];
  const r = copy(b);
  r.chat.push({ role: "user", content: "Continue" });
  for (const side of ["device", "account"]) {
    const result = mergeLearningStates(b, l, r, { conversation: side });
    assert.equal(result.conflicts.length, 0);
    assert.doesNotThrow(() => readLearningBackup(result.state));
    assert.ok(
      result.state.chatArchive.some((a) =>
        a.messages.some(
          (m) => m.content === (side === "device" ? "Continue" : "New topic"),
        ),
      ),
    );
  }
});
test("invalid versions and duplicate entries cannot replace an account state", () => {
  assert.throws(() => readLearningBackup({ ...defaults(), version: 999 }));
  const state = defaults();
  state.entries.push(copy(state.entries[0]));
  assert.throws(() => readLearningBackup(state));
});
test("account caches and external storage events cannot cross user boundaries", () => {
  const values = new Map(),
    raw = {
      getItem: (k) => values.get(k) ?? null,
      setItem: (k, v) => values.set(k, v),
      removeItem: (k) => values.delete(k),
    };
  const a = accountStorage("alice", raw),
    b = accountStorage("bob", raw),
    s = defaults();
  s.notes = "Alice private notes";
  assert.ok(persistState(s, a));
  assert.equal(loadStateResult(b).raw, null);
  assert.equal(
    readStorageEvent(
      { key: a.eventKey(STORAGE_KEY), storageArea: raw },
      null,
      "ready",
      b,
    ),
    null,
  );
  assert.equal(
    readStorageEvent(
      { key: a.eventKey(STORAGE_KEY), storageArea: raw },
      null,
      "ready",
      a,
    ).state.notes,
    s.notes,
  );
});
test("D1 rejects stale writes and isolates account state, revisions and recovery copies", async () => {
  const db = createTestD1();
  try {
    const s = defaults();
    s.notes = "First private version";
    assert.equal((await writeAccountState(db, "alice", 0, s)).revision, 1);
    assert.equal((await readAccountState(db, "bob")).state, null);
    await assert.rejects(
      writeAccountState(db, "alice", 0, { ...s, notes: "Stale" }),
      (e) => e.status === 409,
    );
    assert.equal((await readAccountState(db, "alice")).state.notes, s.notes);
    await writeAccountState(db, "alice", 1, { ...s, notes: "Second" });
    assert.equal((await readAccountState(db, "alice", 1)).state.notes, s.notes);
    const backup = await writeAccountBackup(db, "alice", s);
    assert.equal(
      (await readAccountBackup(db, "alice", backup.id)).notes,
      s.notes,
    );
    await assert.rejects(
      readAccountBackup(db, "bob", backup.id),
      (e) => e.status === 404,
    );
  } finally {
    db.close();
  }
});
test("compression and chunks preserve a state beyond D1's single-value size", async () => {
  const db = createTestD1();
  try {
    const s = defaults();
    s.notes = "ملاحظات ".repeat(200000);
    await writeAccountState(db, "alice", 0, s);
    assert.equal((await readAccountState(db, "alice")).state.notes, s.notes);
  } finally {
    db.close();
  }
});
test("hosted APIs reject missing identity, account changes and cross-origin writes", async () => {
  const DB = createTestD1();
  try {
    const options = {
      authenticate: async (request) => {
        const id = request.headers.get("test-user");
        return id ? { id } : null;
      },
    };
    const handle = (request) => handleHostedRequest(request, { DB }, options);
    let response = await handle(
      new Request("https://noor.test/api/account/state"),
    );
    assert.equal(response.status, 401);
    const headers = {
      "test-user": "alice",
      "X-Noor-Account": "alice",
      "Content-Type": "application/json",
      Origin: "https://attacker.test",
    };
    const body = JSON.stringify({
      revision: 0,
      state: { ...defaults(), notes: "Alice" },
      userId: "bob",
    });
    response = await handle(
      new Request("https://noor.test/api/account/state", {
        method: "PUT",
        headers,
        body,
      }),
    );
    assert.equal(response.status, 403);
    headers.Origin = "https://noor.test";
    response = await handle(
      new Request("https://noor.test/api/account/state", {
        method: "PUT",
        headers,
        body,
      }),
    );
    assert.equal(response.status, 200);
    assert.equal((await readAccountState(DB, "bob")).state, null);
    response = await handle(
      new Request("https://noor.test/api/account/state", {
        headers: { "test-user": "bob", "X-Noor-Account": "alice" },
      }),
    );
    assert.equal(response.status, 401);
    response = await handle(
      new Request("https://noor.test/api/account/state", {
        headers: {
          "test-user": "alice",
          "X-Noor-Account": "alice",
          "If-None-Match": '"1"',
        },
      }),
    );
    assert.equal(response.status, 304);
    response = await handleHostedRequest(
      new Request("https://noor.test/api/account/state", {
        headers: {
          "oai-authenticated-user-id": "alice",
          "X-Noor-Account": "alice",
        },
      }),
      { DB },
    );
    assert.equal(response.status, 401);
  } finally {
    DB.close();
  }
});
