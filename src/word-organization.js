import { initialWords } from "./data.js";
import { pilotMetadata } from "./pilot-metadata.js";
import { verbLessons } from "./verb-data.js";
import { classNotionPage } from "./app-config.js";

const book1Lessons = {
  1: "Getting Acquainted",
  3: "Travel",
  4: "Transport & Directions",
  5: "Work",
  6: "Communications",
  7: "Family",
  8: "Daily Activities",
  9: "Clothes",
  10: "Food & Meals",
  11: "Time",
  12: "Descriptions",
  13: "The Home",
};
const book2Lessons = [
  "",
  "Shopping",
  "The Future",
  "Parts of the Year",
  "Weight & Height",
  "Countryside & City",
  "Feelings",
  "The Senses",
  "The Human Body",
  "Weather",
  "Animals",
  "The Hotel",
  "Tourist Tour",
  "Occasions",
  "Health",
  "Agreement & Disagreement",
];
const lessons = { book1: book1Lessons, book2: book2Lessons };
export const studyGroups = {
  book1: "Book 1",
  book2: "Book 2",
  reference: "Master Reference",
  supplement: "Supplements",
  notes: "Other class notes",
  course: "Class word list",
  personal: "My additions",
  archive: "Superseded notes",
  unassigned: "Other sources",
};
export const studyTypes = {
  noun: "Nouns · أسماء",
  verb: "Verbs · أفعال",
  adjective: "Adjectives · صفات",
  pronoun: "Pronouns · ضمائر",
  demonstrative: "Demonstratives · أسماء الإشارة",
  preposition: "Prepositions · حروف الجر",
  location: "Place, time & accompaniment · ظروف وتعبيرات",
  adverb: "Adverbs · ظروف",
  particle: "Other particles · حروف وأدوات",
  expression: "Expressions · تعبيرات",
  unclassified: "Type to check",
};
export const lessonMaterials = {
  vocabulary: "Words and expressions",
  dialogue: "Dialogues and readings",
  grammar: "Grammar and exercises",
};
export const defaultWordScope = {
  group: "all",
  lesson: "all",
  material: "all",
  topic: "all",
  wordType: "all",
  filter: "All words",
  query: "",
};
export const notionVocabularyId = classNotionPage
  ? `notion:${classNotionPage}`
  : "private-class-notion";

const tidy = (value) =>
  typeof value === "string" ? value.trim().replace(/\s+/gu, " ") : "";
