import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getProviderConfig, getProviderStatus } from "../ai-provider.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const delay = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

// Dependency injection keeps launcher checks isolated from real model services
// and app processes. Direct execution still uses the normal Node implementations.
export async function launchApp(env = process.env, overrides = {}) {
  const services = {
    spawn,
    spawnSync,
    existsSync,
    getProviderStatus,
    fetch,
    delay,
    process,
    console,
    ...overrides,
  };
  const config = getProviderConfig(env);
  const startup = new AbortController();
  let ownedOllama, app;
  let stopping = false;
  const handlers = new Map();
  function stop(code = 0) {
    if (stopping) return;
    stopping = true;
    startup.abort();
    for (const [signal, handler] of handlers)
      services.process.removeListener(signal, handler);
    app?.kill("SIGTERM");
    ownedOllama?.kill("SIGTERM");
    services.process.exitCode = code;
  }
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    const handler = () => stop();
    handlers.set(signal, handler);
    services.process.on(signal, handler);
  }
  const listening = async () => {
    try {
      const response = await services.fetch(`${config.baseUrl}/api/tags`, {
        signal: AbortSignal.any([startup.signal, AbortSignal.timeout(1000)]),
        redirect: "error",
      });
      return response.ok;
    } catch {
      return false;
    }
  };
  try {
    // Cloud and preview providers never inspect/start/download a local model.
    // Reuse existing Ollama; cleanup applies only to processes we created.
    if (config.provider === "ollama" && !(await listening())) {
      const binary = path.join(
        root,
        ".local/ollama/Ollama.app/Contents/Resources/ollama",
      );
      if (services.existsSync(binary)) {
        services.console.log("Starting the local model service…");
        ownedOllama = services.spawn(binary, ["serve"], {
          cwd: root,
          env: {
            ...env,
            OLLAMA_HOST: new URL(config.baseUrl).host,
            OLLAMA_MODELS: path.join(root, ".local/ollama/models"),
          },
          stdio: ["ignore", "ignore", "inherit"],
        });
        ownedOllama.on("error", (error) => {
          services.console.error(error.message);
          stop(1);
        });
        for (
          let attempt = 0;
          attempt < 30 && !stopping && !(await listening());
          attempt++
        )
          await services.delay(300);
      } else {
        services.console.error(
          "Ollama is not installed here. The app will open with the selected provider unavailable; install/start Ollama to use a local model.",
        );
      }
    }
    if (stopping) return { stop, app, ownedOllama };
    let status;
    try {
      status = await services.getProviderStatus(config, {
        signal: startup.signal,
      });
    } catch (error) {
      status = {
        mode: "unavailable",
        error: error.message || "The selected provider is unavailable.",
      };
    }
    if (stopping) return { stop, app, ownedOllama };
    if (status.mode === "unavailable")
      services.console.error(
        `${status.error || "The selected AI provider is unavailable."}\nThe app will still open so you can check the connection. Provider selection is unchanged.`,
      );
    const build = services.spawnSync(
      services.process.execPath,
      ["node_modules/vite/bin/vite.js", "build"],
      { cwd: root, env: { ...env }, stdio: "inherit" },
    );
    if (build.error || build.status !== 0)
      throw new Error("The app build failed. Check the message above.");
    if (stopping) return { stop, app, ownedOllama };
    app = services.spawn(
      services.process.execPath,
      ["server.mjs", "--production"],
      { cwd: root, env: { ...env }, stdio: "inherit" },
    );
    app.on("error", (error) => {
      services.console.error(error.message);
      stop(1);
    });
    app.on("exit", (code) => stop(code ?? 1));
    const port = Number(env.PORT || 5173);
    services.console.log(
      port === 0
        ? "App starting on an automatically assigned port; check the server output for its address. Leave this window open while practicing."
        : `Open http://localhost:${port}/#talk · Leave this window open while practicing.`,
    );
    return { stop, app, ownedOllama };
  } catch (error) {
    services.console.error(error.message);
    stop(1);
    return { stop, app, ownedOllama };
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.chdir(root);
  try {
    process.loadEnvFile();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  try {
    await launchApp(process.env);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
