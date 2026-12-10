import test from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  loadStateResult,
  persistState,
  recoverState,
  STORAGE_KEY,
  LEGACY_BACKUP_KEY,
  RECOVERY_BACKUP_KEY,
  CHAT_BACKUP_KEY,
} from "../src/storage.js";
import {
  startConversation,
  appendConversationReply,
} from "../src/conversations.js";
import { initialWords } from "../src/data.js";
import { reviewWord } from "../src/content.js";
import {
  canUndoWordReview,
  createWordReview,
  rateWordReview,
  undoWordReview,
  wordReviewInProgress,
} from "../src/word-review.js";
import {
  startDailyPractice,
  gradeDailyPractice,
} from "../src/daily-practice.js";
import {
  displayArabic,
  normalizeArabic,
  lexicalDuplicateKey,
} from "../src/arabic.js";

function memory(raw = null, failWrite = () => false) {
  const items = new Map(raw === null ? [] : [[STORAGE_KEY, raw]]);
  return {
    items,
    getItem(key) {
      return items.get(key) ?? null;
    },
    setItem(key, value) {
      if (failWrite(key)) throw new Error("quota exceeded");
      items.set(key, String(value));
    },
  };
}

test("word review keeps its original queue, next card and book scope after reload", () => {
  const state = defaults();
  delete state.wordReview;
  const store = memory(JSON.stringify(state));
  const oldSave = loadStateResult(store);
  assert.equal(oldSave.status, "ready");
  assert.equal(oldSave.state.wordReview, null);

  const round = createWordReview(
    oldSave.state,
    { scope: { group: "book2", lesson: "6" }, limit: 3, origin: "words" },
    { id: "words-roundtrip", now: 100 },
  );
  assert.equal(round.wordIds.length, 3);
  const started = { ...oldSave.state, wordReview: round };
  const answer = {
    roundId: round.id,
    position: 0,
    wordId: round.wordIds[0],
    remembered: false,
  };
  const rated = { ...started, ...rateWordReview(started, answer, 200) };
  assert.equal(persistState(rated, store), true);

  const loaded = loadStateResult(store);
  assert.equal(loaded.status, "ready");
  assert.deepEqual(loaded.state.wordReview, rated.wordReview);
  assert.equal(wordReviewInProgress(loaded.state.wordReview), true);
  assert.equal(loaded.state.reviews, 1);
  assert.deepEqual(rateWordReview(loaded.state, answer, 300), {});
});

test("undo restores the previous recall schedule after a completed review", () => {
  const state = defaults();
  const round = createWordReview(
    state,
    { limit: 1 },
    { id: "undo-review", now: 100 },
  );
  const [wordId] = round.wordIds;
  const before = {
    status: "Practiced",
    reviewCount: 2,
    lastReviewedAt: 50,
    recallStreak: 2,
    dueAt: 150,
  };
  const started = {
    ...state,
    progress: { [wordId]: before },
    reviews: 2,
    wordReview: round,
  };
  const patch = rateWordReview(
    started,
    { roundId: round.id, position: 0, wordId, remembered: false },
    200,
  );
  const rated = { ...started, ...patch };
  const store = memory();
  assert.equal(persistState(rated, store), true);
  const { state: saved } = loadStateResult(store);
  assert.equal(wordReviewInProgress(saved.wordReview), false);
  assert.equal(canUndoWordReview(saved), true);

  const undone = { ...saved, ...undoWordReview(saved, round.id, 1) };
  assert.equal(wordReviewInProgress(undone.wordReview), true);
  assert.deepEqual(undone.progress[wordId], before);
  assert.deepEqual(undone.wordReview.answers, []);
  assert.equal(undone.reviews, 2);
  assert.deepEqual(undoWordReview(undone, round.id, 1), {});

  const ratedAgain = {
    ...saved,
    ...reviewWord(saved, wordId, true, 300, { all: true }),
  };
  assert.equal(canUndoWordReview(ratedAgain), false);
  assert.deepEqual(undoWordReview(ratedAgain, round.id, 1), {});
});

