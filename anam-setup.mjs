import { readFile, lstat, writeFile, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  getAnamConfig,
  getAnamStatus,
  getAnamAvatar,
  isAnamApiKey,
  validateAvatarId,
  ANAM_DEFAULTS,
  AnamProviderError,
} from "./anam-provider.mjs";

export class AnamSetupError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "AnamSetupError";
    this.status = status;
  }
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
async function save(values, { envFile = path.resolve(".env"), signal } = {}) {
  signal?.throwIfAborted();
  let original = "";
  try {
    const info = await lstat(envFile);
    if (!info.isFile() || info.isSymbolicLink())
      throw new Error("Unsupported file");
    original = await readFile(envFile, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT")
      throw new AnamSetupError(
        "Anam could not be saved to this project’s configuration. Previous settings are unchanged.",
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
    throw new AnamSetupError(
      "Anam could not be saved on this Mac. Previous settings are unchanged.",
      500,
    );
  } finally {
    await unlink(temporary).catch(() => {});
  }
}
/** Internal return includes credentials for the server to update its environment.
 * HTTP handlers must return status only, never this entire object. */
export async function configureAnamConnection(body, options = {}) {
  const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !["apiKey", "avatarId"].includes(key)) ||
    !isAnamApiKey(apiKey)
  )
    throw new AnamSetupError(
      "Paste the complete Anam API key without quotes, spaces or other text.",
    );
  const avatarId =
    body.avatarId === undefined || body.avatarId === ""
      ? ""
      : validateAvatarId(body.avatarId);
  const values = {
    ANAM_API_KEY: apiKey,
    ANAM_AVATAR_ID: avatarId,
    ANAM_AVATAR_MODEL: ANAM_DEFAULTS.model,
  };
  const config = getAnamConfig({ ...(options.env || process.env), ...values });
  const status = await getAnamStatus(config, options);
  if (status.mode === "unavailable")
    throw new AnamSetupError(status.error, status.status);
  await save(values, options);
  return { config, status, values };
}
export async function selectAnamAvatar(body, options = {}) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => key !== "avatarId")
  )
    throw new AnamSetupError("Choose an Anam avatar from your list.");
  const avatarId = validateAvatarId(body.avatarId);
  const config = getAnamConfig(options.env || process.env);
  let avatar;
  try {
    avatar = await getAnamAvatar(config, avatarId, options);
  } catch (error) {
    options.signal?.throwIfAborted();
    if (error instanceof AnamProviderError)
      throw new AnamSetupError(error.message, error.status);
    throw error;
  }
  const values = { ANAM_AVATAR_ID: avatarId };
  await save(values, options);
  const updated = { ...config, avatarId };
  return {
    config: updated,
    values,
    status: {
      provider: "anam",
      configured: true,
      mode: "ready",
      avatarId,
      model: config.model,
      maxDurationSeconds: config.maxDurationSeconds,
      avatar,
    },
  };
}
