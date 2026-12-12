import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prepareImport } from "../src/content.js";
import {
  exactSenseKey,
  normalizeWordType,
  recordedRoot,
} from "../src/word-organization.js";

const sourceId = "silsilat-class-vocabulary";
const columns = [
  "word",
  "meaning",
  "root",
  "type",
  "verb_form",
  "forms",
  "example",
  "example_en",
  "category",
];
const sense = (arabic, english) => exactSenseKey({ arabic, english });
const shortHash = (value, size) =>
  createHash("sha256").update(value).digest("hex").slice(0, size);

// These source revisions teach the same sense as the earlier card.
const aliases = new Map(
  [
    ["غُرْفَةُ الجُلُوسِ", "living room", "غُرْفَةُ الجُلُوس", "living room"],
    ["يُمْكِنُ", "to be possible (impersonal)", "يُمْكِنُ", "it is possible"],
    [
      "فَـ",
      "so, and then (immediate result or sequence); attaches to next word",
      "فَـ",
      "so, and then",
    ],
    [
      "عِنْدَمَا",
      "when (conjunction, any tense; not a question)",
      "عِنْدَمَا",
      "when (conjunction)",
    ],
    ["حَتَّى", "until; even; so that (+ subjunctive)", "حَتَّى", "until; even"],
    [
      "الدِّرَاسَاتُ العُلْيَا",
      "graduate studies",
      "الدِّرَاسَات العُلْيَا",
      "graduate studies",
    ],
    ["كُرَةُ السَّلَّة", "basketball", "كُرَة السَّلَّة", "basketball"],
    [
      "مَرَاكِزُ الحُكُومَة",
      "government centers",
      "مَرَاكِز الحُكُومَة",
      "government centers",
    ],
    ["نَادٍ (النَّادِي)", "club", "نَادٍ", "club"],
  ].map(([word, meaning, arabic, english]) => [
    sense(word, meaning),
    { arabic, english },
  ]),
);

// Al-Muʿjam al-Wasīṭ, Cairo Arabic Language Academy, entries for the senses below.
const roots = new Map([
  [sense("عُصْفُور", "sparrow, small bird"), "ع ص ف ر"],
  [sense("بِنْت", "girl, daughter"), "ب ن ي"],
  [sense("نَادٍ", "club"), "ن د و"],
  [sense("لَيْسَ", "is not"), "ل ي س"],
]);

// Keep grammatical categories distinct when the CSV uses the broad particle tag.
const types = new Map(
  [
    [
      "preposition",
      ["فِي", "عَلَى", "مِنْ", "إِلَى", "عَنْ", "بِـ", "لِـ", "مُنْذُ"],
    ],
    [
      "pronoun",
      ["مَنْ", "مَا", "مَاذَا", "أَيّ", "كَمْ", "الَّذِي", "الَّتِي"],
    ],
    [
      "location",
      [
        "أَمَامَ",
        "خَلْفَ",
        "فَوْقَ",
        "تَحْتَ",
        "دَاخِلَ",
        "خَارِجَ",
        "بِجَانِبِ",
        "مُقَابِلَ",
        "بَيْنَ",
        "أَيْنَ",
        "مَتَى",
        "مَعَ",
        "عِنْدَ",
        "قَبْلَ / بَعْدَ",
        "خِلَالَ",
        "قُرْبَ",
        "لَدَى",
        "حَوْلَ",
      ],
    ],
    ["adverb", ["كَيْفَ"]],
    ["noun", ["كُلّ", "بَعْض", "غَيْر"]],
    ["expression", ["بِسَبَبِ", "مِثْلَ / كَـ", "لِمَاذَا"]],
    ["verb", ["لَيْسَ"]],
  ].flatMap(([type, words]) =>
    words.map((word) => [word.normalize("NFC"), type]),
  ),
);

const formLabels = Object.entries({
  "m. pl.": "Masculine plural",
  "pl.": "Plural",
  "sg.": "Singular",
  "du.": "Dual",
  "f.": "Feminine",
  "m.": "Masculine",
  "comp.": "Comparative",
  "adj.": "Related adjective",
  past: "Past",
  noun: "Related noun",
  verb: "Related verb",
  opposite: "Opposite",
  related: "Related",
  also: "Also",
  reply: "Reply",
  definite: "Definite",
  command: "Command",
  active: "Active",
  compare: "Compare",
  collective: "Collective",
  "≠": "Compare",
});

