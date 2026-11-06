import { readFile, lstat, writeFile, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  getVoiceConfig,
  getVoiceStatus,
  isGeminiApiKey,
  VOICE_DEFAULTS,
} from "./voice-provider.mjs";

export class VoiceSetupError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "VoiceSetupError";
    this.status = status;
  }
}

export function validateGeminiVoiceConnection(body) {
  const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => key !== "apiKey") ||
    !isGeminiApiKey(apiKey)
  )
    throw new VoiceSetupError(
      "Paste the complete Gemini API key from Google AI Studio, without quotes or other text. AQ. authorization keys are supported.",
    );
  return { apiKey };
}

function updatedEnvironment(original, values) {
  const pending = new Map(Object.entries(values));
  const output = [];
  for (const line of original.split(/\r?\n/)) {
    const key = line.match(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=/)?.[1];
    if (Object.hasOwn(values, key)) {
      if (pending.has(key)) output.push(`${key}=${pending.get(key)}`);
      pending.delete(key);
    } else output.push(line);
  }
  while (output.at(-1) === "") output.pop();
  for (const [key, value] of pending) output.push(`${key}=${value}`);
  return `${output.join("\n")}\n`;
}

/** Returns secrets only to the internal server caller; HTTP must return status. */
export async function configureGeminiVoice(
  body,
  {
    envFile = path.resolve(".env"),
    env = process.env,
    fetchImpl = fetch,
    signal,
    timeoutMs = 5000,
  } = {},
) {
  signal?.throwIfAborted();
  const { apiKey } = validateGeminiVoiceConnection(body);
  const values = {
    VOICE_PROVIDER: "gemini",
    GEMINI_API_KEY: apiKey,
    GEMINI_TTS_MODEL: VOICE_DEFAULTS.ttsModel,
    GEMINI_STT_MODEL: VOICE_DEFAULTS.sttModel,
    GEMINI_VOICE_NAME: VOICE_DEFAULTS.voiceName,
  };
  const config = getVoiceConfig({ ...env, ...values });
  const status = await getVoiceStatus(config, { fetchImpl, signal, timeoutMs });
  signal?.throwIfAborted();
  if (status.mode !== "live")
    throw new VoiceSetupError(
      status.error ||
        "Both Gemini voice models must be accessible before this connection can be saved.",
      status.status || 400,
    );
  let original = "";
  try {
    const info = await lstat(envFile);
    if (!info.isFile() || info.isSymbolicLink())
      throw new Error("Unsupported configuration file");
    original = await readFile(envFile, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT")
      throw new VoiceSetupError(
        "Gemini voice could not be saved to this project’s configuration file. Your previous settings are unchanged.",
        500,
      );
  }
  const temporary = `${envFile}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, updatedEnvironment(original, values), {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });
    signal?.throwIfAborted();
    await rename(temporary, envFile);
  } catch {
    signal?.throwIfAborted();
    throw new VoiceSetupError(
      "Gemini voice could not be saved on this Mac. Your previous settings are unchanged.",
      500,
    );
  } finally {
    await unlink(temporary).catch(() => {});
  }
  return { config, status, values };
}
