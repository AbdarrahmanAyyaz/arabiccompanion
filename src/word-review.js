import { reviewWord, selectPracticeWords } from "./content.js";
import { defaultWordScope } from "./word-organization.js";

const record = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const timestamp = (value) => Number.isFinite(value) && value >= 0;
const statuses = new Set(["New", "Review", "Practiced"]);
const validReviewLimit = (limit) =>
  limit === "all" || (Number.isSafeInteger(limit) && limit > 0);

export function reviewCardCount(limit, available) {
  return limit === "all" ? available : Math.min(limit, available);
}

export function validRecallProgress(progress) {
  return (
    record(progress) &&
    statuses.has(progress.status) &&
    Number.isInteger(progress.reviewCount) &&
    progress.reviewCount >= 0 &&
    (progress.dueAt === undefined || timestamp(progress.dueAt)) &&
    (progress.recallStreak === undefined ||
      (Number.isSafeInteger(progress.recallStreak) &&
        progress.recallStreak >= 0)) &&
    (progress.lastReviewedAt === null || timestamp(progress.lastReviewedAt))
  );
}

export function validWordReview(round, knownIds) {
  if (round == null) return true;
  if (!record(round)) return false;
  const { id, wordIds, answers, origin, limit, scope, undo } = round;
  return (
    typeof id === "string" &&
    /^[\w-]{1,100}$/u.test(id) &&
    ["practice", "words"].includes(origin) &&
    validReviewLimit(limit) &&
    record(scope) &&
    Object.entries(scope).every(
      ([key, value]) =>
        Object.hasOwn(defaultWordScope, key) && typeof value === "string",
    ) &&
    Array.isArray(wordIds) &&
    wordIds.length <= reviewCardCount(limit, knownIds.size) &&
    new Set(wordIds).size === wordIds.length &&
    wordIds.every((wordId) => knownIds.has(wordId)) &&
    Array.isArray(answers) &&
    answers.length <= wordIds.length &&
    answers.every((answer) => typeof answer === "boolean") &&
    (undo === null ||
      (answers.length > 0 &&
        record(undo) &&
        (undo.before === null || validRecallProgress(undo.before)) &&
        validRecallProgress(undo.after)))
  );
}

export function wordReviewInProgress(round) {
  return Boolean(round && round.answers.length < round.wordIds.length);
}

export function createWordReview(
  state,
  { scope = {}, limit = 5, origin = "practice" } = {},
  { id = crypto.randomUUID(), now = Date.now() } = {},
) {
  const size = validReviewLimit(limit) ? limit : 5;
  const wordIds = selectPracticeWords(
    state,
    reviewCardCount(size, state.entries.length),
    {
      all: true,
      scope,
      now,
    },
  ).map(({ id }) => id);
  return {
    id,
    wordIds,
    answers: [],
    origin,
    limit: size,
    scope: { ...scope },
    undo: null,
  };
}

export function rateWordReview(
  state,
  { roundId, position, wordId, remembered },
  now = Date.now(),
) {
  const round = state.wordReview;
  if (
    !wordReviewInProgress(round) ||
    round.id !== roundId ||
    round.answers.length !== position ||
    round.wordIds[position] !== wordId ||
    typeof remembered !== "boolean"
  )
    return {};
  const patch = reviewWord(state, wordId, remembered, now, { all: true });
  if (!patch.progress) return {};
  return {
    ...patch,
    wordReview: {
      ...round,
      answers: [...round.answers, remembered],
      undo: {
        before: Object.hasOwn(state.progress, wordId)
          ? state.progress[wordId]
          : null,
        after: patch.progress[wordId],
      },
    },
  };
}

export function canUndoWordReview(state) {
  const round = state.wordReview;
  const lastId = round?.wordIds[round.answers.length - 1];
  return Boolean(
    round?.undo &&
    lastId &&
    state.reviews > 0 &&
    JSON.stringify(state.progress[lastId]) === JSON.stringify(round.undo.after),
  );
}

export function undoWordReview(state, roundId, answered) {
  const round = state.wordReview;
  if (
    !round ||
    round.id !== roundId ||
    round.answers.length !== answered ||
    !canUndoWordReview(state)
  )
    return {};
  const lastId = round.wordIds[answered - 1];
  const progress = { ...state.progress };
  if (round.undo.before) progress[lastId] = round.undo.before;
  else delete progress[lastId];
  return {
    progress,
    reviews: state.reviews - 1,
    wordReview: { ...round, answers: round.answers.slice(0, -1), undo: null },
  };
}
