import {
  verbLessons,
  pronouns,
  checkVerbAnswer,
  recordVerbAnswer,
  recordPronounAnswer,
} from "./verbs.js";

const modes = ["past", "present", "imperative"];
const columns = {
  past: "past",
  present: "presentForms",
  imperative: "imperatives",
};
const targets = new Map();
for (const pronoun of pronouns) {
  const id = `pronouns:identify:${pronoun.id}`;
  targets.set(id, {
    id,
    kind: "pronoun",
    mode: "identify",
    pronounId: pronoun.id,
    pronoun,
    answer: pronoun.arabic,
  });
}
for (const verb of verbLessons)
  for (const mode of modes)
    for (const pronoun of pronouns) {
      const answer = verb[columns[mode]]?.[pronoun.id];
      if (answer) {
        const id = `${verb.id}:${mode}:${pronoun.id}`;
        targets.set(id, {
          id,
          kind: "verb",
          mode,
          verbId: verb.id,
          pronounId: pronoun.id,
          verb,
          pronoun,
          answer,
        });
      }
    }
const fieldsOnly = (value, fields) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).every((key) => fields.includes(key));
const timestamp = (value) => Number.isFinite(value) && value >= 0;
const sessionFields = [
  "version",
  "id",
  "startedAt",
  "taskIds",
  "results",
  "index",
  "completedAt",
  "speakingOpenedAt",
];
const resultFields = ["taskId", "correct", "skipped", "answeredAt"];

// Only IDs and checked outcomes are saved; answers always come from our reviewed
// paradigms. Optional undefined supports saves made before daily practice existed.
export function validDailyPractice(value) {
  if (value === null || value === undefined) return true;
  if (
    !fieldsOnly(value, sessionFields) ||
    value.version !== 1 ||
    typeof value.id !== "string" ||
    !/^[\w-]{1,100}$/.test(value.id) ||
    !timestamp(value.startedAt)
  )
    return false;
  if (
    !Array.isArray(value.taskIds) ||
    value.taskIds.length !== 4 ||
    new Set(value.taskIds).size !== 4 ||
    !value.taskIds.every((id) => typeof id === "string" && targets.has(id))
  )
    return false;
  if (
    targets.get(value.taskIds[0]).kind !== "pronoun" ||
    !modes.every(
      (mode, index) => targets.get(value.taskIds[index + 1]).mode === mode,
    )
  )
    return false;
  if (
    !Number.isInteger(value.index) ||
    value.index < 0 ||
    value.index > 4 ||
    !Array.isArray(value.results) ||
    value.results.length < value.index ||
    value.results.length > Math.min(value.index + 1, 4)
  )
    return false;
  let previousTime = value.startedAt;
  for (const [index, result] of value.results.entries()) {
    if (
      !fieldsOnly(result, resultFields) ||
      result.taskId !== value.taskIds[index] ||
      typeof result.correct !== "boolean" ||
      typeof result.skipped !== "boolean" ||
      (result.correct && result.skipped) ||
      !timestamp(result.answeredAt) ||
      result.answeredAt < previousTime
    )
      return false;
    previousTime = result.answeredAt;
  }
  if (
    value.index === 4
      ? !timestamp(value.completedAt) || value.completedAt < previousTime
      : value.completedAt !== null
  )
    return false;
  if (
    value.speakingOpenedAt !== null &&
    (value.index !== 4 ||
      !timestamp(value.speakingOpenedAt) ||
      value.speakingOpenedAt < value.completedAt)
  )
    return false;
  return true;
}

function record(state, id) {
  const value = state.verbProgress?.[id];
  const attempts = Math.max(
    0,
    Number.isFinite(value?.attempts) ? value.attempts : 0,
  );
  const correct = Math.max(
    0,
    Math.min(attempts, Number.isFinite(value?.correct) ? value.correct : 0),
  );
  return {
    attempts,
    correct,
    last: timestamp(value?.lastPracticedAt) ? value.lastPracticedAt : 0,
  };
}
function chooseTarget(state, candidates, verbAttempts) {
  return candidates
    .map((target, order) => {
      const progress = record(state, target.id);
      // A fresh error outranks an unseen target. Repeated successful recall lowers
      // the error rate, so a historical mistake cannot monopolize future rounds.
      const need = progress.attempts
        ? (3 * (progress.attempts - progress.correct)) / progress.attempts +
          1 / (progress.attempts + 1)
        : 1;
      return {
        target,
        order,
        ...progress,
        need,
        verbAttempts: verbAttempts.get(target.verbId) ?? 0,
      };
    })
    .sort(
      (a, b) =>
        b.need - a.need ||
        a.last - b.last ||
        a.verbAttempts - b.verbAttempts ||
        Number(!a.target.pronoun.core) - Number(!b.target.pronoun.core) ||
        a.order - b.order,
    )[0].target;
}

export function startDailyPractice(
  state,
  { now = Date.now(), id = globalThis.crypto.randomUUID() } = {},
) {
  const all = [...targets.values()];
  const verbAttempts = new Map();
  for (const target of all)
    if (target.verbId)
      verbAttempts.set(
        target.verbId,
        (verbAttempts.get(target.verbId) ?? 0) +
          record(state, target.id).attempts,
      );
  const taskIds = [
    chooseTarget(
      state,
      all.filter((target) => target.kind === "pronoun"),
      verbAttempts,
    ).id,
    ...modes.map(
      (mode) =>
        chooseTarget(
          state,
          all.filter((target) => target.mode === mode),
          verbAttempts,
        ).id,
    ),
  ];
  const dailyPractice = {
    version: 1,
    id,
    startedAt: now,
    taskIds,
    results: [],
    index: 0,
    completedAt: null,
    speakingOpenedAt: null,
  };
  if (!validDailyPractice(dailyPractice))
    throw new Error("A valid round ID and start time are required.");
  return { dailyPractice };
}
const hash = (text) =>
  [...text].reduce(
    (value, char) => (Math.imul(value, 31) + char.codePointAt(0)) >>> 0,
    0,
  );
