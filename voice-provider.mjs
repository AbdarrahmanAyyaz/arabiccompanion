// Server-only. Primary Google references checked 2026-11-03:
// https://ai.google.dev/gemini-api/docs/speech-generation
// https://ai.google.dev/gemini-api/docs/transcribe
// https://ai.google.dev/api/interactions
// https://ai.google.dev/api/models
import { SLOW_SPEECH_STYLE } from "./tutor-support.mjs";

export const VOICE_DEFAULTS = Object.freeze({
  ttsModel: "gemini-3.8-flash-tts",
  sttModel: "gemini-3.5-transcribe",
  voiceName: "Sulafat",
});
export const VOICE_LIMITS = Object.freeze({
  textChars: 3000,
  audioBytes: 5 * 1024 * 1024,
  outputAudioBytes: 20 * 1024 * 1024,
});
const base = "https://generativelanguage.googleapis.com/v1beta";
const prebuiltVoices = new Set([
  "Zephyr",
  "Puck",
  "Charon",
  "Kore",
  "Fenrir",
  "Leda",
  "Orus",
  "Aoede",
  "Callirrhoe",
  "Autonoe",
  "Enceladus",
  "Iapetus",
  "Umbriel",
  "Algieba",
  "Despina",
  "Erinome",
  "Algenib",
  "Rasalgethi",
  "Laomedeia",
  "Achernar",
  "Alnilam",
  "Schedar",
  "Gacrux",
  "Pulcherrima",
  "Achird",
  "Zubenelgenubi",
  "Vindemiatrix",
  "Sadachbia",
  "Sadaltager",
  "Sulafat",
]);
const record = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const modelId = (value) =>
  typeof value === "string" && /^[A-Za-z0-9._-]{1,120}$/.test(value);
// Check only what is safe to put in a header and dotenv value. Google verifies
// the credential itself; newer authorization keys include a period (AQ.…).
// https://aistudio.google.com/docs/api-key
export const isGeminiApiKey = (value) =>
  typeof value === "string" && /^[A-Za-z0-9._-]{20,1024}$/.test(value);

export class VoiceProviderError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = "VoiceProviderError";
    this.status = status;
  }
}

export function getVoiceConfig(env = process.env) {
  const provider = env.VOICE_PROVIDER || "browser";
  if (provider === "browser") return { provider };
  if (provider !== "gemini")
    throw new VoiceProviderError("Choose browser or Gemini for voice.", 503);
  const config = {
    provider,
    apiKey:
      typeof env.GEMINI_API_KEY === "string" ? env.GEMINI_API_KEY.trim() : "",
    ttsModel: env.GEMINI_TTS_MODEL || VOICE_DEFAULTS.ttsModel,
    sttModel: env.GEMINI_STT_MODEL || VOICE_DEFAULTS.sttModel,
    voiceName: env.GEMINI_VOICE_NAME || VOICE_DEFAULTS.voiceName,
  };
  if (
    !modelId(config.ttsModel) ||
    !modelId(config.sttModel) ||
    !prebuiltVoices.has(config.voiceName)
  )
    throw new VoiceProviderError(
      "Check the Gemini speech models and choose a supported prebuilt voice.",
      503,
    );
  return config;
}

function requireGemini(config) {
  if (config?.provider !== "gemini")
    throw new VoiceProviderError(
      "Gemini voice is not selected. Connect it in Settings to use this voice service.",
      503,
    );
  if (!isGeminiApiKey(config.apiKey))
    throw new VoiceProviderError(
      "Add a valid Gemini API key in Settings to connect voice.",
      503,
    );
  if (
    !modelId(config.ttsModel) ||
    !modelId(config.sttModel) ||
    !prebuiltVoices.has(config.voiceName)
  )
    throw new VoiceProviderError(
      "Check the Gemini speech model and prebuilt voice settings.",
      503,
    );
}

