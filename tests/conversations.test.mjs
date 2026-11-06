import test from "node:test";
import assert from "node:assert/strict";
import {
  conversationTarget,
  sessionMatches,
  activeConversationMessages,
  archiveLegacyConversation,
  alignConversation,
  startConversation,
  appendConversationReply,
  validConversationState,
} from "../src/conversations.js";
import { buildChatPayload } from "../src/chat.js";

const collection = { id: "feelings", title: "Feelings & expressions" };
const target = conversationTarget(
  { mode: "live", provider: "anthropic", model: "claude-sonnet-5-5" },
  collection,
);
const identity = { id: "sonnet-session", now: 100 };
const oldMessages = [
  { role: "user", content: "What guides you?" },
  { role: "assistant", content: "malformed old Arabic", translation: "old" },
];
const base = () => ({
  chat: structuredClone(oldMessages),
  selectedSetId: "feelings",
  chatSession: null,
  chatArchive: [],
  notes: "Saved class notes",
  words: [],
  progress: { happy: { reviewCount: 7 } },
});
const reply = {
  provider: "anthropic",
  model: "claude-sonnet-5-5",
  content: "أَهْلًا!",
};

test("unlabelled history is preserved exactly as an archive and excluded from a new tutor request", () => {
  const original = base();
  const upgraded = archiveLegacyConversation(original, {
    id: "legacy-chat",
    now: 50,
  });
  assert.deepEqual(original.chat, oldMessages);
  assert.deepEqual(upgraded.chat, []);
  assert.deepEqual(upgraded.chatArchive[0].messages, oldMessages);
  assert.equal(upgraded.chatArchive[0].session, null);
  assert.deepEqual(upgraded.progress, original.progress);
  assert.equal(upgraded.notes, original.notes);
  const state = {
    ...upgraded,
    ...alignConversation(upgraded, target, identity),
  };
  const latest = { role: "user", content: "أَهْلًا" };
  const payload = buildChatPayload({
    messages: [...activeConversationMessages(state, target), latest],
    notes: state.notes,
    words: [],
  });
  assert.deepEqual(payload.messages, [latest]);
  assert.equal(JSON.stringify(payload).includes("malformed old Arabic"), false);
  assert.equal(validConversationState(state), true);
  assert.equal(archiveLegacyConversation(state, identity), state);
});

test("resuming the same recorded model and collection keeps the current conversation without another archive", () => {
  const state = { ...base(), ...startConversation(base(), target, identity) };
  const user = { role: "user", content: "كيف حالك؟" };
  Object.assign(
    state,
    appendConversationReply(state, identity.id, user, reply),
  );
  assert.deepEqual(activeConversationMessages(state, target), [
    user,
    { role: "assistant", content: reply.content, translation: "" },
  ]);
  assert.deepEqual(
    alignConversation(state, target, { id: "unused", now: 200 }),
    {},
  );
  assert.equal(state.chatArchive.length, 1);
});

test("switching providers, models or collections isolates history while preserving earlier messages", () => {
  for (const changed of [
    { ...target, provider: "ollama", model: "qwen3.5:9b" },
    { ...target, model: "another-sonnet" },
    { ...target, collectionId: "daily-life", collectionTitle: "Everyday life" },
  ]) {
    const state = {
      ...base(),
      chatSession: { ...target, id: "previous", startedAt: 10 },
    };
    assert.deepEqual(activeConversationMessages(state, changed), []);
    const next = { ...state, ...alignConversation(state, changed, identity) };
    assert.equal(sessionMatches(next.chatSession, changed), true);
    assert.deepEqual(next.chat, []);
    assert.deepEqual(next.chatArchive[0].messages, oldMessages);
    assert.equal(next.chatArchive[0].session.model, "claude-sonnet-5-5");
    assert.deepEqual(next.progress, state.progress);
    assert.equal(validConversationState(next), true);
  }
});

test("starting a fresh conversation retains the previous session and its provenance", () => {
  const state = {
    ...base(),
    chatSession: { ...target, id: "previous", startedAt: 10 },
  };
  const next = { ...state, ...startConversation(state, target, identity) };
  assert.deepEqual(next.chat, []);
  assert.equal(next.chatArchive[0].reason, "new-conversation");
  assert.deepEqual(next.chatArchive[0].session, state.chatSession);
  assert.deepEqual(next.chatArchive[0].messages, oldMessages);
  assert.deepEqual(next.words, state.words);
  assert.equal(next.notes, state.notes);
});

test("a late reply cannot enter a different session or model; changing word lists does not discard a tutor reply", () => {
  const state = { ...base(), ...startConversation(base(), target, identity) };
  const user = { role: "user", content: "أَهْلًا" };
  assert.deepEqual(
    appendConversationReply(state, "old-session", user, reply),
    {},
  );
  assert.equal(
    appendConversationReply(
      { ...state, selectedSetId: "daily-life" },
      identity.id,
      user,
      reply,
    ).chat.length,
    2,
  );
  assert.deepEqual(
    appendConversationReply(state, identity.id, user, {
      ...reply,
      model: "other",
    }),
    {},
  );
  assert.deepEqual(
    appendConversationReply(state, identity.id, user, {
      ...reply,
      provider: "preview",
    }),
    {},
  );
});

test("connection loading/failure does not assign a model or reuse an unknown history", () => {
  for (const health of [
    { mode: "loading" },
    { mode: "unavailable", provider: "anthropic" },
  ]) {
    const unknown = conversationTarget(health, collection);
    assert.equal(unknown, null);
    assert.deepEqual(activeConversationMessages(base(), unknown), []);
    assert.deepEqual(alignConversation(base(), unknown, identity), {});
  }
  const preview = conversationTarget({ mode: "preview" }, collection);
  assert.equal(preview.provider, "preview");
  assert.equal(preview.model, "");
});
