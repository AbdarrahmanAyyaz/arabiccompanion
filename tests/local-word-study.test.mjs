import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { readLocalWordStudy } from "../local-word-study.mjs";
import { exactSenseKey } from "../src/word-organization.js";

test("course updates retain verified book placements and leave archived notes archived", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "course-study-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const write = (name, value) => writeFile(path.join(directory, name), value);
  const courseId = "silsilat-class-vocabulary";
  const knowledge = {
    id: "course-knowledge",
    arabic: "عِلْم",
    english: "knowledge",
    root: "ع ل م",
    partOfSpeech: "noun",
    category: "Education",
    locator: "CSV record 2",
  };
  const flag = {
    ...knowledge,
    id: "course-flag",
    arabic: "عَلَم",
    english: "flag",
    category: "Travel",
    locator: "CSV record 3",
  };
  const course = {
    version: 1,
    source: { id: courseId, title: "Class word list", url: "" },
    collection: { id: courseId, title: "Class word list" },
    entries: [knowledge],
  };
  await Promise.all([
    write("silsilat-vocabulary-import.json", JSON.stringify(course)),
    write("silsilat-vocabulary-update.json", "{unreadable"),
    write(
      "notion-study-source.md",
      [
        "## Book 1 — Verified from textbook pages",
        "### Lesson 1 — Getting Acquainted",
        "- عِلْم = knowledge",
        "## Superseded notes",
        "- عَلَم = flag",
      ].join("\n"),
    ),
    write(
      "notion-study-source.json",
      JSON.stringify({
        id: "11111111-2222-3333-4444-555555555555",
        title: "Class notes fixture",
        url: "https://www.notion.so/11111111222233334444555555555555",
        lastEdited: "2026-11-03T19:00:00Z",
        capturedAt: "2026-11-03T20:00:00Z",
      }),
    ),
  ]);

  assert.deepEqual((await readLocalWordStudy(directory)).course, course);
  const updated = { ...course, entries: [knowledge, flag] };
  await write("silsilat-vocabulary-update.json", JSON.stringify(updated));
  const { course: selected, index } = await readLocalWordStudy(directory);
  assert.deepEqual(selected, updated);
  const noteFor = (entry) =>
    index.find(
      ({ id, key }) => id !== entry.id && key === exactSenseKey(entry),
    );
  assert.deepEqual(noteFor(knowledge).placements, [
    { group: "book1", lesson: 1, kind: "vocabulary" },
    { group: "course", topic: "Education" },
  ]);
  assert.deepEqual(noteFor(flag).placements, [{ group: "archive" }]);
  assert.deepEqual(index.find(({ id }) => id === flag.id).placements, [
    { group: "course", topic: "Travel" },
  ]);
});
