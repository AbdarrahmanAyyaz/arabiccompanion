import test from "node:test";
import assert from "node:assert/strict";
import {
  getVoiceConfig,
  getVoiceStatus,
  synthesizeSpeech,
  transcribeSpeech,
  VoiceProviderError,
  VOICE_DEFAULTS,
  VOICE_LIMITS,
} from "../voice-provider.mjs";

const apiKey = "test-gemini-key-contract-checks-only";
const config = getVoiceConfig({
  VOICE_PROVIDER: "gemini",
  GEMINI_API_KEY: apiKey,
});
const reply = (body, status = 200) => ({
  ok: status < 300,
  status,
  json: async () => body,
});
const interaction = (content) => ({
  status: "completed",
  steps: [{ type: "model_output", content }],
});
function wave(silent = false) {
  const result = Buffer.alloc(48);
  result.write("RIFF", 0);
  result.writeUInt32LE(40, 4);
  result.write("WAVE", 8);
  result.write("fmt ", 12);
  result.writeUInt32LE(16, 16);
  result.writeUInt16LE(1, 20);
  result.writeUInt16LE(1, 22);
  result.writeUInt32LE(24000, 24);
  result.writeUInt32LE(48000, 28);
  result.writeUInt16LE(2, 32);
  result.writeUInt16LE(16, 34);
  result.write("data", 36);
  result.writeUInt32LE(4, 40);
  if (!silent) {
    result.writeInt16LE(500, 44);
    result.writeInt16LE(-500, 46);
  }
  return result;
}
const wav = wave();
const recording = { data: wav.toString("base64"), mimeType: "audio/wav" };
const failure = (status, pattern) => (error) =>
  error instanceof VoiceProviderError &&
  error.status === status &&
  (!pattern || pattern.test(error.message)) &&
  !error.message.includes(apiKey);

test("browser is the unconfigured default and an explicit Gemini selection never falls back", async () => {
  assert.deepEqual(getVoiceConfig({}), { provider: "browser" });
  assert.deepEqual(
    await getVoiceStatus(getVoiceConfig({ GEMINI_API_KEY: apiKey })),
    { provider: "browser", mode: "browser" },
  );
  let called = false;
  const status = await getVoiceStatus(
    getVoiceConfig({ VOICE_PROVIDER: "gemini" }),
    {
      fetchImpl: async () => {
        called = true;
      },
    },
  );
  assert.equal(status.provider, "gemini");
  assert.equal(status.mode, "unavailable");
  assert.equal(called, false);
  await assert.rejects(
    synthesizeSpeech({ provider: "browser" }, { text: "مرحبا" }),
    failure(503),
  );
  assert.throws(
    () =>
      getVoiceConfig({
        VOICE_PROVIDER: "gemini",
        GEMINI_VOICE_NAME: "voice_custom-clone",
      }),
    VoiceProviderError,
  );
});

test("voice status verifies both selected models with private header authentication and no speech generation", async () => {
  const calls = [];
  const status = await getVoiceStatus(config, {
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return reply({ name: `models/${url.split("/").at(-1)}` });
    },
  });
  assert.equal(status.mode, "live");
  assert.equal(status.voiceName, "Sulafat");
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.options.method, "GET");
    assert.equal(call.options.body, undefined);
    assert.equal(call.options.headers["x-goog-api-key"], apiKey);
    assert.equal(call.url.includes(apiKey), false);
    assert.equal(call.url.includes("?key="), false);
  }
  assert.equal(JSON.stringify(status).includes(apiKey), false);
  const denied = await getVoiceStatus(config, {
    fetchImpl: async () => reply({ error: { message: apiKey } }, 403),
  });
  assert.equal(denied.mode, "unavailable");
  assert.equal(denied.provider, "gemini");
  assert.equal(JSON.stringify(denied).includes(apiKey), false);
});

