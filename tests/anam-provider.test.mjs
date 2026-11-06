import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import {
  getAnamConfig,
  getAnamStatus,
  listAnamAvatars,
  getAnamAvatar,
  createAnamSession,
  createAnamAvatar,
  AnamProviderError,
} from "../anam-provider.mjs";

const apiKey = "private-anam-test-key-not-real";
const avatarId = "071b0286-4cce-4808-bee2-e642f1062de3";
const config = getAnamConfig({
  ANAM_API_KEY: apiKey,
  ANAM_AVATAR_ID: avatarId,
});
const avatar = {
  id: avatarId,
  displayName: "Noor",
  landscapeImageUrl: "https://lab.anam.ai/avatar/image?v=123",
  renderStyle: "animated_3d",
  createdByOrganizationId: "private-organization",
  description: "private-account-metadata",
};
const response = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
test("model spelling follows the runtime API guide and native enum, not the research-page alias", () => {
  // API evidence checked 2026-11-05 (offline regression, no vendor calls):
  // https://anam.ai/docs/introduction/models runtime persona JSON:
  // { "avatarModel": "cara-4.1-express" }
  // https://anam.ai/docs/api-reference/sessions/create-session-token.md
  // personaConfig.oneOf[0].properties.avatarModel.enum includes this same name.
  // Its audio-passthrough branch leaves avatarModel a string, not a different enum.
  // Avatar creation's avatarModel enum likewise uses the dot, not a separate ID.
  assert.equal(
    getAnamConfig({ ANAM_AVATAR_MODEL: "cara-4.1-express" }).model,
    "cara-4.1-express",
  );
  assert.equal(
    getAnamConfig({ ANAM_AVATAR_MODEL: "cara-4-1-express" }).model,
    "cara-4.1-express",
  );
  assert.equal(getAnamConfig({ ANAM_AVATAR_MODEL: "cara-4" }).model, "cara-4");
});
const safeFailure = (status) => (error) =>
  error instanceof AnamProviderError &&
  error.status === status &&
  !error.message.includes(apiKey);
function png(width = 1152, height = 1152) {
  const bytes = Buffer.alloc(40);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(bytes);
  bytes.write("IHDR", 12);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  bytes[24] = 8;
  bytes[25] = 2;
  return bytes;
}

test("default is unconfigured; public status cannot contain the API key", async () => {
  const missing = await getAnamStatus(getAnamConfig({}), {
    fetchImpl: () => assert.fail("no network without a key"),
  });
  assert.equal(missing.mode, "unconfigured");
  assert.equal(missing.configured, false);
  assert.equal(config.maxDurationSeconds, 180);
  assert.equal(config.model, "cara-4.1-express");
  assert.equal(
    getAnamConfig({ ANAM_MAX_SESSION_SECONDS: "601" }).maxDurationSeconds,
    180,
  );
  assert.equal(
    getAnamConfig({ ANAM_MAX_SESSION_SECONDS: "600" }).maxDurationSeconds,
    600,
  );
  assert.equal(
    getAnamConfig({ ANAM_AVATAR_MODEL: "arbitrary-model" }).model,
    "cara-4.1-express",
  );
  const status = await getAnamStatus(config, {
    fetchImpl: async (url, options) => {
      assert.equal(url, `https://api.anam.ai/v1/avatars/${avatarId}`);
      assert.equal(options.headers.Authorization, `Bearer ${apiKey}`);
      assert.equal(options.redirect, "error");
      return response(avatar);
    },
  });
  assert.equal(status.mode, "ready");
  assert.equal(status.avatar.name, "Noor");
  assert.equal(JSON.stringify(status).includes(apiKey), false);
  assert.equal(JSON.stringify(status).includes("private-organization"), false);
});

test("list is bounded, paginated and strips account metadata and unsafe previews", async () => {
  const result = await listAnamAvatars(config, {
    page: 2,
    fetchImpl: async (url) => {
      assert.equal(url, "https://api.anam.ai/v1/avatars?page=2&perPage=100");
      return response({
        data: [
          {
            ...avatar,
            landscapeImageUrl: "https://example.com/image?apiKey=secret",
          },
        ],
        meta: { lastPage: 3 },
      });
    },
  });
  assert.deepEqual(result, {
    avatars: [
      {
        id: avatarId,
        name: "Noor",
        previewUrl: "",
        renderStyle: "animated_3d",
      },
    ],
    page: 2,
    hasMore: true,
  });
  await assert.rejects(listAnamAvatars(config, { page: 0 }), safeFailure(400));
  await assert.rejects(
    getAnamAvatar(config, "../../secrets"),
    safeFailure(400),
  );
  await assert.rejects(
    listAnamAvatars(config, {
      fetchImpl: async () => response({ data: Array(101).fill(avatar) }),
    }),
    safeFailure(502),
  );
});