test("a filtered book round can exceed ten cards and resume after reload", () => {
  const state = defaults();
  const lesson = {
    id: "class-list",
    title: "Class list",
    url: "",
    locator: "Book 1 · Lesson 3",
  };
  const cards = Array.from({ length: 32 }, (_, index) => ({
    ...state.entries[0],
    id: `book1-card-${index + 1}`,
    english: `Class word ${index + 1}`,
    reviewStatus: "sourced",
    source: lesson,
  }));
  state.entries.push(
    ...cards,
    { ...cards[0], id: "pending-class-card", reviewStatus: "pending" },
    {
      ...cards[0],
      id: "other-lesson-card",
      source: { ...lesson, locator: "Book 1 · Lesson 4" },
    },
  );
  const scope = { group: "book1", lesson: "3" };
  const round = createWordReview(
    state,
    { scope, limit: 25 },
    { id: "long-review", now: 100 },
  );
  assert.equal(round.wordIds.length, 25);
  let session = { ...state, wordReview: round };
  for (let position = 0; position < 11; position++) {
    session = {
      ...session,
      ...rateWordReview(
        session,
        {
          roundId: round.id,
          position,
          wordId: round.wordIds[position],
          remembered: true,
        },
        200 + position,
      ),
    };
  }
  const store = memory();
  assert.equal(persistState(session, store), true);
  const resumed = loadStateResult(store);
  assert.equal(resumed.status, "ready");
  assert.deepEqual(resumed.state.wordReview.wordIds, round.wordIds);
  assert.equal(resumed.state.wordReview.answers.length, 11);

  const all = createWordReview(
    resumed.state,
    { scope, limit: "all" },
    { id: "whole-lesson", now: 300 },
  );
  assert.deepEqual(new Set(all.wordIds), new Set(cards.map(({ id }) => id)));
  assert.equal(
    persistState({ ...resumed.state, wordReview: all }, store),
    true,
  );
  assert.deepEqual(loadStateResult(store).state.wordReview, all);
});

test("daily practice resumes checked feedback and counts after a real storage roundtrip", () => {
  let state = defaults();
  Object.assign(
    state,
    startDailyPractice(state, { id: "daily-roundtrip", now: 100 }),
  );
  Object.assign(
    state,
    gradeDailyPractice(
      state,
      {
        sessionId: state.dailyPractice.id,
        taskId: state.dailyPractice.taskIds[0],
        skipped: true,
      },
      200,
    ),
  );
  const storage = memory();
  assert.equal(persistState(state, storage), true);
  const loaded = loadStateResult(storage);
  assert.equal(loaded.status, "ready");
  assert.deepEqual(loaded.state.dailyPractice, state.dailyPractice);
  assert.deepEqual(loaded.state.verbProgress, state.verbProgress);
  assert.equal(loaded.state.reviews, state.reviews);
  const invalid = {
    ...state,
    dailyPractice: { ...state.dailyPractice, answer: "forged" },
  };
  const raw = JSON.stringify(invalid);
  const damaged = memory(raw);
  assert.equal(loadStateResult(damaged).status, "recovery");
  assert.equal(persistState(defaults(), damaged), false);
  assert.equal(damaged.getItem(STORAGE_KEY), raw);
});

test("old unlabelled v2 chat moves into an archive with an exact backup and no loss of learner state", () => {
  const original = defaults();
  delete original.chatSession;
  delete original.chatArchive;
  original.notes = "My actual lesson notes";
  original.reviews = 9;
  original.chat = [
    { role: "user", content: "Which books guide you?" },
    {
      role: "assistant",
      content: "Older incorrect Arabic",
      translation: "Earlier test",
    },
  ];
  const raw = JSON.stringify(original);
  const storage = memory(raw);
  const loaded = loadStateResult(storage);
  assert.equal(loaded.status, "migrated");
  assert.equal(storage.getItem(STORAGE_KEY), raw);
  assert.deepEqual(loaded.state.chat, []);
  assert.deepEqual(loaded.state.chatArchive[0].messages, original.chat);
  assert.equal(loaded.state.chatArchive[0].session, null);
  assert.deepEqual(loaded.state.entries, original.entries);
  assert.deepEqual(loaded.state.progress, original.progress);
  assert.equal(loaded.state.notes, original.notes);
  assert.equal(loaded.state.reviews, 9);
  assert.equal(persistState(loaded.state, storage), true);
  assert.equal(storage.getItem(CHAT_BACKUP_KEY), raw);
  const restored = loadStateResult(storage);
  assert.equal(restored.status, "ready");
  assert.deepEqual(restored.state.chatArchive, loaded.state.chatArchive);
  assert.equal(restored.state.chatArchive.length, 1);
});

