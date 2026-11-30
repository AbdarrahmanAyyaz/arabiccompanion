import { initialNotes, initialWords } from "./data.js";
import { createCatalog } from "./content.js";
import { includeStudentVocabulary } from "./student-vocabulary.js";
import { validDailyPractice } from "./daily-practice.js";
import { validBook2Practice } from "./book2-grammar.js";
import { validLiveSessions } from "./live-history.js";
import {
  validChatMessages,
  validConversationState,
  archiveLegacyConversation,
} from "./conversations.js";

// Keep the existing key so the prototype's v1 data is discovered and migrated.
export const STORAGE_KEY = "arabic-companion:v1";
export const LEGACY_BACKUP_KEY = `${STORAGE_KEY}:backup:v1`;
export const RECOVERY_BACKUP_KEY = `${STORAGE_KEY}:backup:recovery`;
export const CHAT_BACKUP_KEY = `${STORAGE_KEY}:backup:chat`;
const statuses = new Set(["New", "Review", "Practiced"]);
const reviewStates = new Set([
  "ai-reviewed",
  "personal",
  "sourced",
  "pending",
  "rejected",
]);
const fields = [
  "id",
  "arabic",
  "english",
  "example",
  "translation",
  "root",
  "category",
];
const record = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const nonblank = (value) =>
  typeof value === "string" && value.trim().length > 0;
const unique = (values) => new Set(values).size === values.length;
const validWord = (word) =>
  record(word) &&
  fields.every((key) => typeof word[key] === "string") &&
  ["id", "arabic", "english"].every((key) => nonblank(word[key]));

function validVerbProgress(value) {
  // Optional in v2: older saved prototypes predate verb practice.
  return (
    value === undefined ||
    (record(value) &&
      Object.entries(value).every(
        ([key, item]) =>
          /^[^:]+:[^:]+:[^:]+$/.test(key) &&
          record(item) &&
          Number.isInteger(item.attempts) &&
          item.attempts >= 0 &&
          Number.isInteger(item.correct) &&
          item.correct >= 0 &&
          item.correct <= item.attempts &&
          (item.lastPracticedAt === null ||
            (Number.isFinite(item.lastPracticedAt) &&
              item.lastPracticedAt >= 0)),
      ))
  );
}

function validMetadata(entry) {
  const shortText = (value, limit) =>
    typeof value === "string" && value.length <= limit;
  return (
    ["lemma", "partOfSpeech", "usageNotes"].every(
      (key) => entry[key] === undefined || shortText(entry[key], 2000),
    ) &&
    (entry.reviewedAt === undefined || shortText(entry.reviewedAt, 100)) &&
    (entry.forms === undefined ||
      (Array.isArray(entry.forms) &&
        entry.forms.length <= 30 &&
        entry.forms.every(
          (form) =>
            record(form) &&
            nonblank(form.arabic) &&
            shortText(form.arabic, 300) &&
            nonblank(form.label) &&
            shortText(form.label, 300),
        ))) &&
    // The current provenance contract contains only textual fields. Preserve
    // extras intact, but never let a malformed object reach React as text.
    Object.values(entry.source).every((value) => shortText(value, 10000))
  );
}

function validCommon(saved, partial = false) {
  const check = (key, predicate) =>
    (partial && saved[key] === undefined) || predicate(saved[key]);
  return (
    check("notes", (value) => typeof value === "string") &&
    check("level", (value) => ["A1", "A2", "B1", "B2"].includes(value)) &&
    check(
      "preferences",
      (value) =>
        record(value) &&
        ["vowels", "translations", "audio"].every(
          (key) =>
            (partial && value[key] === undefined) ||
            typeof value[key] === "boolean",
        ) &&
        (value.darkMode === undefined || typeof value.darkMode === "boolean"),
    ) &&
    check(
      "lessonStep",
      (value) => Number.isInteger(value) && value >= 0 && value <= 2,
    ) &&
    check("lessonComplete", (value) => typeof value === "boolean") &&
    check("reviews", (value) => Number.isInteger(value) && value >= 0) &&
    check("chat", validChatMessages) &&
    validConversationState(saved)
  );
}

export const defaults = () => {
  const { entries, collections } = createCatalog();
  return {
    version: 2,
    entries,
    collections,
    selectedSetId: "feelings",
    progress: {},
    verbProgress: {},
    dailyPractice: null,
    book2Practice: null,
    liveSessions: [],
    importRuns: [],
    notes: initialNotes,
    level: "A1",
    preferences: {
      vowels: true,
      translations: true,
      audio: false,
      darkMode: false,
    },
    lessonStep: 0,
    lessonComplete: false,
    reviews: 0,
    chat: [],
    chatSession: null,
    chatArchive: [],
  };
};

