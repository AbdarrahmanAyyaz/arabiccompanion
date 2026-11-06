import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "./api.js";

// Protocol: https://aistudio.google.com/docs/live-api/get-started-websocket
// Authentication: https://aistudio.google.com/docs/live-api/ephemeral-tokens
const LIVE_SOCKET =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const MAX_CALL_SECONDS = 600;
const MAX_TRANSCRIPT_CHARACTERS = 24000;
const MAX_BUFFERED_INPUT = 128 * 1024;

export function pcm16ToFloat32(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (data.byteLength % 2) throw new Error("Invalid PCM audio");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const output = new Float32Array(data.byteLength / 2);
  for (let i = 0; i < output.length; i++)
    output[i] = view.getInt16(i * 2, true) / 32768;
  return output;
}

export function bytesToBase64(bytes, encode = globalThis.btoa) {
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let text = "";
  for (let i = 0; i < input.length; i += 8192)
    text += String.fromCharCode(...input.subarray(i, i + 8192));
  return encode(text);
}

export function base64ToBytes(value, decode = globalThis.atob) {
  if (typeof value !== "string" || value.length > 2 * 1024 * 1024)
    throw new Error("Invalid audio chunk");
  const binary = decode(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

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

function stopStream(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}

export class LivePcmPlayer {
  constructor(
    context,
    { audioLevelRef, onSpeaking = () => {}, environment = globalThis },
  ) {
    this.context = context;
    this.environment = environment;
    this.level = audioLevelRef;
    this.onSpeaking = onSpeaking;
    this.sources = new Set();
    this.nextTime = context.currentTime;
    this.generation = 0;
    this.speaking = false;
    this.disposed = false;
    this.gain = context.createGain();
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 512;
    this.samples = new Uint8Array(this.analyser.fftSize);
    this.gain.connect(this.analyser);
    this.analyser.connect(context.destination);
  }
  queue(bytes, sampleRate = 24000) {
    if (this.disposed) return;
    if (sampleRate !== 24000) throw new Error("Unsupported live audio rate");
    const samples = pcm16ToFloat32(bytes);
    if (!samples.length) return;
    const start = Math.max(this.context.currentTime + 0.01, this.nextTime);
    const finish = start + samples.length / sampleRate;
    if (finish - this.context.currentTime > 60)
      throw new Error("Live audio queue is too long");
    const buffer = this.context.createBuffer(1, samples.length, sampleRate);
    buffer.copyToChannel(samples, 0);
    const node = this.context.createBufferSource();
    node.buffer = buffer;
    node.connect(this.gain);
    const entry = { node, start, finish, generation: this.generation };
    this.sources.add(entry);
    this.nextTime = finish;
    node.onended = () => {
      if (entry.generation !== this.generation || this.disposed) return;
      node.disconnect();
      this.sources.delete(entry);
      this.refresh();
    };
    try {
      node.start(start);
    } catch (failure) {
      this.sources.delete(entry);
      node.disconnect();
      throw failure;
    }
    this.schedule();
  }
  setSpeaking(value) {
    if (this.speaking === value) return;
    this.speaking = value;
    this.onSpeaking(value);
  }
  refresh() {
    if (this.disposed) return;
    const now = this.context.currentTime;
    for (const entry of this.sources) {
      if (entry.finish <= now) {
        entry.node.onended = null;
        entry.node.disconnect();
        this.sources.delete(entry);
      }
    }
    const playing =
      this.context.state === "running" &&
      [...this.sources].some(
        (entry) => entry.start <= now && entry.finish > now,
      );
    let squared = 0;
    if (playing) {
      this.analyser.getByteTimeDomainData(this.samples);
      for (const value of this.samples) squared += ((value - 128) / 128) ** 2;
    }
    this.level.current = playing
      ? Math.min(1, Math.sqrt(squared / this.samples.length) * 4)
      : 0;
    this.setSpeaking(playing);
  }
  schedule() {
    if (this.frame !== undefined || this.disposed) return;
    this.frame = this.environment.requestAnimationFrame(() => {
      this.frame = undefined;
      this.refresh();
      if (this.sources.size) this.schedule();
    });
  }
  flush() {
    this.generation++;
    if (this.frame !== undefined)
      this.environment.cancelAnimationFrame(this.frame);
    this.frame = undefined;
    for (const { node } of this.sources) {
      node.onended = null;
      try {
        node.stop();
      } catch {
        /* A source can already have ended. */
      }
      node.disconnect();
    }
    this.sources.clear();
    this.nextTime = this.context.currentTime;
    this.level.current = 0;
    this.setSpeaking(false);
  }
  dispose() {
    if (this.disposed) return;
    this.flush();
    this.disposed = true;
    this.gain.disconnect();
    this.analyser.disconnect();
  }
}

export class LiveAudioSession {
  constructor({
    onState = () => {},
    onTranscript = () => {},
    onInterim = () => {},
    onEnd = () => {},
    onError = () => {},
    audioLevelRef = { current: 0 },
    environment = globalThis,
    outputFactory,
  } = {}) {
    this.env = environment;
    this.fetch =
      environment === globalThis
        ? apiFetch
        : environment.fetch.bind(environment);
    this.callbacks = { onState, onTranscript, onInterim, onEnd, onError };
    this.level = audioLevelRef;
    this.outputFactory = outputFactory;
    this.abort = new AbortController();
    this.tools = new Map();
    this.toolCount = 0;
    this.records = [];
    this.phase = "idle";
    this.ended = false;
    this.muted = false;
    this.ready = false;
    this.captureGeneration = 0;
    this.generating = false;
    this.messages = Promise.resolve();
    this.id = environment.crypto.randomUUID();
  }
  phaseChanged(phase) {
    if (this.ended && !["ended", "error"].includes(phase)) return;
    if (phase === this.phase) return;
    this.phase = phase;
    this.callbacks.onState({
      phase,
      muted: this.muted,
      session: this.metadata ? { ...this.metadata } : null,
    });
  }
  updatePhase() {
    if (!this.ready || this.ended) return;
    this.phaseChanged(
      this.player?.speaking
        ? "speaking"
        : this.generating
          ? "thinking"
          : "listening",
    );
  }
  send(message) {
    if (this.ended || this.socket?.readyState !== 1) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }
  publish() {
    this.callbacks.onTranscript(this.records.map((record) => ({ ...record })));
  }
  append(role, text) {
    if (typeof text !== "string" || !text) return;
    const count = this.records.reduce(
      (total, record) => total + record.text.length,
      0,
    );
    if (
      count + text.length > MAX_TRANSCRIPT_CHARACTERS ||
      this.records.length > 300
    ) {
      this.fail(
        "This call’s transcript is full. Start a new call to keep talking.",
      );
      return;
    }
    const key = role === "user" ? "userTurn" : "assistantTurn";
    let record = this.records.find((item) => item.id === this[key]);
    if (!record) {
      record = {
        id: this.env.crypto.randomUUID(),
        role,
        text: "",
        at: new Date().toISOString(),
        finalized: role === "user",
      };
      this[key] = record.id;
      this.records.push(record);
    }
    record.text += text;
    this.publish();
  }
  finalizeAssistant(interrupted = false) {
    const record = this.records.find((item) => item.id === this.assistantTurn);
    if (record) {
      record.finalized = true;
      if (interrupted) record.interrupted = true;
    }
    this.assistantTurn = null;
    this.publish();
  }
  fail(message) {
    if (this.ended) return;
    this.callbacks.onError(message);
    this.end("error", message);
  }
  async start(context = {}) {
    if (this.phase !== "idle" || this.ended) return false;
    this.phaseChanged("starting");
    this.startupTimer = this.env.setTimeout(
      () => this.fail("The call could not start in time. Please try again."),
      45000,
    );
    try {
      const Context = this.env.AudioContext || this.env.webkitAudioContext;
      if (
        !Context ||
        !this.env.AudioWorkletNode ||
        !this.env.navigator?.mediaDevices?.getUserMedia
      )
        throw new Error(
          "This browser does not support live audio calls. Try a current browser on this Mac.",
        );
      this.context = new Context({ latencyHint: "interactive" });
      await abortable(this.context.resume(), this.abort.signal);
      if (this.context.state !== "running")
        throw new Error(
          "Audio could not start. Click Start call again to allow playback.",
        );
      if (this.outputFactory) {
        const output = Promise.resolve()
          .then(() =>
            this.outputFactory({
              audioContext: this.context,
              audioLevelRef: this.level,
              onSpeaking: () => this.updatePhase(),
              onError: () =>
                this.fail(
                  "The animated avatar could not continue. Check its connection and start a new call.",
                ),
              onLimit: () => this.end("time-limit"),
              signal: this.abort.signal,
            }),
          )
          .catch(() => {
            throw new Error(
              "The animated avatar could not start. Check its connection and try again.",
            );
          });
        output.then(
          (adapter) => {
            if (this.ended) adapter?.dispose();
          },
          () => {},
        );
        this.player = await abortable(output, this.abort.signal);
        if (this.ended) return false;
        if (
          !this.player ||
          !["queue", "flush", "dispose"].every(
            (method) => typeof this.player[method] === "function",
          )
        )
          throw new Error(
            "The animated avatar could not start. Check its connection and try again.",
          );
      }
      const permission = this.env.navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
        video: false,
      });
      permission.then(
        (stream) => {
          if (this.ended) stopStream(stream);
        },
        () => {},
      );
      this.stream = await abortable(permission, this.abort.signal);
      if (this.ended) return false;
      for (const track of this.stream.getAudioTracks())
        track.onended = () =>
          this.fail(
            "The microphone disconnected. Start a new call when it is ready.",
          );
      await abortable(
        this.context.audioWorklet.addModule(
          new URL("./worklets/live-capture.js", import.meta.url),
        ),
        this.abort.signal,
      );
      if (this.ended) return false;
      this.player ??= new LivePcmPlayer(this.context, {
        audioLevelRef: this.level,
        environment: this.env,
        onSpeaking: () => this.updatePhase(),
      });
      this.input = this.context.createMediaStreamSource(this.stream);
      this.worklet = new this.env.AudioWorkletNode(
        this.context,
        "noor-live-capture",
        { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] },
      );
      this.silent = this.context.createGain();
      this.silent.gain.value = 0;
      this.input.connect(this.worklet);
      this.worklet.connect(this.silent);
      this.silent.connect(this.context.destination);
      this.worklet.port.onmessage = ({ data }) => {
        if (
          this.ended ||
          !this.ready ||
          this.muted ||
          data?.type !== "pcm" ||
          data.generation !== this.captureGeneration
        )
          return;
        if (this.socket.bufferedAmount > MAX_BUFFERED_INPUT) {
          this.fail(
            "The live connection is too slow for clear conversation. Please start a new call.",
          );
          return;
        }
        try {
          this.send({
            realtimeInput: {
              audio: {
                data: bytesToBase64(data.data, this.env.btoa),
                mimeType: "audio/pcm;rate=16000",
              },
            },
          });
        } catch {
          this.fail(
            "The microphone stream could not be sent. Please try a new call.",
          );
        }
      };
      this.worklet.onprocessorerror = () =>
        this.fail("Microphone audio was interrupted. Please start a new call.");
      this.context.onstatechange = () => {
        if (!this.ended && this.ready && this.context.state !== "running") {
          this.player.flush();
          this.fail(
            "Audio playback was interrupted. Start a new call when you are ready.",
          );
        }
      };
      const selected = Object.fromEntries(
        [
          "notes",
          "words",
          "level",
          "learningEvidence",
          "collection",
          "contextLimited",
        ]
          .filter((key) => context[key] !== undefined)
          .map((key) => [key, context[key]]),
      );
      const response = await abortable(
        this.fetch("/api/live/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(selected),
          signal: this.abort.signal,
        }),
        this.abort.signal,
      );
      const payload = await abortable(
        response.json().catch(() => null),
        this.abort.signal,
      );
      if (this.ended) return false;
      if (!response.ok)
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error.slice(0, 400)
            : "The live service could not start. Check Gemini voice in Settings.",
        );
      if (
        typeof payload?.token !== "string" ||
        !/^auth_tokens\/[^\s?#]+$/.test(payload.token) ||
        payload.token.length > 16384 ||
        !payload.setup?.model
      )
        throw new Error("The live session credentials could not be verified.");
      if (
        [payload.expiresAt, payload.newSessionExpiresAt].some(
          (time) =>
            time &&
            (!Number.isFinite(Date.parse(time)) ||
              Date.parse(time) <= Date.now()),
        )
      )
        throw new Error(
          "The live session expired before it could connect. Please start a new call.",
        );
      const seconds = Math.max(
        1,
        Math.min(
          MAX_CALL_SECONDS,
          Number(payload.maxDurationSeconds) || MAX_CALL_SECONDS,
          Number(this.player.maxDurationSeconds) || MAX_CALL_SECONDS,
          payload.expiresAt
            ? Math.max(
                1,
                Math.floor(
                  (Date.parse(payload.expiresAt) - Date.now()) / 1000,
                ) - 1,
              )
            : MAX_CALL_SECONDS,
        ),
      );
      this.metadata = {
        id: this.id,
        provider: "gemini-live",
        model: payload.model,
        voiceName: payload.voiceName,
        maxDurationSeconds: seconds,
        contextLimited: payload.contextLimited === true,
        expiresAt: payload.expiresAt,
        ...(this.player.metadata ? { avatar: this.player.metadata } : {}),
      };
      this.phaseChanged("connecting");
      const setupReady = new Promise((resolve) => {
        this.connected = resolve;
      });
      this.socket = new this.env.WebSocket(
        `${LIVE_SOCKET}?access_token=${encodeURIComponent(payload.token)}`,
      );
      this.socket.binaryType = "arraybuffer";
      this.socket.onopen = () => {
        if (!this.ended) this.send({ setup: payload.setup });
      };
      this.socket.onmessage = ({ data }) => {
        this.messages = this.messages
          .then(async () => {
            if (this.ended) return;
            const text =
              typeof data === "string"
                ? data
                : data instanceof ArrayBuffer
                  ? new TextDecoder().decode(data)
                  : await data.text();
            if (this.ended) return;
            if (text.length > 4 * 1024 * 1024)
              throw new Error("Invalid live event");
            this.handleMessage(JSON.parse(text));
          })
          .catch(() => {
            if (!this.ended)
              this.fail(
                "The live connection sent an unreadable response. Please start a new call.",
              );
          });
      };
      this.socket.onerror = () =>
        this.fail(
          "The live connection failed. Check your connection and try a new call.",
        );
      this.socket.onclose = () => {
        if (!this.ended)
          this.fail(
            "The live connection ended. Your finalized transcript is kept for review.",
          );
      };
      await abortable(setupReady, this.abort.signal);
      return !this.ended;
    } catch (failure) {
      if (!this.ended)
        this.fail(
          failure.name === "NotAllowedError"
            ? "Microphone access was not granted. Allow it in your browser to start a call."
            : failure.name === "NotFoundError"
              ? "No microphone was found. Connect one to start a call."
              : failure instanceof TypeError
                ? "Noor’s live service could not be reached. Please try again."
                : failure.message ||
                  "The call could not start. Please try again.",
        );
      return false;
    }
  }
  handleMessage(message) {
    if (this.ended) return;
    if (message.error) {
      this.fail(
        "The live service rejected the session. Check Gemini voice settings and try again.",
      );
      return;
    }
    if (message.setupComplete && !this.ready) {
      const remaining = this.player.getRemainingDurationSeconds?.();
      if (Number.isFinite(remaining)) {
        if (remaining <= 0) {
          this.end("time-limit");
          return;
        }
        this.metadata.maxDurationSeconds = Math.min(
          this.metadata.maxDurationSeconds,
          remaining,
        );
      }
      this.ready = true;
      this.startedAt = new Date().toISOString();
      this.metadata.startedAt = this.startedAt;
      this.env.clearTimeout(this.startupTimer);
      this.callTimer = this.env.setTimeout(
        () => this.end("time-limit"),
        this.metadata.maxDurationSeconds * 1000,
      );
      this.connected?.(true);
      this.connected = null;
      this.phaseChanged("listening");
      this.send({
        realtimeInput: {
          text: "ابدئي بتحية قصيرة ودافئة بالفصحى، ثم اسأليني عمّا أحب الحديث عنه اليوم. لا تفترضي أنني قلت شيئًا بعد.",
        },
      });
    }
    if (message.voiceActivity?.type === "ACTIVITY_START") {
      this.userTurn = null;
      this.generating = false;
      this.updatePhase();
    }
    if (message.voiceActivity?.type === "ACTIVITY_END") {
      this.generating = true;
      this.updatePhase();
    }
    const content = message.serverContent;
    if (content) {
      if (content.interrupted) {
        this.generating = false;
        this.player.flush();
      }
      if (content.inputTranscription?.text) {
        this.append("user", content.inputTranscription.text);
        this.callbacks.onInterim("");
      }
      if (content.interimInputTranscription?.text)
        this.callbacks.onInterim(content.interimInputTranscription.text);
      if (content.outputTranscription?.text)
        this.append("assistant", content.outputTranscription.text);
      if (this.ended) return;
      for (const part of content.modelTurn?.parts ?? []) {
        if (part.inlineData?.data && !content.interrupted) {
          if (!/^audio\/pcm(?:;|$)/i.test(part.inlineData.mimeType ?? ""))
            continue;
          const rate = Number(
            /rate=(\d+)/i.exec(part.inlineData.mimeType)?.[1] || 24000,
          );
          this.player.queue(
            base64ToBytes(part.inlineData.data, this.env.atob),
            rate,
          );
          this.generating = true;
        }
      }
      if (
        content.interrupted ||
        content.generationComplete ||
        content.turnComplete
      ) {
        if (!content.interrupted) this.player.finishTurn?.();
        this.finalizeAssistant(content.interrupted === true);
      }
      if (
        content.turnComplete ||
        content.waitingForInput ||
        content.interrupted
      ) {
        this.generating = false;
        this.userTurn = null;
      }
      this.updatePhase();
    }
    for (const id of message.toolCallCancellation?.ids ?? []) {
      this.tools.get(id)?.abort();
      this.tools.delete(id);
    }
    for (const call of message.toolCall?.functionCalls ?? [])
      void this.runTool(call);
    if (message.goAway) {
      const seconds = Number.parseFloat(message.goAway.timeLeft ?? "0");
      if (!Number.isFinite(seconds) || seconds <= 0) this.end("server-limit");
      else {
        this.env.clearTimeout(this.goAwayTimer);
        this.goAwayTimer = this.env.setTimeout(
          () => this.end("server-limit"),
          Math.min(seconds, MAX_CALL_SECONDS) * 1000,
        );
      }
    }
  }
  async runTool(call) {
    if (this.ended || !call?.id || this.tools.has(call.id)) return;
    const controller = new AbortController();
    this.tools.set(call.id, controller);
    this.toolCount++;
    const timeout = this.env.setTimeout(() => controller.abort(), 8000);
    let result;
    try {
      if (
        this.tools.size > 4 ||
        this.toolCount > 20 ||
        call.name !== "lookup_class_notes" ||
        typeof call.args?.query !== "string" ||
        call.args.query.length > 500
      )
        throw new Error("Unavailable lookup");
      const response = await abortable(
        this.fetch("/api/live/context", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: call.args.query }),
          signal: controller.signal,
        }),
        controller.signal,
      );
      if (!response.ok) throw new Error("Lookup unavailable");
      result = await abortable(response.json(), controller.signal);
    } catch {
      result = {
        notice:
          "Class notes could not be retrieved. Continue without inventing their contents.",
      };
    } finally {
      this.env.clearTimeout(timeout);
    }
    if (!this.ended && this.tools.get(call.id) === controller)
      this.send({
        toolResponse: {
          functionResponses: [
            { id: call.id, name: call.name, response: result },
          ],
        },
      });
    if (this.tools.get(call.id) === controller) this.tools.delete(call.id);
  }
  setMuted(value) {
    if (this.ended || !this.ready) return false;
    this.muted = Boolean(value);
    this.captureGeneration++;
    this.stream?.getAudioTracks().forEach((track) => {
      track.enabled = !this.muted;
    });
    this.worklet?.port.postMessage({
      type: "mute",
      muted: this.muted,
      generation: this.captureGeneration,
    });
    if (this.muted) this.send({ realtimeInput: { audioStreamEnd: true } });
    this.callbacks.onState({
      phase: this.phase,
      muted: this.muted,
      session: { ...this.metadata },
    });
    return this.muted;
  }
  toggleMute() {
    return this.setMuted(!this.muted);
  }
  end(reason = "user", error = "") {
    if (this.ended) return;
    this.ended = true;
    this.abort.abort();
    for (const timer of [this.startupTimer, this.callTimer, this.goAwayTimer])
      this.env.clearTimeout(timer);
    for (const controller of this.tools.values()) controller.abort();
    this.tools.clear();
    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onerror = null;
      this.socket.onclose = null;
      try {
        this.socket.close(1000, "Call ended");
      } catch {
        /* A connecting socket can already be closing. */
      }
      this.socket = null;
    }
    if (this.player?.hasPendingAudio?.() || this.player?.sources?.size) {
      const lastAssistant = this.records.findLast(
        (record) => record.role === "assistant",
      );
      if (lastAssistant) lastAssistant.interrupted = true;
    }
    this.player?.dispose();
    this.level.current = 0;
    if (this.worklet) {
      this.worklet.port.onmessage = null;
      this.worklet.onprocessorerror = null;
      this.worklet.port.postMessage({ type: "stop" });
      this.worklet.port.close?.();
      this.worklet.disconnect();
    }
    this.input?.disconnect();
    this.silent?.disconnect();
    for (const track of this.stream?.getTracks() ?? []) track.onended = null;
    stopStream(this.stream);
    this.stream = null;
    if (this.context) {
      this.context.onstatechange = null;
      if (this.context.state !== "closed") this.context.close().catch(() => {});
    }
    this.player = null;
    this.input = null;
    this.silent = null;
    this.worklet = null;
    this.context = null;
    this.callbacks.onInterim("");
    this.phaseChanged(error ? "error" : "ended");
    const endedAt = new Date().toISOString();
    const finalized = this.records
      .filter((record) => record.finalized && record.text.trim())
      .map(({ finalized: _finalized, ...record }) => ({
        ...record,
        text: record.text.trim(),
      }));
    this.callbacks.onEnd({
      ...this.metadata,
      id: this.id,
      provider: "gemini-live",
      startedAt: this.startedAt ?? endedAt,
      endedAt,
      durationMs: this.startedAt
        ? Date.parse(endedAt) - Date.parse(this.startedAt)
        : 0,
      reason,
      transcript: finalized,
    });
  }
}

