import { normalizeArabic } from "./arabic.js";

// Supplementary JSON only, not a token guarantee for the complete model request.
// Instructions, grammar references, conversation turns and output need their own
// space inside the local model's context window.
export const MAX_TUTOR_CONTEXT_BYTES = 12000;
const encoder = new TextEncoder();
const bytes = (value) => encoder.encode(JSON.stringify(value)).length;
const string = (value) => typeof value === "string";
const nonblank = (value) => string(value) && value.trim().length > 0;
const object = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const count = (value) => Number.isSafeInteger(value) && value >= 0;
const tokens = (value) =>
  normalizeArabic(value)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

export class TutorContextBudgetError extends Error {
  constructor() {
    super(
      "The requested word context is too large. Ask about fewer words or select a smaller vocabulary set.",
    );
    this.name = "TutorContextBudgetError";
    this.code = "TUTOR_CONTEXT_TOO_LARGE";
    this.status = 413;
  }
}

function containsPhrase(query, phrase) {
  const target = tokens(phrase);
  return (
    target.length > 0 &&
    query.some((_, index) =>
      target.every((token, offset) => query[index + offset] === token),
    )
  );
}

const glossFunctionWords = new Set([
  "a",
  "an",
  "the",
  "to",
  "i",
  "you",
  "he",
  "she",
  "it",
  "we",
  "they",
  "am",
  "is",
  "are",
  "be",
  "of",
  "or",
  "and",
  "in",
  "on",
  "with",
  "at",
  "for",
]);
function matchesGloss(query, gloss) {
  return (
    containsPhrase(query, gloss) ||
    tokens(gloss).some(
      (token) =>
        /^[a-z]+$/.test(token) &&
        !glossFunctionWords.has(token) &&
        query.includes(token),
    )
  );
}

// Only notes may be excerpted. Accounting for JSON escaping as well as UTF-8
// avoids both escaped-control-character overflow and split surrogate pairs.
function notesExcerpt(notes, availableBytes) {
  const result = [];
  let remaining = Math.max(0, availableBytes);
  for (const character of notes) {
    const cost = bytes(character) - 2; // exclude the surrounding JSON quotes
    if (cost > remaining) break;
    result.push(character);
    remaining -= cost;
  }
  return result.join("");
}

/**
 * Pack validated chat data without changing the full catalog or source objects.
 * Shape: { collection:{id?,title?,sources:[{ref,id,title,locator?}]}, notes,
 *          words:[{id,arabic,english,reviewStatus,sourceRef,lemma?,partOfSpeech?,
 *                  root?,usageNotes?,example?,translation?,forms?}],
 *          learningEvidence:{vocabularyAnswers?,grammarAnswers?,selectedEntries},
 *          contextLimited:boolean }.
 *
 * Source records are exact supplied references, never evidence that a dictionary
 * or textbook was consulted. URLs/licences stay in the catalog; they need not be
 * repeated in the model's prompt. Source titles/locators are shared by reference.
 * Notes remain untrusted learning data: the caller must label this JSON as such.
 *
 * Exact token/phrase matches across Arabic, English, lemma and inflected forms
 * are mandatory, including every supplied homograph reading. Their complete
 * lexical cores and explicitly matched forms are retained or a typed 413 error
 * is thrown. Other context is added only whole; notes alone may be excerpted.
 * contextLimited carries upstream limits and signals omitted teaching data.
 */
