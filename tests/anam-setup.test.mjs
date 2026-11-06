import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  readFile,
  writeFile,
  stat,
  readdir,
  rm,
  symlink,
} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { parseEnv } from "node:util";
import {
  configureAnamConnection,
  selectAnamAvatar,
  AnamSetupError,
} from "../anam-setup.mjs";

const apiKey = "test-anam-private-key-not-real";
const avatarId = "071b0286-4cce-4808-bee2-e642f1062de3";
const avatar = {
  id: avatarId,
  displayName: "Noor",
  imageUrl: "https://lab.anam.ai/image",
  renderStyle: "animated_3d",
};
const response = (body, status = 200) =>
  new Response(JSON.stringify(body), { status });
const verified = async (url, options) => {
  assert.equal(
    options.method,
    "GET",
    "connection must not start a stream or upload",
  );
  assert.equal(options.headers.Authorization, `Bearer ${apiKey}`);
  return response(
    url.includes("?") ? { data: [avatar], meta: { lastPage: 1 } } : avatar,
  );
};
async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "arabic-anam-setup-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { directory, envFile: path.join(directory, ".env") };
}
test("metadata-verified key saves0600 atomically, deduplicates and preserves existing providers", async (t) => {
  const { directory, envFile } = await fixture(t);
  await writeFile(
    envFile,
    "# Current app\nAI_PROVIDER=anthropic\nANTHROPIC_API_KEY=old-sonnet\nGEMINI_API_KEY=old-gemini\nANAM_API_KEY=old-one\nANAM_API_KEY=duplicate\nPORT=5173\n",
  );
  const saved = await configureAnamConnection(
    { apiKey, avatarId },
    { env: {}, envFile, fetchImpl: verified },
  );
  assert.equal(saved.status.mode, "ready");
  assert.equal(JSON.stringify(saved.status).includes(apiKey), false);
  const text = await readFile(envFile, "utf8"),
    env = parseEnv(text);
  assert.equal(env.AI_PROVIDER, "anthropic");
  assert.equal(env.ANTHROPIC_API_KEY, "old-sonnet");
  assert.equal(env.GEMINI_API_KEY, "old-gemini");
  assert.equal(env.ANAM_API_KEY, apiKey);
  assert.equal(env.ANAM_AVATAR_ID, avatarId);
  assert.equal(env.ANAM_AVATAR_MODEL, "cara-4.1-express");
  assert.equal(text.match(/^ANAM_API_KEY=/gm).length, 1);
  assert.equal((await stat(envFile)).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(directory), [".env"]);
});
test("key-only connection verifies account without paid stream and awaits explicit avatar selection", async (t) => {
  const { envFile } = await fixture(t);
  let calls = 0;
  const saved = await configureAnamConnection(
    { apiKey },
    {
      env: {},
      envFile,
      fetchImpl: async (...args) => {
        calls++;
        return verified(...args);
      },
    },
  );
  assert.equal(calls, 1);
  assert.equal(saved.status.mode, "unconfigured");
  assert.equal(saved.status.configured, true);
  assert.equal(saved.status.avatarId, "");
  const selected = await selectAnamAvatar(
    { avatarId },
    { env: { ANAM_API_KEY: apiKey }, envFile, fetchImpl: verified },
  );
  assert.equal(selected.status.mode, "ready");
  const env = parseEnv(await readFile(envFile, "utf8"));
  assert.equal(env.ANAM_API_KEY, apiKey);
  assert.equal(env.ANAM_AVATAR_ID, avatarId);
});
test("bad credential, forbidden access and unavailable metadata cannot replace existing settings", async (t) => {
  const { directory, envFile } = await fixture(t);
  const original = "AI_PROVIDER=anthropic\nANAM_API_KEY=previous\n";
  await writeFile(envFile, original);
  for (const status of [401, 403, 429, 503]) {
    await assert.rejects(
      configureAnamConnection(
        { apiKey },
        {
          envFile,
          env: {},
          fetchImpl: async () => response({ error: apiKey }, status),
        },
      ),
      (error) =>
        error instanceof AnamSetupError && !error.message.includes(apiKey),
    );
    assert.equal(await readFile(envFile, "utf8"), original);
  }
  assert.deepEqual(await readdir(directory), [".env"]);
});
test("header/dotenv/config injection is rejected before verification", async (t) => {
  const { envFile } = await fixture(t);
  const fetchImpl = () => assert.fail("no external call for invalid key");
  for (const apiKey of [
    "",
    "short",
    'quoted"api-key-value',
    "test-key\nAI_PROVIDER=other",
    "test-key value-longer",
    "$(cat secret)-private-key",
  ])
    await assert.rejects(
      configureAnamConnection({ apiKey }, { envFile, fetchImpl }),
    );
  await assert.rejects(
    configureAnamConnection(
      { apiKey, model: "alternate" },
      { envFile, fetchImpl },
    ),
  );
  await assert.rejects(
    selectAnamAvatar({ avatarId: "../../x" }, { envFile, fetchImpl }),
  );
  await assert.rejects(readFile(envFile), { code: "ENOENT" });
});
test("cancellation and symbolic-link configuration leave original files unchanged", async (t) => {
  const { directory, envFile } = await fixture(t);
  const target = path.join(directory, "actual");
  await writeFile(target, "AI_PROVIDER=anthropic\n");
  await symlink(target, envFile);
  await assert.rejects(
    configureAnamConnection(
      { apiKey },
      { envFile, env: {}, fetchImpl: verified },
    ),
    (error) => error instanceof AnamSetupError && error.status === 500,
  );
  assert.equal(await readFile(target, "utf8"), "AI_PROVIDER=anthropic\n");
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    configureAnamConnection(
      { apiKey },
      {
        envFile,
        env: {},
        signal: controller.signal,
        fetchImpl: () => assert.fail("cancelled"),
      },
    ),
    { name: "AbortError" },
  );
  assert.deepEqual((await readdir(directory)).sort(), [".env", "actual"]);
});
