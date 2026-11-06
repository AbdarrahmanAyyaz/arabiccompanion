import { apiFetch } from "./api.js";
const START_ERROR =
  "The animated avatar could not start. Check Anam in Settings and try again.";
const PLAYBACK_ERROR =
  "The animated avatar’s video or audio stopped. Start a new call when it is ready.";

function abortable(promise, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException("Cancelled", "AbortError"));
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve(promise)
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

// The browser receives an ephemeral session token only. Gemini owns microphone
// capture; Anam's synchronized remote video is the sole audible output.
export function createAnamOutputFactory({
  videoElement,
  loadSdk = () => import("@anam-ai/js-sdk"),
  environment = globalThis,
} = {}) {
  return async (options) => {
    const video =
      typeof videoElement === "function" ? videoElement() : videoElement;
    if (!video?.addEventListener) throw new Error(START_ERROR);
    const adapter = new AnamAvatarOutput({
      ...options,
      videoElement: video,
      loadSdk,
      environment,
    });
    return adapter.initialize();
  };
}

export class AnamAvatarOutput {
  constructor({
    videoElement,
    audioContext,
    audioLevelRef,
    onSpeaking = () => {},
    onError = () => {},
    onLimit = () => {},
    signal,
    loadSdk,
    environment = globalThis,
  }) {
    this.video = videoElement;
    this.context = audioContext;
    this.level = audioLevelRef;
    this.onSpeaking = onSpeaking;
    this.onError = onError;
    this.onLimit = onLimit;
    this.parentSignal = signal;
    this.controller = new AbortController();
    this.signal = this.controller.signal;
    this.loadSdk = loadSdk;
    this.env = environment;
    this.fetch =
      environment === globalThis
        ? apiFetch
        : environment.fetch.bind(environment);
    this.clean = [];
    this.remoteStreams = new Set();
    this.sequenceOpen = false;
    this.speaking = false;
    this.disposed = false;
    this.playing = false;
    this.interrupted = false;
    this.mediaTime = -1;
    this.lastAdvance = 0;
    this.ready = new Promise((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    // A later await owns rejection, including failures during token/SDK startup.
    this.ready.catch(() => {});
  }
  listen(target, event, callback) {
    target.addEventListener(event, callback);
    this.clean.push(() => target.removeEventListener(event, callback));
  }
  setSpeaking(value) {
    if (this.speaking === value) return;
    this.speaking = value;
    this.onSpeaking(value);
  }
  silence() {
    this.level.current = 0;
    this.setSpeaking(false);
  }
  fatal() {
    if (this.disposed) return;
    if (
      this.sessionStartedAt !== undefined &&
      this.getRemainingDurationSeconds() <= 0
    ) {
      this.limit();
      return;
    }
    this.rejectReady(new Error(PLAYBACK_ERROR));
    this.dispose();
    this.onError(PLAYBACK_ERROR);
  }
  getRemainingDurationSeconds() {
    if (this.sessionStartedAt === undefined) return this.maxDurationSeconds;
    return Math.max(
      0,
      Math.floor(
        (this.maxDurationSeconds * 1000 -
          2000 -
          (this.env.performance.now() - this.sessionStartedAt)) /
          1000,
      ),
    );
  }
  limit() {
    if (this.disposed) return;
    this.dispose();
    this.onLimit();
  }
  maybeReady() {
    if (this.sessionReady && this.playing && !this.disposed)
      this.resolveReady(this);
  }
  async initialize() {
    const abort = () => this.dispose();
    this.parentSignal.addEventListener("abort", abort, { once: true });
    this.clean.push(() =>
      this.parentSignal.removeEventListener("abort", abort),
    );
    this.startupTimer = this.env.setTimeout(() => this.fatal(), 20000);
    try {
      if (this.parentSignal.aborted) throw new Error(START_ERROR);
      if (!this.video.id)
        this.video.id = `noor-avatar-${this.env.crypto.randomUUID()}`;
      this.video.autoplay = true;
      this.video.playsInline = true;
      this.video.muted = false;
      this.video.volume = 1;
      this.listen(this.video, "playing", () => {
        if (this.disposed) return;
        this.playing = true;
        this.lastAdvance = this.env.performance.now();
        this.env.clearTimeout(this.waitTimer);
        this.waitTimer = undefined;
        this.maybeReady();
      });
      const waiting = () => {
        if (this.disposed) return;
        this.playing = false;
        this.silence();
        if (this.initialized && this.waitTimer === undefined)
          this.waitTimer = this.env.setTimeout(() => this.fatal(), 15000);
      };
      this.listen(this.video, "waiting", waiting);
      this.listen(this.video, "stalled", () => {
        if (this.video.readyState < 3) waiting();
      });
      for (const event of ["pause", "ended", "error", "abort", "emptied"])
        this.listen(this.video, event, () => {
          if (this.initialized && !this.replacingStream) this.fatal();
        });
      const response = await abortable(
        this.fetch("/api/avatar/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
          signal: this.signal,
        }),
        this.signal,
      );
      const payload = await abortable(response.json(), this.signal);
      if (
        !response.ok ||
        typeof payload.sessionToken !== "string" ||
        !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(
          payload.sessionToken,
        )
      )
        throw new Error(START_ERROR);
      this.metadata = {
        provider: "anam",
        model: payload.model,
        avatarId: payload.avatarId,
      };
      this.maxDurationSeconds = Math.max(
        1,
        Math.min(180, Number(payload.maxDurationSeconds) || 180),
      );
      const sdk = await abortable(this.loadSdk(), this.signal);
      if (this.disposed) throw new Error(START_ERROR);
      this.client = sdk.createClient(payload.sessionToken, {
        disableInputAudio: true,
        api: { retry: { maxAttempts: 1 }, requestTimeoutMs: 10000 },
        metrics: {
          disableClientMetrics: true,
          showPeerConnectionStatsReport: false,
        },
      });
      const listen = (event, callback) => {
        if (!event) return;
        this.client.addListener(event, callback);
        this.clean.push(() => this.client.removeListener(event, callback));
      };
      listen(sdk.AnamEvent.SESSION_READY, () => {
        if (!this.disposed) {
          this.sessionReady = true;
          this.maybeReady();
        }
      });
      listen(sdk.AnamEvent.CONNECTION_CLOSED, () => this.fatal());
      listen(sdk.AnamEvent.MESSAGE_DELIVERY_FAILED, () => this.fatal());
      listen(sdk.AnamEvent.VIDEO_STREAM_STARTED, (stream) =>
        this.receiveStream(stream),
      );
      listen(sdk.AnamEvent.AUDIO_STREAM_STARTED, (stream) =>
        this.receiveStream(stream),
      );
      // Anam's engine session starts before WebRTC, microphone permission and
      // Gemini setup complete. Account for that time, rather than restarting
      // the full allowance when the conversation becomes ready.
      this.sessionStartedAt = this.env.performance.now();
      this.limitTimer = this.env.setTimeout(
        () => this.limit(),
        Math.max(0, this.maxDurationSeconds * 1000 - 2000),
      );
      const streaming = Promise.resolve(
        this.client.streamToVideoElement(this.video.id),
      );
      streaming.then(
        () => {
          if (this.disposed) this.stopClient();
        },
        () => {},
      );
      await abortable(streaming, this.signal);
      await abortable(this.ready, this.signal);
      if (this.disposed) throw new Error(START_ERROR);
      this.input = this.client.createAgentAudioInputStream({
        encoding: "pcm_s16le",
        sampleRate: 24000,
        channels: 1,
      });
      this.initialized = true;
      this.env.clearTimeout(this.startupTimer);
      this.schedule();
      return this;
    } catch {
      this.dispose();
      // SDK errors can contain transport credentials. Never propagate their text.
      throw new Error(START_ERROR);
    }
  }
  receiveStream(stream) {
    if (this.disposed) {
      stream?.getTracks().forEach((track) => track.stop());
      return;
    }
    this.remoteStreams.add(stream);
    const audio = stream.getAudioTracks();
    if (audio.length && !this.source) {
      try {
        this.source = this.context.createMediaStreamSource(stream);
        this.analyser = this.context.createAnalyser();
        this.analyser.fftSize = 512;
        this.samples = new Uint8Array(this.analyser.fftSize);
        this.meterSink = this.context.createGain();
        this.meterSink.gain.value = 0;
        this.source.connect(this.analyser);
        this.analyser.connect(this.meterSink);
        this.meterSink.connect(this.context.destination);
      } catch {
        this.fatal();
        return;
      }
    }
    for (const track of stream.getTracks())
      this.listen(track, "ended", () => this.fatal());
    // SDK attaches its video stream after emitting VIDEO_STREAM_STARTED. Merge
    // both remote tracks after that assignment so the browser owns A/V sync.
    this.env.queueMicrotask(() => {
      if (this.disposed) return;
      const tracks = new Map();
      for (const remote of this.remoteStreams)
        for (const track of remote.getTracks()) tracks.set(track.id, track);
      const previous = this.video.srcObject?.getTracks() ?? [];
      if (
        previous.length === tracks.size &&
        previous.every((track) => tracks.get(track.id) === track)
      )
        return;
      this.replacingStream = true;
      this.video.srcObject = new this.env.MediaStream([...tracks.values()]);
      Promise.resolve(this.video.play()).then(
        () => {
          this.replacingStream = false;
        },
        () => this.fatal(),
      );
    });
  }
  schedule() {
    if (this.disposed || this.frame !== undefined) return;
    this.frame = this.env.requestAnimationFrame(() => {
      this.frame = undefined;
      this.sample();
      this.schedule();
    });
  }
  sample() {
    if (this.disposed) return;
    const now = this.env.performance.now();
    const mediaTime = this.video.currentTime;
    if (mediaTime !== this.mediaTime) {
      this.mediaTime = mediaTime;
      this.lastAdvance = now;
    }
    let squared = 0;
    if (this.analyser && this.context.state === "running") {
      this.analyser.getByteTimeDomainData(this.samples);
      for (const value of this.samples) squared += ((value - 128) / 128) ** 2;
    }
    const rms = this.samples ? Math.sqrt(squared / this.samples.length) : 0;
    if (this.interrupted) {
      if (rms < 0.008) {
        this.quietAt ??= now;
        if (now - this.quietAt >= 100 && this.pendingPlayback) {
          this.interrupted = false;
          this.video.muted = false;
        }
      } else this.quietAt = undefined;
    }
    const audible =
      this.playing &&
      !this.video.paused &&
      !this.video.ended &&
      !this.video.muted &&
      this.video.readyState >= 3 &&
      now - this.lastAdvance < 200 &&
      this.context.state === "running";
    this.level.current = audible ? Math.min(1, rms * 4) : 0;
    this.setSpeaking(audible && rms >= 0.008);
    if (this.speaking) {
      this.heardAudio = true;
      this.env.clearTimeout(this.speechTimer);
      this.speechTimer = undefined;
    }
    if (this.heardAudio && rms < 0.008 && !this.sequenceOpen)
      this.pendingPlayback = false;
  }
  queue(bytes, sampleRate = 24000) {
    if (this.disposed) return;
    if (sampleRate !== 24000) throw new Error(PLAYBACK_ERROR);
    try {
      if (!this.sequenceOpen && !this.pendingPlayback) this.heardAudio = false;
      this.input.sendAudioChunk(bytes);
      this.sequenceOpen = true;
      this.pendingPlayback = true;
      if (this.speechTimer === undefined && !this.heardAudio)
        this.speechTimer = this.env.setTimeout(() => this.fatal(), 20000);
    } catch {
      this.fatal();
    }
  }
  finishTurn() {
    if (this.disposed || !this.sequenceOpen) return;
    this.sequenceOpen = false;
    try {
      this.input.endSequence();
    } catch {
      this.fatal();
    }
  }
  flush() {
    if (this.disposed) return;
    this.video.muted = true;
    this.interrupted = true;
    this.quietAt = undefined;
    this.pendingPlayback = false;
    this.heardAudio = false;
    this.silence();
    this.env.clearTimeout(this.speechTimer);
    this.speechTimer = undefined;
    try {
      this.client.interruptPersona();
      this.input.endSequence();
      this.sequenceOpen = false;
    } catch {
      this.fatal();
    }
  }
  hasPendingAudio() {
    return this.pendingPlayback || this.sequenceOpen || this.speaking;
  }
  stopClient() {
    try {
      Promise.resolve(this.client?.stopStreaming()).catch(() => {});
    } catch {
      /* Cleanup never exposes SDK transport details. */
    }
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.controller.abort();
    this.video.muted = true;
    this.silence();
    for (const timer of [
      this.startupTimer,
      this.waitTimer,
      this.speechTimer,
      this.limitTimer,
    ])
      this.env.clearTimeout(timer);
    if (this.frame !== undefined) this.env.cancelAnimationFrame(this.frame);
    this.frame = undefined;
    for (const remove of this.clean.splice(0)) remove();
    this.source?.disconnect();
    this.analyser?.disconnect();
    this.meterSink?.disconnect();
    this.video.pause();
    this.video.srcObject = null;
    const tracks = new Set();
    for (const stream of this.remoteStreams)
      for (const track of stream.getTracks()) tracks.add(track);
    for (const track of tracks) track.stop();
    this.remoteStreams.clear();
    this.stopClient();
  }
}
