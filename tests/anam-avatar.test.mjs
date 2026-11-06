import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createAnamOutputFactory } from "../src/anam-avatar.js";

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
  assert.ok(predicate());
}

function fixture(t) {
  const frames = new Map(),
    timers = new Map(),
    errors = [],
    limits = [],
    changes = [],
    requests = [],
    clients = [],
    gains = [];
  let id = 0,
    now = 0,
    amplitude = 128,
    factoryCalls = 0;
  class Events {
    constructor() {
      this.listeners = new Map();
    }
    addEventListener(name, fn) {
      if (!this.listeners.has(name)) this.listeners.set(name, new Set());
      this.listeners.get(name).add(fn);
    }
    removeEventListener(name, fn) {
      this.listeners.get(name)?.delete(fn);
    }
    emit(name, ...args) {
      for (const fn of this.listeners.get(name) ?? []) fn(...args);
    }
  }
  class Track extends Events {
    constructor(kind) {
      super();
      this.kind = kind;
      this.id = kind;
      this.stops = 0;
    }
    stop() {
      this.stops++;
    }
  }
  class MediaStream {
    constructor(tracks) {
      this.tracks = tracks;
    }
    getTracks() {
      return this.tracks;
    }
    getAudioTracks() {
      return this.tracks.filter((track) => track.kind === "audio");
    }
  }
  const audioTrack = new Track("audio"),
    videoTrack = new Track("video"),
    audioStream = new MediaStream([audioTrack]),
    videoStream = new MediaStream([videoTrack]);
  const video = new Events();
  Object.assign(video, {
    id: "avatar-video",
    paused: true,
    ended: false,
    readyState: 4,
    currentTime: 0,
    muted: false,
  });
  let object = null,
    playbackFailure = false;
  Object.defineProperty(video, "srcObject", {
    get: () => object,
    set: (value) => {
      object = value;
      video.emit("emptied");
    },
  });
  video.play = async () => {
    if (playbackFailure) throw new Error("SECRET_TRANSPORT_URL");
    video.paused = false;
    video.emit("playing");
  };
  video.pause = () => {
    video.paused = true;
    video.emit("pause");
  };
  const context = {
    state: "running",
    createMediaStreamSource() {
      return { connect() {}, disconnect() {} };
    },
    createAnalyser() {
      return {
        fftSize: 512,
        connect() {},
        disconnect() {},
        getByteTimeDomainData(values) {
          values.fill(amplitude);
        },
      };
    },
    createGain() {
      const gain = { gain: { value: 1 }, connect() {}, disconnect() {} };
      gains.push(gain);
      return gain;
    },
    createBufferSource() {
      throw new Error("Local Gemini audio must not be played in avatar mode");
    },
    destination: {},
  };
  const events = {
    SESSION_READY: "ready",
    CONNECTION_CLOSED: "closed",
    MESSAGE_DELIVERY_FAILED: "failed",
    VIDEO_STREAM_STARTED: "video",
    AUDIO_STREAM_STARTED: "audio",
  };
  let streamStart = async (client) => {
    client.emit(events.SESSION_READY);
    client.emit(events.VIDEO_STREAM_STARTED, videoStream);
    video.srcObject = videoStream;
    client.emit(events.AUDIO_STREAM_STARTED, audioStream);
  };
  let fetcher = async () =>
    Response.json({
      sessionToken: "header.payload.signature",
      avatarId: "princess",
      model: "cara-4.1-express",
      maxDurationSeconds: 180,
    });
  let loadFailure = false;
  const loadSdk = async () => {
    if (loadFailure) throw new Error("SECRET_SDK_CONFIGURATION");
    return {
      AnamEvent: events,
      createClient(token, options) {
        factoryCalls++;
        const client = new Events();
        Object.assign(client, {
          token,
          options,
          chunks: [],
          endCalls: 0,
          interrupts: 0,
          stops: 0,
        });
        client.addListener = client.addEventListener;
        client.removeListener = client.removeEventListener;
        client.streamToVideoElement = async (id) => {
          assert.equal(id, video.id);
          return streamStart(client);
        };
        client.createAgentAudioInputStream = (config) => {
          client.config = config;
          return {
            sendAudioChunk(bytes) {
              client.chunks.push(bytes);
            },
            endSequence() {
              client.endCalls++;
            },
          };
        };
        client.interruptPersona = () => {
          client.interrupts++;
        };
        client.stopStreaming = async () => {
          client.stops++;
        };
        clients.push(client);
        return client;
      },
    };
  };
  const environment = {
    crypto: webcrypto,
    MediaStream,
    queueMicrotask,
    performance: { now: () => now },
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
  const controller = new AbortController(),
    level = { current: 0 };
  let adapter;
  const factory = createAnamOutputFactory({
    videoElement: () => video,
    loadSdk,
    environment,
  });
  const start = async () =>
    (adapter = await factory({
      audioContext: context,
      audioLevelRef: level,
      onSpeaking: (value) => changes.push(value),
      onError: (error) => errors.push(error),
      onLimit: () => limits.push(true),
      signal: controller.signal,
    }));
  const frame = (seconds = 1 / 30, advanceMedia = true) => {
    now += seconds * 1000;
    if (advanceMedia) video.currentTime += seconds;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((fn) => fn());
  };
  t.after(() => {
    adapter?.dispose();
    controller.abort();
    assert.equal(frames.size, 0);
    assert.equal(timers.size, 0);
  });
  return {
    start,
    frame,
    controller,
    clients,
    video,
    events,
    level,
    errors,
    limits,
    changes,
    requests,
    gains,
    audioTrack,
    videoTrack,
    frames,
    timers,
    factoryCalls: () => factoryCalls,
    amplitude(value) {
      amplitude = value;
    },
    setFetch(fn) {
      fetcher = fn;
    },
    setStreamStart(fn) {
      streamStart = fn;
    },
    failPlayback() {
      playbackFailure = true;
    },
    failLoad() {
      loadFailure = true;
    },
  };
}

test("Anam receives only a session token, disables its mic, and waits for actual remote media", async (t) => {
  const f = fixture(t),
    adapter = await f.start(),
    client = f.clients[0];
  assert.equal(f.requests[0].url, "/api/avatar/session");
  assert.equal(f.requests[0].options.body, "{}");
  assert.equal(f.requests[0].options.headers.Authorization, undefined);
  assert.equal(client.options.disableInputAudio, true);
  assert.deepEqual(client.options.api.retry, { maxAttempts: 1 });
  assert.equal(client.options.metrics.disableClientMetrics, true);
  assert.deepEqual(client.config, {
    encoding: "pcm_s16le",
    sampleRate: 24000,
    channels: 1,
  });
  assert.equal(adapter.maxDurationSeconds, 180);
  assert.equal(adapter.speaking, false);
  assert.equal(f.level.current, 0);
  assert.equal(f.video.srcObject.getTracks().length, 2);
  assert.ok(
    f.gains.every((gain) => gain.gain.value === 0),
    "Metering cannot become a second audible output",
  );
  assert.ok(!JSON.stringify(adapter.metadata).includes("header.payload"));
});

test("remote RMS and media clock drive speaking rather than queued Gemini chunks", async (t) => {
  const f = fixture(t),
    adapter = await f.start();
  adapter.queue(new Uint8Array([1, 0]), 24000);
  adapter.finishTurn();
  adapter.finishTurn();
  assert.equal(f.clients[0].chunks.length, 1);
  assert.equal(f.clients[0].endCalls, 1);
  assert.equal(adapter.speaking, false);
  f.amplitude(160);
  f.frame();
  assert.equal(adapter.speaking, true);
  assert.ok(f.level.current > 0);
  f.frame(0.25, false);
  assert.equal(adapter.speaking, false);
  assert.equal(f.level.current, 0);
  f.frame();
  assert.equal(adapter.speaking, true);
  f.amplitude(128);
  f.frame();
  assert.equal(adapter.speaking, false);
  assert.equal(adapter.hasPendingAudio(), false);
});

test("barge-in mutes locally, resets the remote sequence and does not replay stale audio", async (t) => {
  const f = fixture(t),
    adapter = await f.start(),
    client = f.clients[0];
  adapter.queue(new Uint8Array([1, 0]));
  f.amplitude(160);
  f.frame();
  assert.equal(adapter.speaking, true);
  adapter.flush();
  assert.equal(f.video.muted, true);
  assert.equal(f.level.current, 0);
  assert.equal(adapter.speaking, false);
  assert.equal(client.interrupts, 1);
  assert.equal(client.endCalls, 1);
  adapter.queue(new Uint8Array([2, 0]));
  f.frame();
  assert.equal(f.video.muted, true);
  assert.equal(f.level.current, 0);
  f.amplitude(128);
  f.frame();
  f.frame(0.11);
  assert.equal(f.video.muted, false);
  f.amplitude(160);
  f.frame();
  assert.equal(adapter.speaking, true);
  adapter.finishTurn();
  adapter.finishTurn();
  assert.equal(client.endCalls, 2);
});

test("waiting and resumed media immediately change speaking without leaking a watchdog", async (t) => {
  const f = fixture(t),
    adapter = await f.start();
  adapter.queue(new Uint8Array([1, 0]));
  f.amplitude(160);
  f.frame();
  f.video.emit("waiting");
  assert.equal(f.level.current, 0);
  assert.equal(adapter.speaking, false);
  assert.ok([...f.timers.values()].some((timer) => timer.ms === 15000));
  f.video.emit("playing");
  f.frame();
  assert.equal(adapter.speaking, true);
  assert.ok(![...f.timers.values()].some((timer) => timer.ms === 15000));
});

for (const event of ["pause", "error", "ended"])
  test(`remote ${event} ends avatar output with a sanitized error`, async (t) => {
    const f = fixture(t),
      adapter = await f.start();
    adapter.queue(new Uint8Array([1, 0]));
    f.amplitude(160);
    f.frame();
    f.video.emit(event);
    assert.equal(adapter.disposed, true);
    assert.equal(f.level.current, 0);
    assert.equal(f.video.muted, true);
    assert.equal(f.video.srcObject, null);
    assert.equal(f.audioTrack.stops, 1);
    assert.equal(f.videoTrack.stops, 1);
    assert.equal(f.clients[0].stops, 1);
    assert.equal(f.errors.length, 1);
    assert.equal(f.frames.size, 0);
  });

test("SDK connection failure never exposes transport details or switches back to local speech", async (t) => {
  const f = fixture(t),
    adapter = await f.start();
  f.clients[0].emit(f.events.CONNECTION_CLOSED, "SECRET_SESSION_TOKEN_URL");
  assert.equal(adapter.disposed, true);
  assert.equal(f.errors.length, 1);
  assert.ok(!f.errors[0].includes("SECRET"));
  assert.equal(f.video.muted, true);
});

test("cancelled token startup cannot initialize a late SDK session", async (t) => {
  const f = fixture(t),
    response = deferred();
  f.setFetch(() => response.promise);
  const starting = f.start();
  await until(() => f.requests.length === 1);
  f.controller.abort();
  await assert.rejects(starting, /could not start/);
  response.resolve(Response.json({ sessionToken: "header.payload.signature" }));
  await tick();
  assert.equal(f.factoryCalls(), 0);
});

test("an SDK startup that finishes after cancellation is stopped again", async (t) => {
  const f = fixture(t),
    pending = deferred();
  f.setStreamStart(() => pending.promise);
  const starting = f.start();
  await until(() => f.clients.length === 1);
  f.controller.abort();
  await assert.rejects(starting, /could not start/);
  assert.equal(f.clients[0].stops, 1);
  pending.resolve();
  await tick();
  assert.equal(f.clients[0].stops, 2);
});

test("autoplay and SDK errors are mapped without raw credential or configuration text", async (t) => {
  const f = fixture(t);
  f.failPlayback();
  await assert.rejects(
    f.start(),
    (error) =>
      error.message.includes("could not start") &&
      !error.message.includes("SECRET"),
  );
});

test("dispose removes media listeners, mutes immediately and ignores stale callbacks", async (t) => {
  const f = fixture(t),
    adapter = await f.start();
  const stalePlaying = [...f.video.listeners.get("playing")][0];
  adapter.queue(new Uint8Array([1, 0]));
  f.amplitude(160);
  f.frame();
  adapter.dispose();
  stalePlaying();
  adapter.dispose();
  assert.equal(f.level.current, 0);
  assert.equal(adapter.speaking, false);
  assert.equal(f.clients[0].stops, 1);
  assert.equal(f.audioTrack.stops, 1);
  assert.equal(f.videoTrack.stops, 1);
  assert.ok(
    [...f.video.listeners.values()].every((listeners) => listeners.size === 0),
  );
});

test("avatar allowance includes setup time and ends normally before its native cap", async (t) => {
  const f = fixture(t),
    adapter = await f.start();
  assert.equal(adapter.getRemainingDurationSeconds(), 178);
  f.frame(7.5);
  assert.equal(adapter.getRemainingDurationSeconds(), 170);
  const deadline = [...f.timers.values()].find((timer) => timer.ms === 178000);
  assert.ok(deadline);
  deadline.fn();
  assert.equal(adapter.disposed, true);
  assert.equal(f.limits.length, 1);
  assert.equal(f.errors.length, 0);
  assert.equal(f.clients[0].stops, 1);
});

test("a native close near the elapsed avatar cap is normal even if its timer callback was delayed", async (t) => {
  const f = fixture(t),
    adapter = await f.start();
  f.frame(179);
  f.clients[0].emit(f.events.CONNECTION_CLOSED);
  assert.equal(adapter.disposed, true);
  assert.equal(f.limits.length, 1);
  assert.equal(f.errors.length, 0);
});
