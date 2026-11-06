// Text-only call history. Audio, transport credentials and live sockets are never
// learning data; neither a call nor its transcript is a proficiency assessment.
export const LIVE_HISTORY_LIMIT = 8;
export const LIVE_MESSAGE_LIMIT = 80;
export const LIVE_TEXT_LIMIT = 24000;
const reasons = new Set([
  "user",
  "navigation",
  "timeout",
  "error",
  "unmount",
  "remote",
  "closed",
]);
const record = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, max) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;
const time = (value) => Number.isFinite(value) && value >= 0;
const epoch = (value) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)
    ? Date.parse(value)
    : value;
const model = (value) => text(value, 120) && /^[A-Za-z0-9._-]+$/.test(value);
const keys = (value, allowed) =>
  Object.keys(value).every((key) => allowed.includes(key));

function validMessage(value) {
  return (
    record(value) &&
    keys(value, ["id", "role", "text", "at", "interrupted"]) &&
    text(value.id, 200) &&
    ["user", "assistant"].includes(value.role) &&
    text(value.text, 3000) &&
    time(value.at) &&
    typeof value.interrupted === "boolean"
  );
}
function validReview(value) {
  return (
    value === null ||
    (record(value) &&
      keys(value, ["content", "provider", "model", "createdAt"]) &&
      text(value.content, 16000) &&
      value.provider === "anthropic" &&
      model(value.model) &&
      time(value.createdAt))
  );
}
export function validLiveSession(value) {
  return (
    record(value) &&
    keys(value, [
      "id",
      "provider",
      "model",
      "startedAt",
      "endedAt",
      "durationMs",
      "reason",
      "transcript",
      "truncated",
      "review",
    ]) &&
    text(value.id, 160) &&
    value.provider === "gemini-live" &&
    model(value.model) &&
    time(value.startedAt) &&
    time(value.endedAt) &&
    value.endedAt >= value.startedAt &&
    value.durationMs === value.endedAt - value.startedAt &&
    reasons.has(value.reason) &&
    typeof value.truncated === "boolean" &&
    Array.isArray(value.transcript) &&
    value.transcript.length > 0 &&
    value.transcript.length <= LIVE_MESSAGE_LIMIT &&
    value.transcript.every(validMessage) &&
    new Set(value.transcript.map((m) => m.id)).size ===
      value.transcript.length &&
    value.transcript.some((m) => m.role === "user") &&
    value.transcript.reduce((sum, m) => sum + m.text.length, 0) <=
      LIVE_TEXT_LIMIT &&
    validReview(value.review)
  );
}
export function validLiveSessions(value) {
  return (
    value === undefined ||
    (Array.isArray(value) &&
      value.length <= LIVE_HISTORY_LIMIT &&
      value.every(validLiveSession) &&
      new Set(value.map((item) => item.id)).size === value.length)
  );
}

export function makeLiveSession(result) {
  const startedAt = epoch(result?.startedAt),
    endedAt = epoch(result?.endedAt);
  if (
    !record(result) ||
    !text(result.id, 160) ||
    !model(result.model) ||
    !time(startedAt) ||
    !time(endedAt) ||
    endedAt < startedAt ||
    !Array.isArray(result.transcript)
  )
    return null;
  let truncated = result.truncated === true;
  const transcript = result.transcript.flatMap((item, index) => {
    if (
      !record(item) ||
      !["user", "assistant"].includes(item.role) ||
      typeof item.text !== "string" ||
      !item.text.trim()
    )
      return [];
    if (item.text.trim().length > 3000) truncated = true;
    return [
      {
        id: `${result.id}:${index}`,
        role: item.role,
        text: item.text.trim().slice(0, 3000),
        at: time(epoch(item.at)) ? epoch(item.at) : startedAt,
        interrupted: item.interrupted === true,
      },
    ];
  });
  let chars = transcript.reduce((sum, item) => sum + item.text.length, 0);
  while (transcript.length > LIVE_MESSAGE_LIMIT || chars > LIVE_TEXT_LIMIT) {
    chars -= transcript.shift().text.length;
    truncated = true;
  }
  if (!transcript.some((item) => item.role === "user")) return null;
  const session = {
    id: result.id,
    provider: "gemini-live",
    model: result.model,
    startedAt,
    endedAt,
    durationMs: endedAt - startedAt,
    reason:
      result.reason === "time-limit"
        ? "timeout"
        : result.reason === "server-limit"
          ? "remote"
          : reasons.has(result.reason)
            ? result.reason
            : "closed",
    transcript,
    truncated,
    review: null,
  };
  return validLiveSession(session) ? session : null;
}

export function saveLiveSession(state, result) {
  if (state.liveSessions?.some((item) => item.id === result?.id)) return {};
  const session = makeLiveSession(result);
  return session
    ? {
        liveSessions: [session, ...(state.liveSessions ?? [])].slice(
          0,
          LIVE_HISTORY_LIMIT,
        ),
      }
    : {};
}

export function saveLiveReview(state, id, result, now = Date.now()) {
  if (
    !text(result?.content, 16000) ||
    result.provider !== "anthropic" ||
    !model(result.model) ||
    !time(now)
  )
    return {};
  return {
    liveSessions: (state.liveSessions ?? []).map((item) =>
      item.id === id
        ? {
            ...item,
            review: {
              content: result.content,
              provider: result.provider,
              model: result.model,
              createdAt: now,
            },
          }
        : item,
    ),
  };
}
