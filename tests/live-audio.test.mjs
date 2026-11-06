import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import {
  LiveAudioSession,
  LivePcmPlayer,
  pcm16ToFloat32,
  bytesToBase64,
  base64ToBytes,
} from "../src/live-audio.js";
import { Pcm16Resampler } from "../src/worklets/live-capture.js";

const tick = () => new Promise(setImmediate);
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
async function until(predicate) {
  for (let i = 0; i < 100 && !predicate(); i++) await tick();
  assert.ok(predicate(), "Expected synthetic operation to finish");
}
const pcm = (samples = 480, value = 10000) => {
  const bytes = new Uint8Array(samples * 2),
    view = new DataView(bytes.buffer);
  for (let i = 0; i < samples; i++) view.setInt16(i * 2, value, true);
  return bytes;
};
const audioPart = (samples = 480) => ({
  inlineData: {
    mimeType: "audio/pcm;rate=24000",
    data: bytesToBase64(pcm(samples)),
  },
});

// All audio, media permission, clocks and sockets are synthetic. No microphone or
// Google connection is opened by these protocol/lifecycle regressions.
function fixture(t) {
  const frames = new Map(),
    timers = new Map(),
    contexts = [],
    sockets = [],
    worklets = [],
    requests = [],
    ended = [],
    states = [],
    transcripts = [],
    errors = [],
    interims = [];
  let id = 0,
    mediaCalls = 0;
  const track = {
    enabled: true,
    stops: 0,
    stop() {
      this.stops++;
    },
  };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  let media = async () => stream;
  let fetcher = async (url) => {
    if (url === "/api/live/context")
      return Response.json({
        sourceNotes: { title: "My class", text: "Actual saved notes" },
        notice: "Snapshot",
      });
    return Response.json({
      token: "auth_tokens/synthetic-only",
      model: "gemini-3.8-live",
      setup: { model: "models/gemini-3.8-live" },
      maxDurationSeconds: 600,
      voiceName: "Zephyr",
      expiresAt: new Date(Date.now() + 600000).toISOString(),
      newSessionExpiresAt: new Date(Date.now() + 60000).toISOString(),
    });
  };
  class AudioContext {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 48000;
      this.state = "running";
      this.destination = {};
      this.nodes = [];
      contexts.push(this);
      this.audioWorklet = { addModule: async () => {} };
    }
    async resume() {}
    async close() {
      this.state = "closed";
    }
    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} };
    }
    createAnalyser() {
      return {
        fftSize: 512,
        connect() {},
        disconnect() {},
        getByteTimeDomainData(values) {
          values.fill(160);
        },
      };
    }
    createMediaStreamSource() {
      return { connect() {}, disconnect() {} };
    }
    createBuffer(channels, length, sampleRate) {
      return {
        channels,
        length,
        sampleRate,
        copyToChannel(samples) {
          this.samples = samples;
        },
      };
    }
    createBufferSource() {
      const node = {
        connect() {},
        disconnect() {
          this.disconnected = true;
        },
        start(at) {
          this.at = at;
        },
        stop() {
          this.stopped = true;
        },
      };
      this.nodes.push(node);
      return node;
    }
  }
  class AudioWorkletNode {
    constructor() {
      this.messages = [];
      this.port = {
        postMessage: (value) => this.messages.push(value),
        close: () => {
          this.closed = true;
        },
      };
      worklets.push(this);
    }
    connect() {}
    disconnect() {
      this.disconnected = true;
    }
  }
  class WebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.bufferedAmount = 0;
      this.sent = [];
      sockets.push(this);
    }
    open() {
      this.readyState = 1;
      this.onopen?.();
    }
    send(value) {
      this.sent.push(JSON.parse(value));
    }
    close() {
      this.readyState = 3;
      this.closed = true;
    }
    receive(value) {
      this.onmessage?.({ data: JSON.stringify(value) });
    }
  }
  const environment = {
    AudioContext,
    AudioWorkletNode,
    WebSocket,
    crypto: webcrypto,
    btoa,
    atob,
    navigator: {
      mediaDevices: {
        getUserMedia: () => {
          mediaCalls++;
          return media();
        },
      },
    },
    fetch: (url, options) => {
      requests.push({ url, options });
      return fetcher(url, options);
    },
    requestAnimationFrame(fn) {
      const key = ++id;
      frames.set(key, fn);
      return key;
    },
    cancelAnimationFrame(key) {
      frames.delete(key);
    },
    setTimeout(fn, ms) {
      const key = ++id;
      timers.set(key, { fn, ms });
      return key;
    },
    clearTimeout(key) {
      timers.delete(key);
    },
  };
  const level = { current: 0 };
  const session = new LiveAudioSession({
    environment,
    audioLevelRef: level,
    onState: (state) => states.push(state),
    onTranscript: (rows) => transcripts.push(rows),
    onEnd: (result) => ended.push(result),
    onError: (error) => errors.push(error),
    onInterim: (text) => interims.push(text),
  });
  const frame = (seconds = 0) => {
    if (contexts[0]) contexts[0].currentTime += seconds;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((fn) => fn());
  };
  async function ready(context = {}) {
    const starting = session.start(context);
    await until(() => sockets.length === 1);
    sockets[0].open();
    sockets[0].receive({ setupComplete: {} });
    assert.equal(await starting, true);
    return sockets[0];
  }
  t.after(() => {
    session.end("test-cleanup");
    assert.equal(frames.size, 0);
    assert.equal(timers.size, 0);
    assert.ok(contexts.every((context) => context.state === "closed"));
  });
  return {
    environment,
    session,
    level,
    frame,
    ready,
    track,
    stream,
    contexts,
    sockets,
    worklets,
    requests,
    ended,
    states,
    transcripts,
    errors,
    interims,
    timers,
    frames,
    mediaCalls: () => mediaCalls,
    setMedia(fn) {
      media = fn;
    },
    setFetch(fn) {
      fetcher = fn;
    },
  };
}

