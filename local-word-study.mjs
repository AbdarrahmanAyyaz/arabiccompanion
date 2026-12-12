import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { parseClassVocabularyUpdate } from "./local-class-update.mjs";
import { parseNotionVocabulary } from "./notion-vocabulary.mjs";
import {
  distinctPlacements,
  exactSenseKey,
  normalizeWordType,
  recordedRoot,
} from "./src/word-organization.js";

const sourceNames = [
  "notion-study-source.md",
  "notion-study-source.json",
  "notion-vocabulary-source.md",
  "notion-vocabulary-source.json",
  "silsilat-vocabulary-import.json",
  "silsilat-vocabulary-update.json",
];
const coursePlacement = (entry) => ({ group: "course", topic: entry.category });
const ordered = (placements) =>
  distinctPlacements(placements).sort(
    (a, b) => Number(!a.lesson) - Number(!b.lesson),
  );

function byUnambiguousSense(entries) {
  const found = new Map();
  for (const entry of entries) {
    const key = exactSenseKey(entry);
    found.set(key, found.has(key) ? null : entry);
  }
  return found;
}

function studyFields(entry, course) {
  const roots = entry.labels
    .filter((label) => /^root\s*:/iu.test(label))
    .map((label) => recordedRoot(label.slice(label.indexOf(":") + 1)))
    .filter(Boolean);
  const courseRoot = recordedRoot(course?.root);
  const distinctRoots = new Set([...roots, courseRoot].filter(Boolean));
  const rawTypes = entry.labels
    .filter((label) => /^(?:type|pos)\s*:/iu.test(label))
    .map((label) => label.slice(label.indexOf(":") + 1));
  const types = new Set(
    [
      ...rawTypes.map(normalizeWordType),
      ...entry.typeHints,
      normalizeWordType(course?.partOfSpeech),
    ].filter(Boolean),
  );
  const fields = {
    ...(types.size > 1 ||
    rawTypes.some((type) => /\badj\s*\/\s*n\b/iu.test(type))
      ? { typeConflict: true }
      : types.size === 1
        ? { type: [...types][0] }
        : {}),
  };
  // Al-Muʿjam al-Wasīṭ, الحُمَّى: ح م م. The Notion and class
  // compilations disagree here. This applies only to the fever sense.
  if (
    /^(?:ال)?حُمَّى$/u.test(entry.arabic.normalize("NFC")) &&
    /^fever$/iu.test(entry.english.trim())
  )
    return { ...fields, root: "ح م م", rootSource: "Al-Muʿjam al-Wasīṭ" };
  if (distinctRoots.size > 1) return { ...fields, rootConflict: true };
  const root = [...distinctRoots][0];
  return root
    ? {
        ...fields,
        root,
        rootSource: roots.length ? "Notion class notes" : "Class word list",
      }
    : fields;
}

function buildIndex(current, previous, course) {
  const courseBySense = byUnambiguousSense(course);
  const currentBySense = byUnambiguousSense(current);
  const index = new Map();
  const freshById = new Map(current.map((entry) => [entry.id, entry]));
  for (const entry of [
    ...current,
    ...previous.filter((record) => !freshById.has(record.id)),
  ]) {
    const key = exactSenseKey(entry);
    const sameSense =
      currentBySense.get(key) === entry ? courseBySense.get(key) : null;
    const archived =
      entry.placements.length > 0 &&
      entry.placements.every(({ group }) => group === "archive");
    const placements = ordered([
      ...entry.placements,
      ...(!archived && sameSense ? [coursePlacement(sameSense)] : []),
    ]);
    index.set(entry.id, {
      id: entry.id,
      key,
      ...studyFields(entry, sameSense),
      placements,
    });
  }
  for (const entry of course) {
    const key = exactSenseKey(entry);
    const match =
      courseBySense.get(key) === entry ? currentBySense.get(key) : null;
    const placements = (match?.placements ?? []).filter(
      ({ group }) => group !== "archive",
    );
    const root = recordedRoot(entry.root);
    const type = normalizeWordType(entry.partOfSpeech);
    index.set(entry.id, {
      id: entry.id,
      key,
      ...(match
        ? studyFields(match, entry)
        : {
            ...(root ? { root, rootSource: "Class word list" } : {}),
            ...(type ? { type } : {}),
          }),
      placements: ordered([...placements, coursePlacement(entry)]),
    });
  }
  return [...index.values()];
}

// Local source captures are intentionally outside the frontend bundle. Read
// them together and cache by mtime so a new capture can be used on reload.
let cached;
export async function readLocalWordStudy(directory) {
  const files = sourceNames.map((name) => path.join(directory, name));
  const signatures = await Promise.all(
    files.map(async (file) => {
      try {
        const info = await stat(file);
        return [info.mtimeMs, info.size];
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        return null;
      }
    }),
  );
  const key = JSON.stringify([directory, signatures]);
  if (cached?.key === key) return cached.result;
  const [freshMd, freshJson, previousMd, previousJson, courseJson, updateJson] =
    await Promise.all(
      files.map((file, index) =>
        signatures[index] ? readFile(file, "utf8") : null,
      ),
    );
  const parse = (markdown, metadata) =>
    markdown && metadata
      ? parseNotionVocabulary(markdown, JSON.parse(metadata), {
          includeStudyEvidence: true,
        })
      : null;
  const fresh = parse(freshMd, freshJson);
  const previous = parse(previousMd, previousJson);
  const course =
    parseClassVocabularyUpdate(updateJson) ??
    (courseJson ? JSON.parse(courseJson) : null);
  const current = fresh ?? previous;
  const index = buildIndex(
    current?.studyEvidence ?? [],
    fresh ? (previous?.studyEvidence ?? []) : [],
    Array.isArray(course?.entries) ? course.entries : [],
  );
  const snapshot = fresh?.payload;
  if (snapshot) {
    const archived = new Set(
      index
        .filter(
          (entry) =>
            entry.placements.length &&
            entry.placements.every(({ group }) => group === "archive"),
        )
        .map(({ id }) => id),
    );
    const currentIds = new Set(snapshot.entries.map(({ id }) => id));
    const retained = (previous?.payload.entries ?? [])
      .filter(({ id }) => !currentIds.has(id) && !archived.has(id))
      .map((entry) => ({
        ...entry,
        source: {
          revision: previous.payload.source.revision,
          acquiredAt: previous.payload.source.acquiredAt,
        },
      }));
    snapshot.entries = [
      ...snapshot.entries.filter(({ id }) => !archived.has(id)),
      ...retained,
    ];
  }
  const result = { index, snapshot, course };
  cached = { key, result };
  return result;
}
