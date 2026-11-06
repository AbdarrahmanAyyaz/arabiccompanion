import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parseNotionVocabulary } from "../notion-vocabulary.mjs";
import { prepareImport, commitImport } from "../src/content.js";
import { defaults } from "../src/storage.js";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const directory = path.join(root, "data/private");
const [markdown, metadataText] = await Promise.all([
  readFile(path.join(directory, "notion-vocabulary-source.md"), "utf8"),
  readFile(path.join(directory, "notion-vocabulary-source.json"), "utf8"),
]);
const { payload, report } = parseNotionVocabulary(
  markdown,
  JSON.parse(metadataText),
);
const state = defaults();
const staged = prepareImport(state, payload);
if (
  !staged.summary ||
  staged.errors.length ||
  staged.summary.rejected ||
  staged.summary.conflict
)
  throw new Error(
    "Generated Notion candidates failed import validation; no snapshot was written.",
  );
const imported = { ...state, ...commitImport(state, staged) };
const repeated = prepareImport(imported, payload);
if (
  repeated.summary?.new !== 0 ||
  repeated.summary?.unchanged !== payload.entries.length ||
  repeated.errors.length
)
  throw new Error(
    "Notion snapshot failed the idempotent reimport check; no snapshot was written.",
  );
await writeFile(
  path.join(directory, "notion-vocabulary-snapshot.json"),
  JSON.stringify(payload, null, 2) + "\n",
);
console.log(
  JSON.stringify(
    {
      ...report,
      firstImport: staged.summary,
      repeatedImport: repeated.summary,
      written: "data/private/notion-vocabulary-snapshot.json",
      note: "All candidates pending; raw source remains local and was not sent to a model.",
    },
    null,
    2,
  ),
);
