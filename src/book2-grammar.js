import { book2GrammarTopics } from "./book2-grammar-data.js";

const topics = new Map(book2GrammarTopics.map((topic) => [topic.id, topic]));
const tasks = new Map();
for (const topic of book2GrammarTopics) {
  for (const task of topic.exercises) {
    if (
      tasks.has(task.id) ||
      task.topicId !== topic.id ||
      !/^book2-[\w-]+:review:[\w-]+$/.test(task.id) ||
      task.options.length !== 3 ||
      new Set(task.options.map((option) => option.id)).size !== 3 ||
      new Set(task.options.map((option) => option.arabic.normalize("NFC")))
        .size !== 3 ||
      !task.options.some((option) => option.id === task.answerId)
    )
      throw new Error(
        "Book 2 practice requires unique reviewed questions and choices.",
      );
    tasks.set(task.id, { ...task, source: topic.source });
  }
}

const fieldsOnly = (value, fields) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).every((key) => fields.includes(key));
const timestamp = (value) => Number.isFinite(value) && value >= 0;
const roundFields = [
  "version",
  "id",
  "topicId",
  "startedAt",
  "taskIds",
  "results",
  "index",
  "completedAt",
];
const resultFields = ["taskId", "choiceId", "skipped", "answeredAt"];

// Save only canonical question/choice IDs and attempt times. Expected answers and
// correctness are reconstructed, so a saved client answer/score cannot override
// the reviewed exercise. Optional null supports existing version-2 saves.
export function validBook2Practice(value) {
  if (value === null || value === undefined) return true;
  if (
    !fieldsOnly(value, roundFields) ||
    value.version !== 1 ||
    typeof value.id !== "string" ||
    !/^[\w-]{1,100}$/.test(value.id) ||
    (value.topicId !== "all" && !topics.has(value.topicId)) ||
    !timestamp(value.startedAt) ||
    !Array.isArray(value.taskIds) ||
    value.taskIds.length !== 4 ||
    new Set(value.taskIds).size !== 4 ||
    !value.taskIds.every(
      (id) =>
        tasks.has(id) &&
        (value.topicId === "all" || tasks.get(id).topicId === value.topicId),
    ) ||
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
    const task = tasks.get(value.taskIds[index]);
    if (
      !fieldsOnly(result, resultFields) ||
      result.taskId !== task.id ||
      typeof result.skipped !== "boolean" ||
      (result.skipped
        ? result.choiceId !== null
        : !task.options.some((option) => option.id === result.choiceId)) ||
      !timestamp(result.answeredAt) ||
      result.answeredAt < previousTime
    )
      return false;
    previousTime = result.answeredAt;
  }
  return value.index === 4
    ? timestamp(value.completedAt) && value.completedAt >= previousTime
    : value.completedAt === null;
}

function progressFor(state, id) {
  const progress = state?.verbProgress?.[id];
  const attempts =
    Number.isSafeInteger(progress?.attempts) && progress.attempts >= 0
      ? progress.attempts
      : 0;
  const correct =
    Number.isSafeInteger(progress?.correct) && progress.correct >= 0
      ? Math.min(attempts, progress.correct)
      : 0;
  return {
    attempts,
    correct,
    last: timestamp(progress?.lastPracticedAt) ? progress.lastPracticedAt : 0,
  };
}

export function startBook2Practice(
  state,
  {
    topicId = "all",
    now = Date.now(),
    id = globalThis.crypto.randomUUID(),
    random = Math.random,
  } = {},
) {
  if (
    (topicId !== "all" && !topics.has(topicId)) ||
    typeof random !== "function"
  )
    throw new Error("Choose a reviewed Book 2 topic.");
  const candidates = [...tasks.values()]
    .filter((task) => topicId === "all" || task.topicId === topicId)
    .map((task, order) => {
      const progress = progressFor(state, task.id);
      const tie = random();
      return {
        task,
        order,
        ...progress,
        need: progress.attempts
          ? (3 * (progress.attempts - progress.correct)) / progress.attempts +
            1 / (progress.attempts + 1)
          : 1,
        tie: Number.isFinite(tie) ? tie : 0.5,
      };
    });
  const taskIds = [],
    includedTopics = new Set();
  while (taskIds.length < 4 && candidates.length) {
    candidates.sort(
      (a, b) =>
        b.need - a.need ||
        Number(includedTopics.has(a.task.topicId)) -
          Number(includedTopics.has(b.task.topicId)) ||
        a.last - b.last ||
        a.attempts - b.attempts ||
        a.tie - b.tie ||
        a.order - b.order,
    );
    const chosen = candidates.shift().task;
    taskIds.push(chosen.id);
    includedTopics.add(chosen.topicId);
  }
  const book2Practice = {
    version: 1,
    id,
    topicId,
    startedAt: now,
    taskIds,
    results: [],
    index: 0,
    completedAt: null,
  };
  if (!validBook2Practice(book2Practice))
    throw new Error(
      "A valid round ID, start time and four reviewed questions are required.",
    );
  return { book2Practice };
}