async function googleFailure(response) {
  let detail;
  try {
    detail = await response.json();
  } catch {
    /* Never return provider body text. */
  }
  const message =
    typeof detail?.error?.message === "string" ? detail.error.message : "";
  if (
    [400, 402, 403].includes(response.status) &&
    /billing|payment|insufficient (?:credits|funds)|credit balance/i.test(
      message,
    )
  )
    return new VoiceProviderError(
      "Gemini API billing or credits need attention. Check the Google AI Studio project before retrying.",
      503,
    );
  if (
    response.status === 401 ||
    (response.status === 400 &&
      /api.?key.*(?:invalid|expired)|(?:invalid|expired).*api.?key/i.test(
        message,
      ))
  )
    return new VoiceProviderError(
      "Google rejected the Gemini API key. Update it in Settings and check the key’s API restrictions.",
      503,
    );
  const errors = {
    400: [
      "Gemini could not accept the voice request. Check the speech model settings or try recording again.",
      502,
    ],
    402: [
      "Gemini API billing or credits need attention before voice can be used.",
      503,
    ],
    403: [
      "This Gemini key or project cannot access the speech models. Check API permissions, project access and billing.",
      503,
    ],
    404: [
      "A selected Gemini speech model is unavailable for this project. Check the voice connection settings.",
      503,
    ],
    413: [
      "The recording is too large. Record a shorter turn and try again.",
      413,
    ],
    429: [
      "Gemini’s rate or usage limit was reached. Wait before retrying and check project quotas or billing.",
      429,
    ],
    500: [
      "Gemini voice encountered a temporary problem. Please try again.",
      503,
    ],
    503: [
      "Gemini voice is temporarily unavailable. Please try again shortly.",
      503,
    ],
  };
  return new VoiceProviderError(
    ...(errors[response.status] || [
      "Gemini voice could not complete this request. Please retry.",
      502,
    ]),
  );
}

async function request(
  config,
  url,
  payload,
  { fetchImpl = fetch, signal, timeoutMs = 60000 } = {},
) {
  signal?.throwIfAborted();
  const deadline = AbortSignal.timeout(timeoutMs);
  const operationSignal = signal
    ? AbortSignal.any([signal, deadline])
    : deadline;
  const check = () => {
    signal?.throwIfAborted();
    if (deadline.aborted)
      throw new VoiceProviderError(
        "Gemini voice took too long to respond. Try a shorter turn or retry shortly.",
        504,
      );
  };
  let response;
  try {
    response = await fetchImpl(url, {
      method: payload ? "POST" : "GET",
      redirect: "error",
      headers: {
        "x-goog-api-key": config.apiKey,
        ...(payload ? { "Content-Type": "application/json" } : {}),
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      signal: operationSignal,
    });
  } catch {
    check();
    throw new VoiceProviderError(
      "Google could not be reached for Gemini voice. Check the connection and retry.",
      503,
    );
  }
  check();
  if (!response.ok) {
    const error = await googleFailure(response);
    check();
    throw error;
  }
  let result;
  try {
    result = await response.json();
  } catch {
    check();
    throw new VoiceProviderError(
      "Gemini returned an unreadable voice response. Please retry.",
    );
  }
  check();
  return result;
}

/** Metadata access checks only: no speech is generated or uploaded here. */
export async function getVoiceStatus(
  config,
  { fetchImpl = fetch, signal, timeoutMs = 5000 } = {},
) {
  signal?.throwIfAborted();
  if (config?.provider === "browser")
    return { provider: "browser", mode: "browser" };
  const status = {
    provider: "gemini",
    ttsModel: config?.ttsModel,
    sttModel: config?.sttModel,
    voiceName: config?.voiceName,
  };
  try {
    requireGemini(config);
    const models = [config.ttsModel, config.sttModel];
    const results = await Promise.allSettled(
      models.map(async (model) => {
        const result = await request(
          config,
          `${base}/models/${encodeURIComponent(model)}`,
          null,
          { fetchImpl, signal, timeoutMs },
        );
        if (
          !record(result) ||
          typeof result.name !== "string" ||
          !(result.name === `models/${model}` || result.baseModelId === model)
        )
          throw new VoiceProviderError(
            "Google returned an unreadable speech model check. Please retry.",
            503,
          );
      }),
    );
    signal?.throwIfAborted();
    const failure = results.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
    return { ...status, mode: "live" };
  } catch (error) {
    signal?.throwIfAborted();
    return {
      ...status,
      mode: "unavailable",
      error:
        error instanceof VoiceProviderError
          ? error.message
          : "Gemini voice access could not be verified. Please retry.",
      status: error instanceof VoiceProviderError ? error.status : 503,
    };
  }
}

function decode(data, maximum, input = true) {
  const invalid = () =>
    new VoiceProviderError(
      input
        ? "The recording could not be read. Record your turn again."
        : "Gemini returned unreadable speech audio. Please retry.",
      input ? 400 : 502,
    );
  if (typeof data !== "string") throw invalid();
  if (data.length > Math.ceil(maximum / 3) * 4)
    throw new VoiceProviderError(
      input
        ? "Record a shorter turn; audio must be under 5 MB."
        : "Gemini returned too much speech audio. Try a shorter text.",
      input ? 413 : 502,
    );
  if (!data.length || data.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data))
    throw invalid();
  const buffer = Buffer.from(data, "base64");
  if (buffer.length > maximum)
    throw new VoiceProviderError(
      input
        ? "Record a shorter turn; audio must be under 5 MB."
        : "Gemini returned too much speech audio. Try a shorter text.",
      input ? 413 : 502,
    );
  if (buffer.toString("base64") !== data) throw invalid();
  return buffer;
}

