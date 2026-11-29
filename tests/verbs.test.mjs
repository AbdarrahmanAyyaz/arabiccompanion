import test from "node:test";
import assert from "node:assert/strict";
import { retrieveGrammarContext } from "../src/grammar-context.js";
import { defaults, loadState, persistState } from "../src/storage.js";
import {
  verbLessons,
  pronouns,
  getEligiblePronouns,
  makeVerbSession,
  checkVerbAnswer,
  recordVerbAnswer,
  makePronounSession,
  recordPronounAnswer,
} from "../src/verbs.js";

test("tutor retrieves the curated weak command and personal endings when relevant", () => {
  const wish = retrieveGrammarContext("ما فعل الأمر من تمنى للمخاطبة المفردة؟");
  assert.equal(wish.verbs[0].commands.anti, "تَمَنَّيْ");
  assert.equal(wish.verbs.length, 1);
  const writing = retrieveGrammarContext("ما الفرق بين كَتَبْتُ وكَتَبْتَ؟");
  assert.equal(writing.verbs[0].past.ana, "كَتَبْتُ");
  const making = retrieveGrammarContext(
    "ما فعل الأمر من جَعَلَ للمخاطبة المفردة؟",
  );
  assert.equal(making.verbs[0].commands.anti, "اِجْعَلِي");
  assert.equal(retrieveGrammarContext("ما معنى علم؟"), null);
});

