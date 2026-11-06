import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  writeFile,
  readFile,
  stat,
  readdir,
  rm,
  symlink,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseEnv } from "node:util";
import { getVoiceConfig, getVoiceStatus } from "../voice-provider.mjs";
import {
  configureGeminiVoice,
  validateGeminiVoiceConnection,
  VoiceSetupError,
} from "../voice-setup.mjs";

const apiKey = "test-gemini-key-private-settings-only";
const allowed = async (url) => ({
  ok: true,
  json: async () => ({ name: `models/${url.split("/").at(-1)}` }),
});
async function fixture(t) {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "arabic-voice-setup-"),
  );
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { directory, envFile: path.join(directory, ".env") };
}

test("verified Gemini voice saves privately and preserves the Sonnet tutor and unrelated settings", async (t) => {
  const { envFile, directory } = await fixture(t);
  await writeFile(
    envFile,
    "# Existing config\nAI_PROVIDER=anthropic\nANTHROPIC_MODEL=claude-sonnet-5-5\nANTHROPIC_API_KEY=existing-private-tutor-key\nPORT=5173\nVOICE_PROVIDER=browser\nGEMINI_API_KEY=old-key\nGEMINI_API_KEY=duplicate-key\n",
  );
  const calls = [];
  const result = await configureGeminiVoice(
    { apiKey: ` ${apiKey} ` },
    {
      envFile,
      env: {},
      fetchImpl: async (url, options) => {
        calls.push({ url, options });
        return allowed(url);
      },
    },
  );
  assert.equal(result.status.mode, "live");
  assert.equal(calls.length, 2);
  assert.ok(
    calls.every(
      (call) =>
        call.options.method === "GET" &&
        call.options.headers["x-goog-api-key"] === apiKey &&
        !call.url.includes(apiKey),
    ),
  );
  const saved = await readFile(envFile, "utf8");
  assert.match(saved, /^VOICE_PROVIDER=gemini$/m);
  assert.match(saved, /^GEMINI_TTS_MODEL=gemini-3.8-flash-tts$/m);
  assert.match(saved, /^GEMINI_STT_MODEL=gemini-3.5-transcribe$/m);
  assert.match(saved, /^GEMINI_VOICE_NAME=Sulafat$/m);
  assert.match(saved, /^AI_PROVIDER=anthropic$/m);
  assert.match(saved, /ANTHROPIC_API_KEY=existing-private-tutor-key/);
  assert.match(saved, /PORT=5173/);
  assert.equal(saved.match(/^GEMINI_API_KEY=/gm).length, 1);
  assert.equal((await stat(envFile)).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(directory), [".env"]);
  assert.equal(JSON.stringify(result.status).includes(apiKey), false);
});

test("Gemini authorization keys reach Google verification and survive a saved configuration reload", async (t) => {
  for (const [name, submitted] of [
    [
      "AQ. authorization key",
      "AQ.test-authorization-key-not-a-real-credential",
    ],
    ["standard key shape", "AIzaTest-key-shape-not-a-real-credential"],
    ["long authorization key", `AQ.${"test-key-format-only_".repeat(35)}`],
  ]) {
    await t.test(name, async (t) => {
      const { envFile } = await fixture(t);
      const calls = [];
      const fetchImpl = async (url, options) => {
        calls.push({ url, options });
        assert.equal(options.headers["x-goog-api-key"], submitted);
        assert.equal(options.headers.Authorization, undefined);
        assert.equal(url.includes(submitted), false);
        return allowed(url);
      };
      const result = await configureGeminiVoice(
        { apiKey: ` ${submitted} ` },
        { envFile, env: {}, fetchImpl },
      );
      assert.equal(result.status.mode, "live");
      assert.equal(result.config.apiKey, submitted);
      const reloaded = getVoiceConfig(
        parseEnv(await readFile(envFile, "utf8")),
      );
      assert.equal(reloaded.apiKey, submitted);
      assert.equal(
        (await getVoiceStatus(reloaded, { fetchImpl })).mode,
        "live",
      );
      assert.equal(calls.length, 4);
      assert.ok(calls.every(({ options }) => options.method === "GET"));
      assert.equal(JSON.stringify(result.status).includes(submitted), false);
    });
  }
});

test("one unavailable model prevents credential writes and preserves the prior config", async (t) => {
  const { envFile, directory } = await fixture(t);
  const original = "AI_PROVIDER=anthropic\nVOICE_PROVIDER=browser\n";
  await writeFile(envFile, original);
  await assert.rejects(
    configureGeminiVoice(
      { apiKey },
      {
        envFile,
        env: {},
        fetchImpl: async (url) =>
          url.endsWith("gemini-3.5-transcribe")
            ? {
                ok: false,
                status: 404,
                json: async () => ({ error: { message: apiKey } }),
              }
            : allowed(url),
      },
    ),
    (error) =>
      error instanceof VoiceSetupError &&
      error.status === 503 &&
      !error.message.includes(apiKey),
  );
  assert.equal(await readFile(envFile, "utf8"), original);
  assert.deepEqual(await readdir(directory), [".env"]);
});

test("credential/header/dotenv injection is rejected before any verification", async (t) => {
  const { envFile } = await fixture(t);
  for (const submitted of [
    "",
    `${apiKey}\nAI_PROVIDER=other`,
    `${apiKey}\rheader: value`,
    `${apiKey}#comment`,
    `${apiKey}"`,
    `"AQ.${apiKey}"`,
    `AQ.${apiKey} embedded-space`,
    `AQ.${apiKey}\u200b`,
    `AQ.${apiKey}\nPORT=9000`,
    "x".repeat(1025),
  ])
    assert.throws(
      () => validateGeminiVoiceConnection({ apiKey: submitted }),
      (error) =>
        error instanceof VoiceSetupError &&
        !error.message.includes(submitted || "bad fixture"),
    );
  let called = false;
  await assert.rejects(
    configureGeminiVoice(
      { apiKey, VOICE_PROVIDER: "browser" },
      {
        envFile,
        env: {},
        fetchImpl: async () => {
          called = true;
        },
      },
    ),
    VoiceSetupError,
  );
  assert.equal(called, false);
});

test("cancelled verification never replaces credentials", async (t) => {
  const { envFile } = await fixture(t);
  const original = "AI_PROVIDER=anthropic\n";
  await writeFile(envFile, original);
  const controller = new AbortController();
  await assert.rejects(
    configureGeminiVoice(
      { apiKey },
      {
        envFile,
        env: {},
        signal: controller.signal,
        fetchImpl: async (url) => {
          controller.abort();
          return allowed(url);
        },
      },
    ),
    { name: "AbortError" },
  );
  assert.equal(await readFile(envFile, "utf8"), original);
});

test("symlinked configuration targets remain untouched", async (t) => {
  const { directory, envFile } = await fixture(t);
  const other = path.join(directory, "other-config");
  await writeFile(other, "unchanged");
  await symlink(other, envFile);
  await assert.rejects(
    configureGeminiVoice({ apiKey }, { envFile, env: {}, fetchImpl: allowed }),
    (error) => error instanceof VoiceSetupError && error.status === 500,
  );
  assert.equal(await readFile(other, "utf8"), "unchanged");
});
