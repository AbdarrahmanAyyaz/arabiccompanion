import test from "node:test";
import assert from "node:assert/strict";
import { defaults } from "../src/storage.js";
import {
  createCatalog,
  getWords,
  getLibraryWords,
  getSelectedCollection,
  selectPracticeWords,
  reviewWord,
  selectTutorWords,
  prepareImport,
  commitImport,
  approveEntry,
} from "../src/content.js";

const payload = () => ({
  version: 1,
  source: {
    id: "fixture",
    title: "Authored test fixture",
    url: "",
    license: "Original practice",
    attribution: "Test author",
  },
  collection: { id: "fixture", title: "Fixture" },
  entries: [
    {
      id: "fixture:knowledge",
      arabic: "عِلْمٌ",
      english: "knowledge",
      locator: "record 1",
      reviewStatus: "ai-reviewed",
    },
    {
      id: "fixture:flag",
      arabic: "عَلَمٌ",
      english: "flag",
      locator: "record 2",
    },
  ],
});

test("catalog contains sourced AI-reviewed forms without learner status", () => {
  const { entries, collections } = createCatalog();
  assert.ok(entries.length >= 12);
  assert.equal(new Set(entries.map((e) => e.id)).size, entries.length);
  assert.ok(
    entries.every(
      (e) =>
        e.source.locator &&
        e.reviewStatus === "ai-reviewed" &&
        e.lemma &&
        !("status" in e),
    ),
  );
  assert.equal(collections.find((c) => c.id === "feelings").entryIds.length, 8);
});
test("selection filters review while the tutor can retrieve relevant words from other collections", () => {
  const s = defaults();
  assert.equal(getWords(s).length, 8);
  s.selectedSetId = "daily-life";
  assert.equal(getSelectedCollection(s).title, "Everyday life");
  assert.equal(getWords(s).length, 4);
  assert.ok(selectTutorWords(s, "hope").some((e) => e.id === "hope"));
  assert.ok(
    selectTutorWords(s, "hope", 24, { scope: "selected" }).every(
      (e) => e.id !== "hope",
    ),
  );
  assert.deepEqual(selectTutorWords(s, "Explain photosynthesis"), []);
});
test("successful practice advances past the original five and preserves content", () => {
  let s = defaults();
  const content = JSON.stringify(s.entries);
  const first = selectPracticeWords(s);
  for (const e of first) s = { ...s, ...reviewWord(s, e.id, true, 100) };
  const next = selectPracticeWords(s, 5, { now: 101 });
  assert.ok(next.some((e) => !first.some((old) => old.id === e.id)));
  assert.equal(s.reviews, 5);
  assert.equal(JSON.stringify(s.entries), content);
  assert.equal(s.progress[first[0].id].reviewCount, 1);
});
test("failed recall stays due; least recently practiced rotates", () => {
  let s = defaults();
  for (const [i, e] of s.entries.entries())
    s = { ...s, ...reviewWord(s, e.id, true, 100 + i) };
  const target = getWords(s).at(-1);
  s = { ...s, ...reviewWord(s, target.id, false, 500) };
  assert.equal(selectPracticeWords(s)[0].id, target.id);
});
test("tutor retrieves a relevant selected entry beyond index 40, with provenance", () => {
  const s = defaults();
  const more = Array.from({ length: 60 }, (_, i) => ({
    ...s.entries[0],
    id: `extra:${i}`,
    arabic: `كلمة${i}`,
    english: `item${i}`,
  }));
  more[59] = { ...more[59], arabic: "قِطَارٌ", english: "train" };
  s.entries.push(...more);
  s.collections[0].entryIds.push(...more.map((e) => e.id));
  const context = selectTutorWords(s, "What does قِطَارٌ mean?", 5);
  assert.equal(context[0].id, "extra:59");
  assert.ok(context[0].source.locator);
  assert.equal(context.length, 1);
  assert.equal(
    selectTutorWords(s, "What does قِطَارٌ mean?", 5, { scope: "selected" })
      .length,
    5,
  );
});
test("imports stage as pending, preserving homographs, source and attribution", () => {
  const s = defaults();
  const before = JSON.stringify(s);
  const stage = prepareImport(s, payload());
  assert.equal(JSON.stringify(s), before);
  assert.equal(stage.summary.new, 2);
  assert.equal(stage.summary.pending, 2);
  assert.ok(stage.entries.every((e) => e.reviewStatus === "pending"));
  assert.equal(stage.entries[0].source.attribution, "Test author");
  const next = { ...s, ...commitImport(s, stage) };
  assert.equal(getWords(next).length, 0);
  assert.equal(selectTutorWords(next, "knowledge").length, 0);
  const checked = { ...next, ...approveEntry(next, "fixture:knowledge") };
  assert.equal(getWords(checked).length, 1);
  assert.equal(getWords(checked)[0].reviewStatus, "personal");
});
test("repeat import preserves user approval and progress without duplicating entries", () => {
  let s = defaults();
  s = { ...s, ...commitImport(s, prepareImport(s, payload())) };
  s = { ...s, ...approveEntry(s, "fixture:flag") };
  s = { ...s, ...reviewWord(s, "fixture:flag", true, 1000) };
  const count = s.entries.length;
  const stage = prepareImport(s, payload());
  assert.equal(stage.summary.new, 0);
  assert.equal(stage.summary.unchanged, 2);
  s = { ...s, ...commitImport(s, stage) };
  assert.equal(s.entries.length, count);
  assert.equal(s.progress["fixture:flag"].lastReviewedAt, 1000);
  assert.equal(
    s.entries.find((e) => e.id === "fixture:flag").reviewStatus,
    "personal",
  );
});
test("matching imports add missing details to suggestions and keep vowelled senses and flashcards separate", () => {
  const input = payload();
  const seed = defaults();
  const firstImport = payload();
  firstImport.source.id = "existing-source";
  firstImport.collection = { id: "saved-words", title: "Saved words" };
  firstImport.entries = [{ ...firstImport.entries[1], id: "saved-flag" }];
  const state = {
    ...seed,
    ...commitImport(seed, prepareImport(seed, firstImport)),
  };
  const flag = state.entries.find((entry) => entry.id === "saved-flag");
  input.matchExisting = "word-and-meaning";
  const incomingFlag = input.entries.find((entry) => entry.english === "flag");
  incomingFlag.example = "هَذَا عَلَمٌ.";
  incomingFlag.translation = "This is a flag.";
  incomingFlag.forms = [{ arabic: "أَعْلَامٌ", label: "Plural" }];
  input.entries.push({
    ...input.entries[0],
    id: "fixture:existing-flashcard",
    arabic: state.entries[0].arabic,
    english: state.entries[0].english,
    example: "Unreviewed alternate example",
  });
  const preview = prepareImport(state, input);
  assert.equal(preview.summary.enriched, 1);
  assert.equal(preview.summary.new, 1);
  const next = { ...state, ...commitImport(state, preview) };
  assert.equal(next.entries[0], state.entries[0]);
  const savedFlag = next.entries.find((entry) => entry.id === flag.id);
  assert.equal(savedFlag.example, incomingFlag.example);
  assert.equal(savedFlag.reviewStatus, "pending");
  assert.equal(savedFlag.source.id, flag.source.id);
  assert.equal(
    savedFlag.source.detailsFrom,
    "Authored test fixture · record 2",
  );
  assert.ok(
    getLibraryWords(next, { query: "أعلام" }).some(
      (entry) => entry.id === flag.id,
    ),
  );
  assert.ok(next.entries.some((entry) => entry.english === "knowledge"));
  const repeat = prepareImport(next, input);
  assert.equal(repeat.summary.enriched, 0);
  assert.equal(repeat.summary.new, 0);
  assert.equal(prepareImport(next, firstImport).summary.unchanged, 1);
  firstImport.entries[0].example = "Different example in the original source";
  assert.equal(prepareImport(next, firstImport).summary.conflict, 1);
});
test("conflicts, malformed records and repeated IDs reconcile without replacing content", () => {
  let s = defaults();
  s = { ...s, ...commitImport(s, prepareImport(s, payload())) };
  const changed = payload();
  changed.entries[0].english = "incorrect replacement";
  changed.entries.push(changed.entries[1], { arabic: "غير صالح" });
  const stage = prepareImport(s, changed);
  assert.deepEqual(
    [
      stage.summary.total,
      stage.summary.new,
      stage.summary.unchanged,
      stage.summary.conflict,
      stage.summary.rejected,
    ],
    [4, 0, 1, 1, 2],
  );
  s = { ...s, ...commitImport(s, stage) };
  assert.equal(
    s.entries.find((e) => e.id === "fixture:knowledge").english,
    "knowledge",
  );
});
test("stale, tampered and fabricated staging cannot commit", () => {
  const s = defaults();
  const stage = prepareImport(s, payload());
  assert.throws(() => commitImport(s, { ...stage }));
  assert.throws(() => commitImport({ ...s, entries: [] }, stage));
  stage.entries[0].reviewStatus = "personal";
  assert.throws(() => commitImport(s, stage));
});
test("empty accepted set stays empty and pending records never enter practice", () => {
  const s = defaults();
  s.entries = s.entries.map((e) => ({ ...e, reviewStatus: "pending" }));
  assert.equal(getWords(s, { all: true }).length, 0);
  assert.equal(selectPracticeWords(s).length, 0);
});
test("linguistic and licensing metadata survives import and malformed metadata is rejected", () => {
  const input = payload();
  input.entries[0].lemma = "عِلْم";
  input.entries[0].forms = [{ arabic: "عُلُوم", label: "plural" }];
  const staged = prepareImport(defaults(), input);
  assert.equal(staged.entries[0].forms[0].label, "plural");
  assert.equal(staged.entries[0].source.license, "Original practice");
  input.entries[0].forms = false;
  assert.equal(prepareImport(defaults(), input).summary.rejected, 1);
  input.source.license = { invalid: true };
  assert.equal(prepareImport(defaults(), input).summary, null);
});
test("relevant tutor metadata has a UTF-8 budget even for large Arabic entries", () => {
  const s = defaults();
  const entries = Array.from({ length: 70 }, (_, i) => ({
    ...s.entries[0],
    id: `budget:${i}`,
    english: `item${i}`,
    example: "ع".repeat(2000),
    translation: "long ".repeat(400),
    usageNotes: "ع".repeat(2000),
  }));
  s.entries = entries;
  s.collections[0].entryIds = entries.map((e) => e.id);
  const context = selectTutorWords(s, "item69");
  assert.equal(context[0].id, "budget:69");
  assert.ok(new TextEncoder().encode(JSON.stringify(context)).length <= 24000);
  assert.ok(context[0].forms.length > 0);
});