test("TTS uses the documented Interactions speech metadata and returns verified WAV bytes unchanged", async () => {
  let sent;
  const text = "أَنَا سَعِيدٌ الْيَوْمَ.";
  const result = await synthesizeSpeech(
    config,
    { text },
    {
      fetchImpl: async (url, options) => {
        sent = { url, options, body: JSON.parse(options.body) };
        return reply(
          interaction([
            {
              type: "audio",
              data: wav.toString("base64"),
              mime_type: "audio/wav",
            },
          ]),
        );
      },
    },
  );
  assert.equal(
    sent.url,
    "https://generativelanguage.googleapis.com/v1beta/interactions",
  );
  assert.equal(sent.options.headers["x-goog-api-key"], apiKey);
  assert.equal(sent.options.redirect, "error");
  assert.equal(sent.body.model, VOICE_DEFAULTS.ttsModel);
  assert.equal(sent.body.store, false);
  assert.equal(sent.body.input[0].type, "user_input");
  assert.equal(sent.body.input[0].content[0].text, text);
  assert.equal(
    sent.body.input[0].content[0].annotations[0].type,
    "speech_metadata",
  );
  assert.match(
    sent.body.input[0].content[0].annotations[0].style,
    /Standard Arabic/,
  );
  assert.deepEqual(sent.body.generation_config, {
    speech_config: [{ voice: "Sulafat" }],
  });
  assert.deepEqual(sent.body.response_format, {
    type: "audio",
    mime_type: "audio/wav",
    sample_rate: 24000,
  });
  assert.deepEqual(result.audio, wav);
  assert.equal(result.mimeType, "audio/wav");
  assert.equal(result.text, text);
  assert.deepEqual(result.audioMetadata, {
    sampleRate: 24000,
    channels: 1,
    bitsPerSample: 16,
    durationSeconds: 4 / 48000,
  });
  assert.equal(result.visemes, undefined);
  assert.equal(result.wordTimings, undefined);
  assert.equal(sent.options.body.includes(apiKey), false);
});

test("STT uses inline verbatim audio and preserves learner errors and self-corrections", async () => {
  const spoken = "أنا يذهب... لا، أنا ذهبت، آه، إلى المدرسة";
  let sent;
  const result = await transcribeSpeech(config, recording, {
    fetchImpl: async (url, options) => {
      sent = { url, body: JSON.parse(options.body) };
      return reply(interaction([{ type: "text", text: spoken }]));
    },
  });
  assert.deepEqual(result, { text: spoken });
  assert.equal(sent.url.endsWith("/interactions"), true);
  assert.equal(sent.body.model, VOICE_DEFAULTS.sttModel);
  assert.deepEqual(sent.body.input, [
    { type: "audio", data: recording.data, mime_type: "audio/wav" },
  ]);
  assert.equal(sent.body.store, false);
  assert.deepEqual(sent.body.generation_config, {
    transcription_config: { mode: { type: "verbatim" } },
  });
  assert.equal(sent.body.system_instruction, undefined);
  assert.equal(JSON.stringify(sent.body).includes("smart"), false);
  assert.equal(JSON.stringify(sent.body).includes("file_uri"), false);
});

test("common MediaRecorder formats are signature checked and MP4 maps to documented audio/m4a", async () => {
  const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
  const ogg = Buffer.from("OggSrecording-fixture");
  const mp4 = Buffer.alloc(24);
  mp4.writeUInt32BE(24, 0);
  mp4.write("ftypM4A ", 4);
  for (const [bytes, mimeType, expected] of [
    [webm, "audio/webm;codecs=opus", "audio/webm"],
    [ogg, "audio/ogg;codecs=opus", "audio/ogg"],
    [mp4, "audio/mp4;codecs=mp4a.40.2", "audio/m4a"],
  ]) {
    let sent;
    await transcribeSpeech(
      config,
      { data: bytes.toString("base64"), mimeType },
      {
        fetchImpl: async (_url, options) => {
          sent = JSON.parse(options.body);
          return reply(interaction([{ type: "text", text: "مرحبا" }]));
        },
      },
    );
    assert.equal(sent.input[0].mime_type, expected);
  }
});

test("AQ. authorization keys authenticate speech requests through the native Google header", async () => {
  const authKey = "AQ.test-authorization-key-not-a-real-credential";
  const authConfig = getVoiceConfig({
    VOICE_PROVIDER: "gemini",
    GEMINI_API_KEY: authKey,
  });
  let request;
  const result = await synthesizeSpeech(
    authConfig,
    { text: "أَهْلًا" },
    {
      fetchImpl: async (url, options) => {
        request = { url, options };
        return reply(
          interaction([
            {
              type: "audio",
              mime_type: "audio/wav",
              data: wav.toString("base64"),
            },
          ]),
        );
      },
    },
  );
  assert.equal(request.options.headers["x-goog-api-key"], authKey);
  assert.equal(request.options.headers.Authorization, undefined);
  assert.equal(request.url.includes(authKey), false);
  assert.deepEqual(result.audio, wav);
  assert.equal(result.mimeType, "audio/wav");
});

