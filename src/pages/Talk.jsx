import React, { useState, useEffect, useRef } from "react";
import { buildChatPayload } from "../chat.js";
import {
  getSelectedCollection,
  selectTutorWords,
  getLearningEvidence,
} from "../content.js";
import { displayArabic } from "../data.js";
import { Arabic, PageTitle, Button } from "../components/ui.jsx";
import { Icon } from "../icons.jsx";
import { ConversationArchive } from "../components/ConversationArchive.jsx";
import {
  conversationTarget,
  sessionMatches,
  activeConversationMessages,
  alignConversation,
  startConversation,
  appendConversationReply,
} from "../conversations.js";

// A quoted Arabic word can begin an English explanation. Choose typography and
// direction from the paragraph's predominant script, not its first word.
function isArabicParagraph(text) {
  const letters = text.match(/\p{L}/gu) || [];
  const arabic = letters.filter((letter) =>
    /\p{Script=Arabic}/u.test(letter),
  ).length;
  const latin = letters.filter((letter) =>
    /\p{Script=Latin}/u.test(letter),
  ).length;
  return arabic > 0 && arabic >= latin;
}

const firstMessage = {
  role: "assistant",
  content: "أَهْلًا وَسَهْلًا! مَاذَا نَتَعَلَّمُ الْيَوْمَ؟",
  translation: "Welcome! What shall we learn today?",
};

