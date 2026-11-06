const record = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => typeof value === "string" && value.trim().length > 0;
const timestamp = (value) => Number.isFinite(value) && value >= 0;
const providers = new Set(["anthropic", "ollama", "openai", "preview"]);
const reasons = new Set([
  "legacy",
  "new-conversation",
  "provider-change",
  "collection-change",
]);

export function validChatMessages(value) {
  return (
    Array.isArray(value) &&
    value.every(
      (message) =>
        record(message) &&
        ["user", "assistant"].includes(message.role) &&
        typeof message.content === "string" &&
        (message.translation === undefined ||
          typeof message.translation === "string"),
    )
  );
}

export function validConversationSession(value) {
  return (
    record(value) &&
    text(value.id) &&
    providers.has(value.provider) &&
    typeof value.model === "string" &&
    (value.provider === "preview" || text(value.model)) &&
    text(value.collectionId) &&
    text(value.collectionTitle) &&
    timestamp(value.startedAt)
  );
}

// Optional fields extend v2 without discarding older vocabulary/progress saves.
export function validConversationState(state) {
  if (state.chatSession != null && !validConversationSession(state.chatSession))
    return false;
  if (state.chatArchive === undefined) return true;
  if (
    !Array.isArray(state.chatArchive) ||
    !state.chatArchive.every(
      (entry) =>
        record(entry) &&
        text(entry.id) &&
        reasons.has(entry.reason) &&
        timestamp(entry.archivedAt) &&
        (entry.session === null || validConversationSession(entry.session)) &&
        validChatMessages(entry.messages),
    )
  )
    return false;
  const ids = state.chatArchive.map((entry) => entry.id);
  return (
    new Set(ids).size === ids.length &&
    (!state.chatSession || !ids.includes(state.chatSession.id))
  );
}

export function conversationTarget(health) {
  if (!["live", "preview"].includes(health?.mode)) return null;
  const provider = health.mode === "preview" ? "preview" : health.provider;
  const model = provider === "preview" ? "" : health.model;
  if (!providers.has(provider) || typeof model !== "string") return null;
  if (provider !== "preview" && !text(model)) return null;
  return {
    provider,
    model,
    collectionId: "personal-tutor",
    collectionTitle: "Your Arabic tutor",
  };
}

export function sessionMatches(session, target) {
  return Boolean(
    session &&
    target &&
    session.provider === target.provider &&
    session.model === target.model &&
    session.collectionId === target.collectionId,
  );
}

export function conversationLabel(session) {
  if (!session) return "Earlier conversation · model not recorded";
  const model =
    session.provider === "preview"
      ? "Guided preview"
      : session.model === "claude-sonnet-5-5"
        ? "Sonnet 5.5"
        : session.model;
  return `${model} · ${session.collectionTitle}`;
}

// identity is created at the event boundary, outside React state updaters.
function archiveEntry(state, reason, { id, now }) {
  return {
    id: state.chatSession?.id ?? id,
    session: state.chatSession ?? null,
    reason,
    archivedAt: now,
    messages: state.chat.map((message) => ({ ...message })),
  };
}

export function archiveLegacyConversation(state, identity) {
  if (!state.chat.length || state.chatSession) return state;
  return {
    ...state,
    chat: [],
    chatSession: null,
    chatArchive: [
      ...(state.chatArchive ?? []),
      archiveEntry(state, "legacy", identity),
    ],
  };
}

export function startConversation(
  state,
  target,
  identity,
  reason = "new-conversation",
) {
  if (!target) return {};
  const archived = state.chat.length
    ? [
        archiveEntry(state, state.chatSession ? reason : "legacy", {
          id: `${identity.id}-earlier`,
          now: identity.now,
        }),
      ]
    : [];
  return {
    chat: [],
    chatSession: { ...target, id: identity.id, startedAt: identity.now },
    chatArchive: [...(state.chatArchive ?? []), ...archived],
  };
}

export function alignConversation(state, target, identity) {
  if (!target || sessionMatches(state.chatSession, target)) return {};
  const reason =
    state.chatSession?.provider !== target.provider ||
    state.chatSession?.model !== target.model
      ? "provider-change"
      : "collection-change";
  return startConversation(state, target, identity, reason);
}

export function activeConversationMessages(state, target) {
  return sessionMatches(state.chatSession, target) ? state.chat : [];
}

export function appendConversationReply(state, sessionId, userMessage, reply) {
  const session = state.chatSession;
  if (
    session?.id !== sessionId ||
    reply.provider !== session.provider ||
    (session.provider !== "preview" && reply.model !== session.model)
  )
    return {};
  return {
    chat: [
      ...state.chat,
      userMessage,
      {
        role: "assistant",
        content: reply.content,
        translation: reply.translation || "",
      },
    ],
  };
}
