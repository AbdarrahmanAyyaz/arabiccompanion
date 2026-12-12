import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateChat, previewReply } from "./tutor.mjs";
import { getNotionExcerpts } from "./notion-context.mjs";
import { readLocalWordStudy } from "./local-word-study.mjs";
import { readLocalClassUpdate } from "./local-class-update.mjs";
import {
  getLiveConfig,
  getLiveStatus,
  createLiveSession,
  lookupLiveContext,
  buildLiveReview,
  LiveProviderError,
} from "./live-provider.mjs";
import {
  getVoiceConfig,
  getVoiceStatus,
  synthesizeSpeech,
  transcribeSpeech,
  VoiceProviderError,
} from "./voice-provider.mjs";
import { configureGeminiVoice, VoiceSetupError } from "./voice-setup.mjs";
import {
  getAnamConfig,
  getAnamStatus,
  listAnamAvatars,
  getAnamAvatar,
  createAnamSession,
  createAnamAvatar,
  AnamProviderError,
} from "./anam-provider.mjs";
import {
  configureAnamConnection,
  selectAnamAvatar,
  AnamSetupError,
} from "./anam-setup.mjs";
import {
  extractVocabulary,
  VocabularyExtractionError,
} from "./vocabulary-extraction.mjs";
import {
  configureAnthropicConnection,
  ConnectionSetupError,
} from "./provider-setup.mjs";
import {
  getProviderConfig,
  getProviderStatus,
  createReplyRunner,
  createClientCancellation,
  ProviderError,
} from "./ai-provider.mjs";

