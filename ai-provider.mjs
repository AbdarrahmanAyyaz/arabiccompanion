import { prepareTutorRequest, extractText } from "./tutor.mjs";

export class ProviderError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
  }
}
export function validateOllamaBaseUrl(value = "http://127.0.0.1:11434") {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      "OLLAMA_BASE_URL must be a loopback URL such as http://127.0.0.1:11434.",
    );
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error(
      "OLLAMA_BASE_URL must use localhost, 127.0.0.1 or [::1], without credentials, query parameters or a path.",
    );
  return url.origin;
}
export function getProviderConfig(env = process.env) {
  const provider =
    env.AI_PROVIDER || (env.OPENAI_API_KEY ? "openai" : "preview");
  if (!["ollama", "openai", "anthropic", "preview"].includes(provider))
    throw new Error(
      "AI_PROVIDER must be anthropic, ollama, openai or preview.",
    );
  if (provider === "ollama")
    return {
      provider,
      baseUrl: validateOllamaBaseUrl(env.OLLAMA_BASE_URL),
      model: env.OLLAMA_MODEL || "qwen3.5:9b",
    };
  if (provider === "anthropic")
    return {
      provider,
      model: env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      apiKey: env.ANTHROPIC_API_KEY || "",
      workspaceId: env.ANTHROPIC_WORKSPACE_ID || "",
    };
  if (provider === "openai")
    return {
      provider,
      model: env.OPENAI_MODEL || "gpt-6-astra",
      apiKey: env.OPENAI_API_KEY || "",
    };
  return { provider: "preview" };
}
const ANTHROPIC_VERSION = "2026-10-21";
const anthropicHeaders = (config) => ({
  "x-api-key": config.apiKey,
  "anthropic-version": ANTHROPIC_VERSION,
  ...(config.workspaceId
    ? { "anthropic-workspace-id": config.workspaceId }
    : {}),
});
const anthropicFailure = (status, model) => {
  if (status === 401)
    return new ProviderError(
      "Anthropic rejected the API key. Update your connection in Settings, then try again.",
      503,
    );
  if (status === 402)
    return new ProviderError(
      "Anthropic API billing or credits need attention. Check the account before retrying.",
      503,
    );
  if (status === 403)
    return new ProviderError(
      "The Anthropic API key cannot access this model or workspace. Check its permissions.",
      503,
    );
  if (status === 404)
    return new ProviderError(
      `${model} is unavailable for this Anthropic API account or workspace. Check the model and workspace settings.`,
      503,
    );
  if (status === 429)
    return new ProviderError(
      "Anthropic's rate or account usage limit was reached. Wait before retrying, and check API usage limits if it continues.",
      429,
    );
  if (status === 529)
    return new ProviderError(
      "Anthropic is temporarily busy. Please try again shortly.",
      503,
    );
  if (status === 413)
    return new ProviderError(
      "The request is too large for Anthropic. Shorten the message and retry.",
      413,
    );
  if (status === 400)
    return new ProviderError(
      "Anthropic could not accept this request. Check the selected model and add a workspace ID in Settings if your key requires one.",
      502,
    );
  return new ProviderError(
    "Anthropic could not generate a reply. Please try again.",
    502,
  );
};
async function anthropicResponseFailure(response, model) {
  if (response.status === 400) {
    // Anthropic also reports insufficient credits as invalid_request_error/400.
    // Classify the known condition, without exposing arbitrary upstream text.
    try {
      const detail = await response.json();
      if (
        typeof detail?.error?.message === "string" &&
        /credit balance is too low|insufficient (?:api )?credits/i.test(
          detail.error.message,
        )
      )
        return new ProviderError(
          "Your Anthropic API account has insufficient credits. Add API credits in Anthropic’s Plans & Billing, then retry.",
          503,
        );
    } catch {
      // An unreadable error body still gets the safe status-based message.
    }
  }
  return anthropicFailure(response.status, model);
}
const localFailure = (error, model) => {
  if (["TimeoutError", "AbortError"].includes(error?.name))
    return new ProviderError(
      `The local model took too long to respond. It may still be loading ${model}; wait a moment and try again.`,
      504,
    );
  return new ProviderError(
    "Ollama is not responding on this Mac. Start the local Ollama server, then check the connection again.",
    503,
  );
};
export async function getProviderStatus(
  config,
  { fetchImpl = fetch, timeoutMs = 5000, signal } = {},
) {
  signal?.throwIfAborted();
  const operationSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs);
  const base = {
    provider: config.provider,
    ...(config.model ? { model: config.model } : {}),
  };
  if (config.provider === "preview") return { ...base, mode: "preview" };
  if (config.provider === "openai")
    return {
      ...base,
      mode: config.apiKey ? "live" : "unavailable",
      ...(!config.apiKey
        ? {
            error:
              "OpenAI is selected, but its server API key is not configured.",
          }
        : {}),
    };
  if (config.provider === "anthropic") {
    if (!config.apiKey)
      return {
        ...base,
        mode: "unavailable",
        error: "Add your Anthropic API key in Settings to connect Sonnet.",
      };
    try {
      const response = await fetchImpl(
        `https://api.anthropic.com/v1/models/${encodeURIComponent(config.model)}`,
        {
          headers: anthropicHeaders(config),
          signal: operationSignal,
          redirect: "error",
        },
      );
      signal?.throwIfAborted();
      if (!response.ok)
        throw await anthropicResponseFailure(response, config.model);
      const model = await response.json();
      signal?.throwIfAborted();
      if (
        model?.type !== "model" ||
        typeof model.id !== "string" ||
        !model.id.trim()
      )
        throw new ProviderError(
          "Anthropic returned an unreadable model check. Please retry.",
          503,
        );
      if (model.lifecycle === "retired")
        throw new ProviderError(
          "This Anthropic model has retired. Select an available Sonnet model.",
          503,
        );
      if (
        model.capabilities?.thinking?.types?.between_tools?.supported === false
      )
        throw new ProviderError(
          "This model does not support Noor's Sonnet thinking setting. Select claude-sonnet-5-5.",
          503,
        );
      return { ...base, mode: "live" };
    } catch (error) {
      signal?.throwIfAborted();
      return {
        ...base,
        mode: "unavailable",
        error:
          error instanceof ProviderError
            ? error.message
            : operationSignal.aborted
              ? "The Anthropic connection check timed out. Please retry."
              : "Anthropic could not be reached to verify the API key and model. Please retry.",
      };
    }
  }
  try {
    const response = await fetchImpl(`${config.baseUrl}/api/tags`, {
      signal: operationSignal,
      redirect: "error",
    });
    if (!response.ok)
      throw new ProviderError(
        "Ollama could not list its installed models. Check the local server and retry.",
        503,
      );
    const result = await response.json();
    signal?.throwIfAborted();
    const tag = config.model.includes(":")
      ? config.model
      : `${config.model}:latest`;
    const installed =
      Array.isArray(result.models) &&
      result.models.find((model) =>
        [model.name, model.model].some(
          (name) => name === config.model || name === tag,
        ),
      );
    if (!installed)
      return {
        ...base,
        mode: "unavailable",
        error: `${config.model} is not installed in Ollama yet. Finish downloading the model, then check the connection again.`,
      };
    if (
      installed.remote_model ||
      installed.remote_host ||
      /(?:^|[:/.-])cloud(?:$|[:/.-])/i.test(config.model)
    )
      return {
        ...base,
        mode: "unavailable",
        error:
          "Choose a downloaded local Ollama model for practice on this Mac.",
      };
    return { ...base, mode: "live" };
  } catch (error) {
    signal?.throwIfAborted();
    return {
      ...base,
      mode: "unavailable",
      error:
        error instanceof ProviderError
          ? error.message
          : localFailure(error, config.model).message,
    };
  }
}
export async function generateReply(
  config,
  chat,
  {
    fetchImpl = fetch,
    timeoutMs = config.provider === "ollama" ? 120000 : 45000,
    signal,
  } = {},
) {
  signal?.throwIfAborted();
  const operationSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs);
  if (config.provider === "preview")
    throw new ProviderError("Live AI is not selected.", 503);
  if (config.provider === "openai" && !config.apiKey)
    throw new ProviderError(
      "OpenAI is selected, but its server API key is not configured.",
      503,
    );
  if (config.provider === "anthropic" && !config.apiKey)
    throw new ProviderError(
      "Add your Anthropic API key in Settings to connect Sonnet.",
      503,
    );
  const local = config.provider === "ollama";
  const anthropic = config.provider === "anthropic";
  if (local && /(?:^|[:/.-])cloud(?:$|[:/.-])/i.test(config.model))
    throw new ProviderError(
      "Choose a downloaded local Ollama model for practice on this Mac.",
      503,
    );
  let prepared;
  try {
    prepared = prepareTutorRequest(
      chat,
      local ? {} : { byteLimit: 64000, contextByteLimit: 12000 },
    );
  } catch (error) {
    if (error?.status === 413) throw new ProviderError(error.message, 413);
    throw error;
  }
  let response;
  try {
    response = await fetchImpl(
      local
        ? `${config.baseUrl}/api/chat`
        : anthropic
          ? "https://api.anthropic.com/v1/messages"
          : "https://api.openai.com/v1/responses",
      {
        method: "POST",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          ...(anthropic
            ? anthropicHeaders(config)
            : !local
              ? { Authorization: `Bearer ${config.apiKey}` }
              : {}),
        },
        body: JSON.stringify(
          local
            ? {
                model: config.model,
                messages: [
                  { role: "system", content: prepared.instructions },
                  ...prepared.messages,
                ],
                stream: false,
                think: false,
                options: { num_ctx: 16384, num_predict: 500, temperature: 0.4 },
                keep_alive: "10m",
              }
            : anthropic
              ? {
                  model: config.model,
                  max_tokens: 2048,
                  system: prepared.instructions,
                  messages: prepared.messages,
                  thinking: { type: "between_tools" },
                  output_config: { effort: "low" },
                  stream: false,
                }
              : {
                  model: config.model,
                  instructions: prepared.instructions,
                  input: prepared.messages,
                  store: false,
                  max_output_tokens: 900,
                  reasoning: { effort: "low" },
                },
        ),
        signal: operationSignal,
      },
    );
  } catch (error) {
    signal?.throwIfAborted();
    if (local)
      throw localFailure(
        operationSignal.aborted ? operationSignal.reason : error,
        config.model,
      );
    throw new ProviderError(
      ["TimeoutError", "AbortError"].includes(error?.name)
        ? "Noor took too long to reply. Please try again."
        : "The AI service could not connect. Please try again.",
      502,
    );
  }
  signal?.throwIfAborted();
  if (!response.ok && anthropic) {
    const failure = await anthropicResponseFailure(response, config.model);
    signal?.throwIfAborted();
    throw failure;
  }
  if (!response.ok)
    throw new ProviderError(
      local
        ? response.status === 404
          ? `${config.model} is not installed in Ollama. Finish downloading it, then retry.`
          : "Ollama could not generate a reply. Check the local server and try again."
        : "The AI service could not respond. Please check the server configuration and try again.",
      502,
    );
  let result;
  try {
    result = await response.json();
  } catch (error) {
    signal?.throwIfAborted();
    if (operationSignal.aborted) {
      if (local) throw localFailure(operationSignal.reason, config.model);
      throw new ProviderError(
        "Noor took too long to reply. Please try again.",
        502,
      );
    }
    throw new ProviderError(
      "The AI service returned an unreadable reply. Please try again.",
      502,
    );
  }
  signal?.throwIfAborted();
  if (local && result.error)
    throw new ProviderError(
      "Ollama could not generate a reply. Check the local server and try again.",
      502,
    );
  // Native thinking output is deliberately separate; never send it to the learner.
  const content = local
    ? result.message?.content
    : anthropic
      ? Array.isArray(result.content)
        ? result.content
            .filter(
              (block) =>
                block?.type === "text" && typeof block.text === "string",
            )
            .map((block) => block.text)
            .join("\n")
        : ""
      : extractText(result);
  const visible =
    typeof content === "string"
      ? content.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim()
      : "";
  if (!visible)
    throw new ProviderError(
      "Noor returned an empty reply. Please try again.",
      502,
    );
  return {
    content: visible,
    mode: "live",
    provider: config.provider,
    model: config.model,
    ...(prepared.contextLimited ? { contextLimited: true } : {}),
  };
}

