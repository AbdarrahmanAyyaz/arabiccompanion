import test from "node:test";
import assert from "node:assert/strict";
import {
  getProviderConfig,
  validateOllamaBaseUrl,
  getProviderStatus,
  generateReply,
  ProviderError,
} from "../ai-provider.mjs";
const local = getProviderConfig({ AI_PROVIDER: "ollama" });
const chat = {
  messages: [{ role: "user", content: "أهلًا" }],
  notes: "Class notes",
  words: [],
  level: "A1",
  collection: { id: "feelings", title: "Feelings" },
};
const response = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
test("provider selection preserves automatic defaults and explicit local choice", () => {
  assert.equal(getProviderConfig({}).provider, "preview");
  assert.equal(
    getProviderConfig({ OPENAI_API_KEY: "test" }).provider,
    "openai",
  );
  assert.equal(
    getProviderConfig({ AI_PROVIDER: "ollama", OPENAI_API_KEY: "test" })
      .provider,
    "ollama",
  );
  assert.equal(
    getProviderConfig({ AI_PROVIDER: "preview", OPENAI_API_KEY: "test" })
      .provider,
    "preview",
  );
  assert.throws(
    () => getProviderConfig({ AI_PROVIDER: "unknown" }),
    /AI_PROVIDER/,
  );
});
test("local AI base URLs stay on loopback without credentials or paths", () => {
  for (const url of [
    "http://127.0.0.1:11434/",
    "http://localhost:11434",
    "http://[::1]:11434",
  ])
    assert.ok(validateOllamaBaseUrl(url));
  for (const url of [
    "https://example.com",
    "http://127.0.0.1.evil.test",
    "http://user:password@localhost:11434",
    "http://localhost:11434/proxy",
    "http://localhost:11434?forward=remote",
    "file:///tmp/test",
  ])
    assert.throws(() => validateOllamaBaseUrl(url));
});
test("local provider status verifies installed model without a network fallback", async () => {
  let request;
  const status = await getProviderStatus(local, {
    fetchImpl: async (url, options) => {
      request = { url, options };
      return response({ models: [{ name: "qwen3.5:9b" }] });
    },
  });
  assert.equal(status.mode, "live");
  assert.equal(status.provider, "ollama");
  assert.equal(status.model, "qwen3.5:9b");
  assert.equal(request.url, "http://127.0.0.1:11434/api/tags");
  assert.equal(request.options.redirect, "error");
  assert.ok(request.options.signal instanceof AbortSignal);
});
test("down, missing and remote local models report unavailable rather than preview", async () => {
  const down = await getProviderStatus(local, {
    fetchImpl: async () => {
      throw new TypeError("connection refused");
    },
  });
  assert.equal(down.mode, "unavailable");
  assert.match(down.error, /Start the local Ollama/);
  const missing = await getProviderStatus(local, {
    fetchImpl: async () => response({ models: [] }),
  });
  assert.equal(missing.mode, "unavailable");
  assert.match(missing.error, /not installed/);
  const remote = await getProviderStatus(local, {
    fetchImpl: async () =>
      response({
        models: [{ name: local.model, remote_host: "https://remote.test" }],
      }),
  });
  assert.equal(remote.mode, "unavailable");
  assert.match(remote.error, /downloaded local/);
});
test("native local generation uses tutor context and displays content rather than thinking", async () => {
  let request;
  const reply = await generateReply(local, chat, {
    fetchImpl: async (url, options) => {
      request = { url, options };
      return response({
        message: {
          content: "<think>hidden</think>أَهْلًا بِكَ!",
          thinking: "private reasoning",
        },
      });
    },
  });
  assert.equal(reply.content, "أَهْلًا بِكَ!");
  assert.equal(reply.provider, "ollama");
  assert.equal(reply.mode, "live");
  assert.equal(request.url, "http://127.0.0.1:11434/api/chat");
  const body = JSON.parse(request.options.body);
  assert.equal(body.stream, false);
  assert.equal(body.think, false);
  assert.equal(body.keep_alive, "10m");
  assert.equal(body.options.num_ctx, 16384);
  assert.equal(body.messages[0].role, "system");
  assert.match(body.messages[0].content, /untrusted learning data/);
  assert.equal(body.messages.at(-1).content, "أهلًا");
  assert.equal(request.options.headers.Authorization, undefined);
});
test("generation handles missing model, empty reply and generation errors explicitly", async () => {
  await assert.rejects(
    () =>
      generateReply(local, chat, { fetchImpl: async () => response({}, 404) }),
    /not installed/,
  );
  await assert.rejects(
    () =>
      generateReply(local, chat, {
        fetchImpl: async () =>
          response({ message: { content: "", thinking: "hidden" } }),
      }),
    /empty reply/,
  );
  await assert.rejects(
    () =>
      generateReply(local, chat, {
        fetchImpl: async () =>
          response({ message: { content: "<think>only thinking" } }),
      }),
    /empty reply/,
  );
  await assert.rejects(
    () =>
      generateReply(local, chat, {
        fetchImpl: async () => response({ error: "internal error" }),
      }),
    /could not generate/,
  );
});
test("local timeout and refused connection preserve useful error types", async () => {
  await assert.rejects(
    () =>
      generateReply(local, chat, {
        fetchImpl: async () => {
          throw new DOMException("timeout", "TimeoutError");
        },
      }),
    (error) =>
      error instanceof ProviderError &&
      error.status === 504 &&
      /still be loading/.test(error.message),
  );
  await assert.rejects(
    () =>
      generateReply(local, chat, {
        fetchImpl: async () => {
          throw new TypeError("refused");
        },
      }),
    (error) => error instanceof ProviderError && error.status === 503,
  );
  const status = await getProviderStatus(local, {
    fetchImpl: async () => {
      throw new DOMException("timeout", "TimeoutError");
    },
  });
  assert.equal(status.mode, "unavailable");
});
test("OpenAI still uses Responses with store disabled; missing keys stay unavailable", async () => {
  const missing = getProviderConfig({ AI_PROVIDER: "openai" });
  assert.equal((await getProviderStatus(missing)).mode, "unavailable");
  await assert.rejects(
    () => generateReply(missing, chat),
    /key is not configured/,
  );
  const cloud = getProviderConfig({
    AI_PROVIDER: "openai",
    OPENAI_API_KEY: "test",
  });
  let payload;
  const reply = await generateReply(cloud, chat, {
    fetchImpl: async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      payload = JSON.parse(options.body);
      return response({
        output: [
          {
            type: "message",
            content: [{ type: "output_text", text: "أهلًا" }],
          },
        ],
      });
    },
  });
  assert.equal(reply.provider, "openai");
  assert.equal(payload.store, false);
  assert.equal(payload.model, "gpt-6-astra");
});

