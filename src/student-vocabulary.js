import vocabulary from "../data/student-vocabulary.json" with { type: "json" };
import { studentBuild } from "./app-config.js";
import { initialWords } from "./data.js";
import { exactSenseKey, wordPlacementLabel } from "./word-organization.js";

const words = studentBuild ? vocabulary : [];
const starterIds = new Set(initialWords.map(({ id }) => id));
const sourceId = "student-class-vocabulary";

export const studentEntries = words
  .filter(({ id }) => !starterIds.has(id))
  .map(({ id, arabic, english, root = "", type, forms, placements }) => {
    const category = wordPlacementLabel(placements[0]);
    return {
      id,
      arabic,
      english,
      root,
      example: "",
      translation: "",
      category,
      ...(type ? { partOfSpeech: type } : {}),
      ...(forms?.length ? { forms } : {}),
      reviewStatus: "sourced",
      source: {
        id: sourceId,
        title: "Class vocabulary",
        url: "",
        locator: category,
      },
    };
  });

export const studentCollection = {
  id: sourceId,
  title: "Class vocabulary",
  description:
    "Vocabulary and meanings recorded in the class notes and word list.",
  entryIds: words.map(({ id }) => id),
};

export const studentStudyIndex = words.length
  ? new Map(
      words.map((word) => [
        word.id,
        {
          key: exactSenseKey(word),
          placements: word.placements,
          root: word.root,
          rootConflict: word.rootConflict,
          rootSource: "Class vocabulary",
          type: word.type,
          typeConflict: word.typeConflict,
        },
      ]),
    )
  : null;

// Add new class cards to returning learners' saves without rewriting their
// existing cards, progress, or collections.
export function includeStudentVocabulary(state) {
  if (!words.length) return state;
  const existing = new Set(state.entries.map(({ id }) => id));
  const additions = studentEntries.filter(({ id }) => !existing.has(id));
  for (const { id } of additions) existing.add(id);
  const saved = state.collections.find(({ id }) => id === sourceId);
  const entryIds = new Set(saved?.entryIds);
  const missing = studentCollection.entryIds.filter(
    (id) => existing.has(id) && !entryIds.has(id),
  );
  if (saved && !additions.length && !missing.length) return state;
  const collection = {
    ...studentCollection,
    ...saved,
    entryIds: [...entryIds, ...missing],
  };
  return {
    ...state,
    entries: [...state.entries, ...additions],
    collections: saved
      ? state.collections.map((item) =>
          item.id === sourceId ? collection : item,
        )
      : [...state.collections, collection],
  };
}
