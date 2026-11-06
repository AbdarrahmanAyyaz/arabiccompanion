import test from "node:test";
import assert from "node:assert/strict";
import {
  retrieveGrammarContext,
  formatGrammarContext,
} from "../src/grammar-context.js";

test("feminine singular command is first evidence, with a matching feminine example", () => {
  const context = retrieveGrammarContext(
    "ما فعل الأمر من تمنى للمخاطبة المفردة؟",
  );
  assert.deepEqual(
    context.focus.rows.map((r) => [r.tense, r.pronounId, r.form]),
    [["command", "anti", "تَمَنَّيْ"]],
  );
  assert.equal(context.focus.rows[0].example, "تَمَنَّيْ لَهَا النَّجَاحَ.");
  const formatted = formatGrammarContext(context);
  assert.match(
    formatted.split("\n")[0],
    /COMMAND.*feminine, singular.*تَمَنَّيْ/u,
  );
  assert.doesNotMatch(formatted, /أَنْتَ =|تَمَنَّ لَهَا/u);
  assert.match(formatted, /AI-reviewed.*not human verified/u);
  assert.ok(formatted.length < JSON.stringify(context).length / 2);
  assert.equal(context.verbs[0].commands.anta, "تَمَنَّ"); // compatibility API
});

test("other weak-verb genders and plurals receive exact reviewed rows", () => {
  for (const [question, id, form] of [
    [
      "Give the imperative of buy for feminine plural",
      "antunna",
      "اِشْتَرِينَ",
    ],
    ["ما أمر اشترى للمذكر المفرد؟", "anta", "اِشْتَرِ"],
    ["Imperative of wish for masculine plural", "antum", "تَمَنَّوْا"],
    ["ما فعل الأمر من اشترى للمخاطبة المفردة؟", "anti", "اِشْتَرِي"],
  ]) {
    const rows = retrieveGrammarContext(question).focus.rows;
    assert.equal(rows.length, 1, question);
    assert.equal(rows[0].pronounId, id);
    assert.equal(rows[0].form, form);
    assert.ok(rows[0].example.startsWith(`${form} `));
  }
});

test("indicative third-person feminine plural differs from a command", () => {
  const context = retrieveGrammarContext(
    "Present of enjoy for third person feminine plural",
  );
  assert.deepEqual(
    context.focus.rows.map((r) => [r.pronounId, r.form]),
    [["hunna", "يَسْتَمْتِعْنَ"]],
  );
  assert.match(formatGrammarContext(context), /INDICATIVE PRESENT/u);
  assert.doesNotMatch(formatGrammarContext(context), /Matching example/u);
});

test("sound verb vowel patterns and dual pronouns remain explicit", () => {
  const labisa = retrieveGrammarContext(
    "imperative of wear for masculine singular",
  );
  assert.equal(labisa.focus.rows[0].form, "اِلْبَسْ");
  const dual = retrieveGrammarContext("مضارع خطط للغائب المؤنث المثنى");
  assert.deepEqual(
    dual.focus.rows.map((r) => [r.pronounId, r.form]),
    [["huma_f", "تُخَطِّطَانِ"]],
  );
});

test("comparisons retain final-vowel distinctions, including attached conjunctions", () => {
  const rows = retrieveGrammarContext(
    "ما الفرق بين كَتَبْتُ وكَتَبْتَ وَكَتَبْتِ؟",
  ).focus.rows;
  assert.deepEqual(
    rows.map((r) => [r.pronounId, r.form]),
    [
      ["anta", "كَتَبْتَ"],
      ["anti", "كَتَبْتِ"],
      ["ana", "كَتَبْتُ"],
    ],
  );
  const singular = retrieveGrammarContext("ما معنى دَرَسْتِ؟").focus.rows;
  assert.deepEqual(
    singular.map((r) => r.pronounId),
    ["anti"],
  );
});

test("partially vocalized endings constrain the match; unvowelled forms stay ambiguous", () => {
  assert.deepEqual(
    retrieveGrammarContext("ما معنى كتبتِ؟").focus.rows.map((r) => r.pronounId),
    ["anti"],
  );
  const context = retrieveGrammarContext("ما معنى كتبت؟");
  assert.deepEqual(
    context.focus.rows.map((r) => r.pronounId),
    ["hiya", "anta", "anti", "ana"],
  );
  assert.match(formatGrammarContext(context), /all matching curated analyses/u);
});

test("explicit Arabic pronouns preserve feminine versus masculine marks", () => {
  const rows = retrieveGrammarContext("ماضي كتب مع أَنْتِ").focus.rows;
  assert.deepEqual(
    rows.map((r) => r.pronounId),
    ["anti"],
  );
  const ambiguous = retrieveGrammarContext("ماضي كتب مع أنت").focus.rows;
  assert.deepEqual(
    ambiguous.map((r) => r.pronounId),
    ["anta", "anti"],
  );
});

test("unknown target gender does not silently default to masculine", () => {
  const context = retrieveGrammarContext("Give the imperative of buy");
  assert.equal(context.focus.rows.length, 5);
  assert.equal(context.focus.constrained, false);
  assert.deepEqual(
    new Set(context.focus.rows.map((r) => r.pronounId)),
    new Set(["anta", "anti", "antuma", "antum", "antunna"]),
  );
});

test("no first-person imperative is invented", () => {
  const context = retrieveGrammarContext(
    "Give the imperative of write for first person singular",
  );
  assert.equal(context.focus.rows.length, 0);
  assert.match(formatGrammarContext(context), /Ask which tense\/person/u);
});

test("unsupported moods and voice never return indicative substitutes", () => {
  for (const question of [
    "Give the jussive of write",
    "مضارع كتب بعد لم",
    "Passive past of buy",
    "Future tense of study",
    "مضارع اشترى المنصوب",
  ]) {
    const context = retrieveGrammarContext(question);
    assert.ok(context.focus.unsupported.length, question);
    assert.equal(context.focus.rows.length, 0, question);
    assert.match(formatGrammarContext(context), /not covered/u);
  }
});

test("multiple explicitly compared verbs are retained", () => {
  const context = retrieveGrammarContext(
    "Compare the feminine singular imperative of write and wear",
  );
  assert.deepEqual(
    context.focus.rows.map((r) => r.form),
    ["اُكْتُبِي", "اِلْبَسِي"],
  );
});

test("token boundaries avoid substring and English word collisions", () => {
  for (const question of [
    "ما معنى مكتبة؟",
    "ما معنى مستمتع؟",
    "What is the past of rewrite?",
    "I feel tired today",
    "The planner is happy",
  ])
    assert.equal(retrieveGrammarContext(question), null, question);
});

test("pronoun reference narrows to explicit person without selecting a verb", () => {
  const context = retrieveGrammarContext("ضمائر المخاطب");
  assert.equal(context.verbs.length, 0);
  assert.deepEqual(context.focus.pronounIds, [
    "anta",
    "anti",
    "antuma",
    "antum",
    "antunna",
  ]);
  assert.doesNotMatch(formatGrammarContext(context), /هُوَ =/u);
});

test("absent and unsupported references produce no fabricated forms", () => {
  assert.equal(
    retrieveGrammarContext("What is the imperative of awaken?"),
    null,
  );
  assert.equal(retrieveGrammarContext("ما معنى علم؟"), null);
  assert.equal(formatGrammarContext(null), "");
  assert.equal(formatGrammarContext(undefined), "");
});