function commonState(saved, fallback) {
  return {
    notes: typeof saved.notes === "string" ? saved.notes : fallback.notes,
    level: ["A1", "A2", "B1", "B2"].includes(saved.level) ? saved.level : "A1",
    preferences: {
      vowels: saved.preferences?.vowels !== false,
      translations: saved.preferences?.translations !== false,
      audio: saved.preferences?.audio === true,
      darkMode: saved.preferences?.darkMode === true,
    },
    lessonStep: Number.isInteger(saved.lessonStep)
      ? Math.max(0, Math.min(2, saved.lessonStep))
      : 0,
    lessonComplete: saved.lessonComplete === true,
    reviews: Number.isInteger(saved.reviews) ? Math.max(0, saved.reviews) : 0,
    chat: Array.isArray(saved.chat)
      ? saved.chat
          .filter(
            (m) =>
              record(m) &&
              ["user", "assistant"].includes(m.role) &&
              typeof m.content === "string",
          )
          .map((m) => ({ ...m }))
      : [],
    chatSession: saved.chatSession ?? null,
    chatArchive: saved.chatArchive ?? [],
  };
}

function upgradeConversations(state, identity) {
  if (!state.chat.length || state.chatSession) return state;
  return archiveLegacyConversation(
    state,
    identity ?? {
      id: crypto.randomUUID(),
      now: Date.now(),
    },
  );
}

function migrateLegacy(saved, fallback) {
  if (
    !validCommon(saved, true) ||
    !Array.isArray(saved.words) ||
    !saved.words.every(
      (word) => validWord(word) && statuses.has(word.status),
    ) ||
    !unique(saved.words.map((word) => word.id))
  ) {
    throw new Error(
      "Some saved words are invalid or have duplicate IDs. The original data is preserved for recovery.",
    );
  }
  const catalog = new Map(fallback.entries.map((entry) => [entry.id, entry]));
  const originalSeeds = new Map(initialWords.map((entry) => [entry.id, entry]));
  const entries = saved.words.map((word) => {
    const seed = catalog.get(word.id);
    const original = originalSeeds.get(word.id);
    // Match one complete known seed version; a mixture or learner edit must not
    // acquire authored review metadata merely because its ID matches a seed.
    const unchanged =
      seed &&
      [original, seed].some(
        (version) =>
          version && fields.every((key) => word[key] === version[key]),
      );
    const values = Object.fromEntries(fields.map((key) => [key, word[key]]));
    return unchanged
      ? { ...seed }
      : {
          ...values,
          source: {
            id: "legacy-personal",
            title: "Your saved prototype vocabulary",
            url: "",
            locator: word.id,
          },
          reviewStatus: "personal",
        };
  });
  const ids = new Set(entries.map((entry) => entry.id));
  const assigned = new Set();
  const collections = fallback.collections
    .filter((set) => set.id !== "personal")
    .map((set) => ({
      ...set,
      entryIds: set.entryIds.filter((id) => {
        if (!ids.has(id)) return false;
        assigned.add(id);
        return true;
      }),
    }));
  collections.push({
    id: "personal",
    title: "My additions",
    description: "Words saved in your personal collection.",
    entryIds: entries
      .filter((entry) => !assigned.has(entry.id))
      .map((entry) => entry.id),
  });
  return {
    ...fallback,
    ...commonState(saved, fallback),
    entries,
    collections,
    progress: Object.fromEntries(
      saved.words.map((word) => [
        word.id,
        { status: word.status, reviewCount: 0, lastReviewedAt: null },
      ]),
    ),
  };
}