test("the saved library includes pending words across collections beyond the first 60", () => {
  const s = defaults();
  const suggestions = Array.from({ length: 70 }, (_, i) => ({
    ...s.entries[0],
    id: `library:${i}`,
    arabic: `كَلِمَةٌ ${i}`,
    english: `library suggestion ${i}`,
    reviewStatus: "pending",
  }));
  s.entries.push(...suggestions);
  s.collections.push({
    id: "other",
    title: "Other source",
    entryIds: suggestions.map((e) => e.id),
  });
  const before = JSON.stringify(s);
  assert.equal(getLibraryWords(s).length, s.entries.length);
  assert.equal(getLibraryWords(s, { filter: "To check" }).length, 70);
  assert.equal(
    getLibraryWords(s, { query: "library suggestion 69" })[0].id,
    "library:69",
  );
  assert.equal(getLibraryWords(s, { query: "كلمة 69" })[0].id, "library:69");
  assert.equal(getLibraryWords(s, { filter: "My flashcards" }).length, 12);
  assert.equal(JSON.stringify(s), before);
});

test("an individually saved card is globally reviewable without changing class selection", () => {
  let s = defaults();
  const selected = s.selectedSetId;
  const stage = prepareImport(s, payload());
  s = { ...s, ...commitImport(s, stage), selectedSetId: selected };
  assert.deepEqual(reviewWord(s, "fixture:flag", true, 100, { all: true }), {});
  s = { ...s, ...approveEntry(s, "fixture:flag") };
  assert.equal(s.selectedSetId, selected);
  assert.equal(
    s.entries.find((e) => e.id === "fixture:knowledge").reviewStatus,
    "pending",
  );
  assert.ok(!getWords(s).some((e) => e.id === "fixture:flag"));
  assert.ok(
    selectPracticeWords(s, 100, { all: true }).some(
      (e) => e.id === "fixture:flag",
    ),
  );
  s = { ...s, ...reviewWord(s, "fixture:flag", false, 100, { all: true }) };
  assert.equal(s.reviews, 1);
  assert.equal(s.progress["fixture:flag"].status, "Review");
  assert.equal(selectPracticeWords(s, 5, { all: true })[0].id, "fixture:flag");
  assert.equal(
    getLibraryWords(s, { filter: "Needs review" })[0].id,
    "fixture:flag",
  );
  assert.equal(s.selectedSetId, selected);
  assert.deepEqual(
    reviewWord(s, "fixture:knowledge", true, 101, { all: true }),
    {},
  );
  assert.deepEqual(reviewWord(s, "fixture:flag", true, 101), {});
});