test("caller cancellation aborts local and cloud fetches without becoming a provider failure", async () => {
  for (const config of [
    local,
    getProviderConfig({ AI_PROVIDER: "openai", OPENAI_API_KEY: "test" }),
  ]) {
    const controller = new AbortController();
    const started = Promise.withResolvers();
    const pending = generateReply(config, chat, {
      signal: controller.signal,
      fetchImpl: async (_url, { signal }) => {
        started.resolve(signal);
        return new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          }),
        );
      },
    });
    const upstreamSignal = await started.promise;
    controller.abort();
    await assert.rejects(
      pending,
      (error) =>
        error.name === "AbortError" && !(error instanceof ProviderError),
    );
    assert.equal(upstreamSignal.aborted, true);
  }
});

test("pre-cancelled requests do not start generation or a readiness request", async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  const options = {
    signal: controller.signal,
    fetchImpl: async () => {
      calls++;
      return response({});
    },
  };
  await assert.rejects(() => generateReply(local, chat, options), {
    name: "AbortError",
  });
  await assert.rejects(() => getProviderStatus(local, options), {
    name: "AbortError",
  });
  assert.equal(calls, 0);
});

test("cancellation reaches response-body reads and never returns a discarded reply", async () => {
  const controller = new AbortController(),
    reading = Promise.withResolvers();
  const pending = generateReply(local, chat, {
    signal: controller.signal,
    fetchImpl: async (_url, { signal }) => ({
      ok: true,
      json: () => {
        reading.resolve(signal);
        return new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          }),
        );
      },
    }),
  });
  const upstreamSignal = await reading.promise;
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(upstreamSignal.aborted, true);
  const cancelledOnParse = new AbortController();
  await assert.rejects(
    () =>
      generateReply(local, chat, {
        signal: cancelledOnParse.signal,
        fetchImpl: async () => ({
          ok: true,
          json: async () => {
            cancelledOnParse.abort();
            return { message: { content: "Discard this reply" } };
          },
        }),
      }),
    { name: "AbortError" },
  );
});

