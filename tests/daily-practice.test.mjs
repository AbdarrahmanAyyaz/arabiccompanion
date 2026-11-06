import test from "node:test";
import assert from "node:assert/strict";
import {
  validDailyPractice,
  startDailyPractice,
  resolveDailyTask,
  gradeDailyPractice,
  advanceDailyPractice,
  buildDailySpeakingPrompt,
  markDailySpeakingOpened,
} from "../src/daily-practice.js";
import { verbLessons, pronouns } from "../src/verbs.js";
import { normalizeArabic } from "../src/arabic.js";
const base = () => ({
  verbProgress: {},
  dailyPractice: null,
  reviews: 17,
  chat: [{ role: "user", content: "Keep my conversation" }],
});
const apply = (state, patch) => ({ ...state, ...patch });
const begin = (state = base(), id = "round-one", now = 1000) =>
  apply(state, startDailyPractice(state, { id, now }));
function answer(state, { wrong = false, skip = false } = {}) {
  const task = resolveDailyTask(state.dailyPractice);
  const input =
    task.kind === "pronoun"
      ? task.options.find((option) =>
          wrong ? option.arabic !== task.answer : option.arabic === task.answer,
        ).id
      : wrong
        ? "خطأ"
        : task.answer;
  return apply(
    state,
    gradeDailyPractice(
      state,
      {
        sessionId: state.dailyPractice.id,
        taskId: task.id,
        input,
        skipped: skip,
      },
      (state.dailyPractice.results.at(-1)?.answeredAt ??
        state.dailyPractice.startedAt) + 1,
    ),
  );
}
function next(state) {
  const task = resolveDailyTask(state.dailyPractice);
  return apply(
    state,
    advanceDailyPractice(
      state,
      state.dailyPractice.id,
      task.id,
      state.dailyPractice.results.at(-1).answeredAt + 1,
    ),
  );
}
function finish(state) {
  for (let index = state.dailyPractice.index; index < 4; index++)
    state = next(answer(state));
  return state;
}

test("daily plan reconstructs one pronoun and each reviewed tense with only valid commands", () => {
  const state = begin(),
    session = state.dailyPractice;
  assert.equal(validDailyPractice(session), true);
  assert.equal(session.taskIds.length, 4);
  assert.deepEqual(
    session.taskIds.map((_, index) => resolveDailyTask(session, index).mode),
    ["identify", "past", "present", "imperative"],
  );
  assert.equal(resolveDailyTask(session, 3).pronoun.person, "second");
  assert.equal("answer" in session, false);
  assert.equal("messages" in session, false);
  for (const [index, id] of session.taskIds.entries())
    assert.equal(resolveDailyTask(session, index).id, id);
});

test("actual missed targets receive priority, while sound unpracticed targets remain the default", () => {
  const state = base();
  state.verbProgress = {
    "pronouns:identify:anti": { attempts: 1, correct: 0, lastPracticedAt: 10 },
    "buy:imperative:anti": { attempts: 3, correct: 0, lastPracticedAt: 10 },
    "wish:past:ana": { attempts: 2, correct: 1, lastPracticedAt: 10 },
  };
  const session = begin(state).dailyPractice;
  assert.equal(session.taskIds[0], "pronouns:identify:anti");
  assert.equal(session.taskIds[1], "wish:past:ana");
  assert.equal(session.taskIds[3], "buy:imperative:anti");
  assert.equal(resolveDailyTask(begin().dailyPractice, 1).verbId, "kataba");
});

test("successful rounds rotate through all eight verbs before repeating the initial targets", () => {
  let state = base();
  const seen = new Set(),
    tasks = new Set();
  for (let round = 0; round < verbLessons.length; round++) {
    state = begin(state, `round-${round}`, 1000 + round * 100);
    for (let index = 1; index < 4; index++) {
      const task = resolveDailyTask(state.dailyPractice, index);
      seen.add(task.verbId);
      assert.equal(tasks.has(task.id), false);
      tasks.add(task.id);
    }
    state = finish(state);
  }
  assert.equal(seen.size, verbLessons.length);
  assert.equal(state.reviews, 17);
  assert.equal(state.chat[0].content, "Keep my conversation");
});

