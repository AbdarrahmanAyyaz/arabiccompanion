import { readFile, stat } from "node:fs/promises";
import { normalizeArabic } from "./src/arabic.js";

const cache = new Map();
const stop = new Set([
  "the",
  "a",
  "an",
  "to",
  "i",
  "you",
  "he",
  "she",
  "it",
  "we",
  "they",
  "of",
  "in",
  "is",
  "what",
  "my",
  "words",
  "practice",
  "class",
  "mean",
  "meaning",
  "ما",
  "من",
  "في",
  "هذا",
  "هذه",
  "عن",
  "معنى",
  "كيف",
  "هل",
  "على",
  "إلى",
]);
const tokens = (value) =>
  normalizeArabic(value)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((part) => part.length > 1 && !stop.has(part));

export function selectNotionExcerpts(
  snapshot,
  query,
  { maxBytes = 2400, limit = 6 } = {},
) {
  if (!Array.isArray(snapshot?.entries)) return null;
  const wanted = new Set(tokens(query));
  if (!wanted.size) return null;
  const candidates = snapshot.entries
    .map((entry, index) => {
      const score = [
        ...new Set(tokens(`${entry.arabic} ${entry.english}`)),
      ].filter((part) => wanted.has(part)).length;
      return { entry, index, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const result = {
    kind: "personal-class-notes",
    verified: false,
    title: String(snapshot.source?.title ?? "Personal Notion notes").slice(
      0,
      500,
    ),
    url: String(snapshot.source?.url ?? "").slice(0, 1000),
    revision: String(snapshot.source?.revision ?? "").slice(0, 100),
    excerpts: [],
  };
  for (const { entry } of candidates) {
    const excerpt = {
      arabic: entry.arabic,
      meaningInNotes: entry.english,
      location: String(entry.locator ?? "").slice(0, 300),
    };
    const next = { ...result, excerpts: [...result.excerpts, excerpt] };
    if (Buffer.byteLength(JSON.stringify(next), "utf8") > maxBytes) continue;
    result.excerpts.push(excerpt);
    if (result.excerpts.length >= limit) break;
  }
  return result.excerpts.length ? result : null;
}

export async function getNotionExcerpts(filename, query) {
  try {
    const info = await stat(filename);
    let saved = cache.get(filename);
    if (!saved || saved.modified !== info.mtimeMs) {
      saved = {
        modified: info.mtimeMs,
        snapshot: JSON.parse(await readFile(filename, "utf8")),
      };
      cache.set(filename, saved);
    }
    return selectNotionExcerpts(saved.snapshot, query);
  } catch {
    // An optional personal source never blocks an ordinary tutor conversation.
    return null;
  }
}
