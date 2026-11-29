import test from "node:test";
import assert from "node:assert/strict";
import { book2GrammarTopics } from "../src/book2-grammar-data.js";
import {
  startBook2Practice,
  validBook2Practice,
  resolveBook2Task,
  gradeBook2Practice,
  advanceBook2Practice,
  summarizeBook2Practice,
} from "../src/book2-grammar.js";
import { defaults, persistState, loadStateResult } from "../src/storage.js";

const canonical = (id) =>
  book2GrammarTopics
    .flatMap((topic) => topic.exercises)
    .find((task) => task.id === id);
const apply = (state, patch) => ({ ...state, ...patch });
const start = (state = defaults(), topicId = "all", id = "book2-round") =>
  apply(
    state,
    startBook2Practice(state, { topicId, id, now: 100, random: () => 0.5 }),
  );
const selected = (task, correct = true) =>
  canonical(task.id).options.find((option) =>
    correct
      ? option.id === canonical(task.id).answerId
      : option.id !== canonical(task.id).answerId,
  ).id;
function answer(state, correct = true, now = 101) {
  const task = resolveBook2Task(state.book2Practice);
  return apply(
    state,
    gradeBook2Practice(
      state,
      {
        sessionId: state.book2Practice.id,
        taskId: task.id,
        choiceId: selected(task, correct),
      },
      now,
    ),
  );
}

test("Book 2 rounds use sourced reviewed topics, four unique questions and three distinct choices", () => {
  const ids = new Set();
  for (const topic of book2GrammarTopics) {
    assert.ok(topic.exercises.length >= 4);
    assert.equal(topic.reviewStatus, "ai-reviewed");
    assert.ok(
      topic.source.id === "silsilat-class-grammar"
        ? topic.source.locator.startsWith("arabic_grammar.md")
        : topic.source.url.includes("notion.com"),
    );
    assert.ok(topic.source.locator && topic.source.revision);
    const state = start(defaults(), topic.id);
    assert.equal(validBook2Practice(state.book2Practice), true);
    assert.equal(state.book2Practice.taskIds.length, 4);
    assert.equal(new Set(state.book2Practice.taskIds).size, 4);
    const task = resolveBook2Task(state.book2Practice);
    assert.equal(task.feedback, null);
    assert.equal(task.answer, undefined);
    assert.equal(task.answerId, undefined);
    assert.equal(task.options.length, 3);
    assert.equal(
      new Set(task.options.map((option) => option.arabic.normalize("NFC")))
        .size,
      3,
    );
    for (const question of topic.exercises) {
      assert.ok(!ids.has(question.id));
      ids.add(question.id);
    }
  }
  const mixed = start();
  assert.equal(
    new Set(mixed.book2Practice.taskIds.map((id) => canonical(id).topicId))
      .size,
    4,
  );
  assert.throws(() => start(defaults(), "unreviewed-topic"), /reviewed/);
});