function pronounOptions(session, target) {
  const pool = pronouns.filter((person) => !target.pronoun.core || person.core);
  const unique = [
    ...new Map(
      pool
        .filter((person) => person.arabic !== target.answer)
        .map((person) => [person.arabic, person]),
    ).values(),
  ];
  unique.sort(
    (a, b) => hash(`${session.id}:${a.id}`) - hash(`${session.id}:${b.id}`),
  );
  const contrastId =
    target.pronounId === "anta"
      ? "anti"
      : target.pronounId === "anti"
        ? "anta"
        : null;
  const contrast = unique.find((person) => person.id === contrastId);
  const distractors = contrast
    ? [contrast, ...unique.filter((person) => person.id !== contrastId)].slice(
        0,
        3,
      )
    : unique.slice(0, 3);
  return [target.pronoun, ...distractors]
    .map(({ id, arabic }) => ({ id, arabic }))
    .sort(
      (a, b) => hash(`${a.id}:${session.id}`) - hash(`${b.id}:${session.id}`),
    );
}
export function resolveDailyTask(session, index = session?.index) {
  if (!session || !validDailyPractice(session) || !Number.isInteger(index))
    return null;
  const target = targets.get(session.taskIds[index]);
  return target
    ? {
        ...target,
        ...(target.kind === "pronoun"
          ? { options: pronounOptions(session, target) }
          : {}),
      }
    : null;
}

export function gradeDailyPractice(
  state,
  { sessionId, taskId, input = "", skipped = false } = {},
  now = Date.now(),
) {
  const session = state.dailyPractice;
  if (
    !session ||
    !validDailyPractice(session) ||
    session.id !== sessionId ||
    session.completedAt !== null ||
    typeof input !== "string" ||
    input.length > 100 ||
    typeof skipped !== "boolean" ||
    !timestamp(now)
  )
    return {};
  const task = resolveDailyTask(session);
  if (
    !task ||
    task.id !== taskId ||
    session.results.some((result) => result.taskId === taskId) ||
    now < (session.results.at(-1)?.answeredAt ?? session.startedAt)
  )
    return {};
  if (!skipped && !input.trim()) return {};
  const option =
    task.kind === "pronoun"
      ? task.options.find((item) => item.id === input)
      : null;
  if (!skipped && task.kind === "pronoun" && !option) return {};
  const correct =
    !skipped &&
    (task.kind === "pronoun"
      ? option.arabic.normalize("NFC") === task.answer.normalize("NFC")
      : checkVerbAnswer(input, task.answer));
  const patch =
    task.kind === "pronoun"
      ? recordPronounAnswer(state, task, correct, now)
      : recordVerbAnswer(state, task, correct, now);
  return {
    ...patch,
    dailyPractice: {
      ...session,
      results: [
        ...session.results,
        { taskId, correct, skipped, answeredAt: now },
      ],
    },
  };
}
export function advanceDailyPractice(
  state,
  sessionId,
  taskId,
  now = Date.now(),
) {
  const session = state.dailyPractice;
  if (
    !session ||
    !validDailyPractice(session) ||
    session.id !== sessionId ||
    !timestamp(now)
  )
    return {};
  const task = resolveDailyTask(session);
  const result = session.results[session.index];
  if (!task || task.id !== taskId || !result || now < result.answeredAt)
    return {};
  const index = session.index + 1;
  return {
    dailyPractice: { ...session, index, completedAt: index === 4 ? now : null },
  };
}
export function buildDailySpeakingPrompt(session) {
  if (!session || !validDailyPractice(session) || session.index !== 4)
    return "";
  const lines = session.taskIds.map((id, index) => {
    const task = targets.get(id),
      result = session.results[index];
    const description =
      task.kind === "pronoun"
        ? `${task.pronoun.arabic} (${task.pronoun.english})`
        : `${task.verb.meaning} · ${task.mode} · ${task.pronoun.arabic} (${task.pronoun.english}): ${task.answer}`;
    return `${description} — ${result.correct ? "answered correctly" : result.skipped ? "skipped; needs review" : "missed; needs review"}.`;
  });
  return `Please coach a short daily fuṣḥā speaking practice using these reviewed forms from my round:\n${lines.join("\n")}\nStart with one short, natural question in Arabic and wait for my answer. Help me use the forms in meaningful sentences, especially the missed or skipped forms. After each answer, give useful brief feedback and continue the conversation one question at a time. Base feedback on my words; do not infer pronunciation from a transcript or claim these practice checks prove mastery or a CEFR level.`;
}
export function markDailySpeakingOpened(state, sessionId, now = Date.now()) {
  const session = state.dailyPractice;
  if (
    !session ||
    !validDailyPractice(session) ||
    session.id !== sessionId ||
    session.index !== 4 ||
    session.speakingOpenedAt !== null ||
    !timestamp(now) ||
    now < session.completedAt
  )
    return {};
  return { dailyPractice: { ...session, speakingOpenedAt: now } };
}