try {
  process.loadEnvFile();
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const root = path.dirname(fileURLToPath(import.meta.url));
const privateData = path.join(root, "data/private");
const production = process.argv.includes("--production");
const port = Number(process.env.PORT || 5173);
let provider = getProviderConfig();
let voiceConfig = getVoiceConfig();
let live = provider.provider !== "preview";
let runReply = createReplyRunner(provider);
let connecting = false;
let extracting = false;
let preparingLive = false;
let reviewingLive = false;
let creatingAvatar = false;
const vite = production
  ? null
  : await (
      await import("vite")
    ).createServer({
      root,
      server: { middlewareMode: true, hmr: { host: "127.0.0.1" } },
      appType: "spa",
    });
const sessions = new Map();
const captureSessions = new Map();
const voiceSessions = new Map();
const liveRequests = new Map();
const avatarRequests = new Map();
const json = (res, status, data) => {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(data));
};
async function bodyJSON(req, maxBytes = 48000) {
  const chunks = [];
  let bytes = 0;
  // Throwing from an IncomingMessage async iterator destroys the request and
  // suppresses our 413 response via cancellation. Drain excess input instead,
  // keeping memory bounded while the caller receives the useful status.
  await new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      req.off("data", data);
      req.off("end", end);
      req.off("error", error);
      req.off("aborted", aborted);
    };
    const data = (chunk) => {
      if (settled) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.length;
      if (bytes > maxBytes) {
        settled = true;
        chunks.length = 0;
        const oversized = new Error("That message is too large.");
        oversized.status = 413;
        reject(oversized);
        req.resume();
      } else chunks.push(buffer);
    };
    const end = () => {
      cleanup();
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const error = (failure) => {
      cleanup();
      if (!settled) {
        settled = true;
        reject(failure);
      }
    };
    const aborted = () =>
      error(new DOMException("Request cancelled.", "AbortError"));
    req.on("data", data);
    req.once("end", end);
    req.once("error", error);
    req.once("aborted", aborted);
  });
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const e = new Error("Please send valid JSON.");
    e.status = 400;
    throw e;
  }
}
const server = http.createServer(async (req, res) => {
  const client = createClientCancellation(req, res);
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      const host = req.headers.host;
      if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(host))
        return json(res, 403, {
          error: "This prototype only accepts local requests.",
        });
      if (
        req.headers.origin &&
        ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(
          req.headers.origin,
        )
      )
        return json(res, 403, { error: "Origin not allowed." });
      if (url.pathname === "/api/status" && req.method === "GET")
        return json(
          res,
          200,
          await getProviderStatus(provider, { signal: client.signal }),
        );
      if (url.pathname === "/api/account" && req.method === "GET")
        return json(res, 200, { mode: "local", accountSync: "not-connected" });
      if (url.pathname === "/api/voice/status" && req.method === "GET")
        return json(
          res,
          200,
          await getVoiceStatus(voiceConfig, { signal: client.signal }),
        );
      if (url.pathname === "/api/live/status" && req.method === "GET")
        return json(
          res,
          200,
          await getLiveStatus(getLiveConfig(), { signal: client.signal }),
        );
      if (
        (url.pathname.startsWith("/api/avatar/") ||
          url.pathname === "/api/connection/anam") &&
        ["GET", "POST"].includes(req.method)
      ) {
        const operation =
          url.pathname === "/api/connection/anam"
            ? "connection"
            : url.pathname.slice("/api/avatar/".length);
        const getOperation =
          operation === "status" ||
          operation === "avatars" ||
          operation.startsWith("avatars/");
        if (
          req.method !== (getOperation ? "GET" : "POST") ||
          (![
            "status",
            "avatars",
            "connection",
            "select",
            "session",
            "create",
          ].includes(operation) &&
            !operation.startsWith("avatars/"))
        )
          return json(res, 404, { error: "Not found." });
        if (req.method === "POST" && !req.headers.origin)
          return json(res, 403, {
            error: "Configure or start your avatar from this app.",
          });
        if (
          req.method === "POST" &&
          !req.headers["content-type"]?.startsWith("application/json")
        )
          return json(res, 415, { error: "JSON is required." });
        const limit =
          {
            status: 30,
            avatars: 30,
            connection: 5,
            select: 10,
            session: 6,
            create: 2,
          }[operation] || 30;
        const key = `${req.socket.remoteAddress}:${operation.startsWith("avatars/") ? "avatar-read" : operation}`;
        const now = Date.now(),
          previous = avatarRequests.get(key);
        const counter =
          !previous || now - previous.start > 60000
            ? { start: now, count: 0 }
            : previous;
        if (counter.count >= limit)
          return json(res, 429, {
            error: "Take a short pause before another avatar request.",
          });
        counter.count++;
        avatarRequests.set(key, counter);
        const isConnection =
          operation === "connection" || operation === "select";
        if (
          (isConnection && connecting) ||
          (operation === "create" && creatingAvatar)
        )
          return json(res, 429, {
            error:
              "Another avatar request is running. Wait for it to finish; uploads are never automatically retried.",
          });
        if (isConnection) connecting = true;
        if (operation === "create") creatingAvatar = true;
        try {
          const config = getAnamConfig();
          const options = { signal: client.signal };
          if (operation === "status")
            return json(res, 200, await getAnamStatus(config, options));
          if (operation === "avatars")
            return json(
              res,
              200,
              await listAnamAvatars(config, {
                ...options,
                page: url.searchParams.has("page")
                  ? Number(url.searchParams.get("page"))
                  : 1,
              }),
            );
          if (operation.startsWith("avatars/"))
            return json(res, 200, {
              avatar: await getAnamAvatar(
                config,
                operation.slice("avatars/".length),
                options,
              ),
            });
          const body = await bodyJSON(
            req,
            operation === "create" ? 6_100_000 : 48000,
          );
          if (operation === "session")
            return json(
              res,
              200,
              await createAnamSession(config, body, options),
            );
          if (operation === "create")
            return json(
              res,
              201,
              await createAnamAvatar(config, body, options),
            );
          const saved = await (
            operation === "select" ? selectAnamAvatar : configureAnamConnection
          )(body, { ...options, envFile: path.join(root, ".env") });
          Object.assign(process.env, saved.values);
          return json(res, 200, saved.status);
        } catch (error) {
          if (client.signal.aborted || res.destroyed) return;
          if (
            error instanceof AnamProviderError ||
            error instanceof AnamSetupError ||
            [400, 413].includes(error.status)
          )
            return json(res, error.status, { error: error.message });
          throw error;
        } finally {
          if (isConnection) connecting = false;
          if (operation === "create") creatingAvatar = false;
        }
      }
      if (
        ["/api/live/session", "/api/live/context", "/api/live/review"].includes(
          url.pathname,
        ) &&
        req.method === "POST"
      ) {
        if (!req.headers.origin)
          return json(res, 403, {
            error:
              "Start live conversations from this app’s conversation page.",
          });
        if (!req.headers["content-type"]?.startsWith("application/json"))
          return json(res, 415, { error: "JSON is required." });
        const operation = url.pathname.split("/").at(-1);
        const limits = { session: 6, context: 30, review: 4 };
        const key = `${req.socket.remoteAddress}:${operation}`;
        const now = Date.now(),
          previous = liveRequests.get(key);
        const counter =
          !previous || now - previous.start > 60000
            ? { start: now, count: 0 }
            : previous;
        if (counter.count >= limits[operation])
          return json(res, 429, {
            error:
              "Take a short pause before making another live conversation request.",
          });
        counter.count++;
        liveRequests.set(key, counter);
        if (
          (operation === "session" && preparingLive) ||
          (operation === "review" && reviewingLive)
        )
          return json(res, 429, {
            error:
              "Another live conversation request is running. Wait for it to finish or cancel it.",
          });
        if (operation === "session") preparingLive = true;
        if (operation === "review") reviewingLive = true;
        try {
          const body = await bodyJSON(
            req,
            operation === "review"
              ? 128000
              : operation === "context"
                ? 4000
                : 48000,
          );
          if (operation === "session")
            return json(
              res,
              200,
              await createLiveSession(getLiveConfig(), body, {
                signal: client.signal,
              }),
            );
          if (operation === "context")
            return json(
              res,
              200,
              await lookupLiveContext(body, {
                signal: client.signal,
                loadExcerpts: (query) =>
                  getNotionExcerpts(
                    path.join(
                      root,
                      "data/private/notion-vocabulary-snapshot.json",
                    ),
                    query,
                  ),
              }),
            );
          if (provider.provider !== "anthropic" || !provider.apiKey)
            throw new LiveProviderError(
              "Connect Sonnet in Settings for written after-call feedback.",
              503,
            );
          const review = buildLiveReview(body);
          return json(
            res,
            200,
            await runReply(review, { signal: client.signal }),
          );
        } catch (error) {
          if (client.signal.aborted || res.destroyed) return;
          if (
            error instanceof LiveProviderError ||
            error instanceof ProviderError ||
            [400, 413].includes(error.status)
          )
            return json(res, error.status, { error: error.message });
          throw error;
        } finally {
          if (operation === "session") preparingLive = false;
          if (operation === "review") reviewingLive = false;
        }
      }
      if (
        url.pathname === "/api/connection/gemini-voice" &&
        req.method === "POST"
      ) {
        if (!req.headers.origin)
          return json(res, 403, {
            error: "Connect voice from this app’s Settings page.",
          });
        if (!req.headers["content-type"]?.startsWith("application/json"))
          return json(res, 415, { error: "JSON is required." });
        if (connecting)
          return json(res, 429, {
            error:
              "Another connection is being checked. Try again in a moment.",
          });
        connecting = true;
        try {
          const saved = await configureGeminiVoice(await bodyJSON(req), {
            envFile: path.join(root, ".env"),
            signal: client.signal,
          });
          Object.assign(process.env, saved.values);
          voiceConfig = saved.config;
          return json(res, 200, saved.status);
        } catch (error) {
          if (client.signal.aborted || res.destroyed) return;
          if (
            error instanceof VoiceSetupError ||
            [400, 413].includes(error.status)
          )
            return json(res, error.status, { error: error.message });
          throw error;
        } finally {
          connecting = false;
        }
      }
      if (
        ["/api/voice/synthesize", "/api/voice/transcribe"].includes(
          url.pathname,
        ) &&
        req.method === "POST"
      ) {
        if (!req.headers.origin)
          return json(res, 403, {
            error: "Use voice from this app’s conversation page.",
          });
        if (!req.headers["content-type"]?.startsWith("application/json"))
          return json(res, 415, { error: "JSON is required." });
        const now = Date.now(),
          key = req.socket.remoteAddress;
        const previous = voiceSessions.get(key);
        const counter =
          !previous || now - previous.start > 60000
            ? { start: now, count: 0 }
            : previous;
        if (counter.count >= 30)
          return json(res, 429, {
            error: "Take a short pause before using more voice requests.",
          });
        counter.count++;
        voiceSessions.set(key, counter);
        try {
          const body = await bodyJSON(
            req,
            url.pathname.endsWith("transcribe") ? 8 * 1024 * 1024 : 48000,
          );
          if (url.pathname.endsWith("transcribe"))
            return json(
              res,
              200,
              await transcribeSpeech(voiceConfig, body, {
                signal: client.signal,
              }),
            );
          const result = await synthesizeSpeech(voiceConfig, body, {
            signal: client.signal,
          });
          if (client.signal.aborted || res.destroyed) return;
          res.writeHead(200, {
            "Content-Type": result.mimeType,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          });
          return res.end(result.audio);
        } catch (error) {
          if (client.signal.aborted || res.destroyed) return;
          if (
            error instanceof VoiceProviderError ||
            [400, 413].includes(error.status)
          )
            return json(res, error.status, { error: error.message });
          throw error;
        }
      }
      if (
        url.pathname === "/api/grammar/class-reference" &&
        req.method === "GET"
      ) {
        try {
          const reference = JSON.parse(
            await readFile(
              path.join(root, "data/private/silsilat-grammar-reference.json"),
              "utf8",
            ),
          );
          return json(res, 200, reference);
        } catch (error) {
          if (error.code === "ENOENT")
            return json(res, 404, {
              error:
                "The class grammar reference is unavailable on this device.",
            });
          throw error;
        }
      }
      if (
        url.pathname === "/api/vocabulary/study-details" &&
        req.method === "GET"
      ) {
        const study = await readLocalWordStudy(privateData);
        return json(res, 200, { version: 1, entries: study.index });
      }
      if (url.pathname === "/api/study/class-update" && req.method === "GET")
        return json(res, 200, await readLocalClassUpdate(privateData));
      if (
        url.pathname === "/api/vocabulary/notion-snapshot" &&
        req.method === "GET"
      ) {
        try {
          const study = await readLocalWordStudy(privateData);
          const snapshot = study.snapshot ?? JSON.parse(
            await readFile(path.join(privateData, "notion-vocabulary-snapshot.json"), "utf8"),
          );
          return json(res, 200, snapshot);
        } catch (error) {
          if (error.code === "ENOENT")
            return json(res, 404, {
              error:
                "A Notion snapshot is not available yet. Paste your Notion notes, or ask your assistant to refresh the snapshot.",
            });
          throw error;
        }
      }
      if (url.pathname === "/api/vocabulary/extract" && req.method === "POST") {
        if (!req.headers.origin)
          return json(res, 403, {
            error: "Add learning material from this app’s My words page.",
          });
        if (!req.headers["content-type"]?.startsWith("application/json"))
          return json(res, 415, { error: "JSON is required." });
        if (extracting)
          return json(res, 429, {
            error:
              "Another set of notes is being read. Wait for it to finish, or cancel it first.",
          });
        const now = Date.now();
        const key = req.socket.remoteAddress;
        const previous = captureSessions.get(key);
        const counter =
          !previous || now - previous.start > 60000
            ? { start: now, count: 0 }
            : previous;
        if (counter.count >= 5)
          return json(res, 429, {
            error:
              "Take a moment before extracting more notes. You can continue in a minute.",
          });
        counter.count++;
        captureSessions.set(key, counter);
        extracting = true;
        try {
          return json(
            res,
            200,
            await extractVocabulary(
              provider,
              await bodyJSON(req, 5 * 1024 * 1024),
              { signal: client.signal },
            ),
          );
        } catch (error) {
          if (client.signal.aborted || res.destroyed) return;
          if (
            error instanceof VocabularyExtractionError ||
            [400, 413].includes(error.status)
          )
            return json(res, error.status, { error: error.message });
          throw error;
        } finally {
          extracting = false;
        }
      }
      if (
        url.pathname === "/api/connection/anthropic" &&
        req.method === "POST"
      ) {
        // Credentials are accepted only through this app's same-origin form.
        if (!req.headers.origin)
          return json(res, 403, {
            error: "Connect Sonnet from this app's Settings page.",
          });
        if (!req.headers["content-type"]?.startsWith("application/json"))
          return json(res, 415, { error: "JSON is required." });
        if (connecting)
          return json(res, 429, {
            error:
              "Another connection is being checked. Wait a moment, then try again.",
          });
        connecting = true;
        try {
          const saved = await configureAnthropicConnection(
            await bodyJSON(req),
            {
              envFile: path.join(root, ".env"),
              signal: client.signal,
            },
          );
          Object.assign(process.env, saved.values);
          provider = saved.config;
          live = true;
          runReply = createReplyRunner(provider);
          return json(res, 200, saved.status);
        } catch (error) {
          if (client.signal.aborted || res.destroyed) return;
          if (
            error instanceof ConnectionSetupError ||
            error.status === 400 ||
            error.status === 413
          )
            return json(res, error.status, { error: error.message });
          throw error;
        } finally {
          connecting = false;
        }
      }
      if (url.pathname !== "/api/chat" || req.method !== "POST")
        return json(res, 404, { error: "Not found." });
      if (!req.headers["content-type"]?.startsWith("application/json"))
        return json(res, 415, { error: "JSON is required." });
      let chat;
      try {
        chat = validateChat(await bodyJSON(req));
      } catch (e) {
        return json(res, e.status || 400, { error: e.message });
      }
      if (!live)
        return json(res, 200, {
          ...previewReply(chat),
          mode: "preview",
          provider: "preview",
        });
      if (["anthropic", "openai"].includes(provider.provider)) {
        chat.sourceNotes = await getNotionExcerpts(
          path.join(root, "data/private/notion-vocabulary-snapshot.json"),
          chat.messages.at(-1).content,
        );
      }
      const now = Date.now();
      const key = req.socket.remoteAddress;
      const entry = sessions.get(key);
      const counter =
        !entry || now - entry.start > 60000 ? { start: now, count: 0 } : entry;
      if (++counter.count > 20)
        return json(res, 429, {
          error: "Take a little pause, then try again in a minute.",
        });
      sessions.set(key, counter);
      try {
        return json(res, 200, await runReply(chat, { signal: client.signal }));
      } catch (error) {
        if (client.signal.aborted || res.destroyed) return;
        if (error instanceof ProviderError)
          return json(res, error.status, {
            error: error.message,
            mode: "unavailable",
            provider: provider.provider,
            model: provider.model,
          });
        throw error;
      }
    }
    if (vite) return vite.middlewares(req, res);
    const decoded = decodeURIComponent(url.pathname);
    const dist = path.join(root, "dist");
    let target = path.resolve(dist, "." + decoded);
    if (!target.startsWith(dist + path.sep) && target !== dist) {
      res.writeHead(403);
      return res.end("Forbidden");
    }
    try {
      if ((await stat(target)).isDirectory())
        target = path.join(target, "index.html");
    } catch {
      if (path.extname(target)) {
        res.writeHead(404);
        return res.end("Not found");
      }
      target = path.join(dist, "index.html");
    }
    const content = await readFile(target);
    const types = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".svg": "image/svg+xml",
      ".webp": "image/webp",
      ".png": "image/png",
      ".woff2": "font/woff2",
    };
    res.writeHead(200, {
      "Content-Type": types[path.extname(target)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(content);
  } catch (e) {
    if (client.signal.aborted || res.destroyed) return;
    console.error("Request failed:", e.name);
    if (!res.headersSent)
      json(res, 500, {
        error:
          e.name === "TimeoutError"
            ? "Noor took too long to reply. Please try again."
            : "Something went wrong. Please try again.",
      });
    else res.end();
  } finally {
    client.dispose();
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log(
    `Arabic Companion: http://localhost:${port}\nConversation mode: ${live ? `${provider.provider} · ${provider.model}` : "guided preview"}`,
  ),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    await vite?.close();
    server.close(() => process.exit(0));
  });