test("critical Book 2 forms preserve agreement, case, tense and mood", () => {
  const cases = [
    ["book2-future:review:work-sawfa", "سَوْفَ أَعْمَلُ"],
    ["book2-colors:review:red-car", "حَمْرَاءُ"],
    ["book2-demonstratives:review:to-two-students", "هَاتَيْنِ"],
    ["book2-feelings:review:tired-ending", "التَّعَبِ"],
    ["book2-duals:review:my-ears-subject", "أُذُنَايَ"],
    ["book2-duals:review:care-for-eyes", "عَيْنَيَّ"],
    ["book2-opinions:review:ask-permission", "أَنْ أُجَرِّبَ"],
    ["book2-prepositions:review:recipient", "لِلطَّالِبِ"],
    ["book2-prepositions:review:singular-case", "الطَّاوِلَةِ"],
    ["book2-prepositions:review:dual-case", "الطَّالِبَيْنِ"],
    ["book2-when:review:future", "عِنْدَمَا أَصِلُ"],
    ["book2-when:review:not-yet-ending", "يَصِلْ"],
    ["book2-connectors:review:until-evening", "حَتَّى الْمَسَاءِ"],
    ["book2-connectors:review:until-arrival", "يَصِلَ"],
    ["book2-connectors:review:result", "فَبَقِيتُ فِي الْبَيْتِ"],
    ["book2-attached-pronouns:review:our-animal", "حَيَوَانُنَا"],
    ["book2-kana:review:quiet-room", "هَادِئَةً"],
    ["book2-negation:review:past-lam", "أَكْتُبْ"],
    ["book2-negation:review:future-lan", "أُسَافِرَ"],
    ["book2-questions:review:which-color", "أَيَّ لَوْنٍ"],
  ];
  for (const [id, expected] of cases) {
    const task = canonical(id);
    assert.equal(
      task.options
        .find((option) => option.id === task.answerId)
        .arabic.normalize("NFC"),
      expected.normalize("NFC"),
    );
  }
  const caseTask = canonical("book2-feelings:review:tired-ending");
  const round = start(defaults(), "book2-feelings").book2Practice;
  const state = {
    ...defaults(),
    book2Practice: {
      ...round,
      taskIds: [
        caseTask.id,
        ...round.taskIds.filter((id) => id !== caseTask.id),
      ].slice(0, 4),
    },
  };
  const wrong = caseTask.options.find(
    (option) => option.arabic === "التَّعَبُ",
  );
  const graded = apply(
    state,
    gradeBook2Practice(
      state,
      { sessionId: round.id, taskId: caseTask.id, choiceId: wrong.id },
      101,
    ),
  );
  assert.equal(resolveBook2Task(graded.book2Practice).feedback.correct, false);
});

test("grading and advancing are atomic and reject duplicate or stale attempts", () => {
  let state = start();
  const task = resolveBook2Task(state.book2Practice);
  const request = {
    sessionId: state.book2Practice.id,
    taskId: task.id,
    choiceId: selected(task),
  };
  assert.deepEqual(
    advanceBook2Practice(state, request.sessionId, task.id, 101),
    {},
  );
  assert.deepEqual(
    gradeBook2Practice(state, { ...request, choiceId: "invented" }, 101),
    {},
  );
  state = apply(state, gradeBook2Practice(state, request, 101));
  assert.equal(state.verbProgress[task.id].attempts, 1);
  assert.equal(state.verbProgress[task.id].correct, 1);
  assert.equal(resolveBook2Task(state.book2Practice).feedback.correct, true);
  assert.deepEqual(gradeBook2Practice(state, request, 102), {});
  state = apply(
    state,
    advanceBook2Practice(state, request.sessionId, task.id, 102),
  );
  assert.deepEqual(gradeBook2Practice(state, request, 103), {});
  assert.deepEqual(
    advanceBook2Practice(state, request.sessionId, task.id, 103),
    {},
  );
  assert.equal(state.book2Practice.index, 1);
  assert.equal(resolveBook2Task(state.book2Practice).feedback, null);
});

test("a partially answered round and its stable choice ordering survive storage reload", () => {
  let state = start(defaults(), "book2-demonstratives", "resume-round");
  const first = resolveBook2Task(state.book2Practice);
  state = answer(state, false);
  const expected = resolveBook2Task(state.book2Practice);
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  assert.equal(persistState(state, storage), true);
  const restored = loadStateResult(storage);
  assert.equal(restored.status, "ready");
  assert.deepEqual(resolveBook2Task(restored.state.book2Practice), expected);
  assert.equal(restored.state.verbProgress[first.id].attempts, 1);
  assert.equal(restored.state.verbProgress[first.id].correct, 0);
  const ungraded = start(defaults(), "book2-demonstratives", "resume-round");
  assert.deepEqual(
    first.options,
    resolveBook2Task(ungraded.book2Practice).options,
  );
});

