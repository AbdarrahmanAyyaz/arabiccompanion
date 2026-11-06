import test from "node:test";
import assert from "node:assert/strict";
import { buildChatPayload } from "../src/chat.js";

test("large Arabic chat requests fit the byte budget without losing the latest turn or modifying saved context", () => {
  const latest = { role: "user", content: "ما معنى هذه الكلمة؟" };
  const input = {
    messages: [
      ...Array.from({ length: 15 }, (_, i) => ({
        role: i % 2 ? "assistant" : "user",
        content: "س".repeat(4000),
      })),
      latest,
    ],
    notes: "ن".repeat(9000),
    words: Array.from({ length: 24 }, (_, i) => ({
      id: String(i),
      arabic: "ع".repeat(300),
      english: "word",
      example: "س".repeat(1000),
    })),
    collection: { id: "test", title: "Test" },
    level: "A1",
  };
  const output = buildChatPayload(input);
  assert.ok(new TextEncoder().encode(JSON.stringify(output)).length <= 45000);
  assert.deepEqual(output.messages.at(-1), latest);
  assert.equal(input.messages.length, 16);
  assert.equal(input.notes.length, 9000);
  assert.equal(input.words.length, 24);
  assert.equal(output.contextLimited, true);
});
test("small chat requests preserve their history and selected context", () => {
  const input = {
    messages: [{ role: "user", content: "أهلًا" }],
    notes: "Class notes",
    words: [],
    collection: { id: "test", title: "Test" },
    level: "A1",
  };
  const output = buildChatPayload(input);
  assert.deepEqual(output.messages, input.messages);
  assert.equal(output.notes, input.notes);
  assert.equal(output.contextLimited, false);
});
test("oversized current turns are rejected rather than silently changed", () => {
  assert.throws(
    () =>
      buildChatPayload({
        messages: [{ role: "user", content: "ع".repeat(30000) }],
        notes: "",
        words: [],
        collection: { id: "x", title: "x" },
        level: "A1",
      }),
    /too large/,
  );
});