const lessonDigits = (value) =>
  Number(value.replace(/[٠-٩]/gu, (digit) => "٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
const normalizeMarks = (value) =>
  value.normalize("NFC").replace(/[\u064B-\u0652\u0670\u0640]/gu, "");

export function exactSenseKey(entry) {
  const form = tidy(entry.arabic.normalize("NFC"));
  const glosses = entry.english
    .split(/[,;/]/u)
    .map((gloss) => tidy(gloss.normalize("NFC")).toLowerCase())
    .filter(Boolean);
  return JSON.stringify([form, [...new Set(glosses)].sort()]);
}

const starterById = new Map(
  initialWords.map((entry) => [entry.id, exactSenseKey(entry)]),
);
const verbsById = new Map(verbLessons.map((verb) => [verb.id, verb]));
const verbsByStarter = new Map(
  verbLessons
    .filter((verb) => verb.entryId)
    .map((verb) => [verb.entryId, verb]),
);

// Only link source readings with an explicit matching meaning. Other words
// with the same root or unvowelled spelling may teach a different sense.
const verbAliases = [
  [
    "kataba",
    [
      ["كَتَبَ", "he wrote"],
      ["يَكْتُبُ", "he writes"],
      ["أَكْتُبُ", "I write"],
    ],
  ],
  [
    "labisa",
    [
      ["لَبِسَ", "he wore / put on"],
      ["يَلْبَسُ", "he wears / puts on"],
      ["يَلْبَسُ", "he wears / is putting on"],
      ["يَلْبَسُ", "he wears"],
      ["اِلْبَسْ", "put on!"],
    ],
  ],
  [
    "dhahaba",
    [
      ["ذَهَبَ", "he went"],
      ["يَذْهَبُ", "he goes"],
      ["أَذْهَبُ", "I go"],
      ["سَأَذْهَبُ", "I will go"],
    ],
  ],
  [
    "laiba",
    [
      ["لَعِبَ", "he played"],
      ["يَلْعَبُ", "he plays"],
      ["أَلْعَبُ", "I play"],
    ],
  ],
  [
    "shariba",
    [
      ["شَرِبَ", "he drank"],
      ["يَشْرَبُ", "he drinks"],
      ["أَشْرَبُ", "I drink"],
    ],
  ],
];
const verbsBySense = new Map(
  verbAliases.flatMap(([id, pairs]) =>
    pairs.map(([arabic, english]) => [
      exactSenseKey({ arabic, english }),
      verbsById.get(id),
    ]),
  ),
);
const unscoped = (entry) =>
  entry.source?.id === "personal-notes"
    ? "personal"
    : entry.source?.id === "silsilat-class-vocabulary"
      ? "course"
      : "unassigned";

function headingTitle(heading = "") {
  const parts = heading.replace(/\\\|/gu, "|").split("|").map(tidy);
  return (parts.find((part) => /[a-z]/iu.test(part)) ?? parts[0])
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/^(?:[a-z]|\d+)\.\s*/iu, "");
}

function labelLesson(book, rawNumber, kind) {
  const lesson = lessonDigits(rawNumber);
  if (!lesson || lesson > 99) return null;
  return { group: book, lesson, kind };
}

// A book and lesson must belong to one source occurrence. Mentions of a book
// in reference, exercise or supplementary headings never assign a lesson.
export function placementFromHeadings(headings) {
  const [root, child = "", ...subheadings] = headings.map(headingTitle);
  if (!root) return null;
  if (/superseded|from memory/i.test(root)) return { group: "archive" };
  if (/^master reference additions\b/i.test(child)) {
    const topic = subheadings[0]?.replace(
      /\s*\((?:add to section[^)]*|new section)\)$/iu,
      "",
    );
    return { group: "reference", topic: topic || "Master Reference additions" };
  }
  if (/^master reference\b/i.test(root)) {
    return { group: "reference", topic: child || root };
  }
  if (/^(?:book 2 workbook exercises|glue words)\b/i.test(root)) {
    return { group: "supplement", topic: root };
  }

  const book =
    /^book 1\s+[—–-]\s+(?:verified from textbook pages|early lessons & topics)$/iu.test(
      root,
    )
      ? "book1"
      : /^book 2(?:\s+\(preparatory\))?$/iu.test(root)
        ? "book2"
        : null;
  const numbered = child.match(
    /^(?:book\s*([12])\s*,?\s*)?lesson\s*([0-9٠-٩]{1,2})(?![0-9٠-٩])(?:\s*[:–—-]|$)/iu,
  );
  if (book && numbered) {
    if (numbered[1] && "book" + numbered[1] !== book)
      return numbered[1] === "1" ? { group: "archive" } : null;

    const kind = subheadings.some((item) =>
      /dialogue|reading|passage|حوار|نص\b/iu.test(item),
    )
      ? "dialogue"
      : subheadings.some((item) =>
            /grammar|^rule|\bexamples?\b|\bexercises\b|^exercise\b(?!\s+verbs)|error log|قاعدة|أمثلة/iu.test(
              item,
            ),
          )
        ? "grammar"
        : "vocabulary";
    const placement = labelLesson(book, numbered[2], kind);
    if (
      placement &&
      kind === "vocabulary" &&
      /dialogue only|vocab page not yet/iu.test(child)
    )
      return { ...placement, kind: "dialogue" };
    return placement;
  }
  if (book === "book2")
    return { group: "supplement", topic: child || "Book 2 supplements" };
  return { group: "notes", topic: child && book === "book1" ? child : root };
}

const placementKey = ({ group, lesson, kind, topic }) =>
  [group, lesson, kind, topic].join(":");

