import test from "node:test";
import assert from "node:assert/strict";
import {
  prepareTutorRequest,
  validateChat,
  MAX_TUTOR_INPUT_BYTES,
  TutorInputError,
} from "../tutor.mjs";
import { defaults } from "../src/storage.js";
import { selectTutorWords, getLearningEvidence } from "../src/content.js";

const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
function fixture(messages, extras = {}) {
  const state = defaults();
  return validateChat({
    messages,
    notes: state.notes,
    words: selectTutorWords(state, messages.at(-1).content),
    learningEvidence: getLearningEvidence(state),
    collection: { id: "feelings", title: "Feelings & expressions" },
    level: "A1",
    ...extras,
  });
}

test("full tutor input bounds long Arabic history while preserving the latest turn and source policy", () => {
  const latest = { role: "user", content: "ما معنى كلمة سعيد في درسنا؟" };
  const history = Array.from({ length: 18 }, (_, index) => ({
    role: index % 2 ? "assistant" : "user",
    content: `رسالة ${index}: ${"نَتَدَرَّبُ عَلَى الْعَرَبِيَّةِ. ".repeat(100)}`,
  }));
  const input = fixture([...history, latest], {
    notes: "ملاحظات عن مشاعر اليوم. ".repeat(300),
  });
  const original = JSON.stringify(input);
  const packed = prepareTutorRequest(input);
  assert.ok(
    bytes({ instructions: packed.instructions, messages: packed.messages }) <=
      MAX_TUTOR_INPUT_BYTES,
  );
  assert.deepEqual(packed.messages.at(-1), latest);
  assert.equal(packed.messages[0].role, "user");
  assert.ok(packed.messages.length < input.messages.length);
  assert.equal(packed.contextLimited, true);
  assert.doesNotMatch(packed.instructions, /Al-Bustān/);
  assert.match(
    packed.instructions,
    /never invent a lookup, quotation or page number/i,
  );
  assert.equal(JSON.stringify(input), original);
});

test("short conversations retain their complete turn history", () => {
  const input = fixture([
    { role: "user", content: "مرحبا" },
    { role: "assistant", content: "أهلا بك" },
    { role: "user", content: "ما معنى فرح؟" },
  ]);
  assert.deepEqual(prepareTutorRequest(input).messages, input.messages);
});

test("cloud-sized context retains a longer conversation without inheriting the local-model window", () => {
  const history = Array.from({ length: 9 }, (_, index) => ({
    role: index % 2 ? "assistant" : "user",
    content: `Turn ${index} ${"ن".repeat(1800)}`,
  }));
  const input = fixture(history, { notes: "Class notes: " + "م".repeat(2000) });
  const local = prepareTutorRequest(input);
  const cloud = prepareTutorRequest(input, {
    byteLimit: 64000,
    contextByteLimit: 12000,
  });
  assert.ok(local.messages.length < history.length);
  assert.deepEqual(cloud.messages, history);
  assert.ok(
    bytes({ instructions: cloud.instructions, messages: cloud.messages }) <=
      64000,
  );
});

test("a large current Arabic turn is preserved while optional notes shrink", () => {
  const latest = { role: "user", content: "أ".repeat(3900) };
  const input = fixture([latest], {
    notes: "هذه ملاحظات طويلة عن الدرس. ".repeat(300),
  });
  const packed = prepareTutorRequest(input);
  assert.deepEqual(packed.messages, [latest]);
  assert.ok(
    bytes({ instructions: packed.instructions, messages: packed.messages }) <=
      MAX_TUTOR_INPUT_BYTES,
  );
  assert.equal(packed.contextLimited, true);
});

test("an impossible full-input budget returns a useful error without editing the latest turn", () => {
  const input = fixture([{ role: "user", content: "ما معنى الكلمة؟" }]);
  const before = JSON.stringify(input);
  assert.throws(
    () => prepareTutorRequest(input, { byteLimit: 512 }),
    (error) =>
      error instanceof TutorInputError &&
      error.status === 413 &&
      /shorten|fewer/.test(error.message),
  );
  assert.equal(JSON.stringify(input), before);
});

test("focused grammar keeps the requested feminine form in the model's actual instructions", () => {
  const input = fixture([
    { role: "user", content: "ما فعل الأمر من تمنى للمخاطبة المفردة؟" },
  ]);
  const packed = prepareTutorRequest(input);
  assert.match(packed.instructions, /أَنْتِ = تَمَنَّيْ/);
  assert.doesNotMatch(packed.instructions, /أَنْتَ = تَمَنَّ/);
});