function wavData(buffer) {
  if (
    buffer.length < 12 ||
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WAVE"
  )
    return null;
  let format = null,
    data = null;
  for (let offset = 12; offset + 8 <= buffer.length;) {
    const size = buffer.readUInt32LE(offset + 4),
      start = offset + 8;
    if (start + size > buffer.length) return null;
    const type = buffer.toString("ascii", offset, offset + 4);
    if (type === "fmt " && size >= 16)
      format = {
        encoding: buffer.readUInt16LE(start),
        channels: buffer.readUInt16LE(start + 2),
        sampleRate: buffer.readUInt32LE(start + 4),
        byteRate: buffer.readUInt32LE(start + 8),
        blockAlign: buffer.readUInt16LE(start + 12),
        bits: buffer.readUInt16LE(start + 14),
      };
    if (type === "data")
      data = data
        ? Buffer.concat([data, buffer.subarray(start, start + size)])
        : buffer.subarray(start, start + size);
    offset = start + size + (size % 2);
  }
  if (
    !format ||
    !data?.length ||
    !format.channels ||
    !format.sampleRate ||
    !format.byteRate ||
    !format.blockAlign ||
    !format.bits
  )
    return null;
  if (
    format.encoding === 1 &&
    (format.bits % 8 ||
      format.blockAlign !== (format.channels * format.bits) / 8 ||
      format.byteRate !== format.sampleRate * format.blockAlign ||
      data.length % format.blockAlign)
  )
    return null;
  return { format, data };
}

function inputAudio(body) {
  if (
    !record(body) ||
    Object.keys(body).some((key) => !["data", "mimeType"].includes(key)) ||
    typeof body.mimeType !== "string"
  )
    throw new VoiceProviderError("Provide one recorded audio turn.", 400);
  const mime = body.mimeType.split(";")[0].trim().toLowerCase();
  const aliases = {
    "audio/webm": "audio/webm",
    "audio/ogg": "audio/ogg",
    "audio/wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/x-wav": "audio/wav",
    "audio/mp4": "audio/m4a",
    "audio/x-m4a": "audio/m4a",
    "audio/m4a": "audio/m4a",
  };
  const mimeType = Object.hasOwn(aliases, mime) ? aliases[mime] : null;
  if (!mimeType)
    throw new VoiceProviderError(
      "Record audio as WebM, MP4/M4A, Ogg or WAV.",
      400,
    );
  const bytes = decode(body.data, VOICE_LIMITS.audioBytes);
  const wav = mimeType === "audio/wav" ? wavData(bytes) : null;
  const valid =
    mimeType === "audio/wav"
      ? !!wav
      : mimeType === "audio/webm"
        ? bytes.length >= 4 &&
          bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
        : mimeType === "audio/ogg"
          ? bytes.length >= 4 && bytes.toString("ascii", 0, 4) === "OggS"
          : bytes.length >= 16 && bytes.toString("ascii", 4, 8) === "ftyp";
  if (!valid)
    throw new VoiceProviderError(
      "The recording does not match its audio format. Record your turn again.",
      400,
    );
  // Reject digital silence locally when ordinary PCM WAV makes that provable.
  // Compressed recordings still require ASR and learner review of the transcript.
  if (
    wav?.format.encoding === 1 &&
    ((wav.format.bits === 8 && wav.data.every((sample) => sample === 128)) ||
      (wav.format.bits === 16 && wav.data.every((sample) => sample === 0)))
  )
    throw new VoiceProviderError(
      "No speech was recorded. Try again or type your sentence.",
      422,
    );
  return { data: body.data, mimeType };
}