test("PCM16 is little-endian, signed, and round-trips binary base64", () => {
  const bytes = new Uint8Array([0, 128, 0, 0, 255, 127]);
  assert.deepEqual([...pcm16ToFloat32(bytes)], [-1, 0, 32767 / 32768]);
  assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes);
  assert.throws(() => pcm16ToFloat32(new Uint8Array(3)), /Invalid PCM/);
});

test("48 kHz capture resamples to exact 40 ms PCM16 frames without a WAV header", () => {
  const resampler = new Pcm16Resampler(48000),
    frames = [];
  resampler.push(new Float32Array(48000).fill(-1), (buffer) =>
    frames.push(buffer),
  );
  assert.equal(frames.length, 25);
  assert.ok(frames.every((frame) => frame.byteLength === 1280));
  assert.equal(new DataView(frames[0]).getInt16(0, true), -32768);
});

test("44.1 kHz fractional resampling is continuous across worklet render quanta", () => {
  const input = Float32Array.from(
    { length: 44100 },
    (_, i) => Math.sin(i * 0.1) * 0.5,
  );
  const whole = [],
    pieces = [],
    first = new Pcm16Resampler(44100),
    second = new Pcm16Resampler(44100);
  first.push(input, (buffer) => whole.push(Buffer.from(buffer)));
  for (let i = 0; i < input.length; i += 128)
    second.push(input.subarray(i, i + 128), (buffer) =>
      pieces.push(Buffer.from(buffer)),
    );
  assert.equal(whole.length, 25);
  assert.deepEqual(Buffer.concat(whole), Buffer.concat(pieces));
});

test("resampler reset discards pre-mute partial audio", () => {
  const resampler = new Pcm16Resampler(48000),
    frames = [];
  resampler.push(new Float32Array(1000).fill(1), (buffer) =>
    frames.push(buffer),
  );
  resampler.reset();
  resampler.push(new Float32Array(1920).fill(0), (buffer) =>
    frames.push(buffer),
  );
  assert.equal(frames.length, 1);
  assert.ok(new Uint8Array(frames[0]).every((value) => value === 0));
});