function validV2(saved) {
  if (
    !record(saved) ||
    saved.version !== 2 ||
    !validCommon(saved) ||
    !validVerbProgress(saved.verbProgress) ||
    !validDailyPractice(saved.dailyPractice) ||
    !validBook2Practice(saved.book2Practice) ||
    !validLiveSessions(saved.liveSessions) ||
    !Array.isArray(saved.entries) ||
    !saved.entries.every(
      (entry) =>
        validWord(entry) &&
        record(entry.source) &&
        ["id", "title", "locator"].every((key) =>
          nonblank(entry.source[key]),
        ) &&
        typeof entry.source.url === "string" &&
        reviewStates.has(entry.reviewStatus) &&
        validMetadata(entry),
    ) ||
    !unique(saved.entries.map((entry) => entry.id))
  )
    return false;
  const ids = new Set(saved.entries.map((entry) => entry.id));
  if (
    !Array.isArray(saved.collections) ||
    !saved.collections.every(
      (set) =>
        record(set) &&
        nonblank(set.id) &&
        nonblank(set.title) &&
        typeof set.description === "string" &&
        Array.isArray(set.entryIds) &&
        unique(set.entryIds) &&
        set.entryIds.every((id) => ids.has(id)),
    ) ||
    !unique(saved.collections.map((set) => set.id)) ||
    !saved.collections.some((set) => set.id === saved.selectedSetId)
  )
    return false;
  if (
    !record(saved.progress) ||
    !Object.entries(saved.progress).every(
      ([id, progress]) =>
        ids.has(id) &&
        record(progress) &&
        statuses.has(progress.status) &&
        Number.isInteger(progress.reviewCount) &&
        progress.reviewCount >= 0 &&
        (progress.dueAt === undefined ||
          (Number.isFinite(progress.dueAt) && progress.dueAt >= 0)) &&
        (progress.recallStreak === undefined ||
          (Number.isSafeInteger(progress.recallStreak) &&
            progress.recallStreak >= 0)) &&
        (progress.lastReviewedAt === null ||
          (Number.isFinite(progress.lastReviewedAt) &&
            progress.lastReviewedAt >= 0)),
    )
  )
    return false;
  return Array.isArray(saved.importRuns) && saved.importRuns.every(record);
}

export function loadStateResult(storage, migrationIdentity) {
  const fallback = defaults();
  let raw = null;
  try {
    raw = (storage ?? globalThis.localStorage).getItem(STORAGE_KEY);
  } catch (error) {
    return {
      state: fallback,
      status: "unavailable",
      raw,
      error: error?.message || "Browser storage is unavailable.",
    };
  }
  if (raw === null) return { state: fallback, status: "ready", raw };
  try {
    const saved = JSON.parse(raw);
    if (!record(saved))
      throw new Error("The saved payload is not a learning-state object.");
    if (saved.version === 1)
      return {
        state: upgradeConversations(
          migrateLegacy(saved, fallback),
          migrationIdentity,
        ),
        status: "migrated",
        raw,
      };
    if (saved.version !== 2)
      throw new Error(
        "This saved-data version is not supported. Export it before choosing a recovery action.",
      );
    if (!validV2(saved))
      throw new Error(
        "Saved data contains invalid records or relationships. The original data is preserved for recovery.",
      );
    const loaded = { ...fallback, ...saved, ...commonState(saved, fallback) };
    const state = includeStudentVocabulary(
      upgradeConversations(loaded, migrationIdentity),
    );
    return { state, status: state === loaded ? "ready" : "migrated", raw };
  } catch (error) {
    return {
      state: fallback,
      status: "recovery",
      raw,
      error: error?.message || "Saved data could not be read.",
    };
  }
}

// App uses loadStateResult to gate automatic writes during recovery.
export const loadState = (storage) => loadStateResult(storage).state;

function backupRaw(storage, key, raw) {
  // Preserve earlier recovery attempts too, while allowing another explicit reset.
  let destination = key;
  let suffix = 1;
  while (storage.getItem(destination) !== null) {
    if (storage.getItem(destination) === raw) return true;
    destination = `${key}:${++suffix}`;
  }
  storage.setItem(destination, raw);
  return storage.getItem(destination) === raw;
}

export function persistState(state, storage) {
  // This local pilot is last-writer-wins across tabs. It has no cross-tab
  // revision locking or merge protocol; that requires a separate sync design.
  try {
    if (!validV2(state)) return false;
    const target = storage ?? globalThis.localStorage;
    const raw = target.getItem(STORAGE_KEY);
    if (raw !== null) {
      let previous;
      try {
        previous = JSON.parse(raw);
      } catch {
        return false;
      }
      if (previous?.version === 1) {
        migrateLegacy(previous, defaults());
        if (!backupRaw(target, LEGACY_BACKUP_KEY, raw)) return false;
      } else if (!validV2(previous)) return false;
      else if (
        previous.chat.length &&
        !previous.chatSession &&
        !backupRaw(target, CHAT_BACKUP_KEY, raw)
      )
        return false;
    }
    target.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

// Explicit recovery/reset: preserve the exact prior payload before replacement.
export function recoverState(state, storage) {
  try {
    if (!validV2(state)) return false;
    const target = storage ?? globalThis.localStorage;
    const raw = target.getItem(STORAGE_KEY);
    if (raw !== null && !backupRaw(target, RECOVERY_BACKUP_KEY, raw))
      return false;
    target.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
