import test from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  STORAGE_KEY,
  persistState,
  loadStateResult,
} from "../src/storage.js";
import {
  persistStateIfCurrent,
  readStorageEvent,
} from "../src/storage-sync.js";

function memory(state = defaults()) {
  const items = new Map([[STORAGE_KEY, JSON.stringify(state)]]);
  let writes = 0;
  return {
    items,
    get writes() {
      return writes;
    },
    getItem(key) {
      return items.get(key) ?? null;
    },
    setItem(key, value) {
      writes++;
      items.set(key, String(value));
    },
  };
}
function imported(state) {
  const additions = Array.from({ length: 617 }, (_, index) => ({
    ...state.entries[0],
    id: `notion-added-${index}`,
    arabic: `كَلِمَةٌ ${index}`,
    english: `imported sense ${index}`,
    reviewStatus: "pending",
  }));
  return {
    ...state,
    entries: [...state.entries, ...additions],
    collections: state.collections.map((collection, index) =>
      index
        ? collection
        : {
            ...collection,
            entryIds: [
              ...collection.entryIds,
              ...additions.map((entry) => entry.id),
            ],
          },
    ),
  };
}
test("a stale chat/progress save cannot replace a 617-entry import even before its storage event arrives", () => {
  const original = defaults(),
    storage = memory(original);
  const stale = loadStateResult(storage);
  const latest = imported(original);
  assert.equal(persistState(latest, storage), true);
  const afterImport = storage.getItem(STORAGE_KEY),
    writes = storage.writes;
  const localCandidate = { ...stale.state, reviews: stale.state.reviews + 1 };
  const result = persistStateIfCurrent(localCandidate, stale.raw, storage);
  assert.equal(result.status, "changed");
  assert.equal(result.state.entries.length, original.entries.length + 617);
  assert.equal(storage.getItem(STORAGE_KEY), afterImport);
  assert.equal(storage.writes, writes, "rejected stale changes never write");
  assert.equal(
    localCandidate.reviews,
    stale.state.reviews + 1,
    "local candidate remains available for export",
  );
});

test("a valid external save can refresh a clean tab without writing back or trusting stale event contents", () => {
  const storage = memory(),
    before = loadStateResult(storage);
  const next = imported(before.state);
  persistState(next, storage);
  const writes = storage.writes;
  const result = readStorageEvent(
    {
      key: STORAGE_KEY,
      storageArea: storage,
      newValue: "stale or invalid event body",
    },
    before.raw,
    "ready",
    storage,
  );
  assert.equal(result.status, "ready");
  assert.equal(result.state.entries.length, next.entries.length);
  assert.equal(storage.writes, writes);
  assert.equal(
    readStorageEvent(
      { key: STORAGE_KEY, storageArea: storage },
      result.raw,
      "ready",
      storage,
    ),
    null,
    "a delayed event for the acknowledged value is ignored",
  );
  const saved = persistStateIfCurrent(
    { ...result.state, reviews: 1 },
    result.raw,
    storage,
  );
  assert.equal(saved.status, "saved");
  assert.equal(JSON.parse(saved.raw).entries.length, next.entries.length);
});

test("foreign keys, backup writes and sessionStorage events cannot replace learning state", () => {
  const storage = memory(),
    baseline = loadStateResult(storage);
  storage.setItem(STORAGE_KEY, JSON.stringify(imported(baseline.state)));
  for (const event of [
    { key: "unrelated", storageArea: storage },
    { key: `${STORAGE_KEY}:backup:recovery`, storageArea: storage },
    { key: STORAGE_KEY, storageArea: memory() },
  ])
    assert.equal(readStorageEvent(event, baseline.raw, "ready", storage), null);
});

test("malformed or unknown external data enters recovery and never permits an automatic save", () => {
  for (const raw of [
    "{broken",
    JSON.stringify({ version: 999 }),
    JSON.stringify({ ...defaults(), entries: false }),
  ]) {
    const storage = memory(),
      baseline = loadStateResult(storage);
    storage.setItem(STORAGE_KEY, raw);
    const writes = storage.writes;
    const event = readStorageEvent(
      { key: STORAGE_KEY, storageArea: storage },
      baseline.raw,
      "ready",
      storage,
    );
    assert.equal(event.status, "recovery");
    assert.equal(event.raw, raw);
    assert.equal(
      persistStateIfCurrent(baseline.state, baseline.raw, storage).status,
      "recovery",
    );
    assert.equal(storage.getItem(STORAGE_KEY), raw);
    assert.equal(storage.writes, writes);
  }
});

test("events cannot unlock a recovery/unavailable tab or overwrite a deleted save", () => {
  const storage = memory(),
    baseline = loadStateResult(storage);
  storage.setItem(STORAGE_KEY, JSON.stringify(imported(baseline.state)));
  const event = { key: STORAGE_KEY, storageArea: storage };
  for (const status of ["recovery", "unavailable"])
    assert.equal(readStorageEvent(event, baseline.raw, status, storage), null);
  storage.items.delete(STORAGE_KEY);
  const writes = storage.writes;
  const cleared = readStorageEvent(
    { key: null, storageArea: storage },
    baseline.raw,
    "ready",
    storage,
  );
  assert.equal(
    cleared.raw,
    null,
    "clearing storage is surfaced for explicit attention",
  );
  assert.equal(
    persistStateIfCurrent(baseline.state, baseline.raw, storage).status,
    "changed",
  );
  assert.equal(storage.getItem(STORAGE_KEY), null);
  assert.equal(storage.writes, writes);
});

test("unavailable storage and quota failures preserve the local candidate and baseline", () => {
  const state = defaults();
  const blocked = {
    getItem() {
      throw new Error("denied");
    },
  };
  assert.equal(
    readStorageEvent(
      { key: STORAGE_KEY, storageArea: blocked },
      null,
      "ready",
      blocked,
    ).status,
    "unavailable",
  );
  assert.equal(
    persistStateIfCurrent(state, null, blocked).status,
    "unavailable",
  );
  const storage = memory(),
    raw = storage.getItem(STORAGE_KEY);
  storage.setItem = () => {
    throw new Error("quota");
  };
  assert.equal(
    persistStateIfCurrent({ ...state, reviews: 1 }, raw, storage).status,
    "failed",
  );
  assert.equal(storage.getItem(STORAGE_KEY), raw);
});
