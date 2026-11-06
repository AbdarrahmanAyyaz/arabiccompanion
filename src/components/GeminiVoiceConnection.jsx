import { apiFetch } from "../api.js";
import React, { useEffect, useId, useRef, useState } from "react";
import { Button } from "./ui.jsx";
import "../voice.css";

export function GeminiVoiceConnection({ health, checkConnection }) {
  const id = useId();
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const mounted = useRef(false);
  const request = useRef(null);
  const connected = health?.provider === "gemini" && health.mode === "live";
  const connectionError =
    error || (health?.provider === "gemini" ? health.error : "");

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current?.abort();
    };
  }, []);

  async function connect(event) {
    event.preventDefault();
    if (request.current || !apiKey.trim()) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    setSuccess("");
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 20000);
    try {
      const response = await apiFetch("/api/connection/gemini-voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: apiKey.trim() }),
        signal: controller.signal,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          typeof result?.error === "string"
            ? result.error.slice(0, 400)
            : "Gemini voice could not connect. Please try again.",
        );
      if (result?.provider !== "gemini" || result.mode !== "live")
        throw new Error(
          "Gemini’s voice model access could not be verified. Please try again.",
        );
      if (
        !mounted.current ||
        request.current !== controller ||
        controller.signal.aborted
      )
        return;
      setSuccess(
        "Gemini voice is connected. Model access was checked; your next Listen or microphone action will use it.",
      );
      setApiKey("");
      await checkConnection?.();
    } catch (failure) {
      if (!mounted.current || request.current !== controller) return;
      if (controller.signal.aborted && !timedOut) return;
      setError(
        timedOut
          ? "The Gemini connection check took too long. Please try again."
          : failure instanceof TypeError
            ? "The app could not reach its server. Please try again."
            : failure.message ||
              "Gemini voice could not connect. Please try again.",
      );
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) request.current = null;
      if (mounted.current) {
        setApiKey("");
        setBusy(false);
      }
    }
  }

  return (
    <section
      className="settings-section gemini-voice-connection"
      aria-labelledby={`${id}-heading`}
    >
      <div className="voice-connection-heading">
        <div>
          <h2 id={`${id}-heading`}>Noor’s voice</h2>
          <p>Gemini voice and transcription · Sonnet stays your tutor.</p>
        </div>
        <span
          className={`voice-connection-status ${connected ? "connected" : ""}`}
          role="status"
        >
          {busy
            ? "Checking model access…"
            : connected
              ? "Gemini connected"
              : health?.provider === "browser"
                ? "Using browser voice"
                : health?.mode === "loading"
                  ? "Checking voice…"
                  : "Connection needed"}
        </span>
      </div>
      <form
        className="voice-connection-form"
        onSubmit={connect}
        aria-busy={busy}
      >
        <label htmlFor={`${id}-key`}>
          Gemini API key
          <input
            id={`${id}-key`}
            type="password"
            value={apiKey}
            onChange={(event) => {
              setApiKey(event.target.value);
              setError("");
              setSuccess("");
            }}
            placeholder={
              connected
                ? "Enter a new key to update your voice connection"
                : "Paste your key here"
            }
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={1024}
            required
            disabled={busy}
            aria-describedby={`${id}-storage`}
          />
        </label>
        <p className="voice-connection-help" id={`${id}-storage`}>
          Paste the full key from Google AI Studio; AQ. authorization keys are
          supported. Your key is saved privately on this Mac by the app’s
          server. It stays out of browser learning data and exports, and clears
          from this field after each attempt.
        </p>
        {connectionError && (
          <p className="voice-connection-error" role="alert">
            {connectionError}
          </p>
        )}
        {success && (
          <p className="voice-connection-success" role="status">
            {success}
          </p>
        )}
        <div className="voice-connection-actions">
          <Button type="submit" disabled={busy || !apiKey.trim()}>
            {busy
              ? "Connecting…"
              : connected
                ? "Update Gemini voice"
                : "Connect Gemini voice"}
          </Button>
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
          >
            Get a Gemini API key
          </a>
        </div>
        <p className="voice-connection-help">
          Connecting checks your key and model access. Read-aloud sends the
          selected text to Google; transcription sends your recording to Google.
          These use the paid Gemini API. Recordings are limited to one minute,
          and you review the transcript before sending it to Sonnet.
        </p>
        {connected && (health.ttsModel || health.sttModel) && (
          <details className="voice-connection-models">
            <summary>Voice models</summary>
            {health.ttsModel && <p>Read-aloud: {health.ttsModel}</p>}
            {health.sttModel && <p>Transcription: {health.sttModel}</p>}
          </details>
        )}
      </form>
    </section>
  );
}