test("reviewed paradigms cover persons but commands apply only to second person", () => {
  const second = pronouns
    .filter((p) => p.person === "second")
    .map((p) => p.id)
    .sort();
  for (const v of verbLessons) {
    assert.deepEqual(
      Object.keys(v.past).sort(),
      pronouns.map((p) => p.id).sort(),
    );
    assert.deepEqual(
      Object.keys(v.presentForms).sort(),
      pronouns.map((p) => p.id).sort(),
    );
    assert.deepEqual(Object.keys(v.imperatives).sort(), second);
    assert.equal(v.past.huwa, v.lemma);
    assert.equal(v.presentForms.huwa, v.present);
    assert.equal(v.imperatives.anta, v.imperative);
    assert.ok(v.source.locator && v.reviewStatus === "ai-reviewed");
  }
  assert.equal(verbLessons.length, 12);
  assert.equal(getEligiblePronouns("past").length, 6);
  assert.equal(getEligiblePronouns("imperative").length, 2);
  assert.equal(getEligiblePronouns("imperative", "all").length, 5);
});
test("weak commands preserve gender distinctions and weak letters", () => {
  const wish = verbLessons.find((v) => v.id === "wish"),
    buy = verbLessons.find((v) => v.id === "buy");
  assert.equal(wish.imperatives.anta, "تَمَنَّ");
  assert.equal(wish.imperatives.anti, "تَمَنَّيْ");
  assert.equal(wish.past.ana, "تَمَنَّيْتُ");
  assert.equal(buy.imperatives.anta, "اِشْتَرِ");
  assert.equal(buy.imperatives.anti, "اِشْتَرِي");
  assert.equal(buy.presentForms.huma_m, "يَشْتَرِيَانِ");
  assert.equal(buy.past.hum, "اِشْتَرَوْا");
});
test("class-note vowel patterns remain distinct, including first person prefixes", () => {
  assert.equal(
    verbLessons.find((v) => v.id === "labisa").presentForms.ana,
    "أَلْبَسُ",
  );
  assert.equal(
    verbLessons.find((v) => v.id === "plan").presentForms.ana,
    "أُخَطِّطُ",
  );
  assert.equal(
    verbLessons.find((v) => v.id === "feel").pattern.startsWith("Form I ·"),
    true,
  );
  const jaala = verbLessons.find((verb) => verb.id === "jaala");
  assert.equal(jaala.past.ana, "جَعَلْتُ");
  assert.equal(jaala.presentForms.ana, "أَجْعَلُ");
  assert.equal(jaala.imperatives.anta, "اِجْعَلْ");
  assert.equal(jaala.imperatives.anti, "اِجْعَلِي");
});
test("mixed sessions include each form and never invent impossible commands", () => {
  for (let i = 0; i < 20; i++) {
    const session = makeVerbSession({
      verbId: "all",
      mode: "mixed",
      scope: "all",
    });
    assert.deepEqual([...new Set(session.map((p) => p.mode))].sort(), [
      "imperative",
      "past",
      "present",
    ]);
    assert.equal(new Set(session.map((p) => p.id)).size, session.length);
    for (const p of session) {
      assert.ok(p.answer);
      if (p.mode === "imperative")
        assert.equal(
          pronouns.find((x) => x.id === p.pronounId).person,
          "second",
        );
    }
  }
  assert.equal(
    makeVerbSession({ verbId: "buy", mode: "imperative", scope: "core" })
      .length,
    2,
  );
  assert.throws(() => makeVerbSession({ verbId: "unreviewed" }));
  assert.throws(() => makeVerbSession({ mode: "future" }));
});
test("spelling mode accepts missing vowels but rejects contradictory supplied vowels", () => {
  assert.equal(checkVerbAnswer("كتبت", "كَتَبْتُ"), true);
  assert.equal(checkVerbAnswer("كَتَبْتُ", "كَتَبْتُ"), true);
  assert.equal(checkVerbAnswer("كَتَبْتَ", "كَتَبْتُ"), false);
  assert.equal(checkVerbAnswer("كَتَبْتِ", "كَتَبْتُ"), false);
  assert.equal(checkVerbAnswer("تكتب", "تَكْتُبُ"), true);
  assert.equal(checkVerbAnswer("تَكْتَبُ", "تَكْتُبُ"), false);
  assert.equal(checkVerbAnswer("اشتري", "اِشْتَرِ"), false);
  assert.equal(checkVerbAnswer("أكتب", "اُكْتُبْ"), false);
});
test("strict vowel mode, hamza composition, and optional terminal punctuation", () => {
  assert.equal(
    checkVerbAnswer("كتبت", "كَتَبْتُ", { strictVowels: true }),
    false,
  );
  assert.equal(
    checkVerbAnswer("كَتَبْتُ", "كَتَبْتُ", { strictVowels: true }),
    true,
  );
  assert.equal(
    checkVerbAnswer("أُخَطِّطُ".normalize("NFD"), "أُخَطِّطُ", {
      strictVowels: true,
    }),
    true,
  );
  assert.equal(
    checkVerbAnswer("  اِشْـتَرِ!  ", "اِشْتَرِ", { strictVowels: true }),
    true,
  );
  assert.equal(checkVerbAnswer("", "كَتَبَ"), false);
});
test("pronoun choices preserve critical vowels, common scope, and one correct written option", () => {
  const core = new Set(getEligiblePronouns("past").map((p) => p.id));
  for (const scope of ["core", "all"]) {
    for (const p of makePronounSession({ scope, length: 13 })) {
      assert.equal(p.options.filter((o) => o.arabic === p.answer).length, 1);
      assert.equal(
        new Set(p.options.map((o) => o.arabic)).size,
        p.options.length,
      );
      if (scope === "core") assert.ok(p.options.every((o) => core.has(o.id)));
    }
  }
  assert.notEqual(
    pronouns.find((p) => p.id === "anta").arabic,
    pronouns.find((p) => p.id === "anti").arabic,
  );
});
test("grammar progress persists independently of vocabulary recall", () => {
  let state = defaults();
  const question = makeVerbSession({ verbId: "kataba", mode: "past" })[0];
  state = { ...state, ...recordVerbAnswer(state, question, true, 100) };
  state = {
    ...state,
    ...recordPronounAnswer(state, { pronounId: "anti" }, false, 101),
  };
  const map = new Map();
  const storage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
  };
  assert.equal(persistState(state, storage), true);
  const loaded = loadState(storage);
  assert.equal(loaded.verbProgress[question.id].correct, 1);
  assert.equal(loaded.verbProgress["pronouns:identify:anti"].attempts, 1);
  assert.equal(loaded.verbProgress["pronouns:identify:anti"].correct, 0);
  assert.equal(loaded.reviews, 0);
  assert.deepEqual(loaded.progress, {});
  assert.deepEqual(
    recordVerbAnswer(
      state,
      { verbId: "kataba", mode: "imperative", pronounId: "ana" },
      true,
    ),
    {},
  );
});
