import { initialWords, normalizeArabic } from "./data.js";
import { pilotMetadata, pilotSource } from "./pilot-metadata.js";
import { studentCollection, studentEntries } from "./student-vocabulary.js";
import {
  exactSenseKey,
  getWordStudy,
  matchesWordStudy,
  notionVocabularyId,
  studyTypes,
  wordPlacementLabel,
} from "./word-organization.js";

export const isFlashcard = (entry) =>
  ["ai-reviewed", "personal", "sourced"].includes(entry.reviewStatus);
const text = (value, max) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const stagedImports = new WeakSet();
const sourceFields = [
  "id",
  "title",
  "url",
  "license",
  "attribution",
  "revision",
  "acquiredAt",
];
const copySource = (source) =>
  Object.fromEntries(
    sourceFields
      .filter((k) => typeof source[k] === "string")
      .map((k) => [k, source[k]]),
  );

export function createCatalog() {
  const entries = initialWords.map(({ status, ...word }) => ({
    ...word,
    ...pilotMetadata[word.id],
    source: { ...pilotSource, ...pilotMetadata[word.id]?.source },
  }));
  return {
    entries: [...entries, ...studentEntries],
    collections: [
      {
        id: "feelings",
        title: "Feelings & expressions",
        description:
          "Class notes · Book 2, Lesson 6 · AI-reviewed starter practice",
        entryIds: entries
          .filter((e) => e.category === "Feelings")
          .map((e) => e.id),
      },
      {
        id: "daily-life",
        title: "Everyday life",
        description:
          "Shopping, plans, weather & places · AI-reviewed starter practice",
        entryIds: entries
          .filter((e) => e.category !== "Feelings")
          .map((e) => e.id),
      },
      {
        id: "personal",
        title: "My additions",
        description:
          "Words and meanings you have checked for your own practice",
        entryIds: [],
      },
      ...(studentCollection.entryIds.length ? [studentCollection] : []),
    ],
  };
}

export function getSelectedCollection(state) {
  return (
    state.collections.find((c) => c.id === state.selectedSetId) ??
    state.collections[0] ?? {
      id: "",
      title: "No collection",
      description: "Choose or import a collection",
      entryIds: [],
    }
  );
}

export function getWords(state, { all = false } = {}) {
  const ids = all ? null : new Set(getSelectedCollection(state).entryIds);
  return state.entries
    .filter((entry) => isFlashcard(entry) && (!ids || ids.has(entry.id)))
    .map((entry) => withStudy(state, entry));
}

function withStudy(state, entry) {
  const study = getWordStudy(entry, state.studyIndex);
  return {
    ...entry,
    study,
    root: study.root,
    partOfSpeech: study.type === "unclassified" ? "" : study.type,
    status: state.progress[entry.id]?.status ?? "New",
  };
}

function wordFilter({ query = "", filter = "All words", ...scope }) {
  const normalized = normalizeArabic(query);
  const terms = normalized.split(/\s+/u).filter(Boolean);
  const rootQuery =
    terms.length >= 3 &&
    terms.length <= 4 &&
    terms.every((term) => /^\p{Script=Arabic}$/u.test(term));
  return (word) => {
    if (filter === "My flashcards" && !isFlashcard(word)) return false;
    if (filter === "To check" && word.reviewStatus !== "pending") return false;
    if (
      filter === "Needs review" &&
      (!isFlashcard(word) || word.status !== "Review")
    )
      return false;
    if (
      filter === "Practiced" &&
      (!isFlashcard(word) || word.status !== "Practiced")
    )
      return false;
    if (!matchesWordStudy(word.study, scope)) return false;
    if (!terms.length) return true;
    if (rootQuery) return normalizeArabic(word.root) === terms.join(" ");
    const text = normalizeArabic(
      [
        word.arabic,
        word.english,
        word.root,
        word.lemma,
        word.category,
        word.source?.locator,
        word.usageNotes,
        studyTypes[word.study.type],
        ...word.study.placements.map(wordPlacementLabel),
        ...(word.forms ?? []).map((form) => form.arabic),
      ].join(" "),
    );
    return terms.every((term) => text.includes(term));
  };
}