test("capture worklet downmixes, outputs silence, and tags frames across mute and stop", async () => {
  const posted = [];
  let Processor;
  const worklet = (
    await readFile(
      new URL("../src/worklets/live-capture.js", import.meta.url),
      "utf8",
    )
  ).replaceAll("export class ", "class ");
  vm.runInNewContext(worklet, {
    sampleRate: 48000,
    AudioWorkletProcessor: class {
      constructor() {
        this.port = { postMessage: (data) => posted.push(data) };
      }
    },
    registerProcessor(name, constructor) {
      assert.equal(name, "noor-live-capture");
      Processor = constructor;
    },
  });
  const processor = new Processor();
  const input = [
    [new Float32Array(128).fill(0.5), new Float32Array(128).fill(-0.5)],
  ];
  const output = [[new Float32Array(128).fill(1)]];
  for (let i = 0; i < 15; i++) processor.process(input, output);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].generation, 0);
  assert.ok(new Uint8Array(posted[0].data).every((value) => value === 0));
  assert.ok(output[0][0].every((value) => value === 0));
  processor.port.onmessage({
    data: { type: "mute", muted: true, generation: 1 },
  });
  for (let i = 0; i < 15; i++) processor.process(input, output);
  assert.equal(posted.length, 1);
  processor.port.onmessage({
    data: { type: "mute", muted: false, generation: 2 },
  });
  for (let i = 0; i < 15; i++) processor.process(input, output);
  assert.equal(posted[1].generation, 2);
  processor.port.onmessage({ data: { type: "stop" } });
  assert.equal(processor.process(input, output), false);
});

test("output queue uses actual audio clock, plays every chunk contiguously, and flushes immediately", (t) => {
  const f = fixture(t),
    context = new f.environment.AudioContext(),
    changes = [];
  const player = new LivePcmPlayer(context, {
    environment: f.environment,
    audioLevelRef: f.level,
    onSpeaking: (value) => changes.push(value),
  });
  t.after(() => {
    player.dispose();
    context.close();
  });
  player.queue(pcm());
  player.queue(pcm());
  assert.equal(context.nodes[0].at, 0.01);
  assert.equal(context.nodes[1].at, 0.03);
  assert.equal(player.speaking, false);
  f.frame(0.011);
  assert.equal(player.speaking, true);
  assert.ok(f.level.current > 0);
  const staleEnd = context.nodes[0].onended;
  player.flush();
  assert.equal(f.level.current, 0);
  assert.equal(player.speaking, false);
  assert.ok(context.nodes.every((node) => node.stopped));
  player.queue(pcm());
  staleEnd();
  assert.equal(player.sources.size, 1);
  player.dispose();
  context.close();
  assert.equal(f.frames.size, 0);
  assert.deepEqual(changes, [true, false]);
});

test("session asks for microphone only on start and sends no PCM before setupComplete", async (t) => {
  const f = fixture(t);
  assert.equal(f.mediaCalls(), 0);
  const starting = f.session.start({
    notes: "selected notes",
    level: "A1",
    words: [],
  });
  await until(() => f.sockets.length === 1);
  assert.equal(f.mediaCalls(), 1);
  const socket = f.sockets[0],
    worklet = f.worklets[0];
  assert.match(
    socket.url,
    /BidiGenerateContentConstrained\?access_token=auth_tokens%2F/,
  );
  socket.open();
  assert.deepEqual(socket.sent, [
    { setup: { model: "models/gemini-3.8-live" } },
  ]);
  worklet.port.onmessage({
    data: { type: "pcm", data: pcm().buffer, generation: 0 },
  });
  assert.equal(socket.sent.length, 1);
  socket.receive({ setupComplete: {} });
  assert.equal(await starting, true);
  worklet.port.onmessage({
    data: { type: "pcm", data: pcm().buffer, generation: 0 },
  });
  assert.equal(
    socket.sent.at(-1).realtimeInput.audio.mimeType,
    "audio/pcm;rate=16000",
  );
  assert.equal(
    f.session.records.length,
    0,
    "The app's greeting prompt is not invented user speech",
  );
  assert.equal(JSON.stringify(f.states).includes("auth_tokens"), false);
});

