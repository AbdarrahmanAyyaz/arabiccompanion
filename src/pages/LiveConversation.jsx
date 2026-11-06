import { apiFetch } from "../api.js";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLiveConversation } from "../live-audio.js";
import { createAnamOutputFactory } from "../anam-avatar.js";
import { getLearningEvidence, selectTutorWords } from "../content.js";
import {
  makeLiveSession,
  saveLiveReview,
  saveLiveSession,
} from "../live-history.js";
import { Icon } from "../icons.jsx";
import "../live-conversation.css";

const epoch = (value) =>
  typeof value === "number" ? value : Date.parse(value);
const clock = (ms) => {
  const seconds = Math.max(0, Math.floor((ms || 0) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};
function Paragraphs({ text }) {
  return String(text || "")
    .split(/\n+/)
    .filter(Boolean)
    .map((line, index) => (
      <p
        key={index}
        dir="auto"
        className={
          /^[^\p{L}]*\p{Script=Arabic}/u.test(line)
            ? "live-text-arabic"
            : undefined
        }
      >
        {line}
      </p>
    ));
}
function CallIcon({ captions = false }) {
  return captions ? (
    <svg
      width="30"
      height="30"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M7 9h10M7 13h6" />
    </svg>
  ) : (
    <svg
      width="29"
      height="29"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M2.2 12.2c5.5-5.2 14.1-5.2 19.6 0 .3.3.4.7.3 1.1l-.7 3a1 1 0 0 1-1.1.8l-4.1-.7a1 1 0 0 1-.8-1v-2.1a12.1 12.1 0 0 0-6.8 0v2.1a1 1 0 0 1-.8 1l-4.1.7a1 1 0 0 1-1.1-.8l-.7-3c-.1-.4 0-.8.3-1.1Z" />
    </svg>
  );
}
function reviewBody(session, context) {
  let limited = session.truncated === true;
  let turns = session.transcript
    .filter((turn) => turn.text?.trim())
    .slice(-24)
    .map((turn) => {
      if (turn.text.length > 2000) limited = true;
      return {
        role: turn.role,
        text: turn.text.slice(0, 2000),
        interrupted: turn.interrupted === true,
      };
    });
  if (session.transcript.length > turns.length) limited = true;
  let total = turns.reduce((sum, turn) => sum + turn.text.length, 0);
  while (total > 12000 && turns.length > 1) {
    total -= turns.shift().text.length;
    limited = true;
  }
  // A long assistant ending must not silently displace every learner turn.
  if (!turns.some((turn) => turn.role === "user")) {
    const user = [...session.transcript]
      .reverse()
      .find((turn) => turn.role === "user" && turn.text.trim());
    if (user) {
      turns = [
        {
          role: "user",
          text: user.text.slice(0, 2000),
          interrupted: user.interrupted === true,
        },
        ...turns.slice(-4),
      ];
      limited = true;
    }
  }
  return {
    ...context,
    transcript: turns,
    contextLimited: limited || context.contextLimited === true,
  };
}

export function LiveConversation({
  data,
  update,
  navigate,
  notify,
  requestWord,
}) {
  const [captions, setCaptions] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [result, setResult] = useState(null);
  const [finished, setFinished] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewLimited, setReviewLimited] = useState(false);
  const [liveStatus, setLiveStatus] = useState({ mode: "loading" });
  const [statusRequest, setStatusRequest] = useState(0);
  const [avatarStatus, setAvatarStatus] = useState({ mode: "loading" });
  const [callMode, setCallMode] = useState("animated");
  const [videoReady, setVideoReady] = useState(false);
  const avatarVideoRef = useRef(null),
    choseMode = useRef(false);
  const animated = callMode === "animated";
  const anamFactory = useMemo(
    () =>
      createAnamOutputFactory({ videoElement: () => avatarVideoRef.current }),
    [],
  );
  const mounted = useRef(false),
    reviewJob = useRef(null),
    starting = useRef(false),
    callContext = useRef(null),
    hadConnected = useRef(false);
  const latest = useRef({ data, update });
  latest.current = { data, update };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      reviewJob.current?.abort();
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    setLiveStatus({ mode: "loading" });
    apiFetch("/api/live/status", { signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok || !["live", "unavailable"].includes(payload.mode))
          throw new Error("Live voice status could not be checked.");
        if (!controller.signal.aborted) setLiveStatus(payload);
      })
      .catch(() => {
        if (mounted.current && !controller.signal.aborted)
          setLiveStatus({
            mode: "unavailable",
            error:
              "Live voice could not be reached. Retry the connection or check Settings.",
          });
      })
      .finally(() => clearTimeout(timeout));
    // Timeout remains visible instead of leaving a permanent loading state.
    controller.signal.addEventListener(
      "abort",
      () => {
        if (mounted.current)
          setLiveStatus((current) =>
            current.mode === "loading"
              ? {
                  mode: "unavailable",
                  error: "Checking live voice took too long. Please retry.",
                }
              : current,
          );
      },
      { once: true },
    );
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [statusRequest]);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    apiFetch("/api/avatar/status", { signal: controller.signal })
      .then(async (response) => {
        const value = await response.json();
        if (!response.ok || value.provider !== "anam")
          throw new Error("Unavailable");
        if (!controller.signal.aborted) {
          setAvatarStatus(value);
          if (!choseMode.current && value.mode === "ready")
            setCallMode("animated");
        }
      })
      .catch(() => {
        if (mounted.current)
          setAvatarStatus({
            mode: "unavailable",
            error:
              "Noor’s animation could not be checked. Use voice-only or check Settings.",
          });
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, []);
  function contextFor(state) {
    return {
      notes: (state.notes || "").slice(0, 6000),
      words: selectTutorWords(state, "", 24, { scope: "all" }),
      level: state.level,
      learningEvidence: getLearningEvidence(state),
      collection: { id: "all-flashcards", title: "My flashcards" },
      contextLimited: (state.notes || "").length > 6000,
    };
  }
  const requestReview = useCallback(async (session, context) => {
    reviewJob.current?.abort();
    const controller = new AbortController();
    reviewJob.current = controller;
    const timeout = setTimeout(() => controller.abort("timeout"), 120000);
    const payload = reviewBody(session, context);
    setReviewing(true);
    setReviewError("");
    setReviewLimited(payload.contextLimited);
    try {
      const response = await apiFetch("/api/live/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const reply = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok)
        throw new Error(
          typeof reply?.error === "string"
            ? reply.error.slice(0, 500)
            : "The after-call review could not be prepared.",
        );
      if (
        reply?.provider !== "anthropic" ||
        reply.mode !== "live" ||
        typeof reply.content !== "string" ||
        !reply.content.trim() ||
        typeof reply.model !== "string" ||
        reply.content.length > 16000
      )
        throw new Error("The after-call review was incomplete. Please retry.");
      if (!mounted.current || reviewJob.current !== controller) return;
      const createdAt = Date.now();
      latest.current.update((state) =>
        saveLiveReview(state, session.id, reply, createdAt),
      );
      setResult((current) =>
        current?.id === session.id
          ? {
              ...current,
              review: {
                content: reply.content,
                provider: reply.provider,
                model: reply.model,
                createdAt,
              },
            }
          : current,
      );
      setReviewLimited(payload.contextLimited || reply.contextLimited === true);
    } catch (failure) {
      if (
        mounted.current &&
        reviewJob.current === controller &&
        (!controller.signal.aborted || controller.signal.reason === "timeout")
      )
        setReviewError(
          controller.signal.aborted
            ? "The review took too long. Your transcript is kept; you can retry."
            : failure instanceof TypeError
              ? "The review service could not be reached. Your transcript is kept."
              : failure.message,
        );
    } finally {
      clearTimeout(timeout);
      if (mounted.current && reviewJob.current === controller) {
        setReviewing(false);
        reviewJob.current = null;
      }
    }
  }, []);
  const onEnd = useCallback(
    (raw) => {
      const saved = makeLiveSession(raw);
      if (saved) latest.current.update((state) => saveLiveSession(state, raw));
      if (!mounted.current) return;
      if (!saved && !(raw.durationMs > 0) && !hadConnected.current) {
        setFinished(false);
        return;
      }
      setFinished(true);
      setResult(saved);
      if (saved)
        void requestReview(
          saved,
          callContext.current || contextFor(latest.current.data),
        );
    },
    [requestReview],
  );
  const live = useLiveConversation({
    onEnd,
    notify,
    outputFactory: animated ? anamFactory : undefined,
  });
  useEffect(() => {
    if (["listening", "thinking", "speaking"].includes(live.phase))
      hadConnected.current = true;
  }, [live.phase]);
  useEffect(() => {
    if (!live.active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [live.active]);
  async function start() {
    if (starting.current || live.active) return;
    if (animated && avatarStatus.mode !== "ready") return;
    starting.current = true;
    hadConnected.current = false;
    setVideoReady(false);
    reviewJob.current?.abort();
    reviewJob.current = null;
    setReviewing(false);
    setReviewError("");
    setResult(null);
    setFinished(false);
    setReviewLimited(false);
    const context = contextFor(latest.current.data);
    callContext.current = context;
    try {
      await live.start(context);
    } finally {
      starting.current = false;
    }
  }
  function back() {
    live.end("navigation");
    reviewJob.current?.abort();
    navigate("talk");
  }
  function openRecent(item) {
    callContext.current = null;
    reviewJob.current?.abort();
    reviewJob.current = null;
    setReviewing(false);
    setReviewError("");
    setReviewLimited(item.truncated);
    setResult(item);
    setFinished(true);
  }
  const elapsed = result
    ? result.durationMs
    : live.session?.startedAt
      ? now - epoch(live.session.startedAt)
      : 0;
  const status =
    live.phase === "speaking"
      ? "Noor is speaking…"
      : live.phase === "thinking"
        ? "Let me think…"
        : live.phase === "listening"
          ? live.muted
            ? "Microphone muted."
            : "I’m listening…"
          : ["starting", "connecting"].includes(live.phase)
            ? "Connecting to Noor…"
            : "Ready when you are.";
  const lastCaption =
    live.interimTranscript || live.transcript.at(-1)?.text || "";
  const connected = ["listening", "thinking", "speaking"].includes(live.phase);
  return (
    <main
      id="main"
      tabIndex={-1}
      className={`live-screen${finished ? " live-screen--review" : ""}`}
      aria-label="Live conversation with Noor"
    >
      <header className="live-header">
        <button type="button" className="live-back" onClick={back}>
          <Icon name="chevron" size={24} />
          <span>Back</span>
        </button>
        <h1>Talk with Noor</h1>
        <span
          className="live-timer"
          aria-label={`Conversation duration ${clock(elapsed)}`}
        >
          {clock(elapsed)}
        </span>
      </header>
      {finished ? (
        <div className="live-after">
          <h2>Conversation complete</h2>
          <p className="live-after-intro">
            Your conversation comes first. Here’s a little guidance for next
            time.
          </p>
          {live.error && (!result || result.id === live.session?.id) && (
            <p className="live-error" role="alert">
              {live.error}
            </p>
          )}
          {result ? (
            <>
              <section
                className="live-review-copy"
                aria-labelledby="live-review-title"
              >
                <h3 id="live-review-title">After-call review</h3>
                <p className="live-small">
                  Sonnet reviews the automatic transcript. It cannot assess
                  pronunciation from this text.
                </p>
                {reviewLimited && (
                  <p className="live-small">
                    This review uses a shortened portion of the conversation.
                  </p>
                )}
                {reviewing ? (
                  <p className="live-review-wait" role="status">
                    Preparing your review…
                  </p>
                ) : result.review ? (
                  <>
                    <Paragraphs text={result.review.content} />
                    <button className="text-link" onClick={requestWord}>
                      Save a word or pattern for review <Icon name="arrow" />
                    </button>
                  </>
                ) : (
                  <p className="live-small">
                    Your transcript is ready. A review has not been saved yet.
                  </p>
                )}
                {reviewError && (
                  <p className="live-error" role="alert">
                    {reviewError}
                  </p>
                )}
                {!reviewing && !result.review && (
                  <button
                    type="button"
                    className="live-text-button"
                    onClick={() =>
                      requestReview(
                        result,
                        callContext.current || contextFor(data),
                      )
                    }
                  >
                    {reviewError ? "Retry review" : "Get after-call review"}
                  </button>
                )}
              </section>
              <details className="live-transcript">
                <summary>
                  Conversation transcript <span>· automatic transcription</span>
                </summary>
                {result.truncated && (
                  <p className="live-small">
                    Only the retained portion of this conversation is shown.
                  </p>
                )}
                <ol>
                  {result.transcript.map((turn) => (
                    <li key={turn.id}>
                      <span className="live-transcript-speaker">
                        {turn.role === "user" ? "You" : "Noor"}
                        {turn.interrupted ? " · interrupted" : ""}
                      </span>
                      <Paragraphs text={turn.text} />
                    </li>
                  ))}
                </ol>
              </details>
            </>
          ) : (
            <p className="live-small">
              No finalized learner speech was captured, so no transcript review
              was created.
            </p>
          )}
          <div className="live-after-actions">
            <button type="button" className="live-primary" onClick={start}>
              Talk again
            </button>
            {animated &&
              live.error &&
              (!result || result.id === live.session?.id) && (
                <button
                  type="button"
                  className="live-text-button"
                  onClick={() => {
                    choseMode.current = true;
                    setCallMode("voice");
                    setVideoReady(false);
                    setFinished(false);
                  }}
                >
                  Use voice-only instead
                </button>
              )}
            <button type="button" className="live-text-button" onClick={back}>
              Back to chat
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="live-stage">
            <figure className="live-portrait">
              <div className="live-portrait-arch">
                <video
                  ref={avatarVideoRef}
                  id="noor-live-avatar-video"
                  autoPlay
                  playsInline
                  className={`live-avatar-video${animated && videoReady ? " is-ready" : ""}`}
                  aria-label="Noor’s live animated character"
                  onPlaying={() => {
                    if (animated && live.active) setVideoReady(true);
                  }}
                  onPause={() => setVideoReady(false)}
                  onError={() => setVideoReady(false)}
                />
                {!(animated && videoReady) && (
                  <div className="live-portrait-empty">
                    <span>Noor</span>
                    <p>
                      {animated
                        ? live.active
                          ? "Preparing Noor’s video…"
                          : "Your animated character will appear here once connected."
                        : "A voice-only conversation, with room to be yourself."}
                    </p>
                    {!live.active && (
                      <a
                        href="/assets/noor-princess/approved-design.png"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        View approved design
                      </a>
                    )}
                  </div>
                )}
              </div>
              <figcaption>
                {animated && videoReady
                  ? "AI animated character · Anam"
                  : animated
                    ? avatarStatus.mode === "ready"
                      ? "Animation starts with your call"
                      : "Animated Noor awaiting setup"
                    : "Voice-only · no character animation"}
              </figcaption>
            </figure>
            <p className="live-phase" role="status" aria-live="polite">
              {status}
            </p>
            {live.active && (
              <div
                className="live-caption"
                aria-label="Live captions"
                aria-live="off"
              >
                {captions && lastCaption && (
                  <p dir="auto">{lastCaption.slice(-500)}</p>
                )}
              </div>
            )}
            {live.error && (
              <p className="live-error" role="alert">
                {live.error}
              </p>
            )}
          </div>
          <footer className="live-footer">
            {live.active ? (
              <div className="live-controls">
                <button
                  type="button"
                  className="live-control"
                  onClick={live.toggleMute}
                  disabled={!connected}
                  aria-pressed={live.muted}
                  aria-label={
                    live.muted ? "Unmute microphone" : "Mute microphone"
                  }
                >
                  <span
                    className={`live-control-circle${live.muted ? " is-selected" : ""}`}
                  >
                    <Icon name="mic" size={31} />
                    {live.muted && <span className="live-muted-line" />}
                  </span>
                  <span>{live.muted ? "Unmute" : "Mute"}</span>
                </button>
                <button
                  type="button"
                  className="live-end"
                  onClick={() => live.end("user")}
                >
                  <CallIcon />
                  <span>
                    {connected ? "End conversation" : "Cancel connection"}
                  </span>
                </button>
                <button
                  type="button"
                  className="live-control"
                  onClick={() => setCaptions((value) => !value)}
                  aria-pressed={captions}
                >
                  <span
                    className={`live-control-circle${captions ? " is-selected" : ""}`}
                  >
                    <CallIcon captions />
                  </span>
                  <span>Captions</span>
                </button>
              </div>
            ) : (
              <div className="live-precall">
                <fieldset className="live-mode-choice">
                  <legend>How would you like to talk?</legend>
                  <label>
                    <input
                      type="radio"
                      name="noor-call-mode"
                      checked={animated}
                      disabled={avatarStatus.mode !== "ready"}
                      onChange={() => {
                        choseMode.current = true;
                        setCallMode("animated");
                      }}
                    />
                    Animated Noor
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="noor-call-mode"
                      checked={!animated}
                      onChange={() => {
                        choseMode.current = true;
                        setCallMode("voice");
                        setVideoReady(false);
                      }}
                    />
                    Voice-only
                  </label>
                </fieldset>
                {avatarStatus.mode !== "ready" && (
                  <p className="live-small">
                    {avatarStatus.mode === "loading"
                      ? "Checking Noor’s animation…"
                      : "Animated Noor needs an Anam connection and a selected avatar."}{" "}
                    {avatarStatus.mode !== "loading" && (
                      <button
                        type="button"
                        className="live-text-button"
                        onClick={() => navigate("settings")}
                      >
                        Set up animated Noor
                      </button>
                    )}
                  </p>
                )}
                <button
                  type="button"
                  className="live-primary"
                  onClick={start}
                  disabled={
                    liveStatus.mode !== "live" ||
                    (animated && avatarStatus.mode !== "ready")
                  }
                >
                  Start conversation
                </button>
                <p className="live-disclosure">
                  Starting sends microphone audio and selected learning context
                  to Google Gemini.{" "}
                  {animated
                    ? "Anam receives Noor’s generated speech to animate her face. Animated calls in this setup last up to three minutes. "
                    : "Voice-only calls have no character animation. "}
                  After the call, Sonnet reviews the text transcript and
                  learning context.
                </p>
                {liveStatus.mode === "loading" && (
                  <p className="live-small" role="status">
                    Checking live voice…
                  </p>
                )}
                {liveStatus.mode === "unavailable" && (
                  <div className="live-connection-error">
                    <p className="live-error" role="alert">
                      {liveStatus.error || "Live voice is unavailable."}
                    </p>
                    <button
                      type="button"
                      className="live-text-button"
                      onClick={() => setStatusRequest((value) => value + 1)}
                    >
                      Retry connection
                    </button>
                    <button
                      type="button"
                      className="live-text-button"
                      onClick={() => navigate("settings")}
                    >
                      Open Settings
                    </button>
                  </div>
                )}
                {Boolean(data.liveSessions?.length) && (
                  <details className="live-recent">
                    <summary>Recent conversations</summary>
                    <ol>
                      {data.liveSessions.slice(0, 8).map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => openRecent(item)}
                          >
                            <span>
                              {new Date(item.startedAt).toLocaleString([], {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </span>
                            <span>
                              {clock(item.durationMs)}
                              {item.review ? " · reviewed" : ""}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </div>
            )}
            {live.active && (
              <p className="live-small live-comprehension-help">
                You can interrupt: “Slower, please” or “What does … mean?”
              </p>
            )}
          </footer>
        </>
      )}
    </main>
  );
}
export default LiveConversation;