// Browsing includes unaccepted suggestions; practice eligibility remains separate.
export function getLibraryWords(state, options = {}) {
  return filterLibraryWords(
    state.entries.map((entry) => withStudy(state, entry)),
    options,
  );
}

export function filterLibraryWords(words, options = {}) {
  return words.filter(wordFilter(options));
}

export function getLearningEvidence(state) {
  return {
    vocabularyAnswers: state.reviews,
    grammarAnswers: Object.values(state.verbProgress ?? {}).reduce(
      (sum, item) => sum + item.attempts,
      0,
    ),
    selectedEntries: getWords(state, { all: true })
      .filter((entry) => state.progress[entry.id])
      .sort(
        (a, b) =>
          (state.progress[b.id].lastReviewedAt ?? 0) -
          (state.progress[a.id].lastReviewedAt ?? 0),
      )
      .slice(0, 10)
      .map((entry) => ({
        id: entry.id,
        status: entry.status,
        reviewCount: state.progress[entry.id].reviewCount,
        lastReviewedAt: state.progress[entry.id].lastReviewedAt,
      })),
  };
}

export function selectPracticeWords(
  state,
  limit = 5,
  { all = false, book = "all", scope = {}, now = Date.now() } = {},
) {
  const priority = (word) => {
    const p = state.progress[word.id];
    if (Number.isFinite(p?.dueAt)) return p.dueAt <= now ? 0 : 3;
    return { Review: 0, New: 1, Practiced: 2 }[word.status] ?? 1;
  };
  const matches = wordFilter({ group: book, ...scope });
  return getWords(state, { all })
    .filter((word) => !word.study.archived && matches(word))
    .sort(
      (a, b) =>
        priority(a) - priority(b) ||
        (priority(a) === 0
          ? (state.progress[a.id]?.dueAt ?? 0) -
            (state.progress[b.id]?.dueAt ?? 0)
          : 0) ||
        (state.progress[a.id]?.lastReviewedAt ?? 0) -
          (state.progress[b.id]?.lastReviewedAt ?? 0) ||
        a.id.localeCompare(b.id),
    )
    .slice(0, limit);
}

export function reviewWord(
  state,
  id,
  remembered,
  now = Date.now(),
  { all = false } = {},
) {
  if (
    !state.entries.some((entry) => entry.id === id && isFlashcard(entry)) ||
    (!all && !getSelectedCollection(state).entryIds.includes(id))
  )
    return {};
  const streak = remembered ? (state.progress[id]?.recallStreak ?? 0) + 1 : 0;
  const days = [1, 3, 7, 14, 30][Math.min(Math.max(streak - 1, 0), 4)];
  return {
    progress: {
      ...state.progress,
      [id]: {
        ...state.progress[id],
        status: remembered ? "Practiced" : "Review",
        reviewCount: (state.progress[id]?.reviewCount ?? 0) + 1,
        lastReviewedAt: now,
        recallStreak: streak,
        dueAt: now + (remembered ? days * 86400000 : 600000),
      },
    },
    reviews: state.reviews + 1,
  };
}

