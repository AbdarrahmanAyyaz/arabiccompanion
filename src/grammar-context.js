import { verbLessons, pronouns } from "./verb-data.js";
import { normalizeArabic } from "./arabic.js";

const REVIEW =
  "Authored AI-reviewed practice, not human verified or a textbook quotation. Present rows are indicative; commands address second person only.";
const tokenise = (text) =>
  String(text ?? "")
    .normalize("NFKC")
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const key = (text) => normalizeArabic(text);
const marks = /[\u064B-\u0652\u0670]/u;
const features = {
  huwa: ["third", "masculine", "singular"],
  hiya: ["third", "feminine", "singular"],
  huma_m: ["third", "masculine", "dual"],
  huma_f: ["third", "feminine", "dual"],
  hum: ["third", "masculine", "plural"],
  hunna: ["third", "feminine", "plural"],
  anta: ["second", "masculine", "singular"],
  anti: ["second", "feminine", "singular"],
  antuma: ["second", "common", "dual"],
  antum: ["second", "masculine", "plural"],
  antunna: ["second", "feminine", "plural"],
  ana: ["first", "common", "singular"],
  nahnu: ["first", "common", "plural"],
};
const tables = (verb) => ({
  past: verb.past,
  present: verb.presentForms,
  command: verb.imperatives,
});

// Strip grammatical labels' articles/prepositions only, never arbitrary verb letters.
const labelKey = (token) => {
  let value = key(token);
  if (/^[وف]ال/u.test(value)) value = value.slice(1);
  if (value.startsWith("لل")) value = `ال${value.slice(2)}`;
  if (/^[بك]ال/u.test(value)) value = value.slice(1);
  return value.replace(/^ال/u, "");
};
const aliases = (values) => new Set(values.split(" ").map(key));
const tenseAliases = {
  past: aliases("past perfect ماض ماضي ماضية ماضيا"),
  present: aliases("present imperfect indicative مضارع مرفوع"),
  command: aliases("imperative imperatives command commands amr أمر امر"),
};
const unsupportedAliases = aliases(
  "subjunctive jussive passive prohibitive future منصوب مجزوم مجهول نهي مستقبل",
);
const grammarAliases = aliases(
  "grammar verb verbs conjugate conjugation conjugations compare comparison difference pronoun pronouns tense tenses morphology meaning mean translate ضمير ضمائر مخاطب مخاطبة متكلم غائب فعل أفعال افعال تصريف صرف صيغ صيغة فرق معنى",
);

// A partial vocalization constrains matching instead of losing personal endings.
const clusters = (text) =>
  tokenise(text)
    .join("")
    .match(/\P{M}\p{M}*/gu) ?? [];
const compatibleMarks = (input, form) => {
  const a = clusters(input),
    b = clusters(form);
  return (
    a.length === b.length &&
    a.every((cluster, index) =>
      [...cluster]
        .filter((character) => marks.test(character))
        .every((mark) => b[index].includes(mark)),
    )
  );
};
const matchingToken = (token, form) => {
  if (key(token) === key(form)) return compatibleMarks(token, form);
  // A single attached conjunction is allowed only when the complete rest matches.
  const rest = /^[وف]/u.test(token)
    ? token.slice(1).replace(/^\p{M}+/u, "")
    : "";
  return !!rest && key(rest) === key(form) && compatibleMarks(rest, form);
};
const phrasePresent = (tokens, phrase) => {
  const phraseTokens = tokenise(phrase);
  return (
    !!phraseTokens.length &&
    tokens.some((_, start) =>
      phraseTokens.every(
        (part, offset) =>
          tokens[start + offset] && key(tokens[start + offset]) === key(part),
      ),
    )
  );
};
const formHits = (tokens, verb) =>
  Object.entries(tables(verb)).flatMap(([tense, forms]) =>
    Object.entries(forms)
      .filter(([, form]) => tokens.some((token) => matchingToken(token, form)))
      .map(([pronounId, form]) => ({ tense, pronounId, form })),
  );

