import { useCallback, useEffect, useRef, useState } from "react";
import { defaults } from "./storage.js";
import { mergeLearningStates, readLearningBackup } from "./learning-merge.js";
import { apiFetch } from "./api.js";

export const ACCOUNT_META = "noor-account-sync:v1";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export async function stateHash(state) {
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
export async function accountRequest(path, options = {}) {
  const response = await apiFetch(path, {
    ...options,
    signal: options.signal ?? AbortSignal.timeout(20000),
  });
  if (response.status === 304) return { unchanged: true };
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(
      body.error || "Account sync is unavailable. Your device copy is kept.",
    );
    error.status = response.status;
    throw error;
  }
  return body;
}
export function useAccountSync({
  account,
  store,
  data,
  getCurrent,
  adopt,
  update,
  blocked,
  backupLocal,
}) {
  const enabled = account?.mode === "hosted" && !blocked;
  const [status, setStatus] = useState(enabled ? "checking" : "local");
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(null);
  const [candidate, setCandidate] = useState(null);
  const [backups, setBackups] = useState([]);
  const latest = useRef(data);
  latest.current = data;
  const current = useCallback(
    () => getCurrent?.() ?? latest.current,
    [getCurrent],
  );
  const ack = useRef(account?.ack ?? { revision: 0, state: defaults() });
  const busy = useRef(false),
    mounted = useRef(true),
    controller = useRef(null);
  const conflictBase = useRef(null),
    followup = useRef(null);
  const acknowledge = useCallback(
    async (saved, snapshot) => {
      ack.current = { revision: saved.revision, state: snapshot };
      try {
        store.setItem(
          ACCOUNT_META,
          JSON.stringify({
            revision: saved.revision,
            hash: await stateHash(snapshot),
          }),
        );
      } catch {
        /* Account remains authoritative if cache quota is reached. */
      }
    },
    [store],
  );
  const sync = useCallback(
    async (resolutions = {}, expectedConflictRevision) => {
      if (!enabled || busy.current) return;
      busy.current = true;
      const job = new AbortController();
      controller.current = job;
      let succeeded = false;
      setStatus("saving");
      setError("");
      try {
        const local = current();
        const clean = same(local, ack.current.state);
        const remote = await accountRequest("/api/account/state", {
          signal: job.signal,
          headers: clean
            ? { "If-None-Match": `"${ack.current.revision}"` }
            : {},
        });
        if (remote.unchanged) {
          setStatus("synced");
          succeeded = true;
          return;
        }
        if (
          expectedConflictRevision !== undefined &&
          expectedConflictRevision !== remote.revision
        )
          throw new Error(
            "The account changed again. Review the latest versions before merging.",
          );
        const base = conflictBase.current ?? ack.current.state;
        const result = mergeLearningStates(
          base,
          local,
          remote.state ?? defaults(),
          resolutions,
        );
        if (result.conflicts.length) {
          conflictBase.current = base;
          setConflict({ ...result, revision: remote.revision, kind: "sync" });
          setStatus("conflict");
          return;
        }
        if (expectedConflictRevision !== undefined)
          await accountRequest("/api/account/backups", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ state: local }),
            signal: job.signal,
          });
        let saved = remote;
        if (!same(result.state, remote.state ?? defaults())) {
          saved = await accountRequest("/api/account/state", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              revision: remote.revision,
              state: result.state,
            }),
            signal: job.signal,
          });
        }
        if (!mounted.current) return;
        await acknowledge(saved, result.state);
        const rebased =
          current() === local
            ? { state: result.state, conflicts: [] }
            : mergeLearningStates(local, current(), result.state);
        if (rebased.conflicts.length) {
          conflictBase.current = local;
          setConflict({ ...rebased, revision: saved.revision, kind: "sync" });
          setStatus("conflict");
          return;
        }
        conflictBase.current = null;
        if (!same(current(), rebased.state)) adopt(rebased.state);
        setConflict(null);
        setStatus("synced");
        succeeded = true;
      } catch (failure) {
        if (!mounted.current || job.signal.aborted) return;
        setError(
          failure.status === 409
            ? "Another device saved first. Choose Sync now to merge the latest copy."
            : failure.message,
        );
        setStatus("offline");
      } finally {
        busy.current = false;
        if (
          succeeded &&
          mounted.current &&
          !conflictBase.current &&
          !same(current(), ack.current.state)
        ) {
          clearTimeout(followup.current);
          followup.current = setTimeout(() => sync(), 750);
        }
      }
    },
    [enabled, acknowledge, adopt, current],
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
      clearTimeout(followup.current);
    };
  }, []);
  useEffect(() => {
    if (!enabled || conflict) return;
    const timeout = setTimeout(() => sync(), 750);
    return () => clearTimeout(timeout);
  }, [data, enabled, conflict, sync]);
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => {
      if (document.visibilityState === "visible" && !conflict) sync();
    };
    const timer = setInterval(refresh, 15000);
    addEventListener("focus", refresh);
    addEventListener("online", refresh);
    return () => {
      clearInterval(timer);
      removeEventListener("focus", refresh);
      removeEventListener("online", refresh);
    };
  }, [enabled, conflict, sync]);
  async function previewImport(file) {
    setError("");
    if (!file || file.size > 8 * 1024 * 1024) {
      setError("Choose a learning backup up to 8 MB.");
      return;
    }
    try {
      const state = readLearningBackup(JSON.parse(await file.text()));
      setCandidate(state);
      const result = mergeLearningStates(defaults(), state, current());
      setConflict({ ...result, kind: "import" });
    } catch (failure) {
      setError(
        failure.message ||
          "That backup could not be read. Nothing was changed.",
      );
    }
  }
  async function confirmImport(resolutions = {}) {
    if (!candidate || busy.current) return;
    const captured = current();
    const merged = mergeLearningStates(
      defaults(),
      candidate,
      captured,
      resolutions,
    );
    if (merged.conflicts.length) {
      setConflict({ ...merged, kind: "import" });
      return;
    }
    busy.current = true;
    setError("");
    try {
      if (enabled) {
        for (const state of [candidate, captured])
          await accountRequest("/api/account/backups", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ state }),
          });
      } else backupLocal?.(captured);
      if (!update(() => merged.state, captured)) {
        setConflict({
          ...mergeLearningStates(defaults(), candidate, current()),
          kind: "import",
        });
        setError(
          "This device changed while the backup was being prepared. Review the refreshed merge.",
        );
        return;
      }
      setCandidate(null);
      setConflict(null);
      setStatus(enabled ? "checking" : "local");
    } catch (failure) {
      setError(failure.message);
    } finally {
      busy.current = false;
    }
  }
  async function loadBackups() {
    try {
      const result = await accountRequest("/api/account/backups");
      setBackups(result.backups);
    } catch (failure) {
      setError(failure.message);
    }
  }
  return {
    account,
    status,
    error,
    conflict,
    candidate,
    backups,
    previewImport,
    confirmImport,
    loadBackups,
    sync,
    resolve: (resolutions) =>
      conflict?.kind === "import"
        ? confirmImport(resolutions)
        : sync(resolutions, conflict?.revision),
    cancelImport: () => {
      setCandidate(null);
      setConflict(null);
    },
  };
}
