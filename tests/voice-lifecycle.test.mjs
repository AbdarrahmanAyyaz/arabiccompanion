import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

// Run the actual hook with deterministic hook/media doubles. These checks cover
// async ownership and cleanup; they do not replace browser audio integration QA.
const source =
  (await readFile(new URL("../src/voice.js", import.meta.url), "utf8"))
    .replace(
      /^import \{ apiFetch \} from "\.\/api\.js";\r?\n/m,
      "const apiFetch = (...args) => fetch(...args);\n",
    )
    .replace(
      /^import[^\n]+\n/m,
      "const {useCallback,useEffect,useRef,useState}=hooks;\n",
    )
    .replace("export function useTutorVoice", "function useTutorVoice") +
  "\nglobalThis.useTutorVoice=useTutorVoice;";
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
const tick = () => new Promise(setImmediate);
async function until(predicate) {
  for (let i = 0; i < 20 && !predicate(); i++) await tick();
  assert.ok(predicate(), "Mock operation did not reach the expected phase");
}

function harness(t) {
  const cells = [],
    effects = [],
    urls = new Set(),
    frames = new Map(),
    timers = new Map(),
    audios = [],
    contexts = [],
    recorders = [],
    requests = [],
    notices = [],
    utterances = [];
  let cursor = 0,
    sequence = 0,
    getMediaCalls = 0,
    browserSpeechCalls = 0;
  let fetcher = async () =>
    new Response(new Blob(["wav"], { type: "audio/wav" }), {
      headers: { "Content-Type": "audio/wav" },
    });
  let media = async () => ({ getTracks: () => [track] });
  let play = async (audio) => {
    audio.paused = false;
    audio.onplaying?.();
  };
  const track = {
    stops: 0,
    stop() {
      this.stops++;
    },
  };
  const same = (a, b) =>
    a?.length === b?.length && a.every((v, i) => Object.is(v, b[i]));
  const hooks = {
    useState(initial) {
      const i = cursor++;
      if (!cells[i])
        cells[i] = {
          value: typeof initial === "function" ? initial() : initial,
        };
      return [
        cells[i].value,
        (value) => {
          cells[i].value =
            typeof value === "function" ? value(cells[i].value) : value;
        },
      ];
    },
    useRef(value) {
      const i = cursor++;
      return (cells[i] ??= { current: value });
    },
    useCallback(fn, deps) {
      const i = cursor++;
      if (!cells[i] || !same(cells[i].deps, deps)) cells[i] = { fn, deps };
      return cells[i].fn;
    },
    useEffect(fn, deps) {
      const i = cursor++;
      if (!cells[i] || !same(cells[i].deps, deps)) {
        const old = cells[i];
        cells[i] = { deps };
        effects.push(() => {
          old?.cleanup?.();
          cells[i].cleanup = fn();
        });
      }
    },
  };
  class Audio {
    constructor(url) {
      this.url = url;
      this.paused = true;
      this.ended = false;
      this.readyState = 4;
      audios.push(this);
    }
    async play() {
      return play(this);
    }
    pause() {
      this.paused = true;
    }
    removeAttribute() {}
    load() {}
  }
  class AudioContext {
    constructor() {
      this.state = "running";
      this.destination = {};
      contexts.push(this);
    }
    async resume() {}
    async close() {
      this.state = "closed";
    }
    createAnalyser() {
      return {
        fftSize: 512,
        connect() {},
        disconnect() {},
        getByteTimeDomainData(a) {
          a.fill(160);
        },
      };
    }
    createMediaElementSource() {
      return { connect() {}, disconnect() {} };
    }
  }
  class MediaRecorder {
    static isTypeSupported(type) {
      return type.startsWith("audio/webm");
    }
    constructor(stream, { mimeType }) {
      this.stream = stream;
      this.mimeType = mimeType;
      this.state = "inactive";
      recorders.push(this);
    }
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      queueMicrotask(() => {
        this.ondataavailable?.({ data: new Blob(["recorded audio"]) });
        this.onstop?.();
      });
    }
  }
  class FileReader {
    readAsDataURL(blob) {
      blob.arrayBuffer().then((data) => {
        if (this.cancelled) return;
        this.result = `data:${blob.type};base64,${Buffer.from(data).toString("base64")}`;
        this.onload?.();
      });
    }
    abort() {
      this.cancelled = true;
      this.onabort?.();
    }
  }
  const context = vm.createContext({
    hooks,
    Blob,
    Response,
    AbortController,
    DOMException,
    Uint8Array,
    crypto: webcrypto,
    FileReader,
    Audio,
    MediaRecorder,
    console,
    URL: {
      createObjectURL() {
        const url = `blob:${++sequence}`;
        urls.add(url);
        return url;
      },
      revokeObjectURL(url) {
        urls.delete(url);
      },
    },
    window: {
      AudioContext,
      speechSynthesis: {
        getVoices: () => [],
        speak(utterance) {
          browserSpeechCalls++;
          utterances.push(utterance);
        },
        cancel() {},
      },
    },
    SpeechSynthesisUtterance: class {
      constructor(text) {
        this.text = text;
      }
    },
    navigator: {
      mediaDevices: {
        getUserMedia: async () => {
          getMediaCalls++;
          return media();
        },
      },
    },
    requestAnimationFrame(fn) {
      const id = ++sequence;
      frames.set(id, fn);
      return id;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
    setTimeout(fn, ms) {
      const id = ++sequence;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    fetch: async (url, options) => {
      requests.push({ url, options });
      return fetcher(url, options);
    },
  });
  vm.runInContext(source, context);
  const props = {
    health: { provider: "gemini", mode: "live" },
    notify: (message) => notices.push(message),
  };
  function render() {
    cursor = 0;
    const value = context.useTutorVoice(props);
    effects.splice(0).forEach((effect) => effect());
    return value;
  }
  const unmount = () => cells.forEach((cell) => cell?.cleanup?.());
  t.after(() => {
    unmount();
    assert.equal(urls.size, 0, "Audio Blob URLs must be released");
    assert.equal(frames.size, 0, "Audio metering frames must be cancelled");
    assert.equal(timers.size, 0, "Voice deadlines must be cleared");
    assert.ok(
      contexts.every((context) => context.state === "closed"),
      "Audio contexts must close",
    );
  });
  const frame = () => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((fn) => fn());
  };
  return {
    render,
    unmount,
    frame,
    urls,
    frames,
    timers,
    audios,
    contexts,
    recorders,
    requests,
    track,
    notices,
    props,
    utterances,
    getMediaCalls: () => getMediaCalls,
    browserSpeechCalls: () => browserSpeechCalls,
    setFetch(fn) {
      fetcher = fn;
    },
    setMedia(fn) {
      media = fn;
    },
    setPlay(fn) {
      play = fn;
    },
  };
}