function completedBlocks(result) {
  if (result?.status !== "completed" || !Array.isArray(result.steps))
    throw new VoiceProviderError(
      "Gemini did not complete the voice request. Try again; no partial result was used.",
    );
  return result.steps
    .filter(
      (step) => step?.type === "model_output" && Array.isArray(step.content),
    )
    .flatMap((step) => step.content);
}

export async function synthesizeSpeech(config, body, options = {}) {
  options.signal?.throwIfAborted();
  requireGemini(config);
  if (
    !record(body) ||
    Object.keys(body).some((key) => key !== "text") ||
    typeof body.text !== "string" ||
    !body.text.trim()
  )
    throw new VoiceProviderError("Provide the Arabic text to read aloud.", 400);
  if (body.text.length > VOICE_LIMITS.textChars)
    throw new VoiceProviderError(
      "Read a shorter passage at a time, up to 3,000 characters.",
      413,
    );
  const result = await request(
    config,
    `${base}/interactions`,
    {
      model: config.ttsModel,
      store: false,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text: body.text,
              annotations: [
                {
                  type: "speech_metadata",
                  style: SLOW_SPEECH_STYLE,
                },
              ],
            },
          ],
        },
      ],
      response_format: {
        type: "audio",
        mime_type: "audio/wav",
        sample_rate: 24000,
      },
      generation_config: { speech_config: [{ voice: config.voiceName }] },
    },
    options,
  );
  const audio = completedBlocks(result)
    .filter((block) => block?.type === "audio")
    .at(-1);
  if (
    !audio ||
    (audio.mime_type !== undefined &&
      (typeof audio.mime_type !== "string" ||
        audio.mime_type.split(";")[0] !== "audio/wav"))
  )
    throw new VoiceProviderError(
      "Gemini returned no playable WAV speech. Try reading the sentence again.",
    );
  const buffer = decode(audio.data, VOICE_LIMITS.outputAudioBytes, false);
  const wav = wavData(buffer);
  if (!wav)
    throw new VoiceProviderError(
      "Gemini returned an invalid WAV recording. Please retry.",
    );
  // Container facts, not alignment: Gemini does not document TTS viseme or
  // phoneme timestamps. The supplied text is not proof of word timing.
  return {
    audio: buffer,
    mimeType: "audio/wav",
    text: body.text,
    audioMetadata: {
      sampleRate: wav.format.sampleRate,
      channels: wav.format.channels,
      bitsPerSample: wav.format.bits,
      ...(wav.format.encoding === 1
        ? { durationSeconds: wav.data.length / wav.format.byteRate }
        : {}),
    },
  };
}

export async function transcribeSpeech(config, body, options = {}) {
  options.signal?.throwIfAborted();
  requireGemini(config);
  const audio = inputAudio(body);
  const result = await request(
    config,
    `${base}/interactions`,
    {
      model: config.sttModel,
      store: false,
      input: [{ type: "audio", data: audio.data, mime_type: audio.mimeType }],
      generation_config: {
        transcription_config: { mode: { type: "verbatim" } },
      },
    },
    options,
  );
  const blocks = completedBlocks(result).filter(
    (block) => block?.type === "text" && typeof block.text === "string",
  );
  const text = blocks
    .map((block) => block.text)
    .join("\n")
    .trim();
  if (
    !text ||
    !/\p{L}/u.test(text) ||
    /^\s*[[(](?:silence|inaudible|no speech|unintelligible|صمت|غير مسموع)[\])][.!?\s]*$/i.test(
      text,
    )
  )
    throw new VoiceProviderError(
      "No clear speech was transcribed. Try again or type your sentence.",
      422,
    );
  if (text.length > 12000)
    throw new VoiceProviderError(
      "The transcript is too long for one turn. Record a shorter sentence.",
      413,
    );
  return { text };
}