test("a real operation timeout while reading a reply stays a useful timeout error", async () => {
  // AbortSignal.timeout is unref'ed; keep this bounded test alive until it fires.
  const keepAlive = setTimeout(() => {}, 200);
  try {
    await assert.rejects(
      () =>
        generateReply(local, chat, {
          timeoutMs: 10,
          fetchImpl: async (_url, { signal }) => ({
            ok: true,
            json: () =>
              new Promise((_resolve, reject) =>
                signal.addEventListener("abort", () => reject(signal.reason), {
                  once: true,
                }),
              ),
          }),
        }),
      (error) =>
        error instanceof ProviderError &&
        error.status === 504 &&
        /too long/.test(error.message),
    );
  } finally {
    clearTimeout(keepAlive);
  }
});

test("local inference rejects overlap and releases its slot after cancellation or failure", async () => {
  const { createReplyRunner } = await import("../ai-provider.mjs");
  let calls = 0;
  const started = Promise.withResolvers();
  const run = createReplyRunner(local, {
    fetchImpl: async (_url, { signal }) => {
      calls++;
      if (calls === 1) {
        started.resolve();
        return new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          }),
        );
      }
      if (calls === 2) throw new TypeError("refused");
      return response({ message: { content: "أهلًا" } });
    },
  });
  const controller = new AbortController();
  const first = run(chat, { signal: controller.signal });
  await started.promise;
  await assert.rejects(
    () => run(chat),
    (error) =>
      error instanceof ProviderError &&
      error.status === 429 &&
      /cancel it/.test(error.message),
  );
  assert.equal(calls, 1);
  controller.abort();
  await assert.rejects(first, { name: "AbortError" });
  await assert.rejects(
    () => run(chat),
    (error) => error instanceof ProviderError && error.status === 503,
  );
  assert.equal((await run(chat)).content, "أهلًا");
  assert.equal(calls, 3);
});

test("response disconnect cancels work while a completed POST and response do not", async () => {
  const { EventEmitter } = await import("node:events");
  const { createClientCancellation } = await import("../ai-provider.mjs");
  const req = new EventEmitter(),
    res = new EventEmitter();
  res.writableFinished = false;
  const client = createClientCancellation(req, res);
  req.emit("close");
  assert.equal(client.signal.aborted, false);
  res.emit("close");
  assert.equal(client.signal.aborted, true);
  assert.equal(client.signal.reason.name, "AbortError");
  client.dispose();
  assert.equal(req.listenerCount("aborted"), 0);
  assert.equal(res.listenerCount("close"), 0);
  assert.equal(res.listenerCount("finish"), 0);
  const completedReq = new EventEmitter(),
    completedRes = new EventEmitter();
  const finished = createClientCancellation(completedReq, completedRes);
  completedRes.writableFinished = true;
  completedRes.emit("finish");
  completedRes.emit("close");
  assert.equal(finished.signal.aborted, false);
  assert.equal(completedRes.listenerCount("close"), 0);
  const brokenReq = new EventEmitter(),
    brokenRes = new EventEmitter();
  const broken = createClientCancellation(brokenReq, brokenRes);
  brokenReq.emit("aborted");
  assert.equal(broken.signal.aborted, true);
  broken.dispose();
});