test("Gemini playback drives RMS and explicit stop releases audio resources without opening a microphone", async (t) => {
  const h = harness(t);
  let voice = h.render();
  assert.equal(h.getMediaCalls(), 0);
  assert.equal(await voice.speak("أَهْلًا"), true);
  voice = h.render();
  assert.equal(voice.speaking, true);
  assert.equal(voice.preparing, false);
  h.frame();
  assert.ok(voice.audioLevelRef.current > 0);
  voice.stopSpeaking();
  voice = h.render();
  assert.equal(voice.speaking, false);
  assert.equal(voice.audioLevelRef.current, 0);
  assert.equal(h.urls.size, 0);
  assert.equal(h.frames.size, 0);
  assert.ok(h.contexts.every((item) => item.state === "closed"));
  h.unmount();
});
test("a slower superseded synthesis cannot replace the current clip", async (t) => {
  const h = harness(t),
    first = deferred();
  let calls = 0;
  h.setFetch(async () =>
    ++calls === 1
      ? first.promise
      : new Response(new Blob(["new"], { type: "audio/wav" })),
  );
  const voice = h.render(),
    old = voice.speak("old");
  await tick();
  await voice.speak("new");
  first.resolve(new Response(new Blob(["old"], { type: "audio/wav" })));
  await old;
  assert.equal(h.audios.length, 1);
  assert.equal(h.urls.size, 1);
  assert.equal(h.contexts[0].state, "closed");
  h.unmount();
  assert.equal(h.urls.size, 0);
});
test("Gemini errors remain explicit and never fall back to browser speech", async (t) => {
  const h = harness(t);
  h.setFetch(async () =>
    Response.json({ error: "Gemini unavailable" }, { status: 503 }),
  );
  let voice = h.render();
  assert.equal(await voice.speak("test"), false);
  voice = h.render();
  assert.match(voice.error, /Gemini unavailable/);
  assert.equal(h.browserSpeechCalls(), 0);
  assert.equal(voice.preparing, false);
  h.unmount();
});
test("recording stops microphone tracks and returns a review-only transcript with normalized MIME", async (t) => {
  const h = harness(t);
  h.setFetch(async (url, options) => {
    assert.equal(url, "/api/voice/transcribe");
    assert.equal(JSON.parse(options.body).mimeType, "audio/webm");
    return Response.json({ text: "أَنَا أَتَعَلَّمُ" });
  });
  let voice = h.render();
  await voice.startRecording();
  voice = h.render();
  assert.equal(voice.recording, true);
  assert.equal(h.getMediaCalls(), 1);
  voice.stopRecording();
  await tick();
  await tick();
  voice = h.render();
  assert.equal(h.track.stops, 1);
  assert.equal(voice.transcribing, false);
  assert.equal(voice.transcript.text, "أَنَا أَتَعَلَّمُ");
  assert.equal(h.requests.length, 1);
  voice.consumeTranscript();
  assert.equal(h.render().transcript, null);
  h.unmount();
});
test("cancelling microphone permission closes a stream that arrives later", async (t) => {
  const h = harness(t),
    permission = deferred();
  h.setMedia(() => permission.promise);
  const voice = h.render(),
    starting = voice.startRecording();
  voice.cancelRecording();
  const lateTrack = {
    stopped: false,
    stop() {
      this.stopped = true;
    },
  };
  permission.resolve({ getTracks: () => [lateTrack] });
  assert.equal(await starting, false);
  assert.equal(lateTrack.stopped, true);
  assert.equal(h.requests.length, 0);
  h.unmount();
});
test("cancelled transcription cannot publish a late transcript", async (t) => {
  const h = harness(t),
    response = deferred();
  h.setFetch(() => response.promise);
  let voice = h.render();
  await voice.startRecording();
  voice.stopRecording();
  await tick();
  voice.cancelRecording();
  response.resolve(Response.json({ text: "late transcript" }));
  await tick();
  voice = h.render();
  assert.equal(voice.transcript, null);
  assert.equal(voice.transcribing, false);
  assert.ok(h.requests[0].options.signal.aborted);
  h.unmount();
});
test("recording stops automatically after sixty seconds", async (t) => {
  const h = harness(t);
  let voice = h.render();
  await voice.startRecording();
  const limit = [...h.timers.values()].find((timer) => timer.ms === 60000);
  assert.ok(limit);
  limit.fn();
  await tick();
  await tick();
  assert.equal(h.track.stops, 1);
  h.unmount();
});
test("recording rejects audio beyond five MiB without sending it", async (t) => {
  const h = harness(t);
  const voice = h.render();
  await voice.startRecording();
  h.recorders[0].ondataavailable({
    data: new Blob([new Uint8Array(5 * 1024 * 1024 + 1)]),
  });
  assert.match(h.render().error, /5 MB/);
  assert.equal(h.track.stops, 1);
  assert.equal(h.requests.length, 0);
  h.unmount();
});
test("mouth activity follows playing events and closes through waiting and buffered stalls", async (t) => {
  const h = harness(t);
  h.setPlay(async (audio) => {
    audio.paused = false;
  });
  let voice = h.render();
  await voice.speak("waiting for actual playing event");
  voice = h.render();
  assert.equal(voice.speaking, false);
  assert.equal(voice.preparing, true);
  assert.equal(voice.audioLevelRef.current, 0);
  const audio = h.audios[0];
  audio.onplaying();
  voice = h.render();
  assert.equal(voice.speaking, true);
  h.frame();
  assert.ok(voice.audioLevelRef.current > 0);
  audio.onwaiting();
  assert.equal(voice.audioLevelRef.current, 0);
  h.frame();
  voice = h.render();
  assert.equal(voice.speaking, false);
  assert.equal(voice.preparing, true);
  assert.equal(voice.audioLevelRef.current, 0);
  audio.onplaying();
  audio.readyState = 4;
  audio.onstalled();
  assert.equal(h.render().speaking, true);
  audio.readyState = 2;
  audio.onstalled();
  assert.equal(h.render().speaking, false);
  audio.readyState = 4;
  audio.onplaying();
  audio.ended = true;
  audio.onended();
  voice = h.render();
  assert.equal(voice.speaking, false);
  assert.equal(voice.preparing, false);
  assert.equal(voice.audioLevelRef.current, 0);
  assert.equal(h.urls.size, 0);
  assert.equal(h.frames.size, 0);
  assert.equal(h.contexts[0].state, "closed");
  h.unmount();
});
test("AudioContext suspension silences animation until actual playback resumes", async (t) => {
  const h = harness(t);
  let voice = h.render();
  await voice.speak("context interruption");
  h.frame();
  const context = h.contexts[0];
  context.state = "suspended";
  context.onstatechange();
  voice = h.render();
  assert.equal(voice.audioLevelRef.current, 0);
  assert.equal(voice.speaking, false);
  assert.equal(voice.preparing, true);
  context.state = "running";
  context.onstatechange();
  voice = h.render();
  assert.equal(voice.speaking, true);
  h.frame();
  assert.ok(voice.audioLevelRef.current > 0);
  voice.stopSpeaking();
  h.unmount();
});
test("a pending play promise is released by the playback deadline", async (t) => {
  const h = harness(t),
    pending = deferred();
  h.setPlay(() => pending.promise);
  let voice = h.render();
  const start = voice.speak("blocked pending playback");
  await until(() => h.audios.length === 1);
  assert.equal(h.render().speaking, false);
  const timeout = [...h.timers.values()].find((item) => item.ms === 15000);
  assert.ok(timeout);
  timeout.fn();
  voice = h.render();
  assert.equal(voice.speaking, false);
  assert.equal(voice.preparing, false);
  assert.equal(voice.audioLevelRef.current, 0);
  assert.equal(h.urls.size, 0);
  assert.equal(h.frames.size, 0);
  assert.equal(h.contexts[0].state, "closed");
  assert.match(voice.error, /playback did not resume/);
  pending.resolve();
  assert.equal(await start, false);
  h.unmount();
});
for (const event of ["onpause", "onerror", "onabort", "onemptied"]) {
  test(`audio ${event.slice(2)} immediately silences the character signal and releases playback`, async (t) => {
    const h = harness(t);
    let voice = h.render();
    await voice.speak(event);
    h.frame();
    assert.ok(voice.audioLevelRef.current > 0);
    h.audios[0][event]();
    voice = h.render();
    assert.equal(voice.speaking, false);
    assert.equal(voice.preparing, false);
    assert.equal(voice.audioLevelRef.current, 0);
    assert.equal(h.urls.size, 0);
    assert.equal(h.frames.size, 0);
    assert.equal(h.contexts[0].state, "closed");
    h.unmount();
  });
}
test("stale playback event callbacks cannot silence or restart a newer clip", async (t) => {
  const h = harness(t);
  let voice = h.render();
  await voice.speak("old");
  const oldWaiting = h.audios[0].onwaiting,
    oldPlaying = h.audios[0].onplaying;
  await voice.speak("new");
  h.frame();
  voice = h.render();
  const level = voice.audioLevelRef.current;
  oldWaiting();
  oldPlaying();
  assert.equal(h.render().speaking, true);
  assert.equal(voice.audioLevelRef.current, level);
  h.unmount();
});
test("cancelled synthesis cannot start audio when its response arrives", async (t) => {
  const h = harness(t),
    pending = deferred();
  h.setFetch(() => pending.promise);
  let voice = h.render();
  const start = voice.speak("cancel synthesis");
  await tick();
  voice.stopSpeaking();
  pending.resolve(new Response(new Blob(["late wav"], { type: "audio/wav" })));
  assert.equal(await start, false);
  assert.equal(h.audios.length, 0);
  assert.equal(h.contexts[0].state, "closed");
  assert.equal(h.render().preparing, false);
  h.unmount();
});
test("unmount immediately silences playback and releases its resources", async (t) => {
  const h = harness(t);
  let voice = h.render();
  await voice.speak("route-like cleanup");
  h.frame();
  assert.ok(voice.audioLevelRef.current > 0);
  h.unmount();
  assert.equal(voice.audioLevelRef.current, 0);
  assert.equal(h.urls.size, 0);
  assert.equal(h.frames.size, 0);
  assert.equal(h.contexts[0].state, "closed");
});
test("browser speech animates only after start and closes on pause", async (t) => {
  const h = harness(t);
  h.props.health = { provider: "browser", mode: "browser" };
  let voice = h.render();
  await voice.speak("browser onset");
  voice = h.render();
  assert.equal(voice.speaking, false);
  assert.equal(voice.preparing, true);
  const utterance = h.utterances[0];
  assert.equal(utterance.rate, 0.75);
  assert.equal(utterance.text, "browser onset");
  utterance.onstart();
  voice = h.render();
  assert.equal(voice.speaking, true);
  assert.equal(voice.audioLevelRef.current, 0);
  utterance.onpause();
  voice = h.render();
  assert.equal(voice.speaking, false);
  assert.equal(voice.preparing, false);
  h.unmount();
});
test("browser speech that never starts is released after its deadline", async (t) => {
  const h = harness(t);
  h.props.health = { provider: "browser", mode: "browser" };
  let voice = h.render();
  await voice.speak("never starts");
  [...h.timers.values()].find((item) => item.ms === 15000).fn();
  voice = h.render();
  assert.equal(voice.preparing, false);
  assert.equal(voice.speaking, false);
  assert.match(voice.error, /did not start/);
  h.unmount();
});
