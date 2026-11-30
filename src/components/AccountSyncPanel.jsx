import React, { useState } from "react";
import { Button } from "./ui.jsx";
import { studentBuild } from "../app-config.js";
import { isFlashcard } from "../content.js";
const label = (path, state) =>
  path.startsWith("progress/")
    ? `Recall: ${state.entries.find((e) => e.id === path.slice(9))?.arabic ?? "saved word"}`
    : path.startsWith("entries/")
      ? "Word or phrase"
      : path.startsWith("progress/")
        ? "Word recall history"
        : path.startsWith("verbProgress/")
          ? "Grammar history"
          : path === "conversation"
            ? "Chat history"
            : path.startsWith("preferences/")
              ? "Learning preference"
              : path === "notes"
                ? "Class notes"
                : "Saved practice";
const preview = (value) => {
  if (value == null) return "Empty";
  if (typeof value === "boolean") return value ? "On" : "Off";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.slice(0, 160);
  if (value.arabic) return `${value.arabic} — ${value.english}`;
  if (Number.isInteger(value.reviewCount))
    return `${value.reviewCount} ${value.reviewCount === 1 ? "review" : "reviews"} · ${value.status === "Review" ? "needs another look" : value.status === "Practiced" ? "practiced" : "new"}`;
  if (Number.isInteger(value.attempts))
    return `${value.attempts} attempts · ${value.correct} correct`;
  if (value.messages)
    return `${value.messages.length} chat messages · ${value.messages.at(-1)?.content?.slice(0, 90) ?? ""}`;
  if (value.taskIds)
    return `${value.results?.length ?? 0} of ${value.taskIds.length} checks · ${value.completedAt ? "finished" : "in progress"}`;
  if (value.reviewStatus)
    return isFlashcard(value)
      ? "Saved as a flashcard"
      : value.reviewStatus === "rejected"
        ? "Not accepted"
        : "Suggestion";
  if (Array.isArray(value)) return `${value.length} saved items`;
  return "Saved learning information";
};
export function AccountSyncPanel({ sync, exportData }) {
  const [choices, setChoices] = useState({});
  const hosted = sync.account?.mode === "hosted";
  return (
    <section className="settings-section account-sync-panel">
      <h2>{hosted ? "Your account" : "Take your learning with you"}</h2>
      {hosted ? (
        <>
          <p>{sync.account.user.email || "Signed in"}</p>
          <p role="status">
            {
              {
                synced: "Saved to your account",
                saving: "Syncing…",
                checking: "Checking your account…",
                conflict: "A few changes need your choice",
                offline: "Account sync paused; this device copy is kept",
              }[sync.status]
            }
          </p>
          <Button
            variant="secondary"
            onClick={() => sync.sync()}
            disabled={sync.status === "saving"}
          >
            Sync now
          </Button>
        </>
      ) : (
        <p>
          {studentBuild
            ? "Move your library and progress between browsers with a learning backup."
            : "Account sign-in and cross-device sync will be connected later. For now, you can move your full library and progress between browsers with a learning backup."}
        </p>
      )}
      <p>
        Export learning data in the other browser, then import that backup here.
        You can review any conflicting changes before merging.
      </p>
      <label className="account-import">
        Import learning backup
        <input
          type="file"
          accept="application/json,.json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            setChoices({});
            sync.previewImport(file);
          }}
        />
      </label>
      {sync.error && (
        <p role="alert" className="voice-connection-error">
          {sync.error}
        </p>
      )}
      {sync.conflict && (
        <div className="account-merge" aria-label="Review learning data merge">
          {sync.candidate && (
            <p>
              Backup: {sync.candidate.entries.length.toLocaleString()} entries ·{" "}
              {sync.candidate.reviews} word reviews. Combined library:{" "}
              {sync.conflict.state.entries.length.toLocaleString()} entries.
            </p>
          )}
          {sync.conflict.conflicts.map((c) => (
            <fieldset key={c.path}>
              <legend>{label(c.path, sync.conflict.state)}</legend>
              {["device", "account"].map((side) => (
                <label key={side}>
                  <input
                    type="radio"
                    name={c.path}
                    checked={choices[c.path] === side}
                    onChange={() =>
                      setChoices((old) => ({ ...old, [c.path]: side }))
                    }
                  />
                  {side === "device"
                    ? sync.candidate
                      ? "Imported backup"
                      : "This device"
                    : hosted
                      ? "Account copy"
                      : "This browser"}
                  : {preview(c[side])}
                </label>
              ))}
            </fieldset>
          ))}
          <p>
            Choose only where the same item changed differently. Review counts
            are not added blindly. A backup of this browser is downloaded before
            a local merge.
          </p>
          <Button
            onClick={() => sync.resolve(choices)}
            disabled={sync.conflict.conflicts.some((c) => !choices[c.path])}
          >
            {sync.candidate ? "Merge this backup" : "Save chosen merge"}
          </Button>
          {sync.candidate && (
            <button className="text-link" onClick={sync.cancelImport}>
              Cancel import
            </button>
          )}
          <button className="text-link" onClick={exportData}>
            Export this device copy
          </button>
        </div>
      )}
      {hosted && (
        <details
          onToggle={(e) => {
            if (e.currentTarget.open) sync.loadBackups();
          }}
        >
          <summary>Recovery copies</summary>
          <p>
            The account keeps recent saved revisions and original
            imported/conflicting device copies.
          </p>
          {sync.backups.map((b) => (
            <a
              key={b.id}
              href={`/api/account/backups?id=${encodeURIComponent(b.id)}&account=${encodeURIComponent(sync.account.user.id)}`}
              download="noor-recovery-backup.json"
            >
              Download backup · {new Date(b.createdAt).toLocaleString()}
            </a>
          ))}
        </details>
      )}
    </section>
  );
}
