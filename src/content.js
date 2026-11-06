import { initialWords, normalizeArabic } from "./data.js";
import { pilotMetadata, pilotSource } from "./pilot-metadata.js";

const accepted = (entry) =>
  ["ai-reviewed", "personal"].includes(entry.reviewStatus);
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
    entries,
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
  const ids = new Set(getSelectedCollection(state).entryIds);
  return state.entries
    .filter((e) => accepted(e) && (all || ids.has(e.id)))
    .map((e) => ({
      ...e,
      status: state.progress[e.id]?.status ?? "New",
    }));
}

// Browsing includes unaccepted suggestions; practice eligibility remains separate.
export function getLibraryWords(
  state,
  { query = "", filter = "All words" } = {},
) {
  const q = normalizeArabic(query);
  return state.entries
    .map((entry) => ({
      ...entry,
      status: state.progress[entry.id]?.status ?? "New",
    }))
    .filter(
      (entry) =>
        (filter !== "My flashcards" || accepted(entry)) &&
        (filter !== "To check" || entry.reviewStatus === "pending") &&
        (filter !== "Needs review" ||
          (accepted(entry) && entry.status === "Review")) &&
        (filter !== "Practiced" ||
          (accepted(entry) && entry.status === "Practiced")) &&
        normalizeArabic(
          `${entry.arabic} ${entry.english} ${entry.root ?? ""} ${entry.lemma ?? ""} ${entry.category ?? ""} ${entry.source?.locator ?? ""} ${entry.usageNotes ?? ""}`,
        ).includes(q),
    );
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
  { all = false, book = "all", now = Date.now() } = {},
) {
  const bookPattern =
    book === "book1"
      ? /book\s*1(?!\d)|الكتاب الأوّل|الكتاب الأول|الكتاب الاول/iu
      : book === "book2"
        ? /book\s*2(?!\d)|الكتاب الثاني/iu
        : null;
  const priority = (word) => {
    const p = state.progress[word.id];
    if (Number.isFinite(p?.dueAt)) return p.dueAt <= now ? 0 : 3;
    return { Review: 0, New: 1, Practiced: 2 }[word.status] ?? 1;
  };
  return getWords(state, { all })
    .filter(
      (word) =>
        !bookPattern ||
        bookPattern.test(
          `${word.source?.locator ?? ""} ${word.category ?? ""} ${word.usageNotes ?? ""}`,
        ),
    )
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
  if (!getWords(state, { all }).some((w) => w.id === id)) return {};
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
    ["ai-reviewed", "personal", "pending", "rejected"].includes(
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
  const seen = new Set();
  const entries = [];
  const entryIds = [];
  const summary = {
    sourceId: payload.source.id,
    collectionId: payload.collection.id,
    total: payload.entries.length,
    new: 0,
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
      const { reviewStatus: oldStatus, reviewedAt, ...oldContent } = old;
      const matches = [
        "id",
        "arabic",
        "english",
        "root",
        "example",
        "translation",
        "category",
        "source",
        "lemma",
        "partOfSpeech",
        "forms",
        "usageNotes",
      ].every((k) => same(oldContent[k], entry[k]));
      if (matches) {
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
        collections: staged.collections,
        summary: staged.summary,
        errors: staged.errors,
      })
  )
    throw new Error(
      "The import preview has changed. Preview the file again before importing.",
    );
  stagedImports.delete(staged);
  return {
    entries: [...state.entries, ...staged.entries],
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