test("chat upgrade refuses to overwrite the original save when its backup cannot be written", () => {
  const original = defaults();
  original.chat = [{ role: "assistant", content: "Keep this older message" }];
  const raw = JSON.stringify(original);
  const storage = memory(raw, (key) => key === CHAT_BACKUP_KEY);
  const loaded = loadStateResult(storage);
  assert.equal(loaded.status, "migrated");
  assert.equal(persistState(loaded.state, storage), false);
  assert.equal(storage.getItem(STORAGE_KEY), raw);
  assert.equal(storage.getItem(CHAT_BACKUP_KEY), null);
});

test("active conversation provenance and archived messages survive a reload without becoming legacy history", () => {
  const original = defaults();
  const target = {
    provider: "anthropic",
    model: "claude-sonnet-5-5",
    collectionId: original.selectedSetId,
    collectionTitle: "Feelings & expressions",
  };
  Object.assign(
    original,
    startConversation(original, target, { id: "first", now: 10 }),
  );
  Object.assign(
    original,
    appendConversationReply(
      original,
      "first",
      { role: "user", content: "أَهْلًا" },
      {
        provider: target.provider,
        model: target.model,
        content: "أَهْلًا بِكَ!",
      },
    ),
  );
  Object.assign(
    original,
    startConversation(original, target, { id: "second", now: 20 }),
  );
  Object.assign(
    original,
    appendConversationReply(
      original,
      "second",
      { role: "user", content: "كيف حالك؟" },
      {
        provider: target.provider,
        model: target.model,
        content: "بِخَيْرٍ!",
      },
    ),
  );
  const storage = memory();
  assert.equal(persistState(original, storage), true);
  const restored = loadStateResult(storage);
  assert.equal(restored.status, "ready");
  assert.deepEqual(restored.state.chatSession, original.chatSession);
  assert.deepEqual(restored.state.chat, original.chat);
  assert.deepEqual(restored.state.chatArchive, original.chatArchive);
  assert.equal(
    restored.state.chatArchive[0].session.model,
    "claude-sonnet-5-5",
  );
});

test("malformed conversation archives enter recovery and leave the original payload untouched", () => {
  for (const change of [
    (state) => {
      state.chatArchive = false;
    },
    (state) => {
      state.chatSession = { id: "bad", provider: "anthropic" };
    },
    (state) => {
      state.chatArchive = [{ id: "broken", messages: [] }];
    },
  ]) {
    const state = defaults();
    change(state);
    const raw = JSON.stringify(state);
    const storage = memory(raw);
    assert.equal(loadStateResult(storage).status, "recovery");
    assert.equal(persistState(defaults(), storage), false);
    assert.equal(storage.getItem(STORAGE_KEY), raw);
  }
});

const legacy = (words = initialWords) => ({
  version: 1,
  words,
  notes: "My class notes",
  reviews: 7,
  preferences: { vowels: false },
});

test("1000 legacy words migrate without truncation, with exact original backup before write", () => {
  const words = Array.from({ length: 1000 }, (_, index) => ({
    ...initialWords[0],
    id: `legacy-${index}`,
    status: index === 999 ? "Review" : "New",
  }));
  const raw = JSON.stringify(legacy(words));
  const storage = memory(raw);
  const result = loadStateResult(storage);
  assert.equal(result.status, "migrated");
  assert.equal(
    storage.getItem(STORAGE_KEY),
    raw,
    "load must not mutate storage",
  );
  assert.equal(result.state.entries.length, 1000);
  assert.deepEqual(result.state.progress["legacy-999"], {
    status: "Review",
    reviewCount: 0,
    lastReviewedAt: null,
  });
  assert.equal(result.state.reviews, 7);
  assert.equal(result.state.notes, "My class notes");
  assert.equal(result.state.preferences.vowels, false);
  assert.equal(persistState(result.state, storage), true);
  assert.equal(storage.getItem(LEGACY_BACKUP_KEY), raw);
  const restored = loadStateResult(storage);
  assert.equal(restored.status, "ready");
  assert.equal(restored.state.entries.length, 1000);
  assert.deepEqual(restored.state.progress, result.state.progress);
});