test("native token request locks audio passthrough, retention, lifetime and one start", async () => {
  let calls = 0;
  const result = await createAnamSession(
    config,
    {},
    {
      fetchImpl: async (url, options) => {
        calls++;
        assert.equal(url, "https://api.anam.ai/v1/auth/session-token");
        assert.equal(options.method, "POST");
        assert.deepEqual(JSON.parse(options.body), {
          maxSessions: 1,
          expiresInSeconds: 120,
          personaConfig: {
            name: "Noor",
            avatarId,
            avatarModel: "cara-4.1-express",
            enableAudioPassthrough: true,
            skipGreeting: true,
            maxSessionLengthSeconds: 180,
          },
          sessionOptions: {
            dataRetention: { recording: false, transcripts: false },
          },
        });
        return response({
          sessionToken: "testheader.testpayload.testsignature",
        });
      },
    },
  );
  assert.equal(calls, 1);
  assert.equal(result.maxDurationSeconds, 180);
  assert.equal(result.expiresInSeconds, 120);
  assert.deepEqual(result.audio, {
    sampleRate: 24000,
    channels: 1,
    encoding: "pcm_s16le",
  });
  assert.equal(JSON.stringify(result).includes(apiKey), false);
  for (const body of [
    { avatarId },
    { personaConfig: { enableAudioPassthrough: false } },
    { maxDurationSeconds: 900 },
    [],
    null,
  ])
    await assert.rejects(createAnamSession(config, body), safeFailure(400));
  await assert.rejects(
    createAnamSession(
      config,
      {},
      { fetchImpl: async () => response({ sessionToken: apiKey }) },
    ),
    safeFailure(502),
  );
});

test("avatar upload is direct multipart, retains original bytes and explicitly selects preserve", async () => {
  const bytes = png();
  let calls = 0;
  const result = await createAnamAvatar(
    config,
    {
      image: {
        data: bytes.toString("base64"),
        mimeType: "image/png",
        name: "untrusted/path.png",
      },
      name: "نور",
    },
    {
      fetchImpl: async (url, options) => {
        calls++;
        assert.equal(url, "https://api.anam.ai/v1/avatars");
        assert.equal(options.method, "POST");
        assert.equal(
          options.headers["Content-Type"],
          undefined,
          "fetch supplies multipart boundary",
        );
        assert.equal(options.body.get("imageProcessing"), "preserve");
        assert.equal(options.body.get("avatarModel"), "cara-4.1-express");
        assert.equal(options.body.get("displayName"), "نور");
        assert.deepEqual(
          Buffer.from(await options.body.get("imageFile").arrayBuffer()),
          bytes,
        );
        assert.equal(options.body.get("imageFile").name, "character.png");
        return response(avatar, 201);
      },
    },
  );
  assert.equal(calls, 1);
  assert.equal(result.avatar.id, avatarId);
});

test("invalid images and unexpected URL uploads never leave the server", async () => {
  const fetchImpl = () => assert.fail("invalid image must not upload");
  const image = { data: png().toString("base64"), mimeType: "image/png" };
  for (const body of [
    { imageUrl: "https://private.test" },
    { image: { ...image, mimeType: "image/jpeg" } },
    { image: { ...image, data: "!!!!" } },
    { image: { ...image, data: png(100, 100).toString("base64") } },
    { image, imageProcessing: "silent-outpaint" },
    { image, name: "bad\nname" },
    { image: { ...image, data: Buffer.alloc(4_500_001).toString("base64") } },
  ])
    await assert.rejects(
      createAnamAvatar(config, body, { fetchImpl }),
      (error) =>
        error instanceof AnamProviderError && [400, 413].includes(error.status),
    );
  let calls = 0;
  await createAnamAvatar(
    config,
    {
      image: {
        data: Buffer.from([255, 216, 255, 0]).toString("base64"),
        mimeType: "image/jpeg",
      },
      imageProcessing: "auto",
    },
    {
      fetchImpl: async (url, options) => {
        calls++;
        assert.equal(options.body.get("imageProcessing"), "auto");
        return response(avatar, 201);
      },
    },
  );
  assert.equal(calls, 1, "auto is possible only when explicitly requested");
});