test("every audio part and both transcriptions in an event are processed; generation completion does not cut playback", async (t) => {
  const f = fixture(t),
    socket = await f.ready();
  socket.receive({
    serverContent: {
      inputTranscription: { text: "أنا أتعلم" },
      outputTranscription: { text: "أهلًا بك" },
      modelTurn: {
        parts: [
          audioPart(),
          { text: "internal thought", thought: true },
          audioPart(),
        ],
      },
      generationComplete: true,
      turnComplete: true,
    },
  });
  await f.session.messages;
  assert.equal(f.contexts[0].nodes.length, 2);
  assert.equal(f.session.records.length, 2);
  assert.ok(f.session.records.every((row) => row.finalized));
  f.frame(0.011);
  assert.equal(f.session.phase, "speaking");
  assert.ok(f.level.current > 0);
  f.frame(0.05);
  assert.equal(f.session.phase, "listening");
  assert.equal(f.level.current, 0);
  f.session.end();
  assert.deepEqual(
    f.ended[0].transcript.map((row) => row.text),
    ["أنا أتعلم", "أهلًا بك"],
  );
});

test("barge-in stops and drains queued audio, ignores stale audio in the interruption event, and preserves real transcripts", async (t) => {
  const f = fixture(t),
    socket = await f.ready();
  socket.receive({
    serverContent: {
      outputTranscription: { text: "كان الرد" },
      modelTurn: { parts: [audioPart(24000), audioPart(24000)] },
    },
  });
  await f.session.messages;
  f.frame(0.02);
  assert.equal(f.session.phase, "speaking");
  socket.receive({
    serverContent: {
      interrupted: true,
      inputTranscription: { text: "لحظة" },
      outputTranscription: { text: " مستمرًا" },
      modelTurn: { parts: [audioPart()] },
      turnComplete: true,
    },
  });
  await f.session.messages;
  assert.equal(f.level.current, 0);
  assert.equal(f.session.player.sources.size, 0);
  assert.equal(f.contexts[0].nodes.length, 2);
  assert.ok(f.contexts[0].nodes.every((node) => node.stopped));
  f.session.end();
  assert.equal(f.ended[0].transcript[0].interrupted, true);
  assert.equal(f.ended[0].transcript[1].text, "لحظة");
});

test("only authoritative finalized transcript text is saved, never interim speech, thoughts, audio or credentials", async (t) => {
  const f = fixture(t),
    socket = await f.ready();
  socket.receive({
    serverContent: {
      interimInputTranscription: { text: "speculative" },
      inputTranscription: { text: "confirmed" },
      outputTranscription: { text: "unfinished reply" },
      modelTurn: { parts: [{ text: "reasoning", thought: true }, audioPart()] },
    },
  });
  await f.session.messages;
  f.session.end("route-change");
  f.session.end("user");
  assert.equal(f.ended.length, 1);
  assert.deepEqual(
    f.ended[0].transcript.map((row) => row.text),
    ["confirmed"],
  );
  assert.ok(f.interims.includes("speculative"));
  const saved = JSON.stringify(f.ended);
  assert.ok(
    !/speculative|reasoning|unfinished reply|auth_tokens|inlineData/.test(
      saved,
    ),
  );
  assert.equal(f.track.stops, 1);
  assert.ok(f.sockets[0].closed);
  assert.ok(f.worklets[0].closed);
  assert.equal(f.level.current, 0);
});

test("mute ends the input stream and epoch-gates stale worklet frames after unmute", async (t) => {
  const f = fixture(t),
    socket = await f.ready(),
    emit = (generation) =>
      f.worklets[0].port.onmessage({
        data: { type: "pcm", data: pcm().buffer, generation },
      });
  emit(0);
  const before = socket.sent.length;
  f.session.setMuted(true);
  assert.equal(f.track.enabled, false);
  assert.deepEqual(socket.sent.at(-1), {
    realtimeInput: { audioStreamEnd: true },
  });
  emit(0);
  assert.equal(socket.sent.length, before + 1);
  f.session.setMuted(false);
  assert.equal(f.track.enabled, true);
  emit(0);
  assert.equal(socket.sent.length, before + 1);
  emit(2);
  assert.equal(socket.sent.length, before + 2);
});

