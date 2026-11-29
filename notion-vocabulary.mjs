import { createHash } from "node:crypto";
import {
  distinctPlacements,
  placementFromHeadings,
} from "./src/word-organization.js";

// Pure snapshot parsing: no filesystem, Notion requests, model calls, or clock.
const hash = (value) => createHash("sha256").update(value).digest("hex");
const arabic = (value) =>
  /\p{Script=Arabic}/u.test(value) && /\p{L}/u.test(value);
const english = (value) => /[A-Za-z0-9]/.test(value);
const plain = (value) =>
  value
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<\/?(?:b|strong|em|i|u|code|span)(?:\s[^>]*)?>/gi, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`/g, "")
    .replace(/\\([|*_{}\[\]`])/g, "$1")
    .trim();
const readingKey = (value) =>
  value.normalize("NFKC").replace(/[\u064B-\u0652\u0670\u0640]/g, "");
const dubiousReadings = new Set(["يخدر", "يحدر", "يخلق"]);
const templates = new Set([
  "فعل",
  "فعال",
  "مفعل",
  "فاعل",
  "مفعول",
  "مفعي",
  "أفعل",
  "فعلاء",
  "فعلان",
]);

function cells(line) {
  const values = line.trim().split(/(?<!\\)\|/);
  if (values[0] === "") values.shift();
  if (values.at(-1) === "") values.pop();
  return values.map(plain);
}
function separator(line) {
  const row = cells(line);
  return row.length > 1 && row.every((value) => /^:?-{3,}:?$/.test(value));
}
function tableLayout(headers) {
  const lower = headers.map((header) => header.toLowerCase());
  const gloss = lower.findIndex((header) =>
    /^(?:english|meaning|translation|المعنى|الترجمة|hour|#)$/.test(header),
  );
  if (gloss < 0) return null;
  // A comparative column carries a comparative gloss; never label its base
  // adjective with "bigger" merely because the adjective appears first.
  const priorities = [
    /^comparative$/,
    /^(?:arabic|العربية|العبارة|الضمير)$/,
    /^(?:word|verb(?: \(1st sg\))?|preposition|pronoun|suffix|particle|expression)$/,
    /^(?:masc\.|masculine$)/,
  ];
  let headword = -1;
  for (const pattern of priorities) {
    headword = lower.findIndex(
      (header, index) => index !== gloss && pattern.test(header),
    );
    if (headword >= 0) break;
  }
  if (headword < 0) return null;
  return {
    gloss,
    headword,
    forms: lower.flatMap((header, index) =>
      index !== headword &&
      index !== gloss &&
      /^(?:fem\.|f\. form|pl\.|plural|feminine|past$)/.test(header)
        ? [index]
        : [],
    ),
  };
}

// Notion serializes some tables and ordered lists as HTML. Convert only these
// explicit containers to the same input rows, retaining original source lines.
// This never evaluates HTML, infers a missing gloss, or reads fenced examples.
function sourceLines(markdown) {
  const source = markdown.split(/\r?\n/),
    lines = [],
    numbers = [];
  let inCode = false,
    inItem = false,
    htmlTables = 0,
    htmlListItems = 0;
  const push = (line, number) => {
    lines.push(line);
    numbers.push(number);
  };
  for (let index = 0; index < source.length; index++) {
    const raw = source[index],
      line = raw.trim();
    if (/^```|^~~~/.test(line)) {
      inCode = !inCode;
      push(raw, index + 1);
      continue;
    }
    if (inCode) {
      push(raw, index + 1);
      continue;
    }
    if (/^<table(?:\s|>)/i.test(line)) {
      let end = index;
      while (end < source.length && !/<\/table>/i.test(source[end])) end++;
      if (end < source.length) {
        const html = source.slice(index, end + 1).join("\n");
        const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(
          (match) => ({
            number:
              index + 1 + html.slice(0, match.index).split("\n").length - 1,
            cells: [
              ...match[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi),
            ].map((cell) =>
              cell[1].replace(/\r?\n/g, " ").trim().replace(/\|/g, "\\|"),
            ),
          }),
        );
        if (
          rows.length &&
          rows.every((row) => row.cells.length === rows[0].cells.length)
        ) {
          for (const [rowIndex, row] of rows.entries()) {
            push(`| ${row.cells.join(" | ")} |`, row.number);
            if (rowIndex === 0)
              push(`| ${row.cells.map(() => "---").join(" | ")} |`, row.number);
          }
          push("", end + 1);
          htmlTables++;
          index = end;
          continue;
        }
      }
    }
    const opening = line.match(/^<li\b[^>]*>([\s\S]*)$/i);
    if (opening) {
      inItem = true;
      htmlListItems++;
      const content = opening[1].replace(/<\/li>\s*$/i, "").trim();
      push(content ? `- ${content}` : "", index + 1);
      if (/<\/li>\s*$/i.test(opening[1])) inItem = false;
      continue;
    }
    if (/^<\/li>\s*$/i.test(line)) {
      inItem = false;
      push("", index + 1);
      continue;
    }
    push(
      inItem && line && !/^<\/?(?:p|div)>$/i.test(line) ? `- ${raw}` : raw,
      index + 1,
    );
  }
  return { lines, numbers, htmlTables, htmlListItems };
}

function cleanPair(rawArabic, rawEnglish) {
  let headword = plain(rawArabic).replace(/^[✅✔☑]\s*/, "");
  let gloss = plain(rawEnglish);
  const notes = [];
  // Parenthetical labels/related spellings are source notes, not automatically
  // inferred dictionary forms. The headword itself stays a literal substring.
  const annotation = headword.match(/\s+\([^()]+\)\s*$/);
  if (annotation) {
    notes.push(annotation[0].trim());
    headword = headword.slice(0, annotation.index).trim();
  }
  const lines = gloss.split("\n");
  gloss = lines.shift().trim();
  if (lines.length) notes.push(lines.join(" "));
  const firstArabic = gloss.search(/\p{Script=Arabic}/u);
  if (firstArabic >= 0) {
    const prefix = gloss.slice(0, firstArabic);
    const cuts = [
      prefix.lastIndexOf(" ("),
      prefix.lastIndexOf(" — "),
      prefix.lastIndexOf(" → "),
    ].filter((index) => index >= 0);
    if (!cuts.length) return { reason: "mixed-or-unclear-gloss" };
    const cut = Math.max(...cuts);
    notes.push(gloss.slice(cut).trim());
    gloss = gloss.slice(0, cut).trim();
  }
  if (!headword || !gloss || !arabic(headword) || !english(gloss))
    return { reason: "missing-clear-pair" };
  if (
    /\.\.{2,}|…|_{2,}|\[\s*\]|\{[^}]*\}|\?{2,}|؟{2,}/.test(
      `${headword} ${gloss}`,
    )
  )
    return { reason: "incomplete-template" };
  if (/[A-Za-z=+→⇒<>\[\]{}_:;]/.test(headword))
    return { reason: "grammar-or-mixed-headword" };
  if (
    /\(\?\)|\b(?:uncertain|unconfirmed|needs? (?:context|confirmation)|to be confirmed)\b|غير مؤك|بحاجة إلى سياق/i.test(
      `${headword} ${gloss} ${notes.join(" ")}`,
    )
  )
    return { reason: "uncertain-reading" };
  if (
    readingKey(headword)
      .split(/[^\p{L}]+/u)
      .some((token) => dubiousReadings.has(token))
  )
    return { reason: "uncertain-reading" };
  if (headword.length > 300 || gloss.length > 500)
    return { reason: "field-too-long" };
  return { arabic: headword, english: gloss, notes };
}

function boundedList(prefix, parts, max, report, counter) {
  let value = prefix,
    omitted = 0;
  for (const part of [...new Set(parts.filter(Boolean))]) {
    const next = `${value}${value ? " " : ""}${part}`;
    if (next.length <= max - 80) value = next;
    else omitted++;
  }
  if (omitted) {
    value += ` [${omitted} further source details remain in the saved Notion source.]`;
    report[counter] += omitted;
  }
  return value;
}

/** Returns {payload,report}; payload is standard prepareImport version-1 JSON.
 * Only explicit table/list pairs are captured. Grammar prose, unsupported tables,
 * templates and unconfirmed readings remain in the private source for review.
 * Literal Arabic and harakat are never stripped or inferred. Existing source
 * errors are not corrected; all output remains pending, not human verified.
 */
export function parseNotionVocabulary(
  markdown,
  metadata,
  { includeStudyEvidence = false } = {},
) {
  const pageId =
    typeof metadata?.id === "string"
      ? metadata.id.replaceAll("-", "").toLowerCase()
      : "";
  if (
    typeof markdown !== "string" ||
    !/^[a-f0-9]{32}$/.test(pageId) ||
    typeof metadata.title !== "string" ||
    !metadata.title.trim() ||
    metadata.title.length > 500 ||
    typeof metadata.url !== "string" ||
    !/^https:\/\//.test(metadata.url) ||
    metadata.url.length > 2000 ||
    ![metadata.lastEdited, metadata.capturedAt].every(
      (value) =>
        typeof value === "string" &&
        value.length <= 100 &&
        Number.isFinite(Date.parse(value)),
    )
  )
    throw new TypeError(
      "A saved Notion markdown page and valid page/source metadata are required.",
    );
  const sourceId = `notion:${pageId}`;
  const report = {
    totalLines: 0,
    pairRows: 0,
    candidateCount: 0,
    duplicateOccurrences: 0,
    tableRows: 0,
    listRows: 0,
    unsupportedTableRows: 0,
    skipped: {},
    notesDetailsOmitted: 0,
    locatorDetailsOmitted: 0,
  };
  const skip = (reason) => {
    report.skipped[reason] = (report.skipped[reason] ?? 0) + 1;
  };
  const entries = new Map(),
    headings = [];
  let table = null,
    inCode = false;
  const { lines, numbers, htmlTables, htmlListItems } = sourceLines(markdown);
  report.totalLines = markdown.split(/\r?\n/).length;
  report.htmlTables = htmlTables;
  report.htmlListItems = htmlListItems;
  function add(
    rawArabic,
    rawEnglish,
    lineNumber,
    extraNotes = [],
    copiedForms = [],
    headwordLabel = "",
  ) {
    report.pairRows++;
    const pair = cleanPair(rawArabic, rawEnglish);
    if (pair.reason) {
      skip(pair.reason);
      return;
    }
    const headingsHere = headings.filter(Boolean);
    const path = headingsHere.join(" › ") || "Page vocabulary";
    const context = `${path} ${extraNotes.join(" ")}`;
    if (
      templates.has(readingKey(pair.arabic)) &&
      /pattern|صيغة|أوزان|وزن/i.test(context)
    ) {
      skip("grammar-pattern");
      return;
    }
    if (
      /rule|القاعدة|قاعدة|pattern/i.test(path) &&
      /^(?:must|takes?|use|always|never|add|remove|replace|becomes?)\b/i.test(
        pair.english,
      )
    ) {
      skip("grammar-assertion");
      return;
    }
    const identity = JSON.stringify([pair.arabic, pair.english]);
    const existing = entries.get(identity);
    const occurrence = `${path} — line ${lineNumber}.`;
    const notes = [...pair.notes, ...extraNotes]
      .filter(Boolean)
      .map((note) => `Source note: ${note}`);
    const study = includeStudyEvidence
      ? {
          placement: placementFromHeadings(headingsHere),
          labels: extraNotes.filter((note) =>
            /^(?:root|type|pos)\s*:/iu.test(note),
          ),
          typeHint: tableWordType(headwordLabel),
        }
      : null;
    if (existing) {
      report.duplicateOccurrences++;
      existing.locations.push(occurrence);
      existing.notes.push(...notes);
      if (study) existing.study.push(study);
      for (const form of copiedForms)
        if (
          !existing.forms.some(
            (old) => old.arabic === form.arabic && old.label === form.label,
          )
        )
          existing.forms.push(form);
    } else
      entries.set(identity, {
        id: `${sourceId}:${hash(identity)}`,
        arabic: pair.arabic,
        english: pair.english,
        category:
          path.length <= 2000
            ? path
            : headings.filter(Boolean).at(-1).slice(0, 2000),
        locations: [occurrence],
        notes,
        forms: copiedForms,
        ...(study ? { study: [study] } : {}),
      });
  }
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (/^```|^~~~/.test(line)) {
      inCode = !inCode;
      table = null;
      continue;
    }
    if (inCode || !line || /^>/.test(line)) {
      if (!line) table = null;
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const depth = heading[1].length;
      headings.length = depth;
      headings[depth - 1] = plain(heading[2]);
      table = null;
      continue;
    }
    if (line.startsWith("|")) {
      if (separator(line)) continue;
      const row = cells(line);
      if (index + 1 < lines.length && separator(lines[index + 1])) {
        table = { headers: row, layout: tableLayout(row) };
        continue;
      }
      report.tableRows++;
      if (/~~|<s>|<del>/i.test(line)) {
        skip("struck-out");
        continue;
      }
      if (!table?.layout) {
        report.unsupportedTableRows++;
        continue;
      }
      if (row.length !== table.headers.length) {
        skip("malformed-table-row");
        continue;
      }
      const { headword, gloss, forms: formColumns } = table.layout;
      const formNotes = [],
        copiedForms = [];
      for (const column of formColumns) {
        const value = row[column];
        // Copy explicitly supplied forms only; do not generate a conjugation.
        if (
          value &&
          arabic(value) &&
          !/[A-Za-z=+→⇒<>\[\]{}]|\.\.{2,}|…/.test(value) &&
          !readingKey(value)
            .split(/[^\p{L}]+/u)
            .some((token) => dubiousReadings.has(token)) &&
          value.length <= 300 &&
          table.headers[column].length <= 300
        )
          copiedForms.push({ arabic: value, label: table.headers[column] });
        else if (value) formNotes.push(`${table.headers[column]}: ${value}`);
      }
      const extra = row.flatMap((value, column) =>
        column !== headword &&
        column !== gloss &&
        !formColumns.includes(column) &&
        value
          ? [`${table.headers[column]}: ${value}`]
          : [],
      );
      add(
        row[headword],
        row[gloss],
        numbers[index],
        [...extra, ...formNotes],
        copiedForms,
        table.headers[headword],
      );
      continue;
    }
    table = null;
    const list = line.match(/^(?:[-*+]\s+|\d+[.)]\s+)(.+)$/);
    const visible = plain(list ? list[1] : line);
    if (!list && !/^<(?:b|strong)>|^\*\*/i.test(line)) continue;
    if (/~~|<s>|<del>/i.test(line)) {
      skip("struck-out");
      continue;
    }
    const equals = visible.indexOf("=");
    const dashPair =
      equals < 0 ? visible.match(/^(.+?)\s+(?:—|–|-)\s+(.+)$/) : null;
    if (equals < 0 && !dashPair) continue;
    report.listRows++;
    add(
      dashPair ? dashPair[1] : visible.slice(0, equals),
      dashPair ? dashPair[2] : visible.slice(equals + 1),
      numbers[index],
    );
  }
  const records = [...entries.values()].map((entry) => ({
    id: entry.id,
    arabic: entry.arabic,
    english: entry.english,
    category: entry.category,
    ...(entry.forms.length ? { forms: entry.forms.slice(0, 30) } : {}),
    reviewStatus: "pending",
    locator: boundedList(
      "",
      entry.locations,
      2000,
      report,
      "locatorDetailsOmitted",
    ),
    usageNotes: boundedList(
      "Imported from your saved Notion notes, not independently verified. Manual snapshot; this is not ongoing Notion sync.",
      entry.notes,
      2000,
      report,
      "notesDetailsOmitted",
    ),
  }));
  if (records.length > 10000)
    throw new RangeError(
      "The parsed snapshot exceeds the current 10,000-record import batch limit.",
    );
  report.candidateCount = records.length;
  const studyEvidence = includeStudyEvidence
    ? [...entries.values()].map((entry) => {
        const active = entry.study.filter(
          ({ placement }) => placement?.group !== "archive",
        );
        return {
          id: entry.id,
          arabic: entry.arabic,
          english: entry.english,
          placements: distinctPlacements(
            entry.study.map(({ placement }) => placement),
          ),
          labels: [...new Set(active.flatMap(({ labels }) => labels))],
          typeHints: [
            ...new Set(active.map(({ typeHint }) => typeHint).filter(Boolean)),
          ],
        };
      })
    : null;
  return {
    payload: {
      version: 1,
      source: {
        id: sourceId,
        title: metadata.title,
        url: metadata.url,
        revision: metadata.lastEdited,
        acquiredAt: metadata.capturedAt,
        license:
          "Private personal class notes; underlying source rights are unverified.",
        attribution:
          "The learner’s Notion vocabulary notes. Manually captured snapshot; not an ongoing sync or independently verified dictionary.",
      },
      collection: {
        id: `${sourceId}:vocabulary`,
        title: "My Notion vocabulary",
        description:
          "Arabic words and phrases explicitly paired with meanings in your saved Notion notes · review before practice",
      },
      entries: records,
    },
    report,
    ...(studyEvidence ? { studyEvidence } : {}),
  };
}

function tableWordType(header) {
  if (/^(?:pronoun|الضمير)$/iu.test(header)) return "pronoun";
  if (/^(?:expression|العبارة)$/iu.test(header)) return "expression";
  if (/^verb(?: \(1st sg\))?$/iu.test(header)) return "verb";
  return "";
}