test("a historical miss decays after successful practice rather than blocking all unseen forms", () => {
  const state = base();
  state.verbProgress["buy:past:ana"] = {
    attempts: 20,
    correct: 19,
    lastPracticedAt: 10,
  };
  assert.notEqual(begin(state).dailyPractice.taskIds[1], "buy:past:ana");
});

test("grading records canonical counters and session outcome atomically; reload and double click cannot regrade", () => {
  let state = begin();
  const sessionId = state.dailyPractice.id,
    task = resolveDailyTask(state.dailyPractice);
  const patch = gradeDailyPractice(
    state,
    { sessionId, taskId: task.id, input: task.pronounId },
    1001,
  );
  assert.equal(patch.verbProgress[task.id].attempts, 1);
  assert.equal(patch.dailyPractice.results[0].correct, true);
  assert.equal(patch.dailyPractice.index, 0);
  state = JSON.parse(JSON.stringify(apply(state, patch)));
  assert.equal(validDailyPractice(state.dailyPractice), true);
  assert.deepEqual(
    gradeDailyPractice(
      state,
      { sessionId, taskId: task.id, input: task.pronounId },
      1002,
    ),
    {},
  );
  state = next(state);
  assert.deepEqual(advanceDailyPractice(state, sessionId, task.id, 1004), {});
  assert.equal(state.dailyPractice.index, 1);
  assert.deepEqual(
    gradeDailyPractice(
      state,
      {
        sessionId: "old-round",
        taskId: resolveDailyTask(state.dailyPractice).id,
        input: "anything",
      },
      1004,
    ),
    {},
  );
});

test("verb grading accepts omitted marks but rejects supplied incorrect vowels", () => {
  let state = next(answer(begin()));
  const task = resolveDailyTask(state.dailyPractice);
  assert.equal(task.mode, "past");
  const omitted = gradeDailyPractice(
    state,
    {
      sessionId: state.dailyPractice.id,
      taskId: task.id,
      input: normalizeArabic(task.answer),
    },
    1010,
  );
  assert.equal(omitted.dailyPractice.results.at(-1).correct, true);
  const wrong = gradeDailyPractice(
    state,
    { sessionId: state.dailyPractice.id, taskId: task.id, input: "كَتَبِ" },
    1010,
  );
  assert.equal(wrong.dailyPractice.results.at(-1).correct, false);
  assert.equal(wrong.verbProgress[task.id].correct, 0);
  assert.equal(wrong.verbProgress[task.id].attempts, 1);
});

test("pronoun options preserve gender vowels and contain one distinct written answer", () => {
  let state = base();
  state.verbProgress["pronouns:identify:anti"] = {
    attempts: 1,
    correct: 0,
    lastPracticedAt: 1,
  };
  state = begin(state);
  const task = resolveDailyTask(state.dailyPractice);
  assert.equal(task.pronounId, "anti");
  assert.ok(task.options.some((option) => option.id === "anta"));
  assert.equal(
    new Set(task.options.map((option) => option.arabic)).size,
    task.options.length,
  );
  const wrong = gradeDailyPractice(
    state,
    { sessionId: state.dailyPractice.id, taskId: task.id, input: "anta" },
    1001,
  );
  assert.equal(wrong.dailyPractice.results[0].correct, false);
  assert.deepEqual(
    gradeDailyPractice(
      state,
      {
        sessionId: state.dailyPractice.id,
        taskId: task.id,
        input: "invented-option",
      },
      1001,
    ),
    {},
  );
  for (const person of pronouns) {
    const candidate = base();
    candidate.verbProgress[`pronouns:identify:${person.id}`] = {
      attempts: 1,
      correct: 0,
      lastPracticedAt: 1,
    };
    const prompt = resolveDailyTask(begin(candidate).dailyPractice);
    assert.equal(
      prompt.options.filter((option) => option.arabic === prompt.answer).length,
      1,
    );
  }
});