test("legacy migration preserves custom words and IDs without inventing review history", () => {
  const custom = {
    ...initialWords[0],
    id: "my-word",
    arabic: "عَلَم",
    english: "flag",
    status: "Practiced",
  };
  const result = loadStateResult(
    memory(JSON.stringify(legacy([...initialWords, custom]))),
  );
  assert.equal(result.status, "migrated");
  assert.equal(result.state.entries.at(-1).id, "my-word");
  assert.equal(result.state.entries.at(-1).reviewStatus, "personal");
  assert.equal(result.state.entries.at(-1).source.locator, "my-word");
  assert.ok(
    result.state.collections
      .find((set) => set.id === "personal")
      .entryIds.includes("my-word"),
  );
  assert.deepEqual(result.state.progress["my-word"], {
    status: "Practiced",
    reviewCount: 0,
    lastReviewedAt: null,
  });
});

test("intentional empty collections remain empty through migration and reload", () => {
  const storage = memory(JSON.stringify(legacy([])));
  const migrated = loadStateResult(storage);
  assert.equal(migrated.status, "migrated");
  assert.equal(migrated.state.entries.length, 0);
  assert.equal(persistState(migrated.state, storage), true);
  assert.equal(loadStateResult(storage).state.entries.length, 0);
});

test("known original seed migrates to authored enrichment while an edited legacy seed is preserved", () => {
  const oldHappy = {
    ...initialWords.find((word) => word.id === "happy"),
    status: "Review",
  };
  const migrated = loadStateResult(memory(JSON.stringify(legacy([oldHappy]))));
  const upgraded = migrated.state.entries[0];
  const current = defaults().entries.find((word) => word.id === "happy");
  assert.equal(migrated.status, "migrated");
  assert.equal(upgraded.id, "happy");
  assert.equal(upgraded.reviewStatus, "ai-reviewed");
  assert.equal(upgraded.example, current.example);
  assert.notEqual(upgraded.example, oldHappy.example);
  assert.deepEqual(upgraded.forms, current.forms);
  assert.equal(upgraded.usageNotes, current.usageNotes);
  assert.equal(migrated.state.progress.happy.status, "Review");

  const edited = {
    ...oldHappy,
    example: "أَنَا سَعِيدٌ فِي الْبَيْتِ.",
    translation: "I am happy at home.",
  };
  const preserved = loadStateResult(memory(JSON.stringify(legacy([edited]))))
    .state.entries[0];
  assert.equal(preserved.id, "happy");
  assert.equal(preserved.example, edited.example);
  assert.equal(preserved.translation, edited.translation);
  assert.equal(preserved.reviewStatus, "personal");
  assert.equal(preserved.usageNotes, undefined);
  assert.equal(preserved.source.id, "legacy-personal");
});

test("corrupt, invalid-ID and unknown-version payloads cannot be overwritten automatically", () => {
  const payloads = [
    "{bad",
    JSON.stringify({ version: 99, notes: "keep me" }),
    JSON.stringify(legacy([...initialWords, { id: "broken" }])),
    JSON.stringify(legacy([...initialWords, initialWords[0]])),
  ];
  for (const raw of payloads) {
    const storage = memory(raw);
    const result = loadStateResult(storage);
    assert.equal(result.status, "recovery");
    assert.equal(result.raw, raw);
    assert.equal(persistState(result.state, storage), false);
    assert.equal(storage.getItem(STORAGE_KEY), raw);
  }
});