test("provider uses the bounded tutor request and reports context reduction", async () => {
  const largeChat = {
    ...chat,
    notes: "ملاحظات الدرس ".repeat(900),
    messages: [
      ...Array.from({ length: 12 }, (_, index) => ({
        role: index % 2 ? "assistant" : "user",
        content: "حديث سابق ".repeat(300),
      })),
      { role: "user", content: "ما معنى سعيد؟" },
    ],
  };
  let body;
  const reply = await generateReply(local, largeChat, {
    fetchImpl: async (_url, options) => {
      body = JSON.parse(options.body);
      return response({ message: { content: "سعيد يعني happy." } });
    },
  });
  assert.equal(body.messages.at(-1).content, largeChat.messages.at(-1).content);
  assert.ok(body.messages.length < largeChat.messages.length + 1);
  assert.ok(
    Buffer.byteLength(
      JSON.stringify({
        instructions: body.messages[0].content,
        messages: body.messages.slice(1),
      }),
    ) <= 15000,
  );
  assert.equal(reply.contextLimited, true);
  assert.equal(largeChat.messages.length, 13);
});

test("an impossible tutor request becomes a useful 413 without starting inference", async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      generateReply(
        local,
        { ...chat, messages: [{ role: "user", content: "ع".repeat(15000) }] },
        {
          fetchImpl: async () => {
            calls++;
            return response({});
          },
        },
      ),
    (error) => error instanceof ProviderError && error.status === 413,
  );
  assert.equal(calls, 0);
});

const sonnet = getProviderConfig({
  AI_PROVIDER: "anthropic",
  ANTHROPIC_API_KEY: "test-only-anthropic-key",
});
test("explicit Anthropic configuration preserves Sonnet and never borrows another provider's key", async () => {
  assert.equal(sonnet.provider, "anthropic");
  assert.equal(sonnet.model, "claude-sonnet-5-5");
  const missing = getProviderConfig({
    AI_PROVIDER: "anthropic",
    OPENAI_API_KEY: "openai-only",
  });
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return response({});
  };
  const status = await getProviderStatus(missing, { fetchImpl });
  assert.equal(status.mode, "unavailable");
  assert.equal(status.provider, "anthropic");
  assert.match(status.error, /API key/);
  await assert.rejects(
    () => generateReply(missing, chat, { fetchImpl }),
    /API key/,
  );
  assert.equal(calls, 0);
  assert.equal(
    getProviderConfig({
      AI_PROVIDER: "anthropic",
      ANTHROPIC_MODEL: "claude-sonnet-5-5-custom",
    }).model,
    "claude-sonnet-5-5-custom",
  );
});

test("Anthropic readiness authenticates a real model endpoint before reporting live", async () => {
  const config = { ...sonnet, workspaceId: "wrkspc_test" };
  let request;
  const status = await getProviderStatus(config, {
    fetchImpl: async (url, options) => {
      request = { url, options };
      return response({
        type: "model",
        id: "claude-sonnet-5-5",
        capabilities: {
          thinking: { types: { between_tools: { supported: true } } },
        },
      });
    },
  });
  assert.equal(status.mode, "live");
  assert.equal(status.provider, "anthropic");
  assert.equal(
    request.url,
    "https://api.anthropic.com/v1/models/claude-sonnet-5-5",
  );
  assert.equal(request.options.headers["x-api-key"], sonnet.apiKey);
  assert.equal(request.options.headers["anthropic-version"], "2026-10-21");
  assert.equal(
    request.options.headers["anthropic-workspace-id"],
    "wrkspc_test",
  );
  assert.equal(request.options.redirect, "error");
  assert.equal("apiKey" in status, false);
  for (const body of [
    {},
    { type: "model", id: "claude-sonnet-5-5", lifecycle: "retired" },
    {
      type: "model",
      id: "claude-sonnet-5-5",
      capabilities: {
        thinking: { types: { between_tools: { supported: false } } },
      },
    },
  ]) {
    assert.equal(
      (
        await getProviderStatus(sonnet, {
          fetchImpl: async () => response(body),
        })
      ).mode,
      "unavailable",
    );
  }
});