export function distinctPlacements(placements) {
  const seen = new Set();
  return placements.filter((placement) => {
    if (!placement) return false;
    const key = placementKey(placement);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function getStoredPlacements(entry) {
  const locator = entry.source?.locator ?? entry.locator ?? "";
  const explicitLesson =
    /^book\s*([12])\s*(?:[·,–—-]\s*)?lesson\s+([0-9٠-٩]{1,2})(?![0-9٠-٩])(?:\s*[·,:–—-]|$)/iu;
  const named = locator.match(explicitLesson) ??
    (entry.source?.id === "personal-notes"
      ? (entry.category ?? "").match(explicitLesson)
      : null);
  const placement = named && labelLesson("book" + named[1], named[2], "vocabulary");
  if (placement) return [placement];
  if (entry.source?.id === "class-notes-pilot") {
    const placements = [placementFromHeadings(locator.split(/\s*→\s*/u))];
    // Both lessons are named in this starter card's reviewed source locator.
    if (entry.id === "wish")
      placements.push(labelLesson("book2", "2", "vocabulary"));
    return distinctPlacements(placements);
  }
  if (
    typeof entry.source?.id === "string" &&
    entry.source.id.startsWith("notion:")
  ) {
    const paths = locator.split(/\s+[—–]\s+line\s+\d+\.\s*/iu);
    // Only complete occurrences ending in a line reference are parsed.
    const placements = [entry.category, ...paths.slice(0, -1)]
      .filter(Boolean)
      .map((path) =>
        placementFromHeadings(
          path
            .replace(/^\s*Additional retained occurrences:\s*/iu, "")
            .split(/\s+›\s+/u),
        ),
      );
    return distinctPlacements(placements);
  }
  return [{ group: unscoped(entry), topic: tidy(entry.category) }];
}

export function studyLessonLabel(group, lesson, { includeBook = false } = {}) {
  const title = lessons[group]?.[lesson];
  return (
    (includeBook ? studyGroups[group] + " · " : "") +
    "Lesson " +
    lesson +
    (title ? " · " + title : "")
  );
}

export function wordPlacementLabel(placement) {
  const group = studyGroups[placement.group];
  if (placement.lesson)
    return studyLessonLabel(placement.group, placement.lesson, {
      includeBook: true,
    });
  const topic = placement.topic;
  return topic && topic.toLowerCase() !== group.toLowerCase()
    ? group + " · " + topic
    : group;
}

export function placementMatches(
  placement,
  { group = "all", lesson = "all", material = "all", topic = "all" } = {},
) {
  return (
    (group === "all" || placement.group === group) &&
    (lesson === "all" || placement.lesson === Number(lesson)) &&
    (material === "all" || placement.kind === material) &&
    (topic === "all" || placement.topic === topic)
  );
}

export function wordStudyLabel(study, scope) {
  const placement =
    study.placements.find((item) => placementMatches(item, scope)) ??
    study.placements[0];
  return placement ? wordPlacementLabel(placement) : "";
}

export function normalizeWordType(raw = "") {
  const value = tidy(raw).toLowerCase().replace(/\.$/u, "");
  if (/^(?:noun|n(?:\.(?:m\/f|m|f|pl|sg))?|اسم)$/iu.test(value)) return "noun";
  if (/^(?:verb|v|فعل)$/iu.test(value)) return "verb";
  if (/^(?:adjective|adj|صفة)$/iu.test(value)) return "adjective";
  if (/^(?:expression|phrase|تعبير|عبارة)$/iu.test(value)) return "expression";
  if (
    [
      "pronoun",
      "demonstrative",
      "location",
      "adverb",
      "particle",
      "preposition",
    ].includes(value)
  )
    return value;
  return "";
}

export function recordedRoot(raw = "") {
  const letters = [...tidy(raw).replace(/\s+/gu, "")];
  if (letters.length < 3 || letters.length > 4) return "";
  return letters.every((letter) =>
    /^(?=\p{L}$)\p{Script=Arabic}$/u.test(letter),
  )
    ? letters.join(" ").normalize("NFC")
    : "";
}

// These vocabulary senses are attested in the class notes. The English guard
// prevents conflating homographs such as مِنْ (“from”) and مَنْ (“who”).
const prepositions = [
  ["في", /^(?:in|inside|at)\b/i],
  ["على", /^(?:on|upon|over|against)\b/i],
  ["من", /^from\b/i],
  ["إلى", /^(?:to|toward|until)\b/i],
  ["عن", /^(?:about|from|away from|on behalf of)\b/i],
  ["ب", /^(?:with|by|in|through)\b/i],
  ["ل", /^(?:for|to|belonging to)\b/i],
  ["ك", /^(?:like|as)\b/i],
];
const locationWords = [
  ["داخل", /^inside\b/i],
  ["خارج", /^outside\b/i],
  ["أمام", /^in front\b/i],
  ["خلف", /^behind\b/i],
  ["فوق", /^(?:above|on top of)\b/i],
  ["تحت", /^(?:under|below)\b/i],
  ["بين", /^between\b/i],
  ["مقابل", /^(?:opposite|facing)\b/i],
  ["مع", /^with\b/i],
  ["عند", /^(?:at|with)\b/i],
  ["لدى", /^(?:at|with)\b/i],
  ["بجانب", /^(?:beside|next to)\b/i],
  ["خلال", /^during\b/i],
  ["قبل", /^before\b/i],
  ["بعد", /^after\b/i],
];
function reviewedType({ arabic, english }) {
  const form = normalizeMarks(arabic);
  if (
    prepositions.some(
      ([word, meaning]) => form === word && meaning.test(english),
    )
  )
    return "preposition";
  if (form === "من" && /^who\b/i.test(english)) return "pronoun";
  if (
    locationWords.some(
      ([word, meaning]) => form === word && meaning.test(english),
    )
  )
    return "location";
  if (
    (form === "كل" && /^(?:each|every|all)\b/i.test(english)) ||
    (form === "بعض" && /^some\b/i.test(english)) ||
    (form === "غير" && /^(?:non-|other than|different\b)/i.test(english)) ||
    (form === "ممرضة" && /^nurse\b/i.test(english)) ||
    (/^(?:ناد|نادي)$/u.test(form) && /^club\b/i.test(english)) ||
    (form === "عضلات" && /^muscles\b/i.test(english)) ||
    (form === "رشاقة" && /^(?:fitness|agility)\b/i.test(english))
  )
    return "noun";
  if (form === "حتى" && /^(?:until|even|so that)\b/i.test(english))
    return "particle";
  if (
    (/^قريب من$/u.test(form) && /^(?:near|close)\b/i.test(english)) ||
    (/^بعيد عن$/u.test(form) && /^far\b/i.test(english))
  )
    return "expression";
  return "";
}

export function getWordStudy(entry, index) {
  const key = exactSenseKey(entry);
  const starter =
    starterById.get(entry.id) === key ? pilotMetadata[entry.id] : null;
  const verb =
    (starter && verbsByStarter.get(entry.id)) || verbsBySense.get(key);
  const match = index?.get(entry.id);
  const evidence = match?.key === key ? match : undefined;
  let savedPlacements = evidence?.placements;
  if (!savedPlacements?.length) {
    savedPlacements = getStoredPlacements(entry);
    if (starter && !savedPlacements.some(({ lesson, group }) => lesson || group === "archive")) {
      savedPlacements = getStoredPlacements({ ...entry, source: starter.source });
    }
  }
  const placements = savedPlacements.length
    ? savedPlacements
    : [{ group: unscoped(entry) }];
  const active = placements.filter(
    (placement) => placement.group !== "archive",
  );
  const type =
    (verb && "verb") ||
    reviewedType(entry) ||
    (evidence?.typeConflict
      ? "unclassified"
      : evidence?.type ||
        starter?.partOfSpeech ||
        normalizeWordType(entry.partOfSpeech) ||
        "unclassified");
  const savedRoot = recordedRoot(entry.root);
  const root =
    verb?.root ||
    (type === "preposition" || evidence?.rootConflict
      ? ""
      : evidence?.root || savedRoot);
  return {
    placements: active.length ? active : placements,
    archived: placements.length > 0 && active.length === 0,
    type,
    root,
    verbId: verb?.id,
    rootSource:
      verb && !savedRoot
        ? "Conjugation reference"
        : root && root === evidence?.root
          ? evidence.rootSource
          : "",
    rootMissing:
      type === "preposition"
        ? "Not applicable"
        : evidence?.rootConflict
          ? "Sources disagree"
          : "Not recorded",
  };
}

export function matchesWordStudy(study, { wordType = "all", ...scope } = {}) {
  if (wordType !== "all" && study.type !== wordType) return false;
  return study.placements.some((placement) =>
    placementMatches(placement, scope),
  );
}
