import { readFile } from "node:fs/promises";
import path from "node:path";
import { validBook3Dialogues } from "./src/book3-dialogues.js";
import { validClassVocabularyUpdate } from "./src/class-vocabulary-update.js";

function parseSource(raw, validate) {
  try {
    const value = JSON.parse(raw);
    return validate(value) ? value : null;
  } catch {
    return null;
  }
}

export function parseClassVocabularyUpdate(raw) {
  return parseSource(raw, validClassVocabularyUpdate);
}

const readOptionalFile = (directory, filename) =>
  readFile(path.join(directory, filename), "utf8").catch(() => null);

export async function readClassVocabularyUpdate(directory) {
  return parseClassVocabularyUpdate(
    await readOptionalFile(directory, "silsilat-vocabulary-update.json"),
  );
}

export async function readLocalClassUpdate(directory) {
  const [vocabulary, book3Raw] = await Promise.all([
    readClassVocabularyUpdate(directory),
    readOptionalFile(directory, "book3-dialogues.json"),
  ]);
  return {
    version: 1,
    vocabulary,
    book3: parseSource(book3Raw, validBook3Dialogues),
  };
}