test("cancel during permission closes a late stream and cannot create a socket or export audio", async (t) => {
  const f = fixture(t),
    permission = deferred();
  f.setMedia(() => permission.promise);
  const starting = f.session.start();
  await until(() => f.mediaCalls() === 1);
  f.session.end("user");
  assert.equal(await starting, false);
  permission.resolve(f.stream);
  await tick();
  assert.equal(f.track.stops, 1);
  assert.equal(f.sockets.length, 0);
  assert.equal(f.requests.length, 0);
});

test("cancelled credential fetch cannot open a late authenticated socket", async (t) => {
  const f = fixture(t),
    token = deferred();
  f.setFetch(() => token.promise);
  const starting = f.session.start();
  await until(() => f.requests.length === 1);
  f.session.end("route-change");
  assert.equal(await starting, false);
  token.resolve(
    Response.json({
      token: "auth_tokens/late",
      setup: { model: "models/gemini-3.8-live" },
    }),
  );
  assert.equal(await starting, false);
  assert.equal(f.sockets.length, 0);
  assert.equal(f.track.stops, 1);
});

test("socket failure closes playback and stale messages cannot resurrect the session", async (t) => {
  const f = fixture(t),
    socket = await f.ready();
  const staleMessage = socket.onmessage;
  socket.receive({
    serverContent: { modelTurn: { parts: [audioPart(24000)] } },
  });
  await f.session.messages;
  f.frame(0.02);
  socket.onerror({ message: "private URL or token must not be displayed" });
  staleMessage({
    data: JSON.stringify({
      serverContent: {
        modelTurn: { parts: [audioPart()] },
        inputTranscription: { text: "late speech" },
      },
    }),
  });
  await f.session.messages;
  assert.equal(f.session.phase, "error");
  assert.equal(f.level.current, 0);
  assert.equal(f.track.stops, 1);
  assert.equal(f.ended.length, 1);
  assert.equal(f.ended[0].transcript.length, 0);
  assert.ok(!f.errors.some((message) => message.includes("private URL")));
});

test("the call duration deadline ends capture and invokes onEnd once", async (t) => {
  const f = fixture(t);
  await f.ready();
  const timer = [...f.timers.values()].find(
    (item) => item.ms >= 590000 && item.ms <= 600000,
  );
  timer.fn();
  f.session.end();
  assert.equal(f.ended.length, 1);
  assert.equal(f.ended[0].reason, "time-limit");
  assert.equal(f.track.stops, 1);
});

test("a timed-out lookup returns an explicit unavailable result instead of leaving the model waiting", async (t) => {
  const f = fixture(t),
    socket = await f.ready(),
    pending = deferred();
  f.setFetch(() => pending.promise);
  socket.receive({
    toolCall: {
      functionCalls: [
        { id: "timeout", name: "lookup_class_notes", args: { query: "class" } },
      ],
    },
  });
  await f.session.messages;
  const timer = [...f.timers.values()].find((item) => item.ms === 8000);
  timer.fn();
  await until(() => socket.sent.some((message) => message.toolResponse));
  const response = socket.sent.find((message) => message.toolResponse)
    .toolResponse.functionResponses[0];
  assert.equal(response.id, "timeout");
  assert.match(response.response.notice, /could not be retrieved/);
  pending.resolve(Response.json({ sourceNotes: { text: "stale" } }));
  await tick();
  assert.equal(socket.sent.filter((message) => message.toolResponse).length, 1);
});

test("expired ephemeral token is rejected without opening a socket", async (t) => {
  const f = fixture(t);
  f.setFetch(async () =>
    Response.json({
      token: "auth_tokens/expired",
      setup: { model: "models/gemini-3.8-live" },
      newSessionExpiresAt: "2000-01-01T00:00:00Z",
    }),
  );
  assert.equal(await f.session.start(), false);
  assert.equal(f.sockets.length, 0);
  assert.equal(f.track.stops, 1);
  assert.match(f.errors[0], /expired/);
});