test("saved rounds cannot inject answers, scores, unknown choices or incoherent progress", () => {
  const state = answer(start());
  const round = state.book2Practice;
  const forged = [
    { ...round, answer: "forged" },
    { ...round, score: 4 },
    { ...round, taskIds: ["unknown:review:task", ...round.taskIds.slice(1)] },
    {
      ...round,
      taskIds: [round.taskIds[0], round.taskIds[0], ...round.taskIds.slice(2)],
    },
    { ...round, results: [{ ...round.results[0], correct: true }] },
    { ...round, results: [{ ...round.results[0], choiceId: "unknown" }] },
    { ...round, results: [{ ...round.results[0], answeredAt: 99 }] },
    { ...round, index: 2 },
    { ...round, completedAt: 102 },
  ];
  for (const value of forged) {
    assert.equal(validBook2Practice(value), false);
    assert.equal(resolveBook2Task(value), null);
    assert.equal(summarizeBook2Practice(value), null);
  }
  assert.equal(validBook2Practice(null), true);
  assert.equal(validBook2Practice(undefined), true);
});

test("skipping shows reviewed feedback, counts once and completed summaries derive from choices", () => {
  let state = start();
  for (let index = 0; index < 4; index++) {
    const task = resolveBook2Task(state.book2Practice);
    const request = {
      sessionId: state.book2Practice.id,
      taskId: task.id,
      choiceId: "ignored",
      skipped: true,
    };
    state = apply(state, gradeBook2Practice(state, request, 101 + index * 2));
    assert.equal(state.book2Practice.results[index].choiceId, null);
    assert.equal(resolveBook2Task(state.book2Practice).feedback.skipped, true);
    assert.deepEqual(gradeBook2Practice(state, request, 102 + index * 2), {});
    state = apply(
      state,
      advanceBook2Practice(state, request.sessionId, task.id, 102 + index * 2),
    );
  }
  assert.equal(resolveBook2Task(state.book2Practice), null);
  const summary = summarizeBook2Practice(state.book2Practice);
  assert.equal(summary.completed, true);
  assert.equal(summary.correct, 0);
  assert.equal(summary.skipped, 4);
  assert.equal(summary.total, 4);
  assert.equal(summary.results.length, 4);
  assert.ok(summary.results.every((item) => item.answer && item.explanation));
});

test("missed patterns get priority while repeated success releases unseen questions", () => {
  const missedId = "book2-demonstratives:review:to-two-students";
  const state = defaults();
  state.verbProgress = {
    [missedId]: { attempts: 1, correct: 0, lastPracticedAt: 99 },
    "kataba:past:ana": { attempts: 4, correct: 3, lastPracticedAt: 90 },
  };
  const next = start(state, "book2-demonstratives");
  assert.equal(next.book2Practice.taskIds[0], missedId);
  state.verbProgress[missedId] = {
    attempts: 10,
    correct: 9,
    lastPracticedAt: 99,
  };
  const afterSuccess = start(state, "book2-demonstratives");
  assert.equal(afterSuccess.book2Practice.taskIds.includes(missedId), false);
  assert.deepEqual(state.verbProgress["kataba:past:ana"], {
    attempts: 4,
    correct: 3,
    lastPracticedAt: 90,
  });
});

test("a Book 2 attempt preserves vocabulary, existing grammar history and learner records", () => {
  let state = defaults();
  state.reviews = 11;
  state.progress = {
    custom: { status: "Practiced", reviewCount: 2, lastReviewedAt: 10 },
  };
  state.verbProgress = {
    "wish:imperative:anti": { attempts: 2, correct: 1, lastPracticedAt: 10 },
  };
  const original = structuredClone(state);
  state = answer(start(state), true);
  assert.deepEqual(state.entries, original.entries);
  assert.deepEqual(state.collections, original.collections);
  assert.deepEqual(state.progress, original.progress);
  assert.deepEqual(
    state.verbProgress["wish:imperative:anti"],
    original.verbProgress["wish:imperative:anti"],
  );
  assert.equal(state.reviews, 11);
  assert.deepEqual(state.chat, original.chat);
  assert.equal(state.dailyPractice, original.dailyPractice);
});