test("skips are recorded once as missed evidence and saved rounds resume the reviewed feedback", () => {
  let state = begin();
  const task = resolveDailyTask(state.dailyPractice);
  state = answer(state, { skip: true });
  assert.equal(state.dailyPractice.results[0].skipped, true);
  assert.equal(state.dailyPractice.results[0].correct, false);
  assert.equal(state.verbProgress[task.id].attempts, 1);
  const reloaded = JSON.parse(JSON.stringify(state));
  assert.equal(resolveDailyTask(reloaded.dailyPractice).answer, task.answer);
  assert.deepEqual(reloaded.dailyPractice.results, state.dailyPractice.results);
  assert.equal(reloaded.dailyPractice.index, 0);
  assert.equal(validDailyPractice(reloaded.dailyPractice), true);
});

test("saved expected answers, unsupported targets, duplicate IDs and incoherent progress are rejected", () => {
  const original = begin().dailyPractice;
  const cases = [
    { ...original, answer: "forged" },
    { ...original, version: 2 },
    { ...original, index: 4 },
    { ...original, completedAt: 1001 },
    { ...original, speakingOpenedAt: 1001 },
    {
      ...original,
      taskIds: [
        original.taskIds[0],
        "kataba:imperative:ana",
        ...original.taskIds.slice(2),
      ],
    },
    {
      ...original,
      taskIds: [
        original.taskIds[0],
        original.taskIds[1],
        original.taskIds[1],
        original.taskIds[3],
      ],
    },
    {
      ...original,
      results: [
        {
          taskId: original.taskIds[0],
          correct: "yes",
          skipped: false,
          answeredAt: 1001,
        },
      ],
    },
    {
      ...original,
      results: [
        {
          taskId: original.taskIds[0],
          correct: true,
          skipped: false,
          answeredAt: 1001,
          expected: "forged",
        },
      ],
    },
  ];
  for (const value of cases) {
    assert.equal(validDailyPractice(value), false);
    assert.equal(resolveDailyTask(value), null);
    assert.deepEqual(
      gradeDailyPractice(
        { dailyPractice: value },
        { sessionId: value.id, taskId: value.taskIds[0], input: "huwa" },
        1001,
      ),
      {},
    );
  }
  assert.equal(validDailyPractice(null), true);
  assert.equal(validDailyPractice(undefined), true);
});

test("speaking handoff uses actual forms and mistakes, stores no raw prompt, and never grades voice", () => {
  let state = begin();
  assert.equal(buildDailySpeakingPrompt(state.dailyPractice), "");
  state = next(answer(state, { wrong: true }));
  state = finish(state);
  assert.equal(state.dailyPractice.index, 4);
  assert.ok(state.dailyPractice.completedAt);
  const prompt = buildDailySpeakingPrompt(state.dailyPractice);
  assert.match(prompt, /missed; needs review/);
  assert.match(prompt, /one short, natural question in Arabic/);
  assert.match(prompt, /do not infer pronunciation from a transcript/);
  for (let index = 0; index < 4; index++)
    assert.ok(
      prompt.includes(resolveDailyTask(state.dailyPractice, index).answer),
    );
  const counters = JSON.stringify(state.verbProgress);
  state = apply(
    state,
    markDailySpeakingOpened(state, state.dailyPractice.id, 1100),
  );
  assert.equal(state.dailyPractice.speakingOpenedAt, 1100);
  assert.equal(JSON.stringify(state.verbProgress), counters);
  assert.equal("prompt" in state.dailyPractice, false);
  assert.deepEqual(
    markDailySpeakingOpened(state, state.dailyPractice.id, 1101),
    {},
  );
  const nextRound = begin(state, "another-round", 1200);
  assert.equal(nextRound.verbProgress, state.verbProgress);
  assert.equal(nextRound.chat, state.chat);
  assert.equal(nextRound.dailyPractice.results.length, 0);
});
