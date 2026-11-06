import test from "node:test";
import assert from "node:assert/strict";
import { parseNotionVocabulary } from "../notion-vocabulary.mjs";
import { defaults } from "../src/storage.js";
import { prepareImport, commitImport } from "../src/content.js";

const metadata = Object.freeze({
  id: "11111111-2222-3333-4444-555555555555",
  title: "My Arabic class notes",
  url: "https://www.notion.so/11111111222233334444555555555555",
  lastEdited: "2026-11-03T19:00:00Z",
  capturedAt: "2026-11-03T20:00:00Z",
});
const parse = (source, meta = metadata) => parseNotionVocabulary(source, meta);

test("Notion HTML tables and list items retain original line provenance and literal readings", () => {
  const source = [
    "## Questions",
    '<table header-row="true">',
    "<tr><td>Word</td><td>Meaning</td></tr>",
    "<tr>",
    "<td>عِلْم</td><td>knowledge</td>",
    "</tr>",
    "<tr><td>عَلَم</td><td>flag</td></tr>",
    "</table>",
    "## Phrases",
    "<ol>",
    "<li>",
    "هَلْ تَفْهَمُ؟ — Do you understand?",
    "</li>",
    "<li>أَهْلًا بِكِ — Welcome to you; said to a female</li>",
    "</ol>",
    "```html",
    "<li>غَلَط — wrong</li>",
    "```",
  ].join("\n");
  const { payload, report } = parse(source);
  assert.deepEqual(
    payload.entries.map((entry) => entry.arabic),
    ["عِلْم", "عَلَم", "هَلْ تَفْهَمُ؟", "أَهْلًا بِكِ"],
  );
  assert.match(payload.entries[0].locator, /Questions — line 4/);
  assert.match(payload.entries[2].locator, /Phrases — line 12/);
  assert.match(payload.entries[3].locator, /Phrases — line 14/);
  assert.equal(report.htmlTables, 1);
  assert.equal(report.htmlListItems, 2);
  assert.equal(report.totalLines, 18);
});

test("explicit reference headers preserve given gender and past forms without inventing a gloss", () => {
  const { payload, report } = parse(
    [
      "| Masculine | Feminine | Plural | Meaning |",
      "| --- | --- | --- | --- |",
      "| مُهَنْدِس | مُهَنْدِسَة | مُهَنْدِسُونَ | engineer |",
      "",
      "| Verb (1st sg) | Past | Root | Meaning |",
      "| --- | --- | --- | --- |",
      "| أَكْتُبُ | كَتَبَ | ك ت ب | to write |",
      "",
      "| Expression | Reply | Meaning |",
      "| --- | --- | --- |",
      "| شُكْرًا | عَفْوًا | thank you |",
      "",
      "| Suffix | Meaning | Example |",
      "| --- | --- | --- |",
      "| ـكَ | your (m) | اِسْمُكَ |",
      "",
      "| Particle | Used With | Meaning |",
      "| --- | --- | --- |",
      "| لَنْ | subjunctive | will not |",
      "",
      "| Pronoun | Meaning | Category |",
      "| --- | --- | --- |",
      "| أَنَا | I | 1st person |",
      "",
      "| Expression | When used |",
      "| --- | --- |",
      "| مُبَارَك | at a celebration |",
    ].join("\n"),
  );
  assert.equal(payload.entries.length, 6);
  assert.deepEqual(payload.entries[0].forms, [
    { arabic: "مُهَنْدِسَة", label: "Feminine" },
    { arabic: "مُهَنْدِسُونَ", label: "Plural" },
  ]);
  assert.deepEqual(payload.entries[1].forms, [
    { arabic: "كَتَبَ", label: "Past" },
  ]);
  assert.equal(payload.entries[2].forms, undefined);
  assert.match(payload.entries[2].usageNotes, /Reply: عَفْوًا/);
  assert.equal(report.unsupportedTableRows, 1);
});

