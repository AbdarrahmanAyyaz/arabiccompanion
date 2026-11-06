import { verbLessons, pronouns } from "./verb-data.js";
import { normalizeArabic } from "./arabic.js";
export { verbLessons, pronouns };

const modes = ["past", "present", "imperative"];
const columns = {
  past: "past",
  present: "presentForms",
  imperative: "imperatives",
};
const shuffled = (items, random = Math.random) => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

export function getEligiblePronouns(mode, scope = "core") {
  if (![...modes, "mixed"].includes(mode) || !["core", "all"].includes(scope))
    throw new Error("Choose a supported form and pronoun group.");
  return pronouns.filter(
    (p) =>
      (scope === "all" || p.core) &&
      (mode !== "imperative" || p.person === "second"),
  );
}

export function makeVerbSession({
  verbId,
  mode = "mixed",
  scope = "core",
  length = 6,
  random = Math.random,
} = {}) {
  getEligiblePronouns(mode, scope);
  const verbs =
    verbId === "all"
      ? verbLessons
      : verbLessons.filter((v) => v.id === (verbId ?? verbLessons[0].id));
  if (!verbs.length)
    throw new Error("Choose a verb from the reviewed library.");
  const selectedModes = mode === "mixed" ? modes : [mode];
  const queues = selectedModes.map((selectedMode) =>
    shuffled(
      verbs.flatMap((verb) =>
        getEligiblePronouns(selectedMode, scope).map((pronoun) => ({
          id: `${verb.id}:${selectedMode}:${pronoun.id}`,
          verbId: verb.id,
          mode: selectedMode,
          pronounId: pronoun.id,
          answer: verb[columns[selectedMode]][pronoun.id],
        })),
      ),
      random,
    ),
  );
  const result = [];
  const limit = Math.max(
    0,
    Math.min(30, Number.isFinite(length) ? Math.floor(length) : 6),
  );
  while (result.length < limit && queues.some((q) => q.length)) {
    for (const queue of queues) {
      if (queue.length && result.length < limit) result.push(queue.shift());
    }
  }
  return result;
}

const canonicalAnswer = (text) =>
  String(text ?? "")
    .normalize("NFKC")
    .replace(/\u0640/g, "")
    .trim()
    .replace(/[.!؟،؛]+$/u, "")
    .trim();
function letterMarks(value) {
  const clusters = [];
  for (const char of canonicalAnswer(value)) {
    if (/\p{M}/u.test(char)) clusters.at(-1)?.marks.add(char);
    else clusters.push({ letter: char, marks: new Set() });
  }
  return clusters;
}

// Omitted vowels are allowed in spelling mode; supplied wrong vowels never pass.
// Thus كَتَبْتَ does not pass a prompt requiring كَتَبْتُ even with strict mode off.
export function checkVerbAnswer(
  input,
  expected,
  { strictVowels = false } = {},
) {
  const actual = canonicalAnswer(input),
    target = canonicalAnswer(expected);
  if (!actual || !target) return false;
  if (strictVowels) return actual === target;
  if (normalizeArabic(actual) !== normalizeArabic(target)) return false;
  const typed = letterMarks(actual),
    answer = letterMarks(target);
  return (
    typed.length === answer.length &&
    typed.every(
      (cluster, index) =>
        cluster.letter === answer[index].letter &&
        [...cluster.marks].every((mark) => answer[index].marks.has(mark)),
    )
  );
}

export function recordVerbAnswer(state, prompt, correct, now = Date.now()) {
  const verb = verbLessons.find((v) => v.id === prompt?.verbId);
  if (
    !verb ||
    !modes.includes(prompt.mode) ||
    !verb[columns[prompt.mode]][prompt.pronounId]
  )
    return {};
  return recordTarget(
    state,
    `${verb.id}:${prompt.mode}:${prompt.pronounId}`,
    correct,
    now,
  );
}
function recordTarget(state, key, correct, now) {
  if (typeof correct !== "boolean" || !Number.isFinite(now) || now < 0)
    return {};
  const old = state.verbProgress?.[key] ?? { attempts: 0, correct: 0 };
  return {
    verbProgress: {
      ...state.verbProgress,
      [key]: {
        attempts: old.attempts + 1,
        correct: old.correct + Number(correct),
        lastPracticedAt: now,
      },
    },
  };
}

export function makePronounSession({
  scope = "core",
  length = 6,
  random = Math.random,
} = {}) {
  const eligible = getEligiblePronouns("past", scope);
  return shuffled(eligible, random)
    .slice(0, Math.max(0, Math.min(13, length)))
    .map((p) => {
      const alternatives = [
        ...new Map(
          eligible
            .filter((candidate) => candidate.arabic !== p.arabic)
            .map((candidate) => [candidate.arabic, candidate]),
        ).values(),
      ];
      return {
        id: `pronouns:identify:${p.id}`,
        pronounId: p.id,
        answer: p.arabic,
        english: p.english,
        options: shuffled(
          [p, ...shuffled(alternatives, random).slice(0, 3)],
          random,
        ).map(({ id, arabic }) => ({ id, arabic })),
      };
    });
}
export function recordPronounAnswer(state, prompt, correct, now = Date.now()) {
  if (!pronouns.some((p) => p.id === prompt?.pronounId)) return {};
  return recordTarget(
    state,
    `pronouns:identify:${prompt.pronounId}`,
    correct,
    now,
  );
}
