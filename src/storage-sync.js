import { STORAGE_KEY, loadStateResult, persistState } from "./storage.js";

// Optimistic stale-tab protection, without a new persisted schema or field merge.
// localStorage has no atomic compare-and-swap: this catches older snapshots and
// delayed events, but is not a transaction across simultaneous writers.
export function persistStateIfCurrent(state, expectedRaw, storage) {
  const current = loadStateResult(storage);
  if (["recovery", "unavailable"].includes(current.status)) return current;
  if (current.raw !== expectedRaw) return { ...current, status: "changed" };
  if (!persistState(state, storage))
    return { status: "failed", raw: expectedRaw };
  return { status: "saved", raw: JSON.stringify(state), state };
}

/** Ignore unrelated/foreign events and never unlock a recovery session.
 * Read the actual current value, not event.newValue: events can be delayed. */
export function readStorageEvent(event, expectedRaw, status, storage) {
  if (
    !event ||
    (event.key !== (storage?.eventKey?.(STORAGE_KEY) ?? STORAGE_KEY) &&
      event.key !== null) ||
    ["recovery", "unavailable"].includes(status)
  )
    return null;
  let target;
  try {
    target = storage ?? globalThis.localStorage;
  } catch {
    return { status: "unavailable", raw: null };
  }
  if (event.storageArea && event.storageArea !== (target.storageArea ?? target))
    return null;
  const current = loadStateResult(target);
  if (current.status === "unavailable") return current;
  return current.raw === expectedRaw ? null : current;
}