export function useLiveConversation({ onEnd, notify, outputFactory } = {}) {
  const [state, setState] = useState({
    phase: "idle",
    muted: false,
    session: null,
  });
  const [error, setError] = useState("");
  const [transcript, setTranscript] = useState([]);
  const [interimTranscript, setInterimTranscript] = useState("");
  const activeSession = useRef(null);
  const callbacks = useRef({ onEnd, notify, outputFactory });
  const mounted = useRef(false);
  const audioLevelRef = useRef(0);
  useEffect(() => {
    callbacks.current = { onEnd, notify, outputFactory };
  }, [onEnd, notify, outputFactory]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      activeSession.current?.end("unmount");
      activeSession.current = null;
    };
  }, []);
  const start = useCallback(async (context = {}) => {
    if (activeSession.current && !activeSession.current.ended) return false;
    setError("");
    setTranscript([]);
    setInterimTranscript("");
    const current = () => mounted.current && activeSession.current === session;
    const session = new LiveAudioSession({
      audioLevelRef,
      outputFactory: callbacks.current.outputFactory,
      onState: (next) => {
        if (current()) setState(next);
      },
      onTranscript: (next) => {
        if (current()) setTranscript(next);
      },
      onInterim: (next) => {
        if (current()) setInterimTranscript(next);
      },
      onError: (message) => {
        if (current()) {
          setError(message);
          callbacks.current.notify?.(message);
        }
      },
      onEnd: (result) => {
        callbacks.current.onEnd?.(result);
      },
    });
    activeSession.current = session;
    return session.start(context);
  }, []);
  const end = useCallback(
    (reason = "user") =>
      activeSession.current?.end(typeof reason === "string" ? reason : "user"),
    [],
  );
  const setMuted = useCallback(
    (value) => activeSession.current?.setMuted(value) ?? false,
    [],
  );
  const toggleMute = useCallback(
    () => activeSession.current?.toggleMute() ?? false,
    [],
  );
  return {
    start,
    end,
    toggleMute,
    setMuted,
    ...state,
    error,
    transcript,
    interimTranscript,
    audioLevelRef,
    active: !["idle", "ended", "error"].includes(state.phase),
  };
}