test("v2 validates duplicate IDs, collection references and progress without replacing raw data", () => {
  for (const mutate of [
    (state) => state.entries.push({ ...state.entries[0] }),
    (state) => state.collections[0].entryIds.push("missing"),
    (state) => {
      state.notes = { malformed: true };
    },
    (state) => {
      state.progress[state.entries[0].id] = {
        status: "Mastered",
        reviewCount: 0,
        lastReviewedAt: null,
      };
    },
  ]) {
    const state = defaults();
    mutate(state);
    const raw = JSON.stringify(state),
      storage = memory(raw);
    assert.equal(loadStateResult(storage).status, "recovery");
    assert.equal(persistState(defaults(), storage), false);
    assert.equal(storage.getItem(STORAGE_KEY), raw);
  }
});

test("blocked storage and migration backup failure preserve existing data", () => {
  const unavailable = loadStateResult({
    getItem() {
      throw new Error("blocked");
    },
  });
  assert.equal(unavailable.status, "unavailable");
  assert.equal(unavailable.raw, null);
  const raw = JSON.stringify(legacy());
  const storage = memory(raw, (key) => key === LEGACY_BACKUP_KEY);
  const migrated = loadStateResult(storage);
  assert.equal(persistState(migrated.state, storage), false);
  assert.equal(storage.getItem(STORAGE_KEY), raw);
});

test("malformed optional metadata triggers recovery without losing the saved payload", () => {
  for (const mutate of [
    (entry) => {
      entry.forms = false;
    },
    (entry) => {
      entry.forms = "not an array";
    },
    (entry) => {
      entry.forms = [false];
    },
    (entry) => {
      entry.forms = [{ arabic: "كلمة", label: { bad: true } }];
    },
    (entry) => {
      entry.lemma = ["كلمة"];
    },
    (entry) => {
      entry.partOfSpeech = false;
    },
    (entry) => {
      entry.usageNotes = { bad: true };
    },
    (entry) => {
      entry.source.license = { bad: true };
    },
    (entry) => {
      entry.source.attribution = ["wrong shape"];
    },
    (entry) => {
      entry.source = [];
    },
  ]) {
    const state = defaults();
    mutate(state.entries[0]);
    const raw = JSON.stringify(state),
      storage = memory(raw);
    assert.equal(loadStateResult(storage).status, "recovery");
    assert.equal(loadStateResult(storage).raw, raw);
    assert.equal(persistState(defaults(), storage), false);
    assert.equal(storage.getItem(STORAGE_KEY), raw);
  }
});

test("failed final migration write retains both original data and migration backup", () => {
  const raw = JSON.stringify(legacy());
  const storage = memory(raw, (key) => key === STORAGE_KEY);
  assert.equal(persistState(loadStateResult(storage).state, storage), false);
  assert.equal(storage.getItem(STORAGE_KEY), raw);
  assert.equal(storage.getItem(LEGACY_BACKUP_KEY), raw);
});

test("repeated explicit recovery preserves every distinct original backup", () => {
  const raw = "{bad",
    storage = memory(raw);
  assert.equal(recoverState(defaults(), storage), true);
  assert.equal(storage.getItem(RECOVERY_BACKUP_KEY), raw);
  assert.equal(loadStateResult(storage).status, "ready");
  storage.items.set(STORAGE_KEY, "different corrupt payload");
  assert.equal(recoverState(defaults(), storage), true);
  assert.equal(loadStateResult(storage).status, "ready");
  assert.equal(
    storage.getItem(`${RECOVERY_BACKUP_KEY}:2`),
    "different corrupt payload",
  );
  assert.equal(storage.getItem(RECOVERY_BACKUP_KEY), raw);
});

test("v2 roundtrip preserves source metadata, pending records, long notes and separated progress", () => {
  const state = defaults();
  state.entries[0].reviewStatus = "pending";
  state.entries[0].lemma = "شَعَرَ";
  state.notes = "ن".repeat(10000);
  state.progress[state.entries[1].id] = {
    status: "Review",
    reviewCount: 2,
    lastReviewedAt: 1000,
  };
  const storage = memory();
  assert.equal(persistState(state, storage), true);
  const restored = loadStateResult(storage).state;
  assert.deepEqual(restored.entries, state.entries);
  assert.deepEqual(restored.collections, state.collections);
  assert.deepEqual(restored.progress, state.progress);
  assert.equal(restored.notes.length, 10000);
});

