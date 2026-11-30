import { readFile } from "node:fs/promises";
import path from "node:path";
import { readLocalWordStudy } from "../local-word-study.mjs";
import { createCatalog, prepareImport } from "../src/content.js";
import { getWordStudy } from "../src/word-organization.js";

async function readJson(file) {
  return JSON.parse(await readFile(file, "utf8"));
}

function captureDate(value) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp)
    ? new Date(timestamp).toISOString().slice(0, 10)
    : "unknown";
}

async function reportNotion(root) {
  const directory = path.join(root, "data/private");
  try {
    const { snapshot, index } = await readLocalWordStudy(directory);
    const payload =
      snapshot ??
      (await readJson(path.join(directory, "notion-vocabulary-snapshot.json")));
    const catalog = createCatalog();
    const preview = prepareImport(catalog, payload);
    const { summary } = preview;
    if (!summary) {
      console.warn(
        "The saved Notion snapshot failed import validation. Regenerate it from the Notion capture and check the preview in Words.",
      );
      return;
    }

    const entries = new Map(
      [...catalog.entries, ...preview.updates, ...preview.entries].map(
        (entry) => [entry.id, entry],
      ),
    );
    const studyIndex = new Map(index.map((study) => [study.id, study]));
    const collection = preview.collections.find(
      ({ id }) => id === summary.collectionId,
    );
    const words = collection.entryIds
      .map((id) => getWordStudy(entries.get(id), studyIndex))
      .filter((word) => !word.archived);
    const book1 = words.filter((word) =>
      word.placements.some(({ group }) => group === "book1"),
    ).length;
    const book2 = words.filter((word) =>
      word.placements.some(({ group }) => group === "book2"),
    ).length;
    const unclassified = words.filter(
      ({ type }) => type === "unclassified",
    ).length;
    const missingRoots = words.filter(
      ({ root, rootMissing }) => !root && rootMissing === "Not recorded",
    ).length;
    const conflictingRoots = words.filter(
      ({ root, rootMissing }) => !root && rootMissing === "Sources disagree",
    ).length;
    const format = (count) => count.toLocaleString("en-US");
    console.log(
      `Saved Notion capture from ${captureDate(payload.source.acquiredAt)} (page revision ${captureDate(payload.source.revision)}).`,
    );
    console.log(
      `Notion import preview found ${format(summary.total)} candidates, ${format(summary.rejected)} rejections and ${format(summary.conflict)} ID conflicts against the starter library. Book 1 includes ${format(book1)} candidates and Book 2 includes ${format(book2)}.`,
    );
    console.log(
      `Word details need review for ${format(unclassified)} unclassified entries, ${format(missingRoots)} without a recorded root and ${format(conflictingRoots)} with conflicting roots.`,
    );
    if (summary.rejected || summary.conflict || !summary.total) {
      console.warn(
        "Review the input and any rejected rows in the Words import preview before approving additions.",
      );
    } else if (unclassified || missingRoots || conflictingRoots) {
      console.log(
        "Review the word type and root against the Book 1 and Book 2 lesson context before filling gaps.",
      );
    }
  } catch (error) {
    console.warn(
      error.code === "ENOENT"
        ? "No saved Notion capture is available here. Refresh the private Notion snapshot to run the vocabulary audit."
        : "The saved Notion capture could not be audited. Check the local capture files and regenerate the snapshot if needed.",
    );
  }
}

async function reportBacklog(root, changedPaths, changeScope) {
  const file = "docs/feature-backlog.json";
  try {
    const items = await readJson(path.join(root, file));
    const hasText = (value) =>
      typeof value === "string" && Boolean(value.trim());
    if (
      !Array.isArray(items) ||
      items.some(
        (item) =>
          !item ||
          !hasText(item.title) ||
          !["open", "in progress", "done"].includes(item.status) ||
          !Array.isArray(item.paths) ||
          !item.paths.every(hasText) ||
          !hasText(item.next),
      )
    ) {
      throw new Error("Invalid backlog");
    }
    const active = items.filter(({ status }) => status !== "done");
    console.log(
      `Feature backlog has ${active.length} active ${active.length === 1 ? "item" : "items"}.`,
    );
    for (const { title, status, paths, next } of active) {
      const touched = paths.some((file) => changedPaths.has(file));
      const scope = touched ? `, files changed ${changeScope}` : "";
      console.log(`- ${title} (${status}${scope}). ${next}`);
    }
  } catch {
    console.warn(
      `The feature backlog could not be read. Check that ${file} contains valid JSON items with title, status, paths and next fields.`,
    );
  }
}

export async function reportPushProject(root, changedPaths, changeScope) {
  await reportNotion(root);
  await reportBacklog(root, changedPaths, changeScope);
}
