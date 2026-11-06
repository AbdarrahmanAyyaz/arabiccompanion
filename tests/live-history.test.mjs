import test from "node:test";
import assert from "node:assert/strict";
import {
  makeLiveSession,
  saveLiveSession,
  saveLiveReview,
  validLiveSession,
  LIVE_HISTORY_LIMIT,
} from "../src/live-history.js";
import {
  defaults,
  persistState,
  loadStateResult,
  STORAGE_KEY,
} from "../src/storage.js";
const result = (id = "call-1") => ({
  id,
  model: "gemini-3.8-live",
  startedAt: 1000,
  endedAt: 8000,
  reason: "user",
  transcript: [
    { role: "user", text: "أَنَا أَشْعُرُ بِالتَّعَبِ", at: 2000 },
    {
      role: "assistant",
      text: "مَاذَا فَعَلْتَ الْيَوْمَ؟",
      at: 4000,
      interrupted: true,
    },
  ],
  token: "must-never-persist",
  audio: "must-never-persist",
});
test("native live hook ISO timestamps normalize to stored epochs without dropping the actual conversation", () => {
  const input = {
    ...result(),
    startedAt: "2026-11-04T12:00:00.000Z",
    endedAt: "2026-11-04T12:01:00.000Z",
    reason: "time-limit",
    transcript: [
      { role: "user", text: "أَهْلًا", at: "2026-11-04T12:00:20.000Z" },
    ],
  };
  const session = makeLiveSession(input);
  assert.equal(session.startedAt, Date.parse(input.startedAt));
  assert.equal(session.durationMs, 60000);
  assert.equal(session.transcript[0].at, Date.parse(input.transcript[0].at));
  assert.equal(session.reason, "timeout");
  assert.equal(validLiveSession(session), true);
  assert.equal(
    makeLiveSession({ ...input, reason: "server-limit" }).reason,
    "remote",
  );
});
test("call history preserves actual transcript and interruption without audio, tokens or invented practice progress", () => {
  const state = defaults(),
    patch = saveLiveSession(state, result());
  assert.equal(validLiveSession(patch.liveSessions[0]), true);
  assert.deepEqual(
    patch.liveSessions[0].transcript.map((m) => m.text),
    result().transcript.map((m) => m.text),
  );
  assert.equal(patch.liveSessions[0].transcript[1].interrupted, true);
  assert.equal(patch.liveSessions[0].durationMs, 7000);
  assert.equal(JSON.stringify(patch).includes("must-never-persist"), false);
  assert.deepEqual(Object.keys(patch), ["liveSessions"]);
  assert.deepEqual(saveLiveSession({ ...state, ...patch }, result()), {});
  assert.equal(
    makeLiveSession({
      ...result(),
      transcript: [{ role: "assistant", text: "أَهْلًا" }],
    }),
    null,
  );
});
test("bounded history and transcript truncation remain explicit and stop on message boundaries", () => {
  let state = defaults();
  for (let n = 0; n < LIVE_HISTORY_LIMIT + 4; n++)
    Object.assign(state, saveLiveSession(state, result(`call-${n}`)));
  assert.equal(state.liveSessions.length, LIVE_HISTORY_LIMIT);
  assert.equal(state.liveSessions[0].id, `call-${LIVE_HISTORY_LIMIT + 3}`);
  const call = makeLiveSession({
    ...result(),
    transcript: Array.from({ length: 100 }, (_, i) => ({
      role: i % 2 ? "assistant" : "user",
      text: "ع".repeat(1000),
      at: 1000 + i,
    })),
  });
  assert.equal(call.truncated, true);
  assert.equal(call.transcript.length, 24);
  assert.ok(call.transcript.every((m) => m.text.length === 1000));
  assert.equal(validLiveSession(call), true);
});
test("review is separate Sonnet feedback and survives storage without changing chat, vocabulary or verb scores", () => {
  let state = { ...defaults(), ...saveLiveSession(defaults(), result()) };
  const original = {
    chat: state.chat,
    progress: state.progress,
    verbProgress: state.verbProgress,
    reviews: state.reviews,
  };
  Object.assign(
    state,
    saveLiveReview(
      state,
      "call-1",
      {
        provider: "anthropic",
        model: "claude-sonnet-5-5",
        content: "A suggestion from your transcript.",
      },
      9000,
    ),
  );
  assert.deepEqual(
    { ...original },
    {
      chat: state.chat,
      progress: state.progress,
      verbProgress: state.verbProgress,
      reviews: state.reviews,
    },
  );
  const data = new Map(),
    storage = {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
    };
  assert.equal(persistState(state, storage), true);
  const loaded = loadStateResult(storage);
  assert.equal(loaded.status, "ready");
  assert.deepEqual(loaded.state.liveSessions, state.liveSessions);
  const corrupt = structuredClone(state);
  corrupt.liveSessions[0].token = "secret";
  data.set(STORAGE_KEY, JSON.stringify(corrupt));
  assert.equal(loadStateResult(storage).status, "recovery");
  assert.equal(persistState(defaults(), storage), false);
});
test("older v2 saves acquire an empty call history without losing other learner data", () => {
  const state = defaults();
  delete state.liveSessions;
  state.reviews = 7;
  state.notes = "my notes";
  const raw = JSON.stringify(state),
    loaded = loadStateResult({ getItem: () => raw });
  assert.equal(loaded.status, "ready");
  assert.deepEqual(loaded.state.liveSessions, []);
  assert.equal(loaded.state.notes, "my notes");
  assert.equal(loaded.state.reviews, 7);
});
