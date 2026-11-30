import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readLocalWordStudy } from "../local-word-study.mjs";
import { createCatalog, prepareImport } from "../src/content.js";
import {
  distinctPlacements,
  exactSenseKey,
  getWordStudy,
  lessonMaterials,
  studyGroups,
  studyLessonLabel,
} from "../src/word-organization.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = path.join(root, "data/private");
const { snapshot, index } = await readLocalWordStudy(directory);
const readJson = async (name) =>
  JSON.parse(await readFile(path.join(directory, name), "utf8"));
const notion = snapshot ?? (await readJson("notion-vocabulary-snapshot.json"));
const course = await readJson("silsilat-vocabulary-import.json");
const starters = new Map(
  createCatalog().entries.map((entry) => [exactSenseKey(entry), entry.id]),
);
const studies = new Map(index.map((item) => [item.id, item]));
const bySense = new Map();
// The published file contains lexical pairs and study metadata. The capture,
// provenance URLs, source locators, personal notes and examples stay local.
const privateText =
  /https?:|\bwww\.|notion\.(?:so|com)|[^\s@]+@[^\s@]+\.[a-z]{2,}|\b\d{9,}\b/iu;

function publicPlacement({ group, lesson, kind, topic }) {
  if (!Object.hasOwn(studyGroups, group) || group === "archive") return null;
  const label = lesson && studyLessonLabel(group, lesson);
  const chapter =
    label && label.includes(" · ") ? label.split(" · ").at(-1) : "";
  const publicTopic =
    chapter ||
    (group === "course" && topic?.length <= 120 && !privateText.test(topic)
      ? topic
      : "");
  return {
    group,
    ...(lesson ? { lesson } : {}),
    ...(kind && Object.hasOwn(lessonMaterials, kind) ? { kind } : {}),
    ...(publicTopic ? { topic: publicTopic } : {}),
  };
}

for (const [label, source] of [
  ["Notion", notion],
  ["Class word list", course],
]) {
  const preview = prepareImport({ entries: [], collections: [] }, source);
  if (!preview.summary || preview.summary.rejected || !preview.entries.length)
    throw new Error(
      `${label} contains invalid or empty vocabulary. Check its import preview before publishing.`,
    );
  for (const entry of preview.entries) {
    const study = getWordStudy(entry, studies);
    if (study.archived) continue;
    const sense = exactSenseKey(entry);
    if ([entry.arabic, entry.english].some((value) => privateText.test(value)))
      throw new Error(
        `${label} contains contact information or a URL in a vocabulary field. Review the private source before publishing.`,
      );
    const word = bySense.get(sense) ?? {
      id:
        starters.get(sense) ??
        `class-${createHash("sha256").update(sense).digest("hex").slice(0, 24)}`,
      arabic: entry.arabic,
      english: entry.english,
      placements: [],
      roots: new Set(),
      types: new Set(),
      forms: new Map(),
    };
    word.placements.push(
      ...study.placements.map(publicPlacement).filter(Boolean),
    );
    if (study.root) word.roots.add(study.root);
    if (study.type !== "unclassified") word.types.add(study.type);
    if (!study.root && study.rootMissing === "Sources disagree")
      word.rootConflict = true;
    if (study.type === "unclassified" && studies.get(entry.id)?.typeConflict)
      word.typeConflict = true;
    for (const form of entry.forms ?? []) {
      if (!privateText.test(form.arabic) && !privateText.test(form.label))
        word.forms.set(JSON.stringify([form.arabic, form.label]), form);
    }
    bySense.set(sense, word);
  }
}

const entries = [...bySense.values()].map((word) => {
  const placements = distinctPlacements(word.placements);
  const rootConflict = word.rootConflict || word.roots.size > 1;
  const typeConflict = word.typeConflict || word.types.size > 1;
  return {
    id: word.id,
    arabic: word.arabic,
    english: word.english,
    placements: placements.length ? placements : [{ group: "unassigned" }],
    ...(rootConflict
      ? { rootConflict }
      : word.roots.size
        ? { root: [...word.roots][0] }
        : {}),
    ...(typeConflict
      ? { typeConflict }
      : word.types.size
        ? { type: [...word.types][0] }
        : {}),
    ...(word.forms.size
      ? { forms: [...word.forms.values()].slice(0, 30) }
      : {}),
  };
});
if (new Set(entries.map(({ id }) => id)).size !== entries.length)
  throw new Error("The public class vocabulary contains duplicate card IDs.");
await writeFile(
  path.join(root, "data/student-vocabulary.json"),
  `[\n  ${entries.map((entry) => JSON.stringify(entry)).join(",\n  ")}\n]\n`,
);
console.log(
  `Prepared ${entries.length} distinct class entries for the student build. Book 1 includes ${entries.filter(({ placements }) => placements.some(({ group }) => group === "book1")).length} and Book 2 includes ${entries.filter(({ placements }) => placements.some(({ group }) => group === "book2")).length}.`,
);