export function buildTutorContext(
  chat = {},
  { byteLimit = MAX_TUTOR_CONTEXT_BYTES } = {},
) {
  if (!Number.isSafeInteger(byteLimit) || byteLimit <= 0)
    throw new RangeError(
      "Tutor context byte limit must be a positive integer.",
    );
  const limit = Math.min(byteLimit, MAX_TUTOR_CONTEXT_BYTES);
  const query = tokens(chat.messages?.at(-1)?.content ?? "");
  const inputWords = Array.isArray(chat.words) ? chat.words : [];
  const evidence = object(chat.learningEvidence) ? chat.learningEvidence : {};
  const evidenceEntries = Array.isArray(evidence.selectedEntries)
    ? evidence.selectedEntries
        .filter(
          (item) =>
            object(item) &&
            nonblank(item.id) &&
            ["New", "Review", "Practiced"].includes(item.status) &&
            count(item.reviewCount),
        )
        .map((item) => ({
          id: item.id,
          status: item.status,
          reviewCount: item.reviewCount,
          ...(item.lastReviewedAt === null ||
          (Number.isFinite(item.lastReviewedAt) && item.lastReviewedAt >= 0)
            ? { lastReviewedAt: item.lastReviewedAt }
            : {}),
        }))
    : [];
  const baseEvidence = Object.fromEntries(
    ["vocabularyAnswers", "grammarAnswers"]
      .filter((key) => count(evidence[key]))
      .map((key) => [key, evidence[key]]),
  );
  let limited = chat.contextLimited === true;
  const candidates = inputWords
    .filter(
      (word) =>
        object(word) &&
        nonblank(word.id) &&
        nonblank(word.arabic) &&
        nonblank(word.english) &&
        ["ai-reviewed", "personal"].includes(word.reviewStatus) &&
        object(word.source) &&
        nonblank(word.source.id) &&
        nonblank(word.source.title),
    )
    .map((word, index) => {
      const allForms = Array.isArray(word.forms)
        ? word.forms
            .filter(
              (form) =>
                object(form) &&
                nonblank(form.arabic) &&
                (form.label === undefined || string(form.label)),
            )
            .map((form) => ({
              arabic: form.arabic,
              ...(string(form.label) ? { label: form.label } : {}),
            }))
        : [];
      const matchedForms = allForms.filter((form) =>
        containsPhrase(query, form.arabic),
      );
      const required =
        matchedForms.length > 0 ||
        matchesGloss(query, word.english) ||
        [word.arabic, word.lemma]
          .filter(string)
          .some((form) => containsPhrase(query, form));
      const core = {
        id: word.id,
        arabic: word.arabic,
        english: word.english,
        reviewStatus: word.reviewStatus,
      };
      for (const key of ["lemma", "partOfSpeech", "root"])
        if (nonblank(word[key])) core[key] = word[key];
      if (matchedForms.length) core.forms = matchedForms;
      const source = {
        id: word.source.id,
        title: word.source.title,
        ...(nonblank(word.source.locator)
          ? { locator: word.source.locator }
          : {}),
      };
      return { word, core, source, allForms, required, index };
    });
  limited ||= candidates.length !== inputWords.length;
  candidates.sort(
    (a, b) => Number(b.required) - Number(a.required) || a.index - b.index,
  );
  const chosen = [];
  let notes = "";

  const render = () => {
    const sources = [],
      refs = new Map();
    const words = chosen.map(({ core, source }) => {
      const key = JSON.stringify(source);
      if (!refs.has(key)) {
        const ref = `s${sources.length + 1}`;
        refs.set(key, ref);
        sources.push({ ref, ...source });
      }
      return { ...core, sourceRef: refs.get(key) };
    });
    const ids = new Set(words.map((word) => word.id));
    return {
      collection: {
        ...(string(chat.collection?.id) ? { id: chat.collection.id } : {}),
        ...(string(chat.collection?.title)
          ? { title: chat.collection.title }
          : {}),
        sources,
      },
      notes,
      words,
      learningEvidence: {
        ...baseEvidence,
        selectedEntries: evidenceEntries.filter((item) => ids.has(item.id)),
      },
      // Measure the longer spelling; setting this true can only save one byte.
      contextLimited: false,
    };
  };
  const fits = () => bytes(render()) <= limit;
  if (!fits()) throw new TutorContextBudgetError();

  for (const candidate of candidates.filter((item) => item.required)) {
    chosen.push({ ...candidate, core: { ...candidate.core } });
    if (!fits()) throw new TutorContextBudgetError();
  }

  function enrich(candidate) {
    const original = candidate.word;
    const additions = [];
    if (nonblank(original.usageNotes))
      additions.push({ usageNotes: original.usageNotes });
    if (nonblank(original.example))
      additions.push({
        example: original.example,
        ...(nonblank(original.translation)
          ? { translation: original.translation }
          : {}),
      });
    if (candidate.allForms.length)
      additions.push({ forms: candidate.allForms });
    for (const addition of additions) {
      const previous = candidate.core;
      candidate.core = { ...previous, ...addition };
      if (!fits()) {
        candidate.core = previous;
        limited = true;
      }
    }
  }
  // Requested usage/forms outrank unrelated collection entries and long notes.
  for (const candidate of chosen) enrich(candidate);

  const originalNotes = string(chat.notes) ? chat.notes : "";
  notes = notesExcerpt(originalNotes, Math.min(600, limit - bytes(render())));
  limited ||= notes !== originalNotes;

  for (const candidate of candidates.filter((item) => !item.required)) {
    chosen.push({ ...candidate, core: { ...candidate.core } });
    if (!fits()) {
      chosen.pop();
      limited = true;
    }
  }
  for (const candidate of chosen.filter((item) => !item.required))
    enrich(candidate);
  const output = render();
  output.contextLimited =
    limited ||
    output.learningEvidence.selectedEntries.length !== evidenceEntries.length;
  return output;
}