test("explicit table and list pairs preserve Arabic, harakat, complete phrases and source notes", () => {
  const source = [
    "## Classroom",
    "| العربية | English | ملاحظة / Related |",
    "| --- | --- | --- |",
    "| عِلْم | knowledge | Ask about this in class. |",
    "| عَلَم | flag | Different reading. |",
    "",
    "### Phrases",
    "- هَلْ تَدْرُسُ؟ = Do you study?",
    "- مَاء — water",
    "- خُبْز - bread",
    "- **فَكَّرَ** (Form II) = he thought about (everyday)",
    "- أَرْكَبُ (رَكِبَ) = I ride",
  ].join("\n");
  const { payload, report } = parse(source);
  assert.equal(payload.entries.length, 7);
  assert.deepEqual(
    payload.entries.slice(0, 2).map((entry) => entry.arabic),
    ["عِلْم", "عَلَم"],
  );
  assert.notEqual(payload.entries[0].id, payload.entries[1].id);
  assert.ok(payload.entries.every((entry) => entry.reviewStatus === "pending"));
  assert.match(payload.entries[0].locator, /Classroom — line 4/);
  assert.match(payload.entries[0].usageNotes, /Ask about this in class/);
  assert.equal(
    payload.entries.find((entry) => entry.arabic === "هَلْ تَدْرُسُ؟").english,
    "Do you study?",
  );
  const verb = payload.entries.find((entry) => entry.arabic === "فَكَّرَ");
  assert.match(verb.usageNotes, /Form II/);
  assert.equal(verb.lemma, undefined);
  assert.equal(verb.forms, undefined);
  assert.match(
    payload.entries.find((entry) => entry.arabic === "أَرْكَبُ").usageNotes,
    /رَكِبَ/,
  );
  assert.equal(report.candidateCount, 7);
});

test("comparative tables use the comparative column and preserve only explicit related forms", () => {
  const source = [
    "## Comparisons",
    "| Adjective | Comparative | Meaning |",
    "| --- | --- | --- |",
    "| كَبِير | أَكْبَر | bigger |",
    "",
    "## Colors",
    "| Meaning | Masc. (أَفْعَل) | Fem. (فَعْلَاء) | Pl. (فُعْل) |",
    "| --- | --- | --- | --- |",
    "| red | أَحْمَر | حَمْرَاء | حُمْر |",
  ].join("\n");
  const { payload } = parse(source);
  assert.equal(payload.entries[0].arabic, "أَكْبَر");
  assert.equal(payload.entries[0].english, "bigger");
  assert.match(payload.entries[0].usageNotes, /Adjective: كَبِير/);
  assert.deepEqual(
    payload.entries[1].forms.map((form) => form.arabic),
    ["حَمْرَاء", "حُمْر"],
  );
  assert.equal(payload.entries[1].english, "red");
});

test("identical pairs across headings combine provenance without merging homographs or meanings", () => {
  const source = [
    "## First",
    "- عِلْم = knowledge",
    "- عَلَم = flag",
    "- عَيْن = eye",
    "- عَيْن = spring",
    "## Second",
    "| Arabic | Meaning |",
    "| --- | --- |",
    "| عِلْم | knowledge |",
  ].join("\n");
  const { payload, report } = parse(source);
  assert.equal(payload.entries.length, 4);
  assert.equal(report.duplicateOccurrences, 1);
  const knowledge = payload.entries.find(
    (entry) => entry.english === "knowledge",
  );
  assert.match(knowledge.locator, /First — line 2/);
  assert.match(knowledge.locator, /Second — line 9/);
  assert.notEqual(
    payload.entries.find((entry) => entry.english === "eye").id,
    payload.entries.find((entry) => entry.english === "spring").id,
  );
});

test("source/page identity and literal-pair IDs remain stable across revisions and moved headings", () => {
  const a = parse("## Old position\n- أَمَل = hope");
  const b = parse("\n## New position\n- أَمَل = hope", {
    ...metadata,
    id: metadata.id.replaceAll("-", ""),
    lastEdited: "2026-11-04T19:00:00Z",
    capturedAt: "2026-11-04T20:00:00Z",
  });
  assert.equal(a.payload.source.id, b.payload.source.id);
  assert.equal(a.payload.entries[0].id, b.payload.entries[0].id);
  assert.notEqual(a.payload.entries[0].locator, b.payload.entries[0].locator);
  assert.notEqual(a.payload.source.revision, b.payload.source.revision);
  assert.equal(a.payload.source.title, metadata.title);
  assert.equal(a.payload.source.url, metadata.url);
  assert.equal(a.payload.source.acquiredAt, metadata.capturedAt);
  assert.equal(a.payload.collection.title, "My Notion vocabulary");
});

test("literal decomposed Arabic spelling is retained instead of normalizing away source evidence", () => {
  const written = "ا\u0654َمَلٌ";
  const { payload } = parse(`- ${written} = hope`);
  assert.equal(payload.entries[0].arabic, written);
  assert.notEqual(payload.entries[0].arabic, written.normalize("NFC"));
});

