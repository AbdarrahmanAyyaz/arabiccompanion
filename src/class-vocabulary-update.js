import { prepareImport } from "./content.js";
import {
  distinctPlacements,
  exactSenseKey,
  getWordStudy,
} from "./word-organization.js";

const collectionId = "silsilat-class-vocabulary";

export function validClassVocabularyUpdate(payload) {
  if (
    payload?.source?.id !== collectionId ||
    payload.collection?.id !== collectionId
  )
    return false;
  const { summary, entries } = prepareImport(
    { entries: [], collections: [] },
    payload,
  );
  return Boolean(
    summary &&
    !summary.rejected &&
    entries.length &&
    new Set(entries.map(exactSenseKey)).size === entries.length,
  );
}

export function mergeClassVocabulary(state, payload) {
  if (!validClassVocabularyUpdate(payload)) return null;

  const savedCollection = state.collections.find(
    ({ id }) => id === collectionId,
  );
  const savedEntries = new Map(state.entries.map((entry) => [entry.id, entry]));
  const retainedIds = [];
  const entries = payload.entries.filter((entry) => {
    const saved = savedEntries.get(entry.id);
    if (
      saved &&
      (saved.source.id === collectionId ||
        exactSenseKey(entry) === exactSenseKey(saved))
    ) {
      retainedIds.push(saved.id);
      return false;
    }
    return true;
  });
  const preview = prepareImport(state, {
    ...payload,
    matchExisting: "word-and-meaning",
    entries,
    collection: savedCollection ?? payload.collection,
  });
  const collection = preview.collections.find(({ id }) => id === collectionId);
  if (!collection) return null;

  const entryIds = [...new Set([...collection.entryIds, ...retainedIds])];
  if (
    !preview.entries.length &&
    entryIds.length === (savedCollection?.entryIds.length ?? 0)
  )
    return null;

  const nextCollection = { ...collection, ...savedCollection, entryIds };
  return {
    entries: [
      ...state.entries,
      ...preview.entries.map((entry) => ({
        ...entry,
        reviewStatus: "sourced",
      })),
    ],
    collections: savedCollection
      ? state.collections.map((item) =>
          item.id === collectionId ? nextCollection : item,
        )
      : [...state.collections, nextCollection],
  };
}

export function withClassVocabularyPlacements(
  index,
  entries,
  collections,
  vocabulary,
) {
  if (!vocabulary) return index;
  const collection = collections.find(({ id }) => id === collectionId);
  if (!collection) return index;
  const memberIds = new Set(collection.entryIds);
  const topics = new Map(
    vocabulary.entries.map((entry) => [exactSenseKey(entry), entry.category]),
  );
  const next = new Map(index);
  for (const entry of entries) {
    if (!memberIds.has(entry.id)) continue;
    const key = exactSenseKey(entry);
    if (!topics.has(key)) continue;
    const study = getWordStudy(entry, index);
    const topic = topics.get(key);
    if (
      study.archived ||
      study.placements.some(
        (item) => item.group === "course" && item.topic === topic,
      )
    )
      continue;
    const evidence = index?.get(entry.id);
    next.set(entry.id, {
      ...(evidence?.key === key ? evidence : {}),
      key,
      placements: distinctPlacements([
        ...study.placements,
        { group: "course", ...(topic ? { topic } : {}) },
      ]),
    });
  }
  return next;
}
