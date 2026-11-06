import { readFile, lstat, writeFile, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getProviderConfig, getProviderStatus } from "./ai-provider.mjs";

export class ConnectionSetupError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "ConnectionSetupError";
    this.status = status;
  }
}

export function validateAnthropicConnection(body) {
  const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  const workspaceId =
    typeof body?.workspaceId === "string" ? body.workspaceId.trim() : "";
  if (!/^[A-Za-z0-9._~:+/=-]{20,512}$/.test(apiKey))
    throw new ConnectionSetupError(
      "Enter a valid Anthropic API key in this private field.",
    );
  if (workspaceId && !/^[A-Za-z0-9_-]{1,200}$/.test(workspaceId))
    throw new ConnectionSetupError(
      "Check the optional Anthropic workspace ID.",
    );
  return { apiKey, workspaceId };
}

// Replace only these settings. Preserve unrelated provider keys and user config.
// Values are constrained above so they cannot inject additional dotenv lines.
function updatedEnvironment(original, values) {
  const pending = new Map(Object.entries(values));
  const lines = original.split(/\r?\n/);
  const output = [];
  for (const line of lines) {
    const key = line.match(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=/)?.[1];
    if (Object.hasOwn(values, key)) {
      if (pending.has(key)) output.push(`${key}=${pending.get(key)}`);
      pending.delete(key);
    } else output.push(line);
  }
  while (output.at(-1) === "") output.pop();
  for (const [key, value] of pending) output.push(`${key}=${value}`);
  return `${output.join("\n")}\n`;
}

export async function configureAnthropicConnection(
  body,
  {
    envFile = path.resolve(".env"),
    env = process.env,
    signal,
    fetchImpl = fetch,
    timeoutMs = 5000,
  } = {},
) {
  signal?.throwIfAborted();
  const { apiKey, workspaceId } = validateAnthropicConnection({
    ...body,
    workspaceId: body?.workspaceId ?? env.ANTHROPIC_WORKSPACE_ID ?? "",
  });
  const values = {
    AI_PROVIDER: "anthropic",
    ANTHROPIC_MODEL: "claude-sonnet-5-5",
    ANTHROPIC_API_KEY: apiKey,
    ANTHROPIC_WORKSPACE_ID: workspaceId,
  };
  const config = getProviderConfig({ ...env, ...values });
  const status = await getProviderStatus(config, {
    fetchImpl,
    timeoutMs,
    signal,
  });
  signal?.throwIfAborted();
  if (status.mode !== "live")
    throw new ConnectionSetupError(
      status.error ||
        "Sonnet access could not be verified. Check the API key and try again.",
    );

  let original = "";
  try {
    const info = await lstat(envFile);
    if (!info.isFile() || info.isSymbolicLink())
      throw new Error("Unsupported configuration file");
    original = await readFile(envFile, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT")
      throw new ConnectionSetupError(
        "The connection could not be saved to this project's .env file. Your previous configuration is unchanged.",
        500,
      );
  }
  const temporary = `${envFile}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, updatedEnvironment(original, values), {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });
    signal?.throwIfAborted();
    await rename(temporary, envFile);
  } catch (error) {
    if (signal?.aborted) signal.throwIfAborted();
    throw new ConnectionSetupError(
      "The connection could not be saved on this Mac. Your previous configuration is unchanged.",
      500,
    );
  } finally {
    await unlink(temporary).catch(() => {});
  }
  return { config, status, values };
}