function readCsv(raw) {
  const input = raw.replace(/^\uFEFF/u, "");
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\n|\r|$)/uy;
  const records = [];
  let record = [];
  while (true) {
    const match = field.exec(input);
    if (!match)
      throw new Error(`Malformed CSV in record ${records.length + 1}.`);
    const [, quoted, unquoted, separator] = match;
    record.push(
      (quoted === undefined ? unquoted : quoted.replaceAll('""', '"'))
        .trim()
        .normalize("NFC"),
    );
    if (separator !== ",") {
      if (record.length > 1 || record[0]) records.push(record);
      record = [];
    }
    if (!separator) break;
  }
  const [header, ...data] = records;
  if (header?.join(",") !== columns.join(",") || !data.length)
    throw new Error(
      "Expected the Silsilat vocabulary CSV headings and at least one record.",
    );
  return data.map((values, index) => {
    if (values.length !== columns.length)
      throw new Error(
        `CSV record ${index + 2} has the wrong number of columns.`,
      );
    return Object.fromEntries(
      columns.map((column, position) => [column, values[position]]),
    );
  });
}

function interpretForms(text) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let position = 0; position < text.length; position++) {
    if (text[position] === "(") depth++;
    else if (text[position] === ")") depth = Math.max(0, depth - 1);
    else if (!depth && text[position] === ";") {
      parts.push(text.slice(start, position));
      start = position + 1;
    }
  }
  parts.push(text.slice(start));
  const forms = [];
  const notes = [];
  for (const part of parts.map((value) => value.trim()).filter(Boolean)) {
    const tagged = formLabels.find(([prefix]) =>
      [":", " "].some((separator) =>
        part.toLowerCase().startsWith(prefix + separator),
      ),
    );
    const value = tagged
      ? part.slice(tagged[0].length).replace(/^:\s*/u, "").trim()
      : part;
    const arabic = value.split(/[=(]/u, 1)[0].trim();
    const variants = arabic.split(/[،/]/u).map((item) => item.trim());
    if (
      variants.every(
        (item) =>
          /\p{Script=Arabic}/u.test(item) &&
          /^[\p{Script_Extensions=Arabic}\p{M}\s…؟.!]+$/u.test(item),
      )
    ) {
      forms.push(
        ...variants.map((item) => ({
          arabic: item,
          label: tagged?.[1] ?? "Related",
        })),
      );
      if (arabic !== value) notes.push(part);
    } else {
      notes.push(part === "f." ? "Feminine noun." : part);
    }
  }
  return { forms, notes };
}