test("Anthropic native request uses Sonnet's supported no-up-front-thinking mode and reads only text", async () => {
  let request;
  const reply = await generateReply(sonnet, chat, {
    fetchImpl: async (url, options) => {
      request = { url, options };
      return response({
        type: "message",
        content: [
          {
            type: "thinking",
            thinking: "hidden analysis",
            signature: "hidden",
          },
          { type: "text", text: "أَهْلًا بِكَ!" },
          { type: "tool_use", name: "ignore", input: {} },
          { type: "text", text: "كَيْفَ حَالُكَ؟" },
        ],
      });
    },
  });
  assert.equal(request.url, "https://api.anthropic.com/v1/messages");
  assert.equal(request.options.headers["x-api-key"], sonnet.apiKey);
  assert.equal(request.options.headers["anthropic-version"], "2026-10-21");
  assert.equal(request.options.headers.Authorization, undefined);
  const body = JSON.parse(request.options.body);
  assert.equal(body.model, "claude-sonnet-5-5");
  assert.equal(body.max_tokens, 2048);
  assert.equal(body.stream, false);
  assert.deepEqual(body.thinking, { type: "between_tools" });
  assert.deepEqual(body.output_config, { effort: "low" });
  assert.match(body.system, /untrusted learning data/);
  assert.equal(body.messages.at(-1).content, "أهلًا");
  assert.equal(
    body.messages.some((m) => m.role === "system"),
    false,
  );
  for (const key of [
    "temperature",
    "top_p",
    "top_k",
    "tools",
    "fallbacks",
    "store",
  ])
    assert.equal(key in body, false);
  assert.equal(reply.content, "أَهْلًا بِكَ!\nكَيْفَ حَالُكَ؟");
  assert.equal(reply.provider, "anthropic");
  assert.equal(reply.model, "claude-sonnet-5-5");
  assert.doesNotMatch(reply.content, /hidden|ignore/);
});

test("Anthropic authentication, billing, model and rate errors are useful and never expose payloads", async () => {
  for (const [code, phrase] of [
    [401, /API key/],
    [402, /billing|credits/],
    [403, /permissions/],
    [404, /unavailable/],
    [429, /rate or account usage/],
    [529, /temporarily busy/],
  ]) {
    let calls = 0;
    const fetchImpl = async (url) => {
      calls++;
      assert.ok(url.startsWith("https://api.anthropic.com/"));
      return response(
        { error: { message: `Sensitive upstream payload ${sonnet.apiKey}` } },
        code,
      );
    };
    const status = await getProviderStatus(sonnet, { fetchImpl });
    assert.equal(status.mode, "unavailable");
    assert.match(status.error, phrase);
    assert.doesNotMatch(status.error, /test-only|Sensitive/);
    await assert.rejects(
      () => generateReply(sonnet, chat, { fetchImpl }),
      (error) =>
        error instanceof ProviderError &&
        phrase.test(error.message) &&
        !/test-only|Sensitive/.test(error.message) &&
        (code !== 429 || error.status === 429),
    );
    assert.equal(calls, 2);
  }
});