test("upstream errors are sanitized and requests are never automatically retried", async () => {
  for (const status of [400, 401, 402, 403, 404, 409, 422, 429, 500]) {
    let calls = 0;
    await assert.rejects(
      createAnamSession(
        config,
        {},
        {
          fetchImpl: async () => {
            calls++;
            return response({ error: apiKey }, status);
          },
        },
      ),
      safeFailure(status === 500 ? 502 : status),
    );
    assert.equal(calls, 1);
  }
  const status = await getAnamStatus(config, {
    fetchImpl: async () => {
      throw new Error(apiKey);
    },
  });
  assert.equal(status.mode, "unavailable");
  assert.equal(JSON.stringify(status).includes(apiKey), false);
  await assert.rejects(
    createAnamSession(
      config,
      {},
      { fetchImpl: async () => new Response("{truncated") },
    ),
    safeFailure(502),
  );
});

test("cancellation prevents work and reaches the upstream request", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    createAnamSession(
      config,
      {},
      { signal: controller.signal, fetchImpl: () => assert.fail("cancelled") },
    ),
    { name: "AbortError" },
  );
  const next = new AbortController();
  const pending = createAnamSession(
    config,
    {},
    {
      signal: next.signal,
      fetchImpl: async (url, options) => {
        assert.equal(options.signal.aborted, false);
        return new Promise((resolve, reject) =>
          options.signal.addEventListener(
            "abort",
            () => reject(options.signal.reason),
            { once: true },
          ),
        );
      },
    },
  );
  next.abort();
  await assert.rejects(pending, { name: "AbortError" });
});

test("avatar HTTP routes enforce local origin, JSON, caps and explicit unconfigured behavior", async (t) => {
  const reservation = net.createServer();
  await new Promise((resolve) => reservation.listen(0, "127.0.0.1", resolve));
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  const child = spawn(process.execPath, ["server.mjs", "--production"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      PORT: String(port),
      AI_PROVIDER: "preview",
      VOICE_PROVIDER: "browser",
      GEMINI_API_KEY: "",
      ANAM_API_KEY: "",
      ANAM_AVATAR_ID: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null)
      await new Promise((resolve) => {
        const force = setTimeout(() => child.kill("SIGKILL"), 1000);
        child.once("exit", () => {
          clearTimeout(force);
          resolve();
        });
        child.kill("SIGTERM");
      });
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Isolated avatar test server did not start.")),
      5000,
    );
    child.stdout.on("data", () => {
      clearTimeout(timeout);
      resolve();
    });
    child.once("error", reject);
    child.once("exit", () => {
      clearTimeout(timeout);
      reject(new Error("Isolated avatar server exited."));
    });
  });
  const origin = `http://127.0.0.1:${port}`;
  const local = (route, options = {}) =>
    fetch(`${origin}${route}`, {
      ...options,
      signal: AbortSignal.timeout(3000),
    });
  const post = (route, body = "{}", headers = {}) =>
    local(route, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        ...headers,
      },
      body,
    });
  const result = await (await local("/api/avatar/status")).json();
  assert.equal(result.mode, "unconfigured");
  assert.equal(result.configured, false);
  assert.equal((await post("/api/avatar/session")).status, 503);
  assert.equal(
    (
      await post("/api/avatar/session", "{}", {
        Origin: "https://foreign.example",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await local("/api/avatar/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      })
    ).status,
    403,
  );
  assert.equal(
    (await post("/api/avatar/session", "{}", { "Content-Type": "text/plain" }))
      .status,
    415,
  );
  assert.equal((await post("/api/avatar/select", "{broken")).status, 400);
  assert.equal(
    (await post("/api/avatar/select", "x".repeat(48001))).status,
    413,
  );
  assert.equal(
    (await post("/api/connection/anam", JSON.stringify({ apiKey: "invalid" })))
      .status,
    400,
  );
  assert.equal((await local("/api/avatar/avatars")).status, 503);
  assert.equal((await local("/api/avatar/not-a-route")).status, 404);
  // Invalid inputs do not trigger external calls or mutate the project's .env.
  for (let i = 0; i < 6; i++) await post("/api/avatar/session");
  assert.equal((await post("/api/avatar/session")).status, 429);
});