// The local model runs one reply at a time. Reject competing requests rather
// than putting stale work in Ollama's queue; cancellation releases the slot.
export function createReplyRunner(config, options = {}) {
  let active = false;
  return async (chat, { signal } = {}) => {
    signal?.throwIfAborted();
    const local = config.provider === "ollama";
    if (local && active)
      throw new ProviderError(
        "Another local reply is running. Wait for it to finish or cancel it, then try again.",
        429,
      );
    if (local) active = true;
    try {
      return await generateReply(config, chat, { ...options, signal });
    } finally {
      if (local) active = false;
    }
  };
}

// IncomingMessage 'close' can mean a fully received POST, so it is deliberately
// not a cancellation signal. An unfinished response closing means the caller left.
export function createClientCancellation(req, res) {
  const controller = new AbortController();
  const abort = () =>
    controller.abort(
      new DOMException("The learner stopped this request.", "AbortError"),
    );
  const close = () => {
    if (!res.writableFinished) abort();
  };
  const dispose = () => {
    req.off("aborted", abort);
    res.off("close", close);
    res.off("finish", dispose);
  };
  req.once("aborted", abort);
  res.once("close", close);
  res.once("finish", dispose);
  if (req.aborted || res.destroyed) abort();
  return { signal: controller.signal, dispose };
}
