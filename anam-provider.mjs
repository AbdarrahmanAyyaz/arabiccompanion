// Native REST schemas: https://anam.ai/docs/api-reference/sessions/create-session-token
// https://anam.ai/docs/api-reference/avatars/create-avatar
// API keys stay server-side. Only the config-bound, single-use session JWT leaves here.
// Verified 2026-11-05: the runtime model guide's personaConfig example and the
// native session-token OpenAPI enum both use the dot in cara-4.1-express:
// https://anam.ai/docs/introduction/models#select-a-model-through-the-api
// The research marketing page uses cara-4-1-express, contradicting these two
// API-specific sources. Keep their canonical spelling; do not retry a paid
// session with alternate model names to resolve a documentation discrepancy.
export const ANAM_DEFAULTS = Object.freeze({
  model: "cara-4.1-express",
  maxDurationSeconds: 180,
  expiresInSeconds: 120,
});
const API = "https://api.anam.ai/v1";
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const MODELS = new Set(["cara-4", "cara-4.1-express"]);
export class AnamProviderError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "AnamProviderError";
    this.status = status;
  }
}
export function isAnamApiKey(value) {
  return typeof value === "string" && /^[A-Za-z0-9._-]{16,2048}$/.test(value);
}
export function validateAvatarId(value) {
  if (typeof value !== "string" || !UUID.test(value))
    throw new AnamProviderError("Choose a valid Anam avatar.");
  return value;
}
export function getAnamConfig(env = process.env) {
  const duration = Number(
    env.ANAM_MAX_SESSION_SECONDS || ANAM_DEFAULTS.maxDurationSeconds,
  );
  const requestedModel = env.ANAM_AVATAR_MODEL || ANAM_DEFAULTS.model;
  return {
    provider: "anam",
    apiKey: env.ANAM_API_KEY || "",
    avatarId: env.ANAM_AVATAR_ID || "",
    model: MODELS.has(requestedModel) ? requestedModel : ANAM_DEFAULTS.model,
    maxDurationSeconds:
      Number.isInteger(duration) && duration >= 30 && duration <= 600
        ? duration
        : 180,
  };
}
function publicConfig(config) {
  return {
    provider: "anam",
    configured: !!config.apiKey,
    avatarId: UUID.test(config.avatarId) ? config.avatarId : "",
    model: config.model,
    maxDurationSeconds: config.maxDurationSeconds,
  };
}
function required(config) {
  if (!isAnamApiKey(config.apiKey))
    throw new AnamProviderError(
      "Connect Anam in Settings to animate your companion.",
      503,
    );
}
function failure(status) {
  if (status === 401)
    return new AnamProviderError(
      "Anam did not accept this API key. Check the key in Anam Lab.",
      401,
    );
  if (status === 402)
    return new AnamProviderError(
      "Anam usage or billing is unavailable. Check your plan in Anam Lab before trying again.",
      402,
    );
  if (status === 403)
    return new AnamProviderError(
      "This Anam key does not have permission for that action. Check access in Anam Lab.",
      403,
    );
  if (status === 404)
    return new AnamProviderError(
      "That avatar is not available to this Anam account. Choose another avatar.",
      404,
    );
  if (status === 409)
    return new AnamProviderError(
      "Anam is already processing this image. Check your avatar list before submitting again.",
      409,
    );
  if (status === 422)
    return new AnamProviderError(
      "Anam could not animate this image. Check its image requirements; your image has not been retried or changed by this app.",
      422,
    );
  if (status === 429)
    return new AnamProviderError(
      "Anam’s usage or creation limit was reached. Check Anam Lab and wait before trying again.",
      429,
    );
  if (status === 400)
    return new AnamProviderError(
      "Anam could not accept this configuration. Check the avatar and your account’s available models or usage.",
      400,
    );
  return new AnamProviderError(
    "Anam is temporarily unavailable. No automatic retry was made.",
    502,
  );
}
async function request(
  config,
  route,
  { fetchImpl = fetch, signal, timeoutMs = 8000, method = "GET", body } = {},
) {
  required(config);
  signal?.throwIfAborted();
  const abort = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, abort]) : abort;
  try {
    const response = await fetchImpl(`${API}${route}`, {
      method,
      redirect: "error",
      signal: combined,
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        ...(body && !(body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
      },
      ...(body
        ? { body: body instanceof FormData ? body : JSON.stringify(body) }
        : {}),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw failure(response.status);
    }
    // Metadata and token bodies should be small; don't buffer an unbounded response.
    const reader = response.body?.getReader();
    const chunks = [];
    let size = 0;
    if (!reader)
      throw new AnamProviderError("Anam returned an incomplete response.", 502);
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 2 * 1024 * 1024)
          throw new AnamProviderError(
            "Anam returned an oversized response.",
            502,
          );
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    signal?.throwIfAborted();
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw new AnamProviderError(
        "Anam returned an incomplete response. No automatic retry was made.",
        502,
      );
    }
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof AnamProviderError) throw error;
    throw new AnamProviderError(
      abort.aborted
        ? "Anam took too long to respond. Check your avatar list before repeating an upload."
        : "Could not reach Anam. Check your connection and try again.",
      502,
    );
  }
}
function safePreview(value) {
  if (typeof value !== "string" || value.length > 3000) return "";
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      /^(localhost|127\.|\[|0\.)/i.test(url.hostname)
    )
      return "";
    // Never turn credentials in a vendor URL into browser-visible data.
    if (
      [...url.searchParams.keys()].some((key) =>
        /token|key|secret|authorization/i.test(key),
      )
    )
      return "";
    return url.href;
  } catch {
    return "";
  }
}
function avatarMetadata(value) {
  if (!value || !UUID.test(value.id) || typeof value.displayName !== "string")
    throw new AnamProviderError(
      "Anam returned incomplete avatar metadata.",
      502,
    );
  return {
    id: value.id,
    name: value.displayName.slice(0, 120),
    previewUrl: safePreview(value.landscapeImageUrl || value.imageUrl),
    renderStyle: [
      "realistic",
      "animated_3d",
      "illustrated",
      "unknown",
    ].includes(value.renderStyle)
      ? value.renderStyle
      : "unknown",
  };
}
export async function listAnamAvatars(config, { page = 1, ...options } = {}) {
  if (!Number.isInteger(page) || page < 1 || page > 100)
    throw new AnamProviderError("Choose a valid avatar page.");
  const result = await request(
    config,
    `/avatars?page=${page}&perPage=100`,
    options,
  );
  if (!Array.isArray(result?.data) || result.data.length > 100)
    throw new AnamProviderError(
      "Anam returned an incomplete avatar list.",
      502,
    );
  return {
    avatars: result.data.map(avatarMetadata),
    page,
    hasMore:
      Number.isInteger(result.meta?.lastPage) && result.meta.lastPage > page,
  };
}
export async function getAnamAvatar(config, avatarId, options = {}) {
  return avatarMetadata(
    await request(config, `/avatars/${validateAvatarId(avatarId)}`, options),
  );
}
export async function getAnamStatus(config, options = {}) {
  const base = publicConfig(config);
  if (!config.apiKey)
    return {
      ...base,
      mode: "unconfigured",
      error: "Connect Anam in Settings to animate your companion.",
    };
  try {
    if (!config.avatarId) {
      await listAnamAvatars(config, options);
      return {
        ...base,
        mode: "unconfigured",
        error: "Choose or upload an avatar in Settings.",
      };
    }
    const avatar = await getAnamAvatar(config, config.avatarId, options);
    return { ...base, mode: "ready", avatar };
  } catch (error) {
    options.signal?.throwIfAborted();
    return {
      ...base,
      mode: "unavailable",
      error:
        error instanceof AnamProviderError
          ? error.message
          : "Anam is temporarily unavailable.",
      status: error.status || 502,
    };
  }
}
export async function createAnamSession(config, body, options = {}) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length
  )
    throw new AnamProviderError(
      "The avatar session uses the character selected in Settings.",
    );
  required(config);
  validateAvatarId(config.avatarId);
  const result = await request(config, "/auth/session-token", {
    ...options,
    method: "POST",
    body: {
      maxSessions: 1,
      expiresInSeconds: ANAM_DEFAULTS.expiresInSeconds,
      personaConfig: {
        name: "Noor",
        avatarId: config.avatarId,
        avatarModel: config.model,
        enableAudioPassthrough: true,
        skipGreeting: true,
        maxSessionLengthSeconds: config.maxDurationSeconds,
      },
      sessionOptions: {
        dataRetention: { recording: false, transcripts: false },
      },
    },
  });
  const token = result?.sessionToken;
  if (
    typeof token !== "string" ||
    token.length > 16384 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token) ||
    token === config.apiKey
  )
    throw new AnamProviderError(
      "Anam did not return a valid short-lived session token.",
      502,
    );
  return {
    sessionToken: token,
    avatarId: config.avatarId,
    model: config.model,
    maxDurationSeconds: config.maxDurationSeconds,
    expiresInSeconds: 120,
    audio: { sampleRate: 24000, channels: 1, encoding: "pcm_s16le" },
  };
}
function validateImage(body) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some(
      (key) => !["image", "name", "imageProcessing"].includes(key),
    )
  )
    throw new AnamProviderError("Choose an image to create your avatar.");
  const image = body.image;
  if (
    !image ||
    typeof image !== "object" ||
    Array.isArray(image) ||
    Object.keys(image).some(
      (key) => !["data", "mimeType", "name"].includes(key),
    )
  )
    throw new AnamProviderError("Choose a PNG, JPEG or WebP image.");
  const type = image.mimeType;
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(type) ||
    typeof image.data !== "string" ||
    image.data.length > 6_000_000 ||
    image.data.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(image.data)
  )
    throw new AnamProviderError(
      "Choose a PNG, JPEG or WebP image up to 4.5 MB.",
    );
  const bytes = Buffer.from(image.data, "base64");
  if (bytes.toString("base64") !== image.data)
    throw new AnamProviderError(
      "The image data is incomplete. Choose the image again.",
    );
  if (!bytes.length || bytes.length > 4_500_000)
    throw new AnamProviderError("Choose an image up to 4.5 MB.", 413);
  const png =
    bytes.length >= 33 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg =
    bytes.length >= 4 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255;
  const webp =
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP";
  if (!(
    (type === "image/png" && png) ||
    (type === "image/jpeg" && jpeg) ||
    (type === "image/webp" && webp)
  ))
    throw new AnamProviderError(
      "The image file does not match its declared format.",
    );
  const processing = body.imageProcessing ?? "preserve";
  if (!["preserve", "auto"].includes(processing))
    throw new AnamProviderError(
      "Choose whether to preserve or automatically prepare the image.",
    );
  if (
    processing === "preserve" &&
    (!png ||
      bytes.toString("ascii", 12, 16) !== "IHDR" ||
      bytes.readUInt32BE(16) !== 1152 ||
      bytes.readUInt32BE(20) !== 1152 ||
      bytes[24] !== 8 ||
      ![2, 6].includes(bytes[25]))
  )
    throw new AnamProviderError(
      "Preserve mode needs a prepared 1152 × 1152 opaque, static 8-bit RGB PNG. Anam will verify opacity and metadata; this app does not crop or modify it.",
    );
  const name = body.name ?? "My Arabic companion";
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 100 ||
    /[\u0000-\u001f]/.test(name)
  )
    throw new AnamProviderError("Use a character name of 1–100 characters.");
  return { bytes, type, name: name.trim(), processing };
}
export async function createAnamAvatar(config, body, options = {}) {
  const { bytes, type, name, processing } = validateImage(body);
  const form = new FormData();
  form.append("displayName", name);
  form.append("imageProcessing", processing);
  form.append("avatarModel", config.model);
  form.append(
    "imageFile",
    new Blob([bytes], { type }),
    `character.${type === "image/png" ? "png" : type === "image/jpeg" ? "jpg" : "webp"}`,
  );
  // This endpoint synchronously returns 201 Avatar; no documented job endpoint.
  // Never automatically repeat an upload after a timeout or an uncertain result.
  const value = await request(config, "/avatars", {
    timeoutMs: 120000,
    ...options,
    method: "POST",
    body: form,
  });
  return { avatar: avatarMetadata(value) };
}
