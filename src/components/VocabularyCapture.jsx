import { apiFetch } from "../api.js";
import React, { useEffect, useId, useRef, useState } from "react";
import { Button } from "./ui.jsx";
import "../capture.css";

const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function readPhoto(file, signal) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const abort = () => reader.abort();
    const finish = (callback, value) => {
      signal.removeEventListener("abort", abort);
      callback(value);
    };
    reader.onload = () => finish(resolve, String(reader.result).split(",")[1]);
    reader.onerror = () =>
      finish(
        reject,
        new Error("That photo could not be read. Try another file."),
      );
    reader.onabort = () =>
      finish(reject, new DOMException("Extraction cancelled", "AbortError"));
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      finish(reject, new DOMException("Extraction cancelled", "AbortError"));
      return;
    }
    reader.readAsDataURL(file);
  });
}

export function VocabularyCapture({ onExtract, notify }) {
  const id = useId();
  const [mode, setMode] = useState("text");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [needsConnection, setNeedsConnection] = useState(false);
  const request = useRef(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!photo) {
      setPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function clearFeedback() {
    setError("");
    setStatus("");
    setNeedsConnection(false);
  }

  function selectPhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    clearFeedback();
    if (!PHOTO_TYPES.has(file.type)) {
      setPhoto(null);
      setError("Choose a PNG, JPEG, or WebP photo.");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhoto(null);
      setError("Choose a photo no larger than 3 MB.");
      return;
    }
    if (!file.size) {
      setPhoto(null);
      setError("That photo is empty. Choose another file.");
      return;
    }
    setPhoto(file);
  }

  async function extract(event) {
    event.preventDefault();
    if (
      request.current ||
      (mode === "text" && !text.trim()) ||
      (mode === "photo" && !photo)
    )
      return;
    clearFeedback();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    let timedOut = false;
    const timeout = setTimeout(
      () => {
        timedOut = true;
        controller.abort();
      },
      mode === "notion" ? 15000 : 120000,
    );
    try {
      const body = { ...(title.trim() ? { title: title.trim() } : {}) };
      if (mode === "text") body.text = text.trim();
      else if (mode === "photo") {
        body.image = {
          data: await readPhoto(photo, controller.signal),
          mimeType: photo.type,
          name: photo.name.slice(0, 200),
        };
      }
      if (controller.signal.aborted)
        throw new DOMException("Cancelled", "AbortError");
      const response = await apiFetch(
        mode === "notion"
          ? "/api/vocabulary/notion-snapshot"
          : "/api/vocabulary/extract",
        mode === "notion"
          ? { signal: controller.signal }
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
              signal: controller.signal,
            },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        if (mounted.current)
          setNeedsConnection(
            mode !== "notion" && [401, 403, 503].includes(response.status),
          );
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error.slice(0, 400)
            : mode === "notion"
              ? "The Notion snapshot is not available. Ask your assistant to refresh it, or paste your notes."
              : "Words could not be extracted. Please try again.",
        );
      }
      if (payload?.version !== 1 || !Array.isArray(payload.entries))
        throw new Error("The suggestions could not be read. Please try again.");
      if (!mounted.current || controller.signal.aborted) return;
      await onExtract(payload, { method: mode });
      if (!mounted.current || controller.signal.aborted) return;
      setStatus("Words are ready to preview below before importing.");
      notify?.("Word suggestions are ready to review.");
    } catch (failure) {
      if (!mounted.current) return;
      if (controller.signal.aborted) {
        if (timedOut)
          setError(
            mode === "notion"
              ? "The Notion snapshot took too long to load. Please try again."
              : "Extraction took too long. Try fewer notes or a clearer photo.",
          );
        else
          setStatus(
            mode === "notion"
              ? "Snapshot loading cancelled."
              : "Extraction cancelled. Your notes and photo are still here.",
          );
      } else {
        setError(
          failure instanceof TypeError
            ? "Could not reach Noor’s server. Check the connection and try again."
            : failure.message ||
                "Words could not be extracted. Please try again.",
        );
      }
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) request.current = null;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <section className="vocabulary-capture" aria-labelledby={`${id}-heading`}>
      <div className="capture-intro">
        <h2 id={`${id}-heading`}>Bring in what you’re learning</h2>
        <p>
          Turn class notes or a photo of your words into suggestions to review.
        </p>
      </div>
      <form onSubmit={extract} aria-busy={busy}>
        <div className="capture-modes" role="group" aria-label="Add words from">
          {[
            ["text", "Paste notes"],
            ["photo", "Upload a photo"],
            ["notion", "Notion notes"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              disabled={busy}
              onClick={() => {
                setMode(value);
                clearFeedback();
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {mode !== "notion" && (
          <label className="capture-field">
            Lesson or source title <span>(optional)</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              placeholder="Book 2 · Lesson 6"
              disabled={busy}
            />
          </label>
        )}
        {mode === "text" ? (
          <div className="capture-notes">
            <label className="capture-field" htmlFor={`${id}-notes`}>
              Your notes
            </label>
            <textarea
              id={`${id}-notes`}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                clearFeedback();
              }}
              maxLength={12000}
              rows={6}
              dir="auto"
              placeholder="Paste Arabic words, meanings, or sentences from class…"
              aria-describedby={`${id}-notes-help`}
              disabled={busy}
            />
            <p id={`${id}-notes-help`} className="capture-help">
              Copy text from Notion, or export your page and paste its text
              here.
              <span>{text.length.toLocaleString()} / 12,000</span>
            </p>
          </div>
        ) : mode === "photo" ? (
          <div className="capture-photo">
            <label className="capture-field">
              Photo or screenshot
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={selectPhoto}
                aria-describedby={`${id}-photo-help`}
                disabled={busy}
              />
            </label>
            <p id={`${id}-photo-help`} className="capture-help">
              PNG, JPEG, or WebP · up to 3 MB. Keep the writing clear and in
              focus.
            </p>
            {photo && (
              <div className="capture-photo-preview">
                {previewUrl && (
                  <img src={previewUrl} alt="Your selected class notes" />
                )}
                <div>
                  <p>{photo.name}</p>
                  <button
                    type="button"
                    className="text-link"
                    disabled={busy}
                    onClick={() => {
                      setPhoto(null);
                      clearFeedback();
                    }}
                  >
                    Remove photo
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="capture-notion">
            <h3>Notion snapshot · refreshed by your assistant</h3>
            <p>
              Preview the saved words from your connected personal Notion notes.
              This snapshot does not update automatically.
            </p>
            <p>
              For newer material, paste updated Notion text in{" "}
              <button
                type="button"
                className="text-link"
                disabled={busy}
                onClick={() => {
                  setMode("text");
                  clearFeedback();
                }}
              >
                Paste notes
              </button>
              , or ask your assistant to refresh the snapshot.
            </p>
          </div>
        )}
        {mode !== "notion" && (
          <p className="capture-privacy">
            Your notes/photo are sent to Anthropic to extract suggested words.
            Check them before practice.
          </p>
        )}
        <div className="capture-actions">
          <Button
            type="submit"
            disabled={
              busy ||
              (mode === "text" && !text.trim()) ||
              (mode === "photo" && !photo)
            }
          >
            {mode === "notion"
              ? busy
                ? "Loading Notion words…"
                : "Preview Notion words"
              : busy
                ? "Extracting words…"
                : "Extract words"}
          </Button>
          {busy && (
            <button
              type="button"
              className="text-link"
              onClick={() => request.current?.abort()}
            >
              {mode === "notion" ? "Cancel loading" : "Cancel extraction"}
            </button>
          )}
        </div>
        {error && (
          <div className="capture-error" role="alert">
            <p>{error}</p>
            {needsConnection && (
              <a href="#settings" className="text-link">
                Check Sonnet connection
              </a>
            )}
          </div>
        )}
        <p className="capture-status" role="status">
          {busy
            ? mode === "notion"
              ? "Loading your saved Notion snapshot…"
              : "Noor is reading your words. This may take a moment."
            : status}
        </p>
      </form>
    </section>
  );
}