function requestedPronouns(tokens, labels) {
  const explicit = new Set();
  const raw = tokens.map(key);
  for (const token of tokens) {
    for (const pronoun of pronouns) {
      if (
        key(token) === key(pronoun.arabic) &&
        compatibleMarks(token, pronoun.arabic)
      )
        explicit.add(pronoun.id);
    }
  }
  const english = {
    he: ["huwa"],
    him: ["huwa"],
    she: ["hiya"],
    her: ["hiya"],
    we: ["nahnu"],
    us: ["nahnu"],
    you: ["anta", "anti", "antuma", "antum", "antunna"],
    they: ["huma_m", "huma_f", "hum", "hunna"],
    them: ["huma_m", "huma_f", "hum", "hunna"],
  };
  for (const token of raw)
    for (const id of english[token] ?? []) explicit.add(id);
  // Avoid treating the ordinary request ‘How do I ...’ as its grammatical target.
  if (
    raw.some(
      (word, index) =>
        ["for", "pronoun", "with"].includes(raw[index - 1]) && word === "i",
    )
  )
    explicit.add("ana");
  const has = (...words) => words.some((word) => labels.has(word));
  const person = new Set();
  if (
    has("مخاطب", "مخاطبة") ||
    raw.some((word, index) => word === "second" && raw[index + 1] === "person")
  )
    person.add("second");
  if (
    has("متكلم") ||
    raw.some((word, index) => word === "first" && raw[index + 1] === "person")
  )
    person.add("first");
  if (
    has("غائب") ||
    raw.some((word, index) => word === "third" && raw[index + 1] === "person")
  )
    person.add("third");
  const gender = new Set();
  if (has("female", "feminine", "مؤنث", "مؤنثة", "مخاطبة", "إناث", "اناث"))
    gender.add("feminine");
  if (has("male", "masculine", "مذكر")) gender.add("masculine");
  const number = new Set();
  if (has("singular", "مفرد", "مفردة")) number.add("singular");
  if (has("dual", "مثنى")) number.add("dual");
  if (has("plural", "جمع")) number.add("plural");
  const constrained =
    explicit.size > 0 || person.size > 0 || gender.size > 0 || number.size > 0;
  const ids = pronouns
    .filter(({ id }) => {
      const [p, g, n] = features[id];
      return (
        (!explicit.size || explicit.has(id)) &&
        (!person.size || person.has(p)) &&
        (!gender.size || g === "common" || gender.has(g)) &&
        (!number.size || number.has(n))
      );
    })
    .map(({ id }) => id);
  return { ids, constrained };
}

function rowFor(verb, hit) {
  const pronoun = pronouns.find((p) => p.id === hit.pronounId);
  const [person, gender, number] = features[hit.pronounId];
  const row = {
    verbId: verb.id,
    tense: hit.tense,
    pronounId: pronoun.id,
    pronoun: pronoun.arabic,
    person,
    gender,
    number,
    form: hit.form,
  };
  // Reviewed command complements are independent of the addressee. Substitute
  // only the exact curated row, never a generated suffix or guessed stem.
  if (hit.tense === "command") {
    const example = verb.examples.imperative.arabic;
    if (example.startsWith(`${verb.imperative} `))
      row.example = `${hit.form}${example.slice(verb.imperative.length)}`;
  }
  return row;
}

