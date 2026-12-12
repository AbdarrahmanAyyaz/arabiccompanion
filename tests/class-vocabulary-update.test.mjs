import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { readLocalClassUpdate } from "../local-class-update.mjs";
import {
  mergeClassVocabulary,
  validClassVocabularyUpdate,
  withClassVocabularyPlacements,
} from "../src/class-vocabulary-update.js";
import { defaults, loadStateResult } from "../src/storage.js";
import { createWordReview } from "../src/word-review.js";

const id = "silsilat-class-vocabulary";
const collection = {
  id,
  title: "Class word list",
  description: "Class topics",
};
const sample = {
  version: 1,
  source: { id, title: "Class word list", url: "" },
  collection,
  entries: [
    {
      id: "class-knowledge",
      arabic: "عِلْم",
      english: "knowledge",
      category: "Education",
      locator: "Education · CSV record 1",
    },
    {
      id: "class-flag",
      arabic: "عَلَم",
      english: "flag",
      category: "Travel",
      locator: "Travel · CSV record 2",
    },
  ],
};

test("class addition reuses reviewed matches and never rewrites saved words or an in-progress round", () => {
  const state = defaults();
  const personal = {
    ...sample.entries[0],
    id: "saved-knowledge",
    category: "My original note",
    root: "ع ل م",
    example: "",
    translation: "",
    source: {
      id: "personal-notes",
      title: "My notes",
      url: "",
      locator: "Class",
    },
    reviewStatus: "personal",
  };
  state.entries.push(personal);
  state.progress[personal.id] = {
    status: "Practiced",
    reviewCount: 2,
    lastReviewedAt: 2000,
  };
  state.wordReview = createWordReview(state, {
    scope: { group: "personal" },
    limit: 1,
  });

  const next = { ...state, ...mergeClassVocabulary(state, sample) };
  assert.equal(
    next.entries.find((entry) => entry.id === personal.id),
    personal,
  );
  assert.equal(
    next.entries.some((entry) => entry.id === "class-knowledge"),
    false,
  );
  assert.equal(
    next.entries.find((entry) => entry.id === "class-flag").reviewStatus,
    "sourced",
  );
  assert.deepEqual(next.collections.find((entry) => entry.id === id).entryIds, [
    personal.id,
    "class-flag",
  ]);
  assert.equal(next.progress, state.progress);
  assert.equal(next.wordReview, state.wordReview);
  assert.equal(next.selectedSetId, state.selectedSetId);
  assert.equal(
    loadStateResult({ getItem: () => JSON.stringify(next) }).status,
    "ready",
  );
  assert.equal(mergeClassVocabulary(next, sample), null);

  const studyIndex = withClassVocabularyPlacements(
    null,
    next.entries,
    next.collections,
    sample,
  );
  assert.deepEqual(studyIndex.get(personal.id).placements, [
    { group: "personal", topic: "My original note" },
    { group: "course", topic: "Education" },
  ]);
  assert.deepEqual(
    new Set(
      createWordReview(
        { ...next, studyIndex },
        { scope: { group: "course" }, limit: "all" },
      ).wordIds,
    ),
    new Set([personal.id, "class-flag"]),
  );
});

test("class additions keep existing source IDs and custom collection metadata", () => {
  const state = { ...defaults() };
  const saved = {
    ...sample.entries[0],
    english: "previous wording",
    source: { ...sample.source, locator: "Earlier class list" },
    reviewStatus: "pending",
  };
  state.entries.push(saved);
  state.collections.push({
    ...collection,
    title: "My class words",
    entryIds: [saved.id],
  });
  const next = { ...state, ...mergeClassVocabulary(state, sample) };
  assert.equal(
    next.entries.find((entry) => entry.id === saved.id),
    saved,
  );
  assert.equal(
    next.collections.find((entry) => entry.id === id).title,
    "My class words",
  );
  assert.equal(next.entries.filter((entry) => entry.id === saved.id).length, 1);
  assert.equal(
    validClassVocabularyUpdate({
      ...sample,
      entries: [
        sample.entries[0],
        { ...sample.entries[0], id: "duplicate-sense" },
      ],
    }),
    false,
  );
});

test("local update source files load independently", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "local-class-update-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const vocabularyFile = path.join(
    directory,
    "silsilat-vocabulary-update.json",
  );
  const book3File = path.join(directory, "book3-dialogues.json");
  await writeFile(vocabularyFile, JSON.stringify(sample));
  await writeFile(book3File, "{bad json");
  assert.deepEqual(await readLocalClassUpdate(directory), {
    version: 1,
    vocabulary: sample,
    book3: null,
  });

  const book3 = {
    version: 1,
    source: "Source fixture",
    items: [
      {
        id: "test-reading",
        kind: "reading",
        title: "A brief reading",
        titleArabic: "نَصّ",
        arabic: "هَذَا نَصٌّ.",
        english: "This is a text.",
        questions: [{ arabic: "مَا هَذَا؟", answer: "هَذَا نَصٌّ." }],
        grammarTitle: "Demonstratives",
        grammarExamples: ["هَذَا نَصٌّ."],
      },
    ],
  };
  await rm(vocabularyFile);
  await writeFile(book3File, JSON.stringify(book3));
  assert.deepEqual(await readLocalClassUpdate(directory), {
    version: 1,
    vocabulary: null,
    book3,
  });
});