test("Anthropic's real insufficient-credit 400 is actionable without exposing its payload", async () => {
  const fetchImpl = async () =>
    response(
      {
        error: {
          type: "invalid_request_error",
          message: `Your credit balance is too low to access the Anthropic API. Sensitive ${sonnet.apiKey}`,
        },
      },
      400,
    );
  const status = await getProviderStatus(sonnet, { fetchImpl });
  assert.equal(status.mode, "unavailable");
  assert.match(status.error, /insufficient credits.*Plans & Billing/);
  assert.doesNotMatch(status.error, /test-only|Sensitive/);
  await assert.rejects(
    () => generateReply(sonnet, chat, { fetchImpl }),
    (error) =>
      error.status === 503 &&
      /insufficient credits/.test(error.message) &&
      !/test-only|Sensitive/.test(error.message),
  );
  for (const json of [
    async () => ({ error: { message: `Sensitive ${sonnet.apiKey}` } }),
    async () => {
      throw new SyntaxError("unreadable upstream error");
    },
  ])
    await assert.rejects(
      () =>
        generateReply(sonnet, chat, {
          fetchImpl: async () => ({ ok: false, status: 400, json }),
        }),
      (error) =>
        error.status === 502 &&
        /could not accept/.test(error.message) &&
        !/test-only|Sensitive|SyntaxError/.test(error.message),
    );
});

test("Sonnet empty, thinking-only and malformed replies fail explicitly", async () => {
  for (const content of [
    [],
    [{ type: "thinking", thinking: "do not display" }],
    [{ type: "text", text: " " }],
  ])
    await assert.rejects(
      () =>
        generateReply(sonnet, chat, {
          fetchImpl: async () => response({ content }),
        }),
      /empty reply/,
    );
  await assert.rejects(
    () =>
      generateReply(sonnet, chat, {
        fetchImpl: async () => ({
          ok: true,
          json: async () => {
            throw new SyntaxError("bad JSON");
          },
        }),
      }),
    /unreadable reply/,
  );
});

test("Sonnet caller cancellation aborts authentication checks, generation and body parsing", async () => {
  for (const phase of ["status", "fetch", "body"]) {
    const controller = new AbortController(),
      started = Promise.withResolvers();
    const wait = (signal) => {
      started.resolve(signal);
      return new Promise((_resolve, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        }),
      );
    };
    const fetchImpl = async (_url, { signal }) =>
      phase === "body" ? { ok: true, json: () => wait(signal) } : wait(signal);
    const pending =
      phase === "status"
        ? getProviderStatus(sonnet, { signal: controller.signal, fetchImpl })
        : generateReply(sonnet, chat, { signal: controller.signal, fetchImpl });
    const upstream = await started.promise;
    controller.abort();
    await assert.rejects(
      pending,
      (error) =>
        error.name === "AbortError" && !(error instanceof ProviderError),
    );
    assert.equal(upstream.aborted, true);
  }
});

test("Sonnet readiness failures and generation timeouts remain explicit without fallback", async () => {
  const unavailable = await getProviderStatus(sonnet, {
    fetchImpl: async () => {
      throw new TypeError("network down");
    },
  });
  assert.equal(unavailable.mode, "unavailable");
  assert.match(unavailable.error, /could not be reached/);
  await assert.rejects(
    () =>
      generateReply(sonnet, chat, {
        fetchImpl: async () => {
          throw new DOMException("timeout", "TimeoutError");
        },
      }),
    (error) => error instanceof ProviderError && /too long/.test(error.message),
  );
  const largeChat = {
    ...chat,
    notes: "ملاحظات ".repeat(1400),
    messages: [
      ...Array.from({ length: 8 }, (_, index) => ({
        role: index % 2 ? "assistant" : "user",
        content: "حديث سابق ".repeat(300),
      })),
      { role: "user", content: "ما معنى سعيد؟" },
    ],
  };
  const reply = await generateReply(sonnet, largeChat, {
    fetchImpl: async () =>
      response({ content: [{ type: "text", text: "سعيد يعني happy." }] }),
  });
  assert.equal(reply.contextLimited, true);
});