const hash = (value) =>
  [...value].reduce(
    (sum, char) => (Math.imul(sum, 31) + char.codePointAt(0)) >>> 0,
    2166136261,
  );
function orderedOptions(session, task) {
  let seed = hash(`${session.id}:${task.id}`);
  const choices = task.options.map((option) => ({ ...option }));
  for (let index = choices.length - 1; index > 0; index--) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const target = (seed >>> 0) % (index + 1);
    [choices[index], choices[target]] = [choices[target], choices[index]];
  }
  return choices;
}
function feedbackFor(task, result) {
  const answer = task.options.find(
    (option) => option.id === task.answerId,
  ).arabic;
  return {
    correct: !result.skipped && result.choiceId === task.answerId,
    skipped: result.skipped,
    answer,
    explanation: task.explanation,
    translation: task.translation,
  };
}

export function resolveBook2Task(session) {
  if (!session || !validBook2Practice(session) || session.index === 4)
    return null;
  const task = tasks.get(session.taskIds[session.index]);
  const result = session.results[session.index];
  return {
    id: task.id,
    topicId: task.topicId,
    prompt: task.prompt,
    arabic: task.arabic,
    options: orderedOptions(session, task),
    source: { ...task.source },
    feedback: result ? feedbackFor(task, result) : null,
  };
}

export function gradeBook2Practice(
  state,
  { sessionId, taskId, choiceId, skipped = false } = {},
  now = Date.now(),
) {
  const session = state?.book2Practice;
  if (
    !session ||
    !validBook2Practice(session) ||
    session.id !== sessionId ||
    session.completedAt !== null ||
    typeof skipped !== "boolean" ||
    !timestamp(now)
  )
    return {};
  const task = tasks.get(session.taskIds[session.index]);
  if (
    !task ||
    task.id !== taskId ||
    session.results.some((result) => result.taskId === taskId) ||
    now < (session.results.at(-1)?.answeredAt ?? session.startedAt) ||
    (!skipped && !task.options.some((option) => option.id === choiceId))
  )
    return {};
  const correct = !skipped && choiceId === task.answerId;
  const progress = progressFor(state, task.id);
  if (progress.attempts >= Number.MAX_SAFE_INTEGER) return {};
  return {
    verbProgress: {
      ...state.verbProgress,
      [task.id]: {
        attempts: progress.attempts + 1,
        correct: progress.correct + Number(correct),
        lastPracticedAt: now,
      },
    },
    book2Practice: {
      ...session,
      results: [
        ...session.results,
        {
          taskId,
          choiceId: skipped ? null : choiceId,
          skipped,
          answeredAt: now,
        },
      ],
    },
  };
}

export function advanceBook2Practice(
  state,
  sessionId,
  taskId,
  now = Date.now(),
) {
  const session = state?.book2Practice;
  if (
    !session ||
    !validBook2Practice(session) ||
    session.id !== sessionId ||
    session.completedAt !== null ||
    !timestamp(now)
  )
    return {};
  const result = session.results[session.index];
  if (!result || result.taskId !== taskId || now < result.answeredAt) return {};
  const index = session.index + 1;
  return {
    book2Practice: { ...session, index, completedAt: index === 4 ? now : null },
  };
}

export function summarizeBook2Practice(session) {
  if (!session || !validBook2Practice(session)) return null;
  const results = session.results.map((result) => {
    const task = tasks.get(result.taskId);
    return {
      taskId: task.id,
      topicId: task.topicId,
      prompt: task.prompt,
      arabic: task.arabic,
      ...feedbackFor(task, result),
    };
  });
  return {
    total: session.taskIds.length,
    answered: results.length,
    correct: results.filter((result) => result.correct).length,
    skipped: results.filter((result) => result.skipped).length,
    completed: session.index === session.taskIds.length,
    results,
  };
}
