import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTutorContext,
  MAX_TUTOR_CONTEXT_BYTES,
  TutorContextBudgetError,
} from "../src/tutor-context.js";

const byteLength = (value) =>
  new TextEncoder().encode(JSON.stringify(value)).length;
const source = {
  id: "class-notes",
  title: "Learner class notes",
  locator: "Lesson 6 · authored examples",
  url: `https://example.com/${"a".repeat(1800)}`,
  license: "Source permission remains in the catalog",
  attribution: "Original author",
};
const word = (id, arabic, english, extras = {}) => ({
  id,
  arabic,
  english,
  reviewStatus: "ai-reviewed",
  source: { ...source },
  ...extras,
});
const chat = (words, extras = {}) => ({
  collection: { id: "feelings", title: "Feelings" },
  messages: [{ role: "user", content: "Let’s practise" }],
  notes: "Our class practises feelings.",
  words,
  ...extras,
});
function freeze(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

test("repeated provenance is compacted without inventing dictionary evidence or modifying the catalog", () => {
  const input = freeze(
    chat([
      word("happy", "سَعِيدٌ", "happy", {
        lemma: "سَعِيد",
        usageNotes: "An adjective.",
        example: "أَنَا سَعِيدٌ.",
        translation: "I am happy.",
      }),
      word("hope", "أَمَلٌ", "hope"),
    ]),
  );
  const before = JSON.stringify(input);
  const result = buildTutorContext(input);
  assert.equal(result.notes, input.notes);
  assert.equal(result.contextLimited, false);
  assert.equal(result.collection.sources.length, 1);
  assert.deepEqual(result.collection.sources[0], {
    ref: "s1",
    id: source.id,
    title: source.title,
    locator: source.locator,
  });
  assert.ok(result.words.every((item) => item.sourceRef === "s1"));
  assert.equal(result.words[0].example, input.words[0].example);
  assert.ok(byteLength(result) < byteLength(input));
  assert.equal(JSON.stringify(result).includes(source.url), false);
  assert.equal(JSON.stringify(result).includes("Al-Bustān"), false);
  assert.equal(JSON.stringify(input), before);
});

test("large Arabic notes and selected sets fit the UTF-8 limit with a codepoint-safe excerpt", () => {
  const input = freeze(
    chat(
      Array.from({ length: 150 }, (_, index) =>
        word(`w-${index}`, `كَلِمَةٌ ${index}`, `word ${index}`),
      ),
      {
        notes: 'أَشْعُرُ 😀\n\t"\\'.repeat(5000),
      },
    ),
  );
  const result = buildTutorContext(input);
  assert.ok(byteLength(result) <= MAX_TUTOR_CONTEXT_BYTES);
  assert.equal(result.contextLimited, true);
  assert.ok(result.notes.length > 0);
  assert.ok(input.notes.startsWith(result.notes));
  assert.equal(result.notes.includes("\uFFFD"), false);
  assert.equal(/\p{Surrogate}/u.test(result.notes), false);
  assert.ok(result.words.length < input.words.length);
  assert.equal(input.words.length, 150);
});

test("requested homographs beyond the initial rows remain separate complete readings", () => {
  const distractors = Array.from({ length: 80 }, (_, index) =>
    word(`d-${index}`, `مُفْرَدَةٌ ${index}`, `distractor ${index}`, {
      usageNotes: "Long unrelated detail. ".repeat(100),
    }),
  );
  const readings = [
    word("knowledge", "عِلْم", "knowledge"),
    word("flag", "عَلَم", "flag"),
  ];
  const input = chat([...distractors, ...readings], {
    messages: [{ role: "user", content: "ما معنى علم؟" }],
  });
  const result = buildTutorContext(input, { byteLimit: 1800 });
  assert.deepEqual(
    result.words
      .slice(0, 2)
      .map(({ id, arabic, english }) => ({ id, arabic, english })),
    readings.map(({ id, arabic, english }) => ({ id, arabic, english })),
  );
  assert.ok(byteLength(result) <= 1800);
  assert.equal(result.contextLimited, true);
});

test("requested inflected forms survive exactly while unmatched enrichment can be omitted", () => {
  const matchedForm = {
    arabic: "تَكْتُبِينَ",
    label: "you feminine singular · indicative present",
  };
  const input = chat(
    [
      word("write", "كَتَبَ", "to write", {
        lemma: "كَتَبَ",
        partOfSpeech: "verb",
        forms: [
          matchedForm,
          { arabic: "يَكْتُبُونَ", label: "x".repeat(2000) },
        ],
        usageNotes: "ع".repeat(4000),
        example: "س".repeat(4000),
        translation: "Long example translation",
      }),
    ],
    { messages: [{ role: "user", content: "Explain تَكْتُبِينَ please" }] },
  );
  const result = buildTutorContext(input, { byteLimit: 1200 });
  assert.deepEqual(result.words[0].forms, [matchedForm]);
  assert.equal(result.words[0].arabic, "كَتَبَ");
  assert.equal(result.words[0].lemma, "كَتَبَ");
  assert.equal(result.words[0].usageNotes, undefined);
  assert.equal(result.words[0].example, undefined);
  assert.ok(byteLength(result) <= 1200);
  assert.equal(result.contextLimited, true);
});

test("semantic matches use complete tokens rather than fragments of other words", () => {
  const input = chat(
    [word("he", "هُوَ", "he"), word("spring", "عَيْن", "spring")],
    { messages: [{ role: "user", content: "Explain spring" }] },
  );
  const result = buildTutorContext(input, { byteLimit: 512 });
  assert.equal(result.words[0].id, "spring");
  assert.ok(byteLength(result) <= 512);
});

test("English requests match lexical content inside glosses such as 'to write'", () => {
  const input = chat(
    [
      ...Array.from({ length: 30 }, (_, index) =>
        word(`other-${index}`, `آخَر ${index}`, `other item ${index}`),
      ),
      word("write", "كَتَبَ", "to write"),
    ],
    { messages: [{ role: "user", content: "How do I say write?" }] },
  );
  const result = buildTutorContext(input, { byteLimit: 512 });
  assert.equal(result.words[0].id, "write");
  assert.equal(result.words[0].english, "to write");
  assert.ok(byteLength(result) <= 512);
});

test("learning evidence is preserved only for included entries without turning counts into mastery", () => {
  const input = chat([word("happy", "سَعِيدٌ", "happy")], {
    learningEvidence: {
      vocabularyAnswers: 8,
      grammarAnswers: 3,
      selectedEntries: [
        {
          id: "happy",
          status: "Practiced",
          reviewCount: 2,
          lastReviewedAt: 1000,
        },
        {
          id: "not-in-context",
          status: "Review",
          reviewCount: 4,
          lastReviewedAt: null,
        },
      ],
    },
  });
  const result = buildTutorContext(input);
  assert.equal(result.learningEvidence.vocabularyAnswers, 8);
  assert.equal(result.learningEvidence.grammarAnswers, 3);
  assert.deepEqual(result.learningEvidence.selectedEntries, [
    input.learningEvidence.selectedEntries[0],
  ]);
  assert.equal(result.contextLimited, true);
  assert.equal(JSON.stringify(result).includes("mastery"), false);
});

test("unapproved entries stay outside teaching context and upstream shortening remains visible", () => {
  const result = buildTutorContext(
    chat(
      [word("pending", "مُعَلَّق", "pending", { reviewStatus: "pending" })],
      { contextLimited: true },
    ),
  );
  assert.equal(result.words.length, 0);
  assert.equal(result.collection.sources.length, 0);
  assert.equal(result.contextLimited, true);
});

test("different locators sharing a source ID are never replaced by another entry's reference", () => {
  const input = chat([
    word("a", "عِلْم", "knowledge"),
    word("b", "عَلَم", "flag", {
      source: {
        ...source,
        locator: "Different passage, not a dictionary quotation",
      },
    }),
  ]);
  const result = buildTutorContext(input);
  assert.equal(result.collection.sources.length, 2);
  assert.notEqual(result.words[0].sourceRef, result.words[1].sourceRef);
  assert.equal(
    result.collection.sources[1].locator,
    input.words[1].source.locator,
  );
});

test("impossible requested lexical context fails explicitly instead of truncating a form or dropping a meaning", () => {
  const input = chat([word("huge", "عِلْم", "knowledge ".repeat(200))], {
    messages: [{ role: "user", content: "ما معنى علم؟" }],
  });
  assert.throws(
    () => buildTutorContext(input, { byteLimit: 512 }),
    (error) =>
      error instanceof TutorContextBudgetError &&
      error.status === 413 &&
      error.code === "TUTOR_CONTEXT_TOO_LARGE" &&
      /fewer words/.test(error.message),
  );
});

test("budget override cannot bypass the hard maximum and 512-byte empty contexts remain supported", () => {
  const input = chat([], { notes: "😀\n".repeat(10000) });
  assert.ok(
    byteLength(buildTutorContext(input, { byteLimit: 999999 })) <=
      MAX_TUTOR_CONTEXT_BYTES,
  );
  assert.ok(byteLength(buildTutorContext(input, { byteLimit: 512 })) <= 512);
  assert.throws(() => buildTutorContext(input, { byteLimit: 0 }), RangeError);
});
