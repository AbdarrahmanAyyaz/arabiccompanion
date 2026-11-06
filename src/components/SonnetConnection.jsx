import { apiFetch } from "../api.js";
import React, { useEffect, useRef, useState } from "react";
import { Button } from "./ui.jsx";

export function SonnetConnection({ health, checkConnection }) {
  const [apiKey, setApiKey] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const controller = useRef(null);
  const mounted = useRef(false);
  const selected = health?.provider === "anthropic";
  const connected = selected && health.mode === "live";
  const connectionError = error || (selected && !connected ? health.error : "");

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, []);

  async function connect(event) {
    event.preventDefault();
    if (busy || !apiKey.trim()) return;
    setBusy(true);
    setError("");
    setSuccess("");
    controller.current = new AbortController();
    try {
      const response = await apiFetch("/api/connection/anthropic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: apiKey.trim(),
          ...(workspaceId.trim() ? { workspaceId: workspaceId.trim() } : {}),
        }),
        signal: AbortSignal.any([
          controller.current.signal,
          AbortSignal.timeout(12000),
        ]),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error || "Sonnet could not connect. Please try again.",
        );
      if (result.provider !== "anthropic" || result.mode !== "live")
        throw new Error(
          "Sonnet's connection could not be verified. Please try again.",
        );
      if (!mounted.current) return;
      setSuccess("Sonnet is connected. Your next message will use it.");
      await checkConnection();
    } catch (failure) {
      if (!mounted.current || controller.current.signal.aborted) return;
      setError(
        failure.name === "TimeoutError"
          ? "The connection check took too long. Please try again."
          : failure instanceof TypeError
            ? "The app could not reach its server. Please try again."
            : failure.message || "Sonnet could not connect. Please try again.",
      );
    } finally {
      if (mounted.current) {
        // Credentials stay out of learning state and browser storage.
        setApiKey("");
        setBusy(false);
      }
    }
  }

  return (
    <section className="settings-section sonnet-connection">
      <div className="sonnet-heading">
        <div>
          <h2>Noor’s tutor</h2>
          <p className="muted">
            Sonnet 5.5 · Your class context, carried into conversation.
          </p>
        </div>
        <span
          className={`sonnet-status ${connected ? "connected" : ""}`}
          role="status"
        >
          {busy
            ? "Checking connection…"
            : connected
              ? "Sonnet connected"
              : "Connection needed"}
        </span>
      </div>
      <form className="sonnet-form" onSubmit={connect} aria-busy={busy}>
        <label htmlFor="sonnet-api-key">
          Anthropic API key
          <input
            id="sonnet-api-key"
            type="password"
            name="anthropic-api-key"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={
              connected
                ? "Enter a new key to update your connection"
                : "Paste your key here"
            }
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={1024}
            disabled={busy}
            required
            aria-describedby="sonnet-key-storage"
          />
        </label>
        <p className="sonnet-help" id="sonnet-key-storage">
          Your key is saved privately on this Mac by the app’s server. It is
          never saved with your browser’s learning data or included in exports.
        </p>
        <details className="sonnet-advanced">
          <summary>Workspace settings, if your key requires them</summary>
          <label htmlFor="sonnet-workspace-id">
            Workspace ID (optional)
            <input
              id="sonnet-workspace-id"
              type="text"
              value={workspaceId}
              onChange={(event) => setWorkspaceId(event.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={200}
              disabled={busy}
            />
          </label>
        </details>
        {connectionError && (
          <p className="sonnet-error" role="alert">
            {connectionError}
          </p>
        )}
        {success && (
          <p className="sonnet-success" role="status">
            {success}
          </p>
        )}
        <div className="sonnet-actions">
          <Button type="submit" disabled={busy || !apiKey.trim()}>
            {busy
              ? "Connecting…"
              : connected
                ? "Update Sonnet connection"
                : "Connect Sonnet"}
          </Button>
          <a
            href="https://platform.claude.com/settings/keys"
            target="_blank"
            rel="noopener noreferrer"
          >
            Get an Anthropic API key
          </a>
        </div>
        <p className="sonnet-help">
          Connecting checks your API access. Conversations send your messages
          and selected class context to Anthropic and use its paid API.
        </p>
      </form>
    </section>
  );
}
