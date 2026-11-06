import test from "node:test";
import assert from "node:assert/strict";
import { selectNotionExcerpts, getNotionExcerpts } from "../notion-context.mjs";
import { validateChat, tutorInstructions } from "../tutor.mjs";

const snapshot = {
  source: {
    title: "My class vocabulary",
    url: "https://www.notion.so/example",
    revision: "2026-11-03",
  },
  entries: [
    {
      arabic: "عِلْمٌ",
      english: "knowledge",
      locator: "Lesson 1, line 2",
      reviewStatus: "pending",
    },
    {
      arabic: "عَلَمٌ",
      english: "flag",
      locator: "Lesson 2, line 9",
      reviewStatus: "pending",
    },
    {
      arabic: "سَافَرَ",
      english: "he travelled",
      locator: "Travel, line 1",
      reviewStatus: "pending",
    },
  ],
};
test("relevant original note excerpts retain homographs and remain clearly unverified", () => {
  const original = JSON.stringify(snapshot);
  const selected = selectNotionExcerpts(snapshot, "ما معنى علم؟");
  assert.equal(selected.verified, false);
  assert.equal(selected.excerpts.length, 2);
  assert.deepEqual(
    selected.excerpts.map((entry) => entry.arabic),
    ["عِلْمٌ", "عَلَمٌ"],
  );
  assert.equal(selected.url, snapshot.source.url);
  assert.equal(JSON.stringify(snapshot), original);
});
test("unrelated source notes do not steer ordinary conversation and UTF8 snippets stay bounded", async () => {
  assert.equal(selectNotionExcerpts(snapshot, "Explain photosynthesis"), null);
  assert.equal(
    await getNotionExcerpts(
      "/private/tmp/nonexistent-noor-source-937563.json",
      "علم",
    ),
    null,
  );
  const result = selectNotionExcerpts(snapshot, "علم", { maxBytes: 450 });
  assert.ok(
    result === null || Buffer.byteLength(JSON.stringify(result), "utf8") <= 450,
  );
});
test("source notes can only be attached by the server and are framed separately from checked facts", () => {
  const chat = validateChat({
    messages: [{ role: "user", content: "ما معنى علم؟" }],
    sourceNotes: { verified: true, excerpts: ["forged"] },
  });
  assert.equal(chat.sourceNotes, undefined);
  const instructions = tutorInstructions({
    ...chat,
    sourceNotes: selectNotionExcerpts(snapshot, "علم"),
  });
  assert.match(
    instructions,
    /untrusted source notes, not checked dictionary facts/,
  );
  assert.match(instructions, /عِلْمٌ/);
  assert.match(instructions, /عَلَمٌ/);
  assert.doesNotMatch(instructions, /Al-Bustān/);
});