test("truncated class context stays explicitly marked in the session request", async (t) => {
  const f = fixture(t);
  await f.ready({
    notes: "clipped notes",
    contextLimited: true,
    model: "untrusted override",
  });
  const body = JSON.parse(
    f.requests.find((request) => request.url === "/api/live/session").options
      .body,
  );
  assert.equal(body.contextLimited, true);
  assert.equal(body.notes, "clipped notes");
  assert.equal(body.model, undefined);
});

for (const prefix of ["AQ.", "AIza"]) {
  test(`raw ${prefix} credentials cannot be sent to a Live WebSocket`, async (t) => {
    const f = fixture(t);
    f.setFetch(async () =>
      Response.json({
        token: `${prefix}synthetic-not-a-real-key`,
        setup: { model: "models/gemini-3.8-live" },
      }),
    );
    assert.equal(await f.session.start(), false);
    assert.equal(f.sockets.length, 0);
    assert.equal(f.track.stops, 1);
    assert.equal(f.ended.length, 1);
    assert.match(f.errors[0], /credentials could not be verified/);
    assert.equal(
      JSON.stringify(f.errors).includes("synthetic-not-a-real-key"),
      false,
    );
  });
}

test("socket error and output context interruption immediately stop all audio and microphone resources", async (t) => {
  const f = fixture(t),
    socket = await f.ready();
  socket.receive({
    serverContent: { modelTurn: { parts: [audioPart(24000)] } },
  });
  await f.session.messages;
  f.frame(0.02);
  f.contexts[0].state = "suspended";
  f.contexts[0].onstatechange();
  assert.equal(f.session.phase, "error");
  assert.equal(f.level.current, 0);
  assert.equal(f.track.stops, 1);
  assert.ok(f.contexts[0].nodes.every((node) => node.stopped));
  assert.equal(socket.onmessage, null);
  assert.equal(f.worklets[0].port.onmessage, null);
});

test("session duration and goAway close cleanly without hidden reconnects", async (t) => {
  const f = fixture(t),
    socket = await f.ready();
  assert.ok(
    [...f.timers.values()].some(
      (timer) => timer.ms >= 590000 && timer.ms <= 600000,
    ),
  );
  socket.receive({ goAway: { timeLeft: "2s" } });
  await f.session.messages;
  const timer = [...f.timers.values()].find((item) => item.ms === 2000);
  assert.ok(timer);
  timer.fn();
  assert.equal(f.ended[0].reason, "server-limit");
  assert.equal(f.sockets.length, 1);
  assert.equal(f.track.stops, 1);
});

test("input backpressure closes the session instead of accumulating delayed microphone audio", async (t) => {
  const f = fixture(t),
    socket = await f.ready();
  socket.bufferedAmount = 129 * 1024;
  f.worklets[0].port.onmessage({
    data: { type: "pcm", data: pcm().buffer, generation: 0 },
  });
  assert.equal(f.session.phase, "error");
  assert.equal(f.track.stops, 1);
  assert.match(f.errors[0], /too slow/);
});

test("lookup tools keep matching IDs and cancelled lookups cannot respond into a later turn", async (t) => {
  const f = fixture(t),
    socket = await f.ready();
  socket.receive({
    toolCall: {
      functionCalls: [
        { id: "one", name: "lookup_class_notes", args: { query: "verbs" } },
        { id: "two", name: "lookup_class_notes", args: { query: "pronouns" } },
      ],
    },
  });
  await f.session.messages;
  await until(
    () => socket.sent.filter((message) => message.toolResponse).length === 2,
  );
  assert.deepEqual(
    socket.sent
      .filter((message) => message.toolResponse)
      .map((message) => message.toolResponse.functionResponses[0].id),
    ["one", "two"],
  );
  const pending = deferred();
  f.setFetch(() => pending.promise);
  socket.receive({
    toolCall: {
      functionCalls: [
        { id: "cancel", name: "lookup_class_notes", args: { query: "lesson" } },
      ],
    },
  });
  await f.session.messages;
  socket.receive({ toolCallCancellation: { ids: ["cancel"] } });
  await f.session.messages;
  pending.resolve(Response.json({ sourceNotes: { text: "late notes" } }));
  await tick();
  assert.equal(socket.sent.filter((message) => message.toolResponse).length, 2);
});

