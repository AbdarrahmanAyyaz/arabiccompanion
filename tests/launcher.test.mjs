import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { launchApp } from "../scripts/start-local.mjs";

function fixture({
  status = { mode: "live" },
  listening = true,
  modelExists = true,
  buildStatus = 0,
} = {}) {
  const calls = {
    spawns: [],
    builds: [],
    fetches: [],
    files: [],
    configs: [],
    logs: [],
    errors: [],
  };
  const process = Object.assign(new EventEmitter(), {
    execPath: "/test/node",
    exitCode: undefined,
  });
  const services = {
    process,
    console: {
      log: (message) => calls.logs.push(message),
      error: (message) => calls.errors.push(message),
    },
    spawn(command, args, options) {
      const child = Object.assign(new EventEmitter(), {
        kills: [],
        kill(signal) {
          this.kills.push(signal);
        },
      });
      calls.spawns.push({ command, args, options, child });
      return child;
    },
    spawnSync(command, args, options) {
      calls.builds.push({ command, args, options });
      return { status: buildStatus };
    },
    async fetch(url) {
      calls.fetches.push(url);
      return {
        ok:
          typeof listening === "function"
            ? listening(calls.fetches.length)
            : listening,
      };
    },
    existsSync(file) {
      calls.files.push(file);
      return modelExists;
    },
    async getProviderStatus(config) {
      calls.configs.push(config);
      return status;
    },
    async delay() {},
  };
  return { calls, services, process };
}

test("hosted provider without a key still launches the app without touching Ollama", async () => {
  const { calls, services, process } = fixture({
    status: { mode: "unavailable", error: "Server key is not configured." },
  });
  const env = {
    AI_PROVIDER: "openai",
    OPENAI_MODEL: "selected-model",
    PORT: "5190",
  };
  const running = await launchApp(env, services);
  assert.equal(calls.configs[0].provider, "openai");
  assert.equal(calls.configs[0].model, "selected-model");
  assert.equal(calls.fetches.length, 0);
  assert.equal(calls.files.length, 0);
  assert.equal(calls.builds.length, 1);
  assert.equal(calls.spawns.length, 1);
  assert.deepEqual(calls.spawns[0].args, ["server.mjs", "--production"]);
  assert.deepEqual(calls.spawns[0].options.env, env);
  assert.ok(
    calls.logs.some((message) => message.includes("localhost:5190/#talk")),
  );
  assert.ok(
    calls.errors.some((message) =>
      message.includes("Server key is not configured"),
    ),
  );
  assert.equal(running.ownedOllama, undefined);
  process.emit("SIGTERM");
  assert.deepEqual(running.app.kills, ["SIGTERM"]);
});

test("selected Sonnet model launches without Ollama even when hosted access is unavailable", async () => {
  const { calls, services } = fixture({
    status: {
      mode: "unavailable",
      error: "The selected hosted model is unavailable to this account.",
    },
  });
  const env = {
    AI_PROVIDER: "anthropic",
    ANTHROPIC_MODEL: "claude-sonnet-5-5",
  };
  const running = await launchApp(env, services);
  assert.equal(calls.configs[0].provider, "anthropic");
  assert.equal(calls.configs[0].model, "claude-sonnet-5-5");
  assert.equal(calls.fetches.length, 0);
  assert.equal(calls.files.length, 0);
  assert.equal(calls.builds.length, 1);
  assert.equal(calls.spawns.length, 1);
  assert.deepEqual(calls.spawns[0].options.env, env);
  assert.ok(
    calls.errors.some((message) =>
      message.includes("unavailable to this account"),
    ),
  );
  running.stop();
});

test("preview selection never starts, probes, or downloads a local model", async () => {
  const { calls, services } = fixture({ status: { mode: "preview" } });
  const running = await launchApp({ AI_PROVIDER: "preview" }, services);
  assert.equal(calls.configs[0].provider, "preview");
  assert.equal(calls.fetches.length, 0);
  assert.equal(calls.files.length, 0);
  assert.equal(calls.spawns.length, 1);
  assert.equal(calls.spawns[0].options.env.AI_PROVIDER, "preview");
  assert.equal(calls.errors.length, 0);
  running.stop();
});

test("pre-existing Ollama is reused and never killed by launcher cleanup", async () => {
  const { calls, services, process } = fixture();
  const running = await launchApp(
    { AI_PROVIDER: "ollama", OLLAMA_MODEL: "already-installed" },
    services,
  );
  assert.equal(calls.fetches.length, 1);
  assert.equal(calls.files.length, 0);
  assert.equal(calls.spawns.length, 1);
  assert.equal(running.ownedOllama, undefined);
  process.emit("SIGINT");
  assert.deepEqual(running.app.kills, ["SIGTERM"]);
  assert.equal(process.listenerCount("SIGTERM"), 0);
});

test("launcher-owned Ollama is cleaned up with the app, without any model pull", async () => {
  const { calls, services, process } = fixture({
    listening: (attempt) => attempt > 1,
  });
  const running = await launchApp({ AI_PROVIDER: "ollama" }, services);
  assert.equal(calls.spawns.length, 2);
  assert.deepEqual(calls.spawns[0].args, ["serve"]);
  assert.deepEqual(calls.spawns[1].args, ["server.mjs", "--production"]);
  assert.ok(
    calls.spawns[0].options.env.OLLAMA_MODELS.endsWith(".local/ollama/models"),
  );
  process.emit("SIGHUP");
  assert.deepEqual(running.app.kills, ["SIGTERM"]);
  assert.deepEqual(running.ownedOllama.kills, ["SIGTERM"]);
  running.stop();
  assert.equal(running.ownedOllama.kills.length, 1);
});

test("build failure starts no app and releases only the launcher-owned model service", async () => {
  const { calls, services, process } = fixture({
    listening: (attempt) => attempt > 1,
    buildStatus: 1,
  });
  const running = await launchApp({ AI_PROVIDER: "ollama" }, services);
  assert.equal(calls.spawns.length, 1);
  assert.equal(running.app, undefined);
  assert.deepEqual(running.ownedOllama.kills, ["SIGTERM"]);
  assert.equal(process.exitCode, 1);
});

test("a signal during provider checking prevents subsequent build and app spawn", async () => {
  const { calls, services, process } = fixture();
  services.getProviderStatus = async () => {
    process.emit("SIGINT");
    return { mode: "live" };
  };
  await launchApp({ AI_PROVIDER: "openai" }, services);
  assert.equal(calls.builds.length, 0);
  assert.equal(calls.spawns.length, 0);
  assert.equal(process.exitCode, 0);
});