function deckFromCsv(raw, previous) {
  const rows = readCsv(raw);
  const previousBySense = new Map(
    previous?.entries.map((entry) => [exactSenseKey(entry), entry]),
  );
  const entries = new Map();
  const seen = new Set();
  for (const [index, row] of rows.entries()) {
    const incoming = sense(row.word, row.meaning);
    if (seen.has(incoming))
      throw new Error(
        `CSV record ${index + 2} repeats an exact word and meaning.`,
      );
    seen.add(incoming);
    const alias = aliases.get(incoming);
    const key = alias ? exactSenseKey(alias) : incoming;
    const prior = previousBySense.get(key);
    const arabic = prior?.arabic ?? alias?.arabic ?? row.word;
    const english = prior?.english ?? alias?.english ?? row.meaning;
    const partOfSpeech = types.get(row.word) ?? normalizeWordType(row.type);
    if (!row.word || !row.meaning || !row.category || !partOfSpeech)
      throw new Error(
        `CSV record ${index + 2} is missing a word, meaning, category or valid type.`,
      );
    const root = roots.get(key) ?? recordedRoot(row.root);
    if (row.root && !root)
      throw new Error(`CSV record ${index + 2} has an invalid root.`);

    const { forms, notes } = interpretForms(row.forms);
    if (row.verb_form) notes.unshift(`Verb form ${row.verb_form}.`);
    if (alias && row.meaning !== english)
      notes.push(`Class notes give “${row.meaning}”.`);
    if (alias && row.word !== arabic && arabic !== "نَادٍ".normalize("NFC"))
      notes.push(`Vowelled form in the class notes ${row.word}.`);
    if (roots.has(key) && recordedRoot(row.root) !== root)
      notes.push("Root verified in Al-Muʿjam al-Wasīṭ.");
    if (arabic === "لَيْسَ".normalize("NFC"))
      notes.push(
        "Defective verb expressing negation. It has no ordinary present or command form.",
      );

    const old = entries.get(key);
    const keepPreviousExample = old?.example && (!alias || !row.example);
    const related = [
      ...new Map(
        [...(old?.forms ?? []), ...forms].map((form) => [
          JSON.stringify(form),
          form,
        ]),
      ).values(),
    ];
    const usageNotes = [
      ...new Set([old?.usageNotes, ...notes].filter(Boolean)),
    ].join(" · ");
    const locator = `Supplied vocabulary CSV · record ${index + 2} · ${row.category}`;
    entries.set(key, {
      id: prior?.id ?? `silsilat:csv:${shortHash(key, 24)}`,
      arabic,
      english,
      root: partOfSpeech === "preposition" ? "" : root,
      partOfSpeech,
      category:
        prior?.category ??
        row.category[0].toUpperCase() + row.category.slice(1),
      example: keepPreviousExample ? old.example : row.example,
      translation: keepPreviousExample ? old.translation : row.example_en,
      locator: old ? `${old.locator} · ${locator}` : locator,
      ...(related.length ? { forms: related } : {}),
      ...(usageNotes ? { usageNotes } : {}),
    });
  }
  return {
    rows: rows.length,
    preserved: [...entries.keys()].filter((key) => previousBySense.has(key))
      .length,
    payload: {
      version: 1,
      matchExisting: "word-and-meaning",
      source: {
        id: sourceId,
        title: "Silsilat al-Lisān · class vocabulary CSV",
        url: "",
        attribution: "Learner-supplied class vocabulary compilation.",
        revision: shortHash(raw, 16),
      },
      collection: {
        id: sourceId,
        title: "Silsilat al-Lisān vocabulary",
        description:
          "Study words, forms and examples in the supplied class vocabulary.",
      },
      entries: [...entries.values()],
    },
  };
}

const csvPath = process.argv[2];
if (!csvPath || process.argv.length !== 3)
  throw new Error(
    "Usage: node scripts/build-silsilat-vocabulary-update.mjs <vocabulary.csv>",
  );

const directory = fileURLToPath(new URL("../data/private/", import.meta.url));
const previousPath = path.join(directory, "silsilat-vocabulary-import.json");
const [raw, previous] = await Promise.all([
  readFile(csvPath, "utf8"),
  readFile(previousPath, "utf8")
    .then(JSON.parse)
    .catch((error) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    }),
]);
const { rows, preserved, payload } = deckFromCsv(raw, previous);
const staged = prepareImport({ entries: [], collections: [] }, payload);
if (staged.summary?.new !== payload.entries.length || staged.errors.length)
  throw new Error(
    `Vocabulary import validation failed. ${staged.errors[0] ?? "No valid import preview."}`,
  );
const repeated = prepareImport(staged, payload);
if (
  repeated.summary?.unchanged !== payload.entries.length ||
  repeated.errors.length
)
  throw new Error("The vocabulary update changed when imported a second time.");

await mkdir(directory, { recursive: true });
const destination = path.join(directory, "silsilat-vocabulary-update.json");
const temporary = path.join(
  directory,
  `.silsilat-vocabulary-${randomUUID()}.tmp`,
);
try {
  await writeFile(temporary, JSON.stringify(payload, null, 2) + "\n", {
    flag: "wx",
    mode: 0o600,
  });
  await rename(temporary, destination);
} finally {
  await rm(temporary, { force: true });
}
console.log(
  `Validated ${rows} source records and prepared ${payload.entries.length} cards. Preserved ${preserved} prior card IDs.`,
);
