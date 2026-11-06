import { Buffer } from "node:buffer";
import {
  getProviderConfig,
  getProviderStatus,
  generateReply,
} from "../ai-provider.mjs";
import { validateChat } from "../tutor.mjs";
import {
  getVoiceConfig,
  getVoiceStatus,
  synthesizeSpeech,
  transcribeSpeech,
} from "../voice-provider.mjs";
import {
  getLiveConfig,
  getLiveStatus,
  createLiveSession,
  lookupLiveContext,
  buildLiveReview,
} from "../live-provider.mjs";
import {
  getAnamConfig,
  getAnamStatus,
  createAnamSession,
} from "../anam-provider.mjs";
import { extractVocabulary } from "../vocabulary-extraction.mjs";
import { selectNotionExcerpts } from "../notion-context.mjs";
import {
  readAccountState,
  writeAccountState,
  writeAccountBackup,
  readAccountBackup,
  MAX_LEARNING_BYTES,
  LearningStoreError,
} from "./learning-store.mjs";

globalThis.Buffer ??= Buffer;
const json = (data, status = 200, extra = {}) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...extra,
    },
  });
async function bodyJSON(request) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json"))
    throw new LearningStoreError("JSON is required.", 415);
  const reader = request.body?.getReader();
  const chunks = [];
  let size = 0;
  if (!reader) throw new LearningStoreError("Send a request body.");
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_LEARNING_BYTES + 1024) {
      await reader.cancel();
      throw new LearningStoreError("This request is too large.", 413);
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new LearningStoreError("Send valid JSON.");
  }
}
async function rateLimit(db, userId, bucket, max) {
  const window = Math.floor(Date.now() / 60000);
  const row = await db
    .prepare(
      "INSERT INTO request_limits (user_id, bucket, window, count) VALUES (?, ?, ?, 1) ON CONFLICT (user_id, bucket) DO UPDATE SET window = excluded.window, count = CASE WHEN request_limits.window = excluded.window THEN request_limits.count + 1 ELSE 1 END RETURNING count",
    )
    .bind(userId, bucket, window)
    .first();
  if (row.count > max)
    throw new LearningStoreError(
      "Take a short pause and try again in a minute.",
      429,
    );
}
export async function handleHostedRequest(
  request,
  env,
  { assets = {}, authenticate } = {},
) {
  const url = new URL(request.url),
    path = url.pathname;
  // Regular app authentication (for example Clerk) is intentionally deferred.
  // Gateway headers and client-provided IDs are never authentication.
  const identity = authenticate ? await authenticate(request, env) : null;
  const userId = identity?.id;
  if (!userId) {
    if (path.startsWith("/api/"))
      return json(
        {
          error:
            "Account sign-in is not connected yet. Continue using the local app.",
          code: "auth_not_configured",
        },
        401,
      );
    return new Response(
      '<!doctype html><meta name="viewport" content="width=device-width"><title>Arabic Companion</title><main><h1>Arabic Companion</h1><p>Phone access is being prepared. Regular account sign-in will be connected before this app is published.</p></main>',
      {
        headers: {
          "Content-Type": "text/html;charset=utf-8",
          "Cache-Control": "no-store",
        },
      },
    );
  }
  if (!path.startsWith("/api/")) {
    const file =
      assets[path] ??
      (!path.split("/").at(-1).includes(".") ? assets["/index.html"] : null);
    return file
      ? new Response(Buffer.from(file.data, "base64"), {
          headers: {
            "Content-Type": file.type,
            "Cache-Control": path.includes("/assets/")
              ? "private, max-age=3600"
              : "private, no-store",
            "X-Content-Type-Options": "nosniff",
          },
        })
      : new Response("Not found", { status: 404 });
  }
  try {
    if (!env.DB)
      throw new LearningStoreError(
        "Account storage is not ready. Your browser copy is kept.",
        503,
      );
    if (
      path !== "/api/account" &&
      (request.headers.get("X-Noor-Account") ??
        url.searchParams.get("account")) !== userId
    )
      return json(
        {
          error:
            "The signed-in account changed. Reload to continue with the correct account.",
          code: "account_changed",
        },
        401,
      );
    if (
      request.headers.get("Origin") &&
      request.headers.get("Origin") !== url.origin
    )
      return json({ error: "Origin not allowed." }, 403);
    if (
      !["GET", "HEAD"].includes(request.method) &&
      request.headers.get("Origin") !== url.origin
    )
      return json(
        { error: "Use this app to save or start a conversation." },
        403,
      );
    if (path === "/api/account" && request.method === "GET")
      return json({
        mode: "hosted",
        user: { id: userId, email: identity.email ?? "" },
        origin: url.origin,
      });
    if (path === "/api/account/backups") {
      if (request.method === "POST") {
        await rateLimit(env.DB, userId, "backups", 5);
        return json(
          await writeAccountBackup(
            env.DB,
            userId,
            (await bodyJSON(request)).state,
          ),
        );
      }
      if (request.method === "GET" && url.searchParams.has("id"))
        return json(
          await readAccountBackup(env.DB, userId, url.searchParams.get("id")),
          200,
          {
            "Content-Disposition":
              'attachment; filename="noor-recovery-backup.json"',
          },
        );
      if (request.method === "GET") {
        const rows = await env.DB.prepare(
          "SELECT id, created_at AS createdAt FROM learning_backups WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
        )
          .bind(userId)
          .all();
        return json({ backups: rows.results });
      }
    }
    if (path === "/api/account/state" && request.method === "GET") {
      const revision = url.searchParams.has("revision")
        ? Number(url.searchParams.get("revision"))
        : undefined;
      if (
        revision !== undefined &&
        (!Number.isSafeInteger(revision) || revision < 1)
      )
        throw new LearningStoreError("Invalid revision.");
      if (revision === undefined && request.headers.has("If-None-Match")) {
        const row = await env.DB.prepare(
          "SELECT revision FROM learning_accounts WHERE user_id = ?",
        )
          .bind(userId)
          .first();
        if (request.headers.get("If-None-Match") === `"${row?.revision ?? 0}"`)
          return new Response(null, {
            status: 304,
            headers: { "Cache-Control": "private, no-store" },
          });
      }
      const saved = await readAccountState(env.DB, userId, revision);
      return json(saved, 200, { ETag: `"${saved.revision}"` });
    }
    if (path === "/api/account/state" && request.method === "PUT") {
      const body = await bodyJSON(request);
      const saved = await writeAccountState(
        env.DB,
        userId,
        body.revision,
        body.state,
      );
      return json({ revision: saved.revision, updatedAt: saved.updatedAt });
    }
    const provider = getProviderConfig(env),
      voice = getVoiceConfig(env),
      live = getLiveConfig(env),
      avatar = getAnamConfig(env);
    if (request.method === "GET") {
      if (path === "/api/status")
        return json(
          await getProviderStatus(provider, { signal: request.signal }),
        );
      if (path === "/api/voice/status")
        return json(await getVoiceStatus(voice, { signal: request.signal }));
      if (path === "/api/live/status")
        return json(await getLiveStatus(live, { signal: request.signal }));
      if (path === "/api/avatar/status")
        return json(await getAnamStatus(avatar, { signal: request.signal }));
      if (path === "/api/vocabulary/notion-snapshot")
        return json(
          {
            error:
              "Your saved library syncs with this account. Paste new Notion notes or upload a photo to add more; ongoing Notion sync is not connected.",
          },
          404,
        );
    }
    if (
      path.startsWith("/api/connection/") ||
      ["/api/avatar/select", "/api/avatar/create"].includes(path)
    )
      return json(
        {
          error:
            "Hosted service connections are configured privately on the server.",
        },
        403,
      );
    const allowed = [
      "/api/chat",
      "/api/voice/synthesize",
      "/api/voice/transcribe",
      "/api/live/session",
      "/api/live/context",
      "/api/live/review",
      "/api/avatar/session",
      "/api/vocabulary/extract",
    ];
    if (request.method !== "POST" || !allowed.includes(path))
      return json({ error: "Not found." }, 404);
    const body = await bodyJSON(request);
    await rateLimit(
      env.DB,
      userId,
      path,
      path.includes("session") ? 6 : path.includes("extract") ? 5 : 20,
    );
    const options = { signal: request.signal };
    if (path === "/api/voice/synthesize")
      return json(await synthesizeSpeech(voice, body, options));
    if (path === "/api/voice/transcribe")
      return json(await transcribeSpeech(voice, body, options));
    if (path === "/api/live/session")
      return json(await createLiveSession(live, body, options));
    if (path === "/api/avatar/session")
      return json(await createAnamSession(avatar, body, options));
    if (path === "/api/vocabulary/extract")
      return json(await extractVocabulary(provider, body, options));
    const saved = await readAccountState(env.DB, userId);
    const excerpts = (query) =>
      selectNotionExcerpts(
        {
          source: { title: "Your saved class library" },
          entries: (saved.state?.entries ?? []).map((e) => ({
            ...e,
            locator: e.source?.locator,
          })),
        },
        query,
      );
    if (path === "/api/live/context")
      return json(
        await lookupLiveContext(body, { ...options, loadExcerpts: excerpts }),
      );
    const chat =
      path === "/api/live/review" ? buildLiveReview(body) : validateChat(body);
    chat.sourceNotes = excerpts(chat.messages.at(-1).content);
    return json(await generateReply(provider, chat, options));
  } catch (error) {
    const status = [
      400, 401, 403, 404, 409, 413, 415, 429, 502, 503, 504,
    ].includes(error.status)
      ? error.status
      : 500;
    return json(
      {
        error:
          status === 500
            ? "The request could not be completed. Your saved data is unchanged."
            : error.message,
      },
      status,
    );
  }
}