test("templates, uncertain readings, rule assertions and blank entries never become vocabulary", () => {
  const source = [
    "## Important Patterns",
    "- أُرِيدُ ... = I want ...",
    "- أَيْنَ ___؟ = Where is ___?",
    "- هَلْ [شيء]؟ = Do you have [something]?",
    "- ؟ = ?",
    "- يَخْدَر = uncertain",
    "- يَحْدَر = an unconfirmed reading",
    "- يَخْلُق = creates",
    "- نَصّ = needs confirmation",
    "## Rule: Profession Patterns",
    "- مُفَعِّل = Form II doer",
    "- كُلُّ اسْم = must take this case",
    "- مَا + verb = NEGATION",
    "- Root ف ض ل: فَضْل = favor",
    "- حَذْف =",
    "- ~~غَلَط = wrong~~",
    "## Phrases",
    "- مَا اسْمُكَ؟ = What is your name?",
  ].join("\n");
  const { payload, report } = parse(source);
  assert.deepEqual(
    payload.entries.map((entry) => entry.arabic),
    ["مَا اسْمُكَ؟"],
  );
  assert.ok(report.skipped["uncertain-reading"] >= 3);
  assert.equal(report.skipped["grammar-pattern"], 1);
  assert.equal(report.skipped["grammar-assertion"], 1);
});

test("unsupported conjugation tables and fenced instructions are skipped without inferred meanings", () => {
  const source = [
    "| Pronoun | Present | Future |",
    "| --- | --- | --- |",
    "| أنا | أَكْتُبُ | سَأَكْتُبُ |",
    "",
    "```",
    "- مَكْتَب = desk",
    "```",
    "> يخدر = unclear",
    "- كِتَاب = book",
  ].join("\n");
  const { payload, report } = parse(source);
  assert.equal(report.unsupportedTableRows, 1);
  assert.deepEqual(
    payload.entries.map((entry) => entry.arabic),
    ["كِتَاب"],
  );
});

test("inline annotations stay source notes and HTML markup does not alter Arabic spellings", () => {
  const source =
    "### Verbs\n- <b>يَسْبَحُ</b> = he swims (سَبَحَ = he swam)\n- __مَطَر__ = rain<br />(See weather notes)\n";
  const { payload } = parse(source);
  assert.equal(payload.entries[0].arabic, "يَسْبَحُ");
  assert.equal(payload.entries[0].english, "he swims");
  assert.match(payload.entries[0].usageNotes, /سَبَحَ/);
  assert.equal(payload.entries[1].arabic, "مَطَر");
  assert.equal(payload.entries[1].english, "rain");
  assert.match(payload.entries[1].usageNotes, /See weather notes/);
});

test("overlong headwords/glosses are skipped and repeated provenance remains bounded with a visible omission note", () => {
  const source = [
    "- " + "ع".repeat(301) + " = word",
    "- كَلِمَة = " + "x".repeat(501),
    ...Array.from(
      { length: 80 },
      (_, index) => `## Heading ${index} ${"h".repeat(90)}\n- كِتَاب = book`,
    ),
  ].join("\n");
  const { payload, report } = parse(source);
  assert.equal(payload.entries.length, 1);
  assert.equal(report.skipped["field-too-long"], 2);
  assert.ok(payload.entries[0].locator.length <= 2000);
  assert.match(payload.entries[0].locator, /further source details/);
  assert.ok(report.locatorDetailsOmitted > 0);
});

test("standard import validates every candidate and identical reimport adds no duplicates or progress loss", () => {
  const { payload } = parse("## Words\n- سَعِيد = happy\n- قَلِق = worried");
  const state = defaults(),
    staged = prepareImport(state, payload);
  assert.deepEqual(staged.errors, []);
  assert.equal(staged.summary.pending, 2);
  const next = { ...state, ...commitImport(state, staged) };
  next.progress[payload.entries[0].id] = {
    status: "Review",
    reviewCount: 2,
    lastReviewedAt: 1000,
  };
  const repeated = prepareImport(next, payload);
  assert.equal(repeated.summary.new, 0);
  assert.equal(repeated.summary.unchanged, 2);
  assert.equal(repeated.summary.conflict, 0);
  assert.deepEqual(next.progress[payload.entries[0].id], {
    status: "Review",
    reviewCount: 2,
    lastReviewedAt: 1000,
  });
});

test("parser is deterministic and requires complete source metadata rather than inventing provenance", () => {
  const source = "- قَلَم = pen";
  assert.deepEqual(parse(source), parse(source));
  assert.throws(() => parse(source, { ...metadata, id: "unknown" }), TypeError);
  assert.throws(() => parse(source, { ...metadata, url: "" }), TypeError);
  assert.throws(
    () => parse(source, { ...metadata, capturedAt: "unknown" }),
    TypeError,
  );
});