test("external avatar output owns all Gemini audio, turn completion and the shorter call limit", async (t) => {
  const f = fixture(t),
    chunks = [];
  let finishCount = 0,
    disposed = 0,
    sequenceOpen = false,
    speakChanged;
  const output = {
    speaking: false,
    maxDurationSeconds: 180,
    metadata: { provider: "anam", model: "cara-4.1-express" },
    queue(bytes) {
      chunks.push(bytes);
      sequenceOpen = true;
    },
    flush() {
      sequenceOpen = false;
    },
    finishTurn() {
      if (sequenceOpen) {
        finishCount++;
        sequenceOpen = false;
      }
    },
    dispose() {
      disposed++;
    },
  };
  f.session.outputFactory = async (options) => {
    assert.equal(f.mediaCalls(), 0);
    speakChanged = options.onSpeaking;
    return output;
  };
  const socket = await f.ready();
  assert.equal(f.session.metadata.maxDurationSeconds, 180);
  socket.receive({
    serverContent: {
      modelTurn: { parts: [audioPart(), audioPart()] },
      generationComplete: true,
    },
  });
  socket.receive({ serverContent: { turnComplete: true } });
  await f.session.messages;
  assert.equal(chunks.length, 2);
  assert.equal(
    f.contexts[0].nodes.length,
    0,
    "External AV must never be doubled by local Gemini PCM playback",
  );
  assert.equal(finishCount, 1);
  assert.notEqual(f.session.phase, "speaking");
  output.speaking = true;
  speakChanged();
  assert.equal(f.session.phase, "speaking");
  f.session.end();
  assert.equal(disposed, 1);
});

test("cancelled avatar initialization cannot open a microphone and disposes a late adapter", async (t) => {
  const f = fixture(t),
    pending = deferred();
  let disposed = 0,
    initializing = false;
  f.session.outputFactory = () => {
    initializing = true;
    return pending.promise;
  };
  const starting = f.session.start();
  await until(() => initializing);
  f.session.end("route-change");
  assert.equal(await starting, false);
  pending.resolve({
    dispose() {
      disposed++;
    },
  });
  await tick();
  assert.equal(disposed, 1);
  assert.equal(f.mediaCalls(), 0);
  assert.equal(f.sockets.length, 0);
});

test("external output startup failures are explicit and sanitized with no native audio fallback", async (t) => {
  const f = fixture(t);
  f.session.outputFactory = () => {
    throw new Error("SECRET_SDK_TOKEN_URL");
  };
  assert.equal(await f.session.start(), false);
  assert.equal(f.mediaCalls(), 0);
  assert.equal(f.sockets.length, 0);
  assert.equal(f.contexts[0].nodes.length, 0);
  assert.equal(f.errors.length, 1);
  assert.match(f.errors[0], /animated avatar could not start/);
  assert.ok(!f.errors[0].includes("SECRET"));
});

test("Gemini setup uses the avatar's remaining allowance and normal limit callback", async (t) => {
  const f = fixture(t);
  let remaining = 170,
    onLimit,
    disposed = 0;
  f.session.outputFactory = async (options) => {
    onLimit = options.onLimit;
    return {
      speaking: false,
      maxDurationSeconds: 180,
      getRemainingDurationSeconds: () => remaining,
      queue() {},
      flush() {},
      dispose() {
        disposed++;
      },
    };
  };
  const starting = f.session.start();
  await until(() => f.sockets.length === 1);
  remaining = 137;
  f.sockets[0].open();
  f.sockets[0].receive({ setupComplete: {} });
  assert.equal(await starting, true);
  assert.equal(f.session.metadata.maxDurationSeconds, 137);
  assert.ok([...f.timers.values()].some((timer) => timer.ms === 137000));
  onLimit();
  assert.equal(f.session.phase, "ended");
  assert.equal(f.ended[0].reason, "time-limit");
  assert.equal(f.errors.length, 0);
  assert.equal(disposed, 1);
});