export function selectTutorWords(
  state,
  query = "",
  limit = 24,
  { scope = "relevant" } = {},
) {
  const q = normalizeArabic(query);
  const tokens = new Set(q.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const generic = new Set([
    "what",
    "does",
    "mean",
    "meaning",
    "explain",
    "word",
    "words",
    "the",
    "of",
    "is",
    "to",
    "my",
    "in",
    "i",
    "a",
    "an",
    "from",
    "about",
    "please",
    "can",
    "you",
    "me",
    "practice",
    "class",
    "these",
    "ما",
    "ماذا",
    "معنى",
    "الكلمة",
    "كلمة",
    "من",
    "في",
    "عن",
    "كيف",
    "هذا",
    "هذه",
    "هل",
    "على",
    "لي",
  ]);
  const score = (e) => {
    const forms = [
      e.arabic,
      e.english,
      e.lemma ?? "",
      ...(e.forms ?? []).map((f) => f.arabic),
    ];
    return forms.reduce((sum, form) => {
      const key = normalizeArabic(form);
      const parts = key
        .split(/[^\p{L}\p{N}]+/u)
        .filter((token) => token && !generic.has(token));
      return (
        sum +
        (parts.length && parts.every((token) => tokens.has(token)) ? 20 : 0) +
        parts.filter((token) => tokens.has(token)).length
      );
    }, 0);
  };
  const ranked = getWords(state, { all: scope !== "selected" })
    .map((entry, index) => ({ entry, index, score: score(entry) }))
    .filter((item) => scope !== "relevant" || item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map(({ entry }) => ({
      id: entry.id,
      arabic: entry.arabic.slice(0, 200),
      english: entry.english.slice(0, 300),
      lemma: (entry.lemma ?? "").slice(0, 200),
      partOfSpeech: (entry.partOfSpeech ?? "").slice(0, 100),
      forms: (entry.forms ?? [])
        .toSorted(
          (a, b) =>
            Number(q.includes(normalizeArabic(b.arabic))) -
            Number(q.includes(normalizeArabic(a.arabic))),
        )
        .slice(0, 8)
        .map((f) => ({
          arabic: f.arabic.slice(0, 150),
          label: f.label.slice(0, 150),
        })),
      usageNotes: (entry.usageNotes ?? "").slice(0, 500),
      example: entry.example.slice(0, 500),
      translation: entry.translation.slice(0, 500),
      reviewStatus: entry.reviewStatus,
      source: Object.fromEntries(
        Object.entries(entry.source)
          .filter(([, value]) => typeof value === "string")
          .map(([key, value]) => [
            key,
            value.slice(0, key === "url" ? 1000 : 500),
          ]),
      ),
    }));
  const bounded = [];
  const encoder = new TextEncoder();
  for (const entry of ranked) {
    if (encoder.encode(JSON.stringify([...bounded, entry])).length > 24000)
      break;
    bounded.push(entry);
  }
  return bounded;
}

export function validEntry(entry) {
  return (
    entry &&
    text(entry.id, 200) &&
    text(entry.arabic, 300) &&
    text(entry.english, 500) &&
    ["root", "example", "translation", "category"].every(
      (key) => typeof entry[key] === "string" && entry[key].length <= 2000,
    ) &&
    ["ai-reviewed", "personal", "pending", "rejected", "sourced"].includes(
      entry.reviewStatus,
    ) &&
    entry.source &&
    text(entry.source.id, 200) &&
    text(entry.source.title, 500) &&
    typeof entry.source.url === "string" &&
    entry.source.url.length <= 2000 &&
    typeof entry.source.locator === "string" &&
    entry.source.locator.length <= 2000 &&
    ["lemma", "partOfSpeech", "usageNotes"].every(
      (key) =>
        entry[key] === undefined ||
        (typeof entry[key] === "string" && entry[key].length <= 2000),
    ) &&
    (entry.forms === undefined ||
      (Array.isArray(entry.forms) &&
        entry.forms.length <= 30 &&
        entry.forms.every(
          (f) => f && text(f.arabic, 300) && text(f.label, 300),
        )))
  );
}

function fillMissingStudyDetails(saved, incoming) {
  if (saved.reviewStatus !== "pending") return saved;
  const additions = {};
  for (const key of ["root", "lemma", "partOfSpeech", "usageNotes"]) {
    if (!saved[key]?.trim() && incoming[key]?.trim())
      additions[key] = incoming[key];
  }
  if (!saved.example && !saved.translation && incoming.example) {
    additions.example = incoming.example;
    additions.translation = incoming.translation;
  }
  if (!saved.forms?.length && incoming.forms?.length)
    additions.forms = incoming.forms;
  if (!Object.keys(additions).length) return saved;
  return {
    ...saved,
    ...additions,
    source: {
      ...saved.source,
      detailsFrom: `${incoming.source.title} · ${incoming.source.locator}`,
    },
  };
}

function matchesOriginalImport(saved, incoming) {
  const { detailsFrom, ...source } = saved.source;
  if (!same(source, incoming.source)) return false;
  if (
    !["id", "arabic", "english", "category"].every((key) =>
      same(saved[key], incoming[key]),
    )
  )
    return false;
  return [
    "root",
    "example",
    "translation",
    "lemma",
    "partOfSpeech",
    "forms",
    "usageNotes",
  ].every((key) => {
    const value = incoming[key];
    // An older copy from the same source may omit locally added details.
    return (
      same(saved[key], value) ||
      (detailsFrom &&
        (value == null || value === "" || (key === "forms" && !value.length)))
    );
  });
}

// Importing is staging, never approval. The user reviews each pending entry before practice.
export function prepareImport(state, payload) {
  const errors = [];
  if (
    !payload ||
    payload.version !== 1 ||
    !payload.source ||
    !text(payload.source.id, 200) ||
    !text(payload.source.title, 500) ||
    typeof payload.source.url !== "string" ||
    payload.source.url.length > 2000 ||
    sourceFields.some(
      (key) =>
        payload.source[key] !== undefined &&
        (typeof payload.source[key] !== "string" ||
          payload.source[key].length > 2000),
    ) ||
    !payload.collection ||
    !text(payload.collection.id, 200) ||
    !text(payload.collection.title, 200) ||
    !Array.isArray(payload.entries) ||
    payload.entries.length > 10000
  ) {
    return {
      entries: [],
      collections: state.collections,
      summary: null,
      errors: [
        "Use a version 1 vocabulary JSON with source, collection, and up to 10,000 entries.",
      ],
    };
  }
  const existing = new Map(state.entries.map((e) => [e.id, e]));
  const exactSenses = new Map();
  const matchExisting = payload.matchExisting === "word-and-meaning";
  if (matchExisting)
    for (const entry of state.entries) {
      const key = exactSenseKey(entry);
      const group = exactSenses.get(key) ?? [];
      group.push(entry);
      exactSenses.set(key, group);
    }
  const seen = new Set();
  const entries = [];
  const updatedEntries = new Map();
  const entryIds = [];
  const summary = {
    sourceId: payload.source.id,
    collectionId: payload.collection.id,
    total: payload.entries.length,
    new: 0,
    enriched: 0,
    unchanged: 0,
    conflict: 0,
    pending: 0,
    rejected: 0,
  };
  for (const [index, record] of payload.entries.entries()) {
    const entry = record && {
      id: record.id,
      arabic: record.arabic,
      english: record.english,
      root: record.root ?? "",
      example: record.example ?? "",
      translation: record.translation ?? "",
      category: record.category ?? payload.collection.title,
      ...Object.fromEntries(
        ["lemma", "partOfSpeech", "forms", "usageNotes"]
          .filter((key) => record[key] !== undefined)
          .map((key) => [key, record[key]]),
      ),
      source: {
        ...copySource(payload.source),
        ...Object.fromEntries(
          ["revision", "acquiredAt"]
            .filter((key) => typeof record.source?.[key] === "string")
            .map((key) => [key, record.source[key]]),
        ),
        locator: record.source?.locator ?? record.locator ?? "",
      },
      reviewStatus: "pending",
    };
    if (
      !validEntry(entry) ||
      Object.values(entry.source).some((v) => v.length > 2000) ||
      !entry.source.locator.trim() ||
      seen.has(entry.id)
    ) {
      summary.rejected++;
      errors.push(
        `Record ${index + 1}: invalid fields, missing source locator, or repeated ID.`,
      );
      continue;
    }
    seen.add(entry.id);
    const old = existing.get(entry.id);
    if (old) {
      // Updated Notion notes may move the same pair to other lessons. The
      // class study index supplies those placements without replacing a card.
      const sameNotionPair =
        old.source.id === notionVocabularyId &&
        entry.source.id === notionVocabularyId &&
        old.arabic === entry.arabic &&
        old.english === entry.english;
      if (sameNotionPair || matchesOriginalImport(old, entry)) {
        summary.unchanged++;
        entryIds.push(old.id);
      } else {
        summary.conflict++;
        errors.push(
          `Record ${index + 1}: ID ${entry.id} already has different content; existing content kept.`,
        );
      }
      continue;
    }
    if (matchExisting) {
      const matches = exactSenses.get(exactSenseKey(entry)) ?? [];
        const match = matches.find(isFlashcard) ?? matches[0];
      if (match) {
        const current = updatedEntries.get(match.id) ?? match;
        // Keep competing saved variants separate. Enrich an unambiguous suggestion.
        const next =
          matches.length === 1
            ? fillMissingStudyDetails(current, entry)
            : current;
        if (next === current) summary.unchanged++;
        else {
          updatedEntries.set(match.id, next);
          summary.enriched++;
        }
        entryIds.push(match.id);
        continue;
      }
    }
    entries.push(entry);
    entryIds.push(entry.id);
    summary.new++;
    summary.pending++;
  }
  const oldCollection = state.collections.find(
    (c) => c.id === payload.collection.id,
  );
  const collection = {
    id: payload.collection.id,
    title: payload.collection.title,
    description:
      typeof payload.collection.description === "string"
        ? payload.collection.description.slice(0, 2000)
        : "Imported vocabulary · review each entry before practice",
    entryIds: [...new Set([...(oldCollection?.entryIds ?? []), ...entryIds])],
  };
  if (oldCollection && oldCollection.title !== collection.title) {
    return {
      entries: [],
      collections: state.collections,
      summary: null,
      errors: [
        "That collection ID belongs to a different collection. Give the import its own stable collection ID.",
      ],
    };
  }
  const staged = {
    entries,
    updates: [...updatedEntries.values()],
    collections: oldCollection
      ? state.collections.map((c) => (c.id === collection.id ? collection : c))
      : [...state.collections, collection],
    summary,
    errors,
  };
  // Snapshot prevents committing stale or modified previews.
  staged.base = JSON.stringify({
    entries: state.entries,
    collections: state.collections,
  });
  staged.fingerprint = JSON.stringify({
    entries,
    updates: staged.updates,
    collections: staged.collections,
    summary,
    errors,
  });
  stagedImports.add(staged);
  return staged;
}

export function commitImport(state, staged) {
  if (
    !stagedImports.has(staged) ||
    !staged.summary ||
    staged.base !==
      JSON.stringify({
        entries: state.entries,
        collections: state.collections,
      }) ||
    staged.fingerprint !==
      JSON.stringify({
        entries: staged.entries,
        updates: staged.updates,
        collections: staged.collections,
        summary: staged.summary,
        errors: staged.errors,
      })
  )
    throw new Error(
      "The import preview has changed. Preview the file again before importing.",
    );
  stagedImports.delete(staged);
  const updates = new Map(staged.updates.map((entry) => [entry.id, entry]));
  return {
    entries: [
      ...state.entries.map((entry) => updates.get(entry.id) ?? entry),
      ...staged.entries,
    ],
    collections: staged.collections,
    importRuns: [
      ...state.importRuns,
      { ...staged.summary, importedAt: new Date().toISOString() },
    ],
    selectedSetId: staged.summary.collectionId,
  };
}

export function approveEntry(state, id) {
  return {
    entries: state.entries.map((e) =>
      e.id === id && e.reviewStatus === "pending"
        ? {
            ...e,
            reviewStatus: "personal",
            reviewedAt: new Date().toISOString(),
          }
        : e,
    ),
  };
}