test("older v2 payloads without verb progress load and roundtrip without recovery", () => {
  const state = defaults();
  delete state.verbProgress;
  const storage = memory(JSON.stringify(state));
  const loaded = loadStateResult(storage);
  assert.equal(loaded.status, "ready");
  assert.deepEqual(loaded.state.verbProgress, {});
  assert.equal(persistState(loaded.state, storage), true);
  assert.deepEqual(loadStateResult(storage).state.verbProgress, {});
  assert.deepEqual(
    loadStateResult(memory(JSON.stringify(legacy()))).state.verbProgress,
    {},
  );
});

test("verb counters persist independently of vocabulary recall statistics", () => {
  const state = defaults();
  state.reviews = 7;
  state.verbProgress = {
    "write:past:ana": { attempts: 3, correct: 2, lastPracticedAt: 1234 },
    "read:present:huwa": { attempts: 0, correct: 0, lastPracticedAt: null },
  };
  const storage = memory();
  assert.equal(persistState(state, storage), true);
  const loaded = loadStateResult(storage);
  assert.equal(loaded.status, "ready");
  assert.deepEqual(loaded.state.verbProgress, state.verbProgress);
  assert.equal(loaded.state.reviews, 7);
  assert.deepEqual(loaded.state.progress, {});
});

test("invalid supplied verb progress enters recovery and preserves raw data", () => {
  const valid = { attempts: 2, correct: 1, lastPracticedAt: 1234 };
  for (const verbProgress of [
    null,
    false,
    [],
    "wrong shape",
    { "write:past:ana": false },
    { "write:past:ana": { ...valid, attempts: -1 } },
    { "write:past:ana": { ...valid, attempts: 1.5 } },
    { "write:past:ana": { ...valid, correct: 3 } },
    { "write:past:ana": { ...valid, correct: "1" } },
    { "write:past:ana": { ...valid, lastPracticedAt: -1 } },
    { "write:past:ana": { attempts: 2, correct: 1 } },
    { "wrong-key": valid },
  ]) {
    const state = defaults();
    state.verbProgress = verbProgress;
    const raw = JSON.stringify(state),
      storage = memory(raw);
    const loaded = loadStateResult(storage);
    assert.equal(loaded.status, "recovery");
    assert.equal(loaded.raw, raw);
    assert.equal(persistState(defaults(), storage), false);
    assert.equal(storage.getItem(STORAGE_KEY), raw);
  }
});

test("search ignores optional vowels while lexical identity preserves homographs and senses", () => {
  assert.equal(normalizeArabic("عِلْم"), normalizeArabic("عَلَم"));
  assert.notEqual(
    lexicalDuplicateKey("عِلْم", "knowledge"),
    lexicalDuplicateKey("عَلَم", "flag"),
  );
  assert.notEqual(
    lexicalDuplicateKey("عين", "eye"),
    lexicalDuplicateKey("عين", "spring"),
  );
  assert.equal(
    lexicalDuplicateKey("ا\u0654مل", " Hope "),
    lexicalDuplicateKey("أمل", "hope"),
  );
  assert.equal(normalizeArabic("أَشْـعُرُ"), normalizeArabic("أشعر"));
});

test("vowel display preserves hamza and madda for canonically equivalent spellings", () => {
  for (const [decomposed, composed] of [
    ["ا\u0654َمَلٌ", "أَمَلٌ"],
    ["ا\u0655ِبْرَةٌ", "إِبْرَةٌ"],
    ["ا\u0653دَمُ", "آدَمُ"],
  ]) {
    assert.equal(
      displayArabic(decomposed, true),
      displayArabic(composed, true),
    );
    assert.equal(
      displayArabic(decomposed, false),
      displayArabic(composed, false),
    );
  }
  assert.equal(displayArabic("ا\u0654َمَلٌ", false), "أمل");
  assert.equal(displayArabic("ا\u0653دَمُ", false), "آدم");
});