export function Talk({
  data,
  update,
  navigate,
  notify,
  speak,
  speech,
  voiceHealth,
  health,
  checkConnection,
  lookupDraft,
  consumeLookupDraft,
  chatDraft = "",
  onChatDraftChange,
  chatNotesDraft,
  onChatNotesDraftChange,
}) {
  const [input, setInput] = useState(() => chatDraft || lookupDraft || ""),
    [lookupReady, setLookupReady] = useState(() =>
      Boolean(lookupDraft && !chatDraft),
    ),
    [busy, setBusy] = useState(false),
    [contextOpen, setContextOpen] = useState(false),
    [notes, setNotes] = useState(() =>
      chatNotesDraft && chatNotesDraft.value !== chatNotesDraft.base
        ? chatNotesDraft.value
        : data.notes,
    ),
    [offeredPrompt, setOfferedPrompt] = useState(() =>
      chatDraft && lookupDraft && chatDraft !== lookupDraft ? lookupDraft : "",
    ),
    [listening, setListening] = useState(false),
    [error, setError] = useState(""),
    [pending, setPending] = useState(null),
    [contextLimited, setContextLimited] = useState(false);
  const bottom = useRef(null),
    recognition = useRef(null),
    controller = useRef(null),
    composerRef = useRef(null),
    contextButtonRef = useRef(null),
    contextCloseRef = useRef(null),
    voiceBase = useRef(""),
    notesBase = useRef(
      chatNotesDraft && chatNotesDraft.value !== chatNotesDraft.base
        ? chatNotesDraft.base
        : data.notes,
    );
  const collection = getSelectedCollection(data);
  const isListening = listening || speech.recording;
  const target = conversationTarget(health, collection);
  const sessionReady = sessionMatches(data.chatSession, target);
  const activeMessages = activeConversationMessages(data, target);
  const messages = activeMessages.length ? activeMessages : [firstMessage];
  const visibleMessages = pending ? [...messages, pending] : messages;
  useEffect(() => {
    const nextTarget = conversationTarget(health, collection);
    if (!nextTarget || sessionMatches(data.chatSession, nextTarget)) return;
    if (pending) setInput((draft) => draft || pending.content);
    controller.current?.abort();
    controller.current = null;
    setBusy(false);
    setPending(null);
    setError("");
    setContextLimited(false);
    const identity = { id: crypto.randomUUID(), now: Date.now() };
    update((state) => alignConversation(state, nextTarget, identity));
  }, [
    health.mode,
    health.provider,
    health.model,
    collection.id,
    collection.title,
    data.chatSession,
    pending,
    update,
  ]);
  useEffect(() => {
    if (!lookupDraft) return;
    if (chatDraft && chatDraft !== lookupDraft) setOfferedPrompt(lookupDraft);
    else {
      setInput(lookupDraft);
      setLookupReady(true);
      consumeLookupDraft?.();
    }
  }, [lookupDraft, consumeLookupDraft]);
  useEffect(() => {
    if (!busy) onChatDraftChange?.(input);
  }, [input, busy, onChatDraftChange]);
  useEffect(() => {
    onChatNotesDraftChange?.({ value: notes, base: notesBase.current });
  }, [notes, onChatNotesDraftChange]);
  useEffect(() => {
    if (notes === notesBase.current) {
      notesBase.current = data.notes;
      setNotes(data.notes);
    }
  }, [data.notes]);
  useEffect(() => {
    const textarea = composerRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 160)}px`;
  }, [input]);
  useEffect(() => {
    if (!contextOpen) return;
    contextCloseRef.current?.focus({ preventScroll: true });
    const close = (event) => {
      if (event.key === "Escape") {
        setContextOpen(false);
        contextButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [contextOpen]);
  function addToDraft(text) {
    setInput((current) =>
      current.trim() ? `${current.trimEnd()}\n\n${text}` : text,
    );
    setLookupReady(false);
    composerRef.current?.focus();
  }
  function closeContext() {
    setContextOpen(false);
    contextButtonRef.current?.focus();
  }
  useEffect(() => {
    if (!speech.transcript) return;
    setInput(
      voiceBase.current.trim()
        ? `${voiceBase.current.trimEnd()}\n\n${speech.transcript.text}`
        : speech.transcript.text,
    );
    speech.consumeTranscript();
  }, [speech.transcript, speech.consumeTranscript]);
  useEffect(() => {
    bottom.current?.scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
      block: "nearest",
    });
  }, [activeMessages.length, data.chatSession?.id, busy]);
  useEffect(
    () => () => {
      recognition.current?.abort();
      const request = controller.current;
      controller.current = null;
      request?.abort();
      speech.cancelRecording();
      speech.stopSpeaking();
    },
    [speech.cancelRecording, speech.stopSpeaking],
  );
  async function send(e, text) {
    e?.preventDefault();
    const content = (text ?? input).trim();
    if (
      !content ||
      content.length > 2000 ||
      busy ||
      isListening ||
      speech.transcribing ||
      !sessionReady ||
      health.mode === "loading" ||
      health.mode === "unavailable"
    )
      return;
    speech.stopSpeaking();
    onChatDraftChange?.(content);
    setInput("");
    setLookupReady(false);
    setError("");
    setBusy(true);
    const userMessage = { role: "user", content };
    const next = [...activeMessages, userMessage];
    const sessionId = data.chatSession.id;
    setPending(userMessage);
    const requestController = new AbortController();
    controller.current = requestController;
    try {
      const payload = buildChatPayload({
        messages: next.slice(-19),
        contextLimited: next.length > 19,
        notes: data.notes,
        words: selectTutorWords(data, content, 24, {
          scope:
            /(?:practice|review).*(?:my|class|saved|these).*words|كلمات(?:ي|نا)|كلمات (?:الدرس|الصف)|تدرب.*مجموعت/iu.test(
              content,
            )
              ? "selected"
              : "relevant",
        }),
        learningEvidence: getLearningEvidence(data),
        collection: { id: collection.id, title: collection.title },
        level: data.level,
      });
      setContextLimited(payload.contextLimited);
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: requestController.signal,
      });
      const result = await r.json().catch(() => null);
      if (controller.current !== requestController) return;
      if (!r.ok || !result)
        throw new Error(
          typeof result?.error === "string"
            ? result.error
            : "Noor could not respond. Please try again.",
        );
      if (
        result.provider !== target.provider ||
        (target.provider !== "preview" && result.model !== target.model) ||
        typeof result.content !== "string" ||
        !result.content.trim()
      )
        throw new Error(
          "The tutor changed during this reply. Check the connection and try again.",
        );
      setContextLimited(
        payload.contextLimited || result.contextLimited === true,
      );
      update((state) =>
        appendConversationReply(state, sessionId, userMessage, result),
      );
      if (data.preferences.audio) speak(result.content);
    } catch (err) {
      if (
        controller.current === requestController &&
        err.name !== "AbortError"
      ) {
        setError(err.message || "Connection interrupted. Please try again.");
        setInput(content);
      }
    } finally {
      if (controller.current === requestController) {
        controller.current = null;
        setBusy(false);
        setPending(null);
      }
    }
  }
  function newConversation() {
    if (!sessionReady || busy || !activeMessages.length) return;
    speech.stopSpeaking();
    speech.cancelRecording();
    recognition.current?.abort();
    setListening(false);
    const identity = { id: crypto.randomUUID(), now: Date.now() };
    update((state) => startConversation(state, target, identity));
    setError("");
    setContextLimited(false);
    notify("Earlier messages are saved below. Your new conversation is ready.");
  }
  function startVoice() {
    if (!isListening) voiceBase.current = input;
    if (voiceHealth.provider === "gemini") {
      if (speech.recording) speech.stopRecording();
      else {
        speech.stopSpeaking();
        speech.startRecording();
      }
      return;
    }
    speech.stopSpeaking();
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) {
      notify(
        "Voice input is not supported here. You can type, or try Chrome or Safari.",
      );
      return;
    }
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const r = new Speech();
    r.lang = "ar-SA";
    r.interimResults = true;
    recognition.current = r;
    r.onresult = (e) =>
      setInput(
        [
          voiceBase.current.trimEnd(),
          Array.from(e.results)
            .map((x) => x[0].transcript)
            .join(" "),
        ]
          .filter(Boolean)
          .join("\n\n"),
      );
    r.onend = () => setListening(false);
    r.onerror = (e) => {
      setListening(false);
      notify(
        e.error === "not-allowed"
          ? "Microphone access was not granted. You can still type your message."
          : "Voice input stopped. Please try again or type your message.",
      );
    };
    try {
      r.start();
      setListening(true);
    } catch {
      notify("The microphone could not start. Please try again.");
    }
  }
  return (
    <div className="text-chat-page">
      <PageTitle
        title="Chat with Noor."
        description="Write freely, ask anything, or practice with a little guidance."
      >
        <Button variant="secondary" onClick={() => navigate("live")}>
          <Icon name="phone" /> Talk live
        </Button>
      </PageTitle>
      <div
        className={`conversation-layout conversation-layout--text${contextOpen ? " context-open" : ""}`}
      >
        <section className="chat-panel">
          <div className="text-chat-toolbar">
            <span
              className={`text-chat-status ${health.mode}`}
              title={health.model || undefined}
            >
              <i aria-hidden="true" />
              {health.mode === "live"
                ? health.provider === "ollama"
                  ? "Local AI · on this Mac"
                  : health.provider === "anthropic"
                    ? health.model?.includes("sonnet")
                      ? "Sonnet"
                      : "Claude"
                    : "Cloud AI"
                : health.mode === "loading"
                  ? "Connecting…"
                  : health.mode === "unavailable"
                    ? "Connection needed"
                    : "Sample preview"}
            </span>
            <div className="text-chat-toolbar-actions">
              <button
                ref={contextButtonRef}
                className="context-toggle"
                type="button"
                onClick={() => setContextOpen((value) => !value)}
                aria-expanded={contextOpen}
                aria-controls="chat-learning-context"
                aria-label={`Learning context${notes !== data.notes ? " · unsaved notes" : ""}`}
              >
                <Icon name="book" size={17} />
                <span>Context</span>
                {notes !== data.notes && (
                  <span className="context-unsaved-dot" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                className="text-chat-new"
                disabled={!sessionReady || busy || !activeMessages.length}
                onClick={newConversation}
              >
                <Icon name="plus" size={17} />
                <span>New chat</span>
              </button>
            </div>
          </div>
          {(speech.speaking || speech.preparing) && (
            <button
              className="text-chat-stop text-link"
              onClick={speech.stopSpeaking}
            >
              Stop read-aloud
            </button>
          )}
          {busy && health.provider === "ollama" && (
            <p className="composer-note" role="status">
              The local model is preparing a reply. Its first reply can take
              longer while it loads.
            </p>
          )}
          {health.mode === "unavailable" && health.error && (
            <p className="chat-error" role="status">
              {health.error}
            </p>
          )}
          {health.mode === "unavailable" && (
            <div className="connection-actions">
              {health.provider === "anthropic" && (
                <button
                  className="text-link connection-retry"
                  onClick={() => navigate("settings")}
                >
                  Connect Sonnet
                </button>
              )}
              <button
                className="text-link connection-retry"
                onClick={checkConnection}
              >
                Check connection again
              </button>
            </div>
          )}
          <div
            className="messages"
            role="log"
            aria-label="Conversation with Noor"
            aria-live="polite"
          >
            {visibleMessages.map((m, i) => (
              <article key={i} className={`message ${m.role}`}>
                <span className="message-byline">
                  {m.role === "assistant" ? "NOOR" : "YOU"}
                </span>
                <div className="message-content">
                  {m.content.split(/\n/).map((line, index) => (
                    <p
                      key={index}
                      dir={isArabicParagraph(line) ? "rtl" : "ltr"}
                      lang={isArabicParagraph(line) ? "ar" : undefined}
                      className={
                        isArabicParagraph(line)
                          ? "chat-arabic-paragraph"
                          : undefined
                      }
                    >
                      {displayArabic(line || "\u00a0", data.preferences.vowels)}
                    </p>
                  ))}
                </div>
                {m.role === "assistant" &&
                  m.translation &&
                  data.preferences.translations && (
                    <p className="message-translation">{m.translation}</p>
                  )}
                {m.role === "assistant" && (
                  <button
                    className="message-listen"
                    aria-label="Listen to Noor’s message"
                    disabled={isListening || speech.transcribing}
                    onClick={() => speak(m.content)}
                  >
                    <Icon name="sound" size={15} />
                    Listen
                  </button>
                )}
              </article>
            ))}
            {busy && (
              <div className="typing" aria-label="Noor is thinking">
                <i />
                <i />
                <i />
              </div>
            )}
            <div ref={bottom} />
          </div>
          {messages.length === 1 && !pending && (
            <div className="prompt-suggestions">
              {[
                {
                  label: "Just chat",
                  prompt:
                    "Let’s have a relaxed conversation in fuṣḥā. Ask me one short question and wait for my answer. Explain words only when I ask.",
                },
                {
                  label: "Verbs & pronouns",
                  prompt:
                    "Coach me through Arabic pronouns and past, present and command verb forms. Start with one question in fuṣḥā, wait for my attempt, and adapt to my mistakes. Do not give the answer before I try.",
                },
                {
                  label: "My class words",
                  prompt:
                    "Practice my class words in a natural fuṣḥā conversation. Ask one question at a time, let me answer, and help me use these words correctly.",
                },
              ].map(({ label, prompt }) => (
                <button
                  key={label}
                  onClick={() => addToDraft(prompt)}
                  disabled={
                    busy ||
                    isListening ||
                    speech.transcribing ||
                    !sessionReady ||
                    ["loading", "unavailable"].includes(health.mode)
                  }
                  dir="auto"
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {error && (
            <p className="chat-error" role="alert">
              {error} Your message is back in the input.
            </p>
          )}
          {offeredPrompt && (
            <div className="chat-incoming-prompt">
              <p>A question from your practice is ready. Your draft is kept.</p>
              <button
                type="button"
                className="text-link"
                disabled={busy || isListening || speech.transcribing}
                onClick={() => {
                  addToDraft(offeredPrompt);
                  setOfferedPrompt("");
                  consumeLookupDraft?.();
                }}
              >
                Add question to draft
              </button>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  setOfferedPrompt("");
                  consumeLookupDraft?.();
                }}
              >
                Dismiss
              </button>
            </div>
          )}
          {lookupReady && (
            <p className="composer-note" role="status">
              Your lookup is drafted below. Review it, then send when you’re
              ready. Check AI explanations before saving a new word.
            </p>
          )}
          <form className="composer" onSubmit={send}>
            <button
              type="button"
              aria-label={isListening ? "Stop listening" : "Use voice input"}
              aria-pressed={isListening}
              disabled={
                busy ||
                speech.transcribing ||
                ["loading", "unavailable"].includes(voiceHealth.mode)
              }
              className={`mic-button ${isListening ? "listening" : ""}`}
              onClick={startVoice}
            >
              <Icon name="mic" />
            </button>
            <textarea
              ref={composerRef}
              value={input}
              readOnly={busy || isListening || speech.transcribing}
              aria-describedby="chat-composer-help"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  send(e);
                }
              }}
              maxLength={2000}
              aria-label="Your message to Noor"
              dir="auto"
              placeholder={
                isListening
                  ? "Listening… speak Arabic"
                  : "Write in Arabic or English…"
              }
              rows={1}
            />
            <button
              className="send-button"
              aria-label="Send message"
              disabled={
                !input.trim() ||
                input.length > 2000 ||
                busy ||
                isListening ||
                speech.transcribing ||
                !sessionReady ||
                ["loading", "unavailable"].includes(health.mode)
              }
            >
              <Icon name="arrow" />
            </button>
          </form>
          {input.length > 1600 && (
            <p
              className={`chat-length${input.length > 2000 ? " over-limit" : ""}`}
              role="status"
            >
              {input.length}/2000
              {input.length > 2000
                ? " · Shorten your message before sending. Your full draft is kept."
                : ""}
            </p>
          )}
          <div id="chat-composer-help" className="composer-note">
            {busy
              ? "Noor is replying…"
              : isListening
                ? "Tap the microphone to stop. Review the transcript before sending."
                : speech.transcribing
                  ? "Transcribing your recording…"
                  : "Ask “slower, please” or “what does … mean?” whenever you need. You choose when to send."}
          </div>
        </section>
        <div className="coach-sidebar" hidden={!contextOpen}>
          <aside
            id="chat-learning-context"
            aria-labelledby="chat-context-title"
            className={`context-panel ${contextOpen ? "open" : ""}`}
          >
            <div className="context-heading">
              <Icon name="book" />
              <h3 id="chat-context-title">Learning context</h3>
              <button
                ref={contextCloseRef}
                className="chat-context-close"
                aria-label="Close learning context"
                onClick={closeContext}
              >
                <Icon name="close" />
              </button>
            </div>
            <p>
              Notes and practice history help Noor coach you. You can ask about
              any word or topic.
            </p>
            <details className="context-privacy">
              <summary>Words for personal practice</summary>
              <label className="notes-label" htmlFor="talk-collection">
                Saved collection
              </label>
              <select
                id="talk-collection"
                value={data.selectedSetId}
                onChange={(event) =>
                  update({ selectedSetId: event.target.value })
                }
              >
                {data.collections.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
              <div className="context-words">
                {data.words.slice(0, 4).map((w) => (
                  <button
                    key={w.id}
                    onClick={() => addToDraft(w.arabic)}
                    disabled={busy || isListening || speech.transcribing}
                  >
                    <Arabic>
                      {displayArabic(w.arabic, data.preferences.vowels)}
                    </Arabic>
                    <span>{w.english}</span>
                  </button>
                ))}
              </div>
            </details>
            <details className="context-privacy">
              <summary>
                Your class notes
                {notes !== data.notes
                  ? " · unsaved"
                  : data.notes
                    ? " · saved"
                    : ""}
              </summary>
              <label className="notes-label" htmlFor="class-notes">
                Your class notes
              </label>
              <textarea
                id="class-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={6000}
                rows={6}
              />
              <button
                className="text-link"
                disabled={notes === data.notes}
                onClick={() => {
                  notesBase.current = notes;
                  onChatNotesDraftChange?.({ value: notes, base: notes });
                  update({ notes });
                  notify("Class context saved for your next message.");
                }}
              >
                {notes === data.notes ? "Notes saved" : "Save notes"}
                <Icon name="check" size={16} />
              </button>
            </details>
            <p className="context-privacy">
              {contextLimited
                ? "A shorter context excerpt was used for this reply. Your full notes remain saved here."
                : "Your saved material supports the conversation. It does not limit what Noor can teach."}
            </p>
            <p className="context-privacy">
              Saved in this browser.{" "}
              {health.provider === "ollama"
                ? "Conversation text uses the local model on this Mac."
                : health.mode === "live"
                  ? health.provider === "anthropic"
                    ? "Sent with your messages to Anthropic."
                    : "Sent with your messages to the cloud AI service."
                  : health.mode === "preview"
                    ? "Preview replies use a limited set of sample scenarios."
                    : "Messages wait until the conversation service is available."}
            </p>
            <p className="context-privacy">
              {voiceHealth.provider === "gemini"
                ? "Voice input and read-aloud are processed by Google Gemini."
                : "Voice input uses your browser’s speech service."}
            </p>
            <details className="context-privacy">
              <summary>What Noor uses</summary>
              <p>
                Fuṣḥā knowledge, your saved notes, relevant vocabulary, and
                practice evidence.
              </p>
              <p>
                Book-specific quotations or page references require actual
                connected excerpts. Ordinary explanations use the model’s Arabic
                knowledge.
              </p>
            </details>
            <button
              className="text-link context-library"
              onClick={() => navigate("words")}
            >
              Explore my words
              <Icon name="arrow" size={16} />
            </button>
          </aside>
        </div>
      </div>
      <ConversationArchive conversations={data.chatArchive} />
    </div>
  );
}
