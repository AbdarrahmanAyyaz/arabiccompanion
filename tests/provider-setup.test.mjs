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
import {
  configureAnthropicConnection,
  validateAnthropicConnection,
} from "../provider-setup.mjs";

const key = "test-api-key-for-contract-checks-only";
const modelResponse = {
  id: "claude-sonnet-5-5",
  type: "model",
  display_name: "Claude Sonnet 5.5",
};
const reply = (body, status = 200) => ({
  ok: status < 300,
  status,
  json: async () => body,
});
async function fixture(t) {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "arabic-provider-setup-"),
  );
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { directory, envFile: path.join(directory, ".env") };
}

test("only verified Sonnet credentials replace selected provider settings, preserving other configuration privately", async (t) => {
  const { directory, envFile } = await fixture(t);
  await writeFile(
    envFile,
    "# Existing settings\nAI_PROVIDER=ollama\nOLLAMA_MODEL=qwen3.5:9b\nPORT=5173\nOPENAI_API_KEY=existing-fixture-key\nANTHROPIC_API_KEY=old-fixture-key\nANTHROPIC_API_KEY=duplicate-fixture\n",
  );
  let request;
  const result = await configureAnthropicConnection(
    { apiKey: ` ${key} `, workspaceId: "wrkspc_test" },
    {
      envFile,
      env: {},
      fetchImpl: async (url, options) => {
        request = { url, options };
        return reply(modelResponse);
      },
    },
  );
  assert.equal(result.status.mode, "live");
  assert.equal(result.config.model, "claude-sonnet-5-5");
  assert.match(request.url, /\/v1\/models\/claude-sonnet-5-5$/);
  assert.equal(request.options.method ?? "GET", "GET");
  assert.equal(request.options.headers["x-api-key"], key);
  const saved = await readFile(envFile, "utf8");
  assert.match(saved, /^AI_PROVIDER=anthropic$/m);
  assert.match(saved, /^ANTHROPIC_MODEL=claude-sonnet-5-5$/m);
  assert.match(saved, /^ANTHROPIC_WORKSPACE_ID=wrkspc_test$/m);
  assert.match(saved, /OPENAI_API_KEY=existing-fixture-key/);
  assert.match(saved, /OLLAMA_MODEL=qwen3.5:9b/);
  assert.equal(saved.match(/^ANTHROPIC_API_KEY=/gm).length, 1);
  assert.equal((await stat(envFile)).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(directory), [".env"]);
  assert.equal(JSON.stringify(result.status).includes(key), false);
});

test("invalid credentials preserve the previous .env and do not return the submitted key", async (t) => {
  const { envFile, directory } = await fixture(t);
  const previous = "AI_PROVIDER=ollama\nPORT=5173\n";
  await writeFile(envFile, previous);
  await assert.rejects(
    () =>
      configureAnthropicConnection(
        { apiKey: key },
        {
          envFile,
          env: {},
          fetchImpl: async () => reply({ error: { message: key } }, 401),
        },
      ),
    (error) => error.status === 400 && !error.message.includes(key),
  );
  assert.equal(await readFile(envFile, "utf8"), previous);
  assert.deepEqual(await readdir(directory), [".env"]);
});

test("dotenv/header injection and malformed workspace IDs fail before contacting a provider", () => {
  for (const apiKey of [
    "",
    `${key}\nAI_PROVIDER=openai`,
    `${key}#comment`,
    `${key}\rheader: value`,
  ])
    assert.throws(
      () => validateAnthropicConnection({ apiKey }),
      (error) =>
        error.status === 400 &&
        !error.message.includes(apiKey || "invalid-fixture"),
    );
  assert.throws(
    () =>
      validateAnthropicConnection({
        apiKey: key,
        workspaceId: "workspace\nPORT=1",
      }),
    /workspace ID/,
  );
});

test("an aborted verification cannot write new credentials", async (t) => {
  const { envFile } = await fixture(t);
  const previous = "AI_PROVIDER=ollama\n";
  await writeFile(envFile, previous);
  const controller = new AbortController();
  await assert.rejects(
    () =>
      configureAnthropicConnection(
        { apiKey: key },
        {
          envFile,
          env: {},
          signal: controller.signal,
          fetchImpl: async () => {
            controller.abort();
            return reply(modelResponse);
          },
        },
      ),
    (error) => error.name === "AbortError",
  );
  assert.equal(await readFile(envFile, "utf8"), previous);
});

test("a symlinked environment file is not replaced and its target stays unchanged", async (t) => {
  const { envFile, directory } = await fixture(t);
  const target = path.join(directory, "other-config");
  await writeFile(target, "untouched");
  await symlink(target, envFile);
  await assert.rejects(
    () =>
      configureAnthropicConnection(
        { apiKey: key },
        { envFile, env: {}, fetchImpl: async () => reply(modelResponse) },
      ),
    (error) => error.status === 500,
  );
  assert.equal(await readFile(target, "utf8"), "untouched");
});