test("input limits, malformed recordings and digital PCM silence fail before paid calls", async () => {
  let calls = 0;
  const options = {
    fetchImpl: async () => {
      calls++;
      throw new Error("should not call");
    },
  };
  await assert.rejects(
    synthesizeSpeech(
      config,
      { text: "ع".repeat(VOICE_LIMITS.textChars + 1) },
      options,
    ),
    failure(413),
  );
  await assert.rejects(
    synthesizeSpeech(config, { text: "   " }, options),
    failure(400),
  );
  for (const body of [
    { ...recording, data: "data:audio/wav;base64," + recording.data },
    { ...recording, data: "not base64" },
    { ...recording, data: Buffer.from("not audio").toString("base64") },
    { ...recording, mimeType: "__proto__" },
    { ...recording, mimeType: "audio/webm" },
    {
      ...recording,
      data: Buffer.alloc(VOICE_LIMITS.audioBytes + 1).toString("base64"),
    },
  ])
    await assert.rejects(
      transcribeSpeech(config, body, options),
      (error) =>
        error instanceof VoiceProviderError &&
        [400, 413].includes(error.status),
    );
  await assert.rejects(
    transcribeSpeech(
      config,
      { data: wave(true).toString("base64"), mimeType: "audio/wav" },
      options,
    ),
    failure(422, /No speech/),
  );
  assert.equal(calls, 0);
});

test("empty or incomplete ASR never creates a sample transcript, while a spoken word meaning silence remains valid", async () => {
  for (const result of [
    interaction([]),
    interaction([{ type: "text", text: "" }]),
    interaction([{ type: "text", text: "[silence]" }]),
    { status: "failed", steps: [], error: { message: apiKey } },
  ])
    await assert.rejects(
      transcribeSpeech(config, recording, {
        fetchImpl: async () => reply(result),
      }),
      (error) =>
        error instanceof VoiceProviderError &&
        [422, 502].includes(error.status) &&
        !error.message.includes(apiKey),
    );
  assert.deepEqual(
    await transcribeSpeech(config, recording, {
      fetchImpl: async () =>
        reply(interaction([{ type: "text", text: "صمت" }])),
    }),
    { text: "صمت" },
  );
});

test("malformed or partial TTS output is rejected instead of being labeled playable audio", async () => {
  for (const content of [
    [
      {
        type: "audio",
        data: Buffer.from("not a wave").toString("base64"),
        mime_type: "audio/wav",
      },
    ],
    [{ type: "audio", data: wav.toString("base64"), mime_type: "audio/l16" }],
    [{ type: "audio", data: wav.toString("base64"), mime_type: {} }],
    [{ type: "text", text: "no audio" }],
  ])
    await assert.rejects(
      synthesizeSpeech(
        config,
        { text: "مرحبا" },
        { fetchImpl: async () => reply(interaction(content)) },
      ),
      failure(502),
    );
  await assert.rejects(
    synthesizeSpeech(
      config,
      { text: "مرحبا" },
      {
        fetchImpl: async () =>
          reply({
            ...interaction([{ type: "audio", data: wav.toString("base64") }]),
            status: "incomplete",
          }),
      },
    ),
    failure(502),
  );
});

test("provider billing, permissions and quota errors are sanitized without exposing keys", async () => {
  for (const [status, message, expected] of [
    [400, `Billing is not enabled ${apiKey}`, 503],
    [400, `API key invalid ${apiKey}`, 503],
    [403, apiKey, 503],
    [404, apiKey, 503],
    [429, apiKey, 429],
  ])
    await assert.rejects(
      synthesizeSpeech(
        config,
        { text: "مرحبا" },
        { fetchImpl: async () => reply({ error: { message } }, status) },
      ),
      failure(expected),
    );
  await assert.rejects(
    synthesizeSpeech(
      config,
      { text: "مرحبا" },
      {
        fetchImpl: async () => {
          throw new Error(apiKey);
        },
      },
    ),
    failure(503),
  );
});

test("caller cancellation and timeouts cannot return stale speech or transcripts", async () => {
  const before = new AbortController();
  before.abort();
  await assert.rejects(getVoiceStatus(config, { signal: before.signal }), {
    name: "AbortError",
  });
  await assert.rejects(
    synthesizeSpeech(config, { text: "مرحبا" }, { signal: before.signal }),
    { name: "AbortError" },
  );
  const during = new AbortController();
  const pending = transcribeSpeech(config, recording, {
    signal: during.signal,
    fetchImpl: async (_url, options) =>
      new Promise((_resolve, reject) =>
        options.signal.addEventListener(
          "abort",
          () => reject(options.signal.reason),
          { once: true },
        ),
      ),
  });
  during.abort();
  await assert.rejects(pending, { name: "AbortError" });
  await assert.rejects(
    synthesizeSpeech(
      config,
      { text: "مرحبا" },
      {
        timeoutMs: 1,
        fetchImpl: async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
          return reply(interaction([]));
        },
      },
    ),
    failure(504),
  );
});