// Compatibility tables remain available. Format the focused reference instead
// of serializing this whole object into an AI prompt.
export function retrieveGrammarContext(query = "") {
  const tokens = tokenise(query);
  const labels = new Set(tokens.map(labelKey));
  const requestedTenses = Object.entries(tenseAliases)
    .filter(([, names]) => [...labels].some((label) => names.has(label)))
    .map(([tense]) => tense);
  const target = requestedPronouns(tokens, labels);
  const unsupported = [...labels].filter((label) =>
    unsupportedAliases.has(label),
  );
  if (
    phrasePresent(tokens, "present perfect") ||
    phrasePresent(tokens, "past perfect")
  )
    unsupported.push("English perfect aspect");
  const hasParticleRequest = tokens.some(
    (token, index) =>
      ["لم", "لن"].includes(key(token)) &&
      (verbLessons.some(
        (verb) => formHits(tokens.slice(index + 1, index + 2), verb).length,
      ) ||
        ["بعد", "مع", "after"].includes(key(tokens[index - 1] ?? ""))),
  );
  if (hasParticleRequest) unsupported.push("particle-governed mood");
  const grammarQuestion =
    requestedTenses.length > 0 ||
    [...labels].some((label) => grammarAliases.has(label)) ||
    unsupported.length > 0;
  if (!grammarQuestion) return null;
  const found = verbLessons
    .map((verb) => ({
      verb,
      hits: formHits(tokens, verb),
      meaning: verb.meaning
        .split("/")
        .some((meaning) => phrasePresent(tokens, meaning.trim())),
    }))
    .filter(({ hits, meaning }) => hits.length || meaning)
    .slice(0, 3);
  if (
    !found.length &&
    !target.constrained &&
    ![...labels].some((label) =>
      ["ضمير", "ضمائر", "pronoun", "pronouns"].includes(label),
    )
  )
    return null;
  const rows = [];
  for (const { verb, hits } of found) {
    if (unsupported.length) continue;
    if (requestedTenses.length) {
      for (const tense of requestedTenses)
        for (const [pronounId, form] of Object.entries(tables(verb)[tense])) {
          if (!target.constrained || target.ids.includes(pronounId))
            rows.push(rowFor(verb, { tense, pronounId, form }));
        }
    } else if (hits.length) {
      for (const hit of hits)
        if (!target.constrained || target.ids.includes(hit.pronounId))
          rows.push(rowFor(verb, hit));
    }
  }
  return {
    review: REVIEW,
    pronouns: pronouns.map(({ id, arabic, english }) => ({
      id,
      arabic,
      english,
    })),
    verbs: found.map(({ verb }) => ({
      id: verb.id,
      lemma: verb.lemma,
      meaning: verb.meaning,
      pattern: verb.pattern,
      past: verb.past,
      present: verb.presentForms,
      commands: verb.imperatives,
      note: verb.note,
      source: verb.source,
    })),
    focus: {
      requestedTenses,
      pronounIds: target.constrained ? target.ids : [],
      constrained: target.constrained,
      unsupported: [...new Set(unsupported)],
      rows,
    },
  };
}

export function formatGrammarContext(contextOrQuery) {
  const context =
    typeof contextOrQuery === "string"
      ? retrieveGrammarContext(contextOrQuery)
      : contextOrQuery;
  if (!context) return "";
  const { focus } = context;
  if (!focus)
    return `${context.review}\nNo focused rows available; do not infer a requested person or tense.`;
  const lines = [];
  const tenseLabel = {
    past: "PAST / مَاضٍ",
    present: "INDICATIVE PRESENT / مُضَارِع مَرْفُوع",
    command: "COMMAND / أَمْر",
  };
  for (const row of focus.rows) {
    lines.push(
      `${tenseLabel[row.tense]} | ${row.person} person, ${row.gender}, ${row.number} | ${row.pronoun} = ${row.form}`,
    );
    if (row.example) lines.push(`Matching example: ${row.example}`);
  }
  if (focus.unsupported.length)
    lines.push(
      `Requested construction not covered by these active past/indicative-present/command tables: ${focus.unsupported.join(", ")}. Do not substitute an indicative row for another mood/voice.`,
    );
  if (!focus.rows.length && context.verbs.length && !focus.unsupported.length)
    lines.push(
      "No exact target row established. Ask which tense/person is wanted; do not choose a default masculine form.",
    );
  if (focus.rows.length > 1)
    lines.push(
      "These are all matching curated analyses, not a single selected person/tense. Preserve vowel distinctions; if one answer is wanted but context is insufficient, clarify.",
    );
  if (focus.constrained && !focus.pronounIds.length)
    lines.push(
      "The requested person/gender/number labels conflict. Ask for clarification.",
    );
  if (!context.verbs.length) {
    const selected = focus.constrained
      ? context.pronouns.filter((p) => focus.pronounIds.includes(p.id))
      : context.pronouns;
    for (const p of selected) lines.push(`${p.arabic} = ${p.english}`);
    lines.push(
      "No matching curated verb; these pronouns do not supply an unlisted conjugation.",
    );
  }
  lines.push(REVIEW);
  for (const verb of context.verbs)
    lines.push(
      `Reference verb: ${verb.lemma} — ${verb.meaning}. ${verb.pattern}. Source: ${verb.source.title}${verb.source.url ? ` (${verb.source.url})` : ""}; ${verb.source.locator}`,
    );
  lines.push(
    "Copy supplied forms and matching examples exactly, including vowel marks. Do not change them to a different person, gender, number, tense or mood.",
  );
  return lines.join("\n");
}
