import test from "node:test";
import assert from "node:assert/strict";
import { defaults, loadStateResult } from "../src/storage.js";
import {
  reviewWord,
  selectPracticeWords,
  getLearningEvidence,
  selectTutorWords,
} from "../src/content.js";
test("word recall schedules later review without counting introduction as mastery", () => {
  let state = defaults(),
    now = 1000;
  state = { ...state, ...reviewWord(state, "feel", true, now, { all: true }) };
  assert.equal(state.progress.feel.dueAt, now + 86400000);
  assert.equal(state.progress.feel.recallStreak, 1);
  assert.ok(
    !selectPracticeWords(state, 3, { all: true, now }).some(
      (w) => w.id === "feel",
    ),
  );
  state = {
    ...state,
    ...reviewWord(state, "feel", true, now + 86400000, { all: true }),
  };
  assert.equal(state.progress.feel.dueAt, now + 86400000 + 3 * 86400000);
  state = {
    ...state,
    ...reviewWord(state, "feel", false, now + 2 * 86400000, { all: true }),
  };
  assert.equal(state.progress.feel.recallStreak, 0);
  assert.equal(state.progress.feel.dueAt, now + 2 * 86400000 + 600000);
  assert.equal(
    selectPracticeWords(state, 1, {
      all: true,
      now: state.progress.feel.dueAt,
    })[0].id,
    "feel",
  );
  assert.equal(
    loadStateResult({ getItem: () => JSON.stringify(state) }).state.progress
      .feel.dueAt,
    state.progress.feel.dueAt,
  );
});
test("book-scoped daily words and global tutor evidence use the same accepted library", () => {
  let state = defaults();
  state.entries[0].source.locator = "Book 1 · Lesson 3";
  state.selectedSetId = "personal";
  state = {
    ...state,
    ...reviewWord(state, state.entries[0].id, true, 100, { all: true }),
  };
  assert.ok(
    selectPracticeWords(state, 100, { all: true, book: "book1" }).some(
      (w) => w.id === state.entries[0].id,
    ),
  );
  assert.ok(
    getLearningEvidence(state).selectedEntries.some(
      (w) => w.id === state.entries[0].id,
    ),
  );
  assert.equal(selectTutorWords(state, "", 24, { scope: "all" }).length, 12);
  const pending = {
    ...state.entries[0],
    id: "pending",
    reviewStatus: "pending",
  };
  state.entries.push(pending);
  assert.ok(
    !selectTutorWords(state, "", 24, { scope: "all" }).some(
      (w) => w.id === "pending",
    ),
  );
});
