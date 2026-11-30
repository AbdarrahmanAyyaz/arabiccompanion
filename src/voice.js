import { apiFetch } from "./api.js";
import { useCallback, useEffect, useRef, useState } from "react";

const MAX_RECORDING_BYTES = 5 * 1024 * 1024;
const RECORDING_MS = 60000;
const TRANSCRIPTION_MS = 90000;
const SYNTHESIS_MS = 90000;
const PLAYBACK_WAIT_MS = 15000;

function releaseSpeech(job) {
  if (!job) return;
  clearTimeout(job.timeout);
  clearTimeout(job.playbackTimeout);
  job.controller?.abort();
  job.playing = false;
  if (job.audio) {
    job.audio.onplaying = null;
    job.audio.onwaiting = null;
    job.audio.onstalled = null;
    job.audio.onpause = null;
    job.audio.onabort = null;
    job.audio.onemptied = null;
    job.audio.onended = null;
    job.audio.onerror = null;
    job.audio.pause();
    job.audio.removeAttribute("src");
    job.audio.load();
  }
  if (job.frame !== undefined) cancelAnimationFrame(job.frame);
  job.mediaSource?.disconnect();
  job.analyser?.disconnect();
  if (job.audioContext) {
    job.audioContext.onstatechange = null;
    if (job.audioContext.state !== "closed")
      job.audioContext.close().catch(() => {});
  }
  if (job.levelRef) job.levelRef.current = 0;
  if (job.url) URL.revokeObjectURL(job.url);
  if (job.utterance) {
    job.utterance.onstart = null;
    job.utterance.onpause = null;
    job.utterance.onresume = null;
    job.utterance.onend = null;
    job.utterance.onerror = null;
    window.speechSynthesis?.cancel();
  }
}

function prepareAudioMeter(job, isCurrent) {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  try {
    const context = new Context();
    job.audioContext = context;
    job.attachMeter = () => {
      // A suspended context must not intercept otherwise playable HTML audio.
      if (
        !isCurrent() ||
        !job.audio ||
        job.mediaSource ||
        context.state !== "running"
      )
        return;
      let source;
      try {
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        source = context.createMediaElementSource(job.audio);
        job.mediaSource = source;
        job.analyser = analyser;
        source.connect(analyser);
        analyser.connect(context.destination);
        const samples = new Uint8Array(analyser.fftSize);
        const sample = () => {
          if (!isCurrent()) return;
          let squared = 0;
          if (
            job.playing &&
            !job.audio.paused &&
            !job.audio.ended &&
            context.state === "running"
          ) {
            analyser.getByteTimeDomainData(samples);
            for (const value of samples) squared += ((value - 128) / 128) ** 2;
          }
          job.levelRef.current = Math.min(
            1,
            Math.sqrt(squared / samples.length) * 4,
          );
          job.frame = requestAnimationFrame(sample);
        };
        sample();
      } catch {
        // Metering is optional. Preserve audible playback if graph setup fails.
        if (source) {
          source.disconnect();
          source.connect(context.destination);
        }
      }
    };
    context.onstatechange = () => {
      if (!isCurrent()) return;
      job.attachMeter();
      job.contextChanged?.();
    };
    // Called from speak's click path when possible; browsers may require a gesture.
    context.resume().catch(() => {});
  } catch {
    // Native HTMLAudio playback remains available without Web Audio metering.
  }
}

function stopTracks(job) {
  job.stream?.getTracks().forEach((track) => track.stop());
  job.stream = null;
}

function releaseCapture(job) {
  if (!job) return;
  clearTimeout(job.timeout);
  job.controller.abort();
  if (job.recorder) {
    job.recorder.ondataavailable = null;
    job.recorder.onstop = null;
    job.recorder.onerror = null;
    if (job.recorder.state !== "inactive") {
      try {
        job.recorder.stop();
      } catch {
        // Tracks still close if the browser has already stopped its recorder.
      }
    }
  }
  stopTracks(job);
  job.chunks.length = 0;
}

function blobBase64(blob, signal) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const finish = (callback, value) => {
      signal.removeEventListener("abort", abort);
      callback(value);
    };
    const abort = () => reader.abort();
    reader.onload = () => finish(resolve, String(reader.result).split(",")[1]);
    reader.onerror = () =>
      finish(
        reject,
        new Error("The recording could not be read. Please try again."),
      );
    reader.onabort = () =>
      finish(reject, new DOMException("Cancelled", "AbortError"));
    if (signal.aborted) {
      reject(new DOMException("Cancelled", "AbortError"));
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    reader.readAsDataURL(blob);
  });
}

async function responseError(response, fallback) {
  const payload = await response.json().catch(() => null);
  return typeof payload?.error === "string"
    ? payload.error.slice(0, 400)
    : fallback;
}

function supportedRecordingType() {
  if (typeof MediaRecorder.isTypeSupported !== "function") return "";
  return [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
  ].find((type) => MediaRecorder.isTypeSupported(type));
}

export function useTutorVoice({ health, notify, deviceVoicesOnly = false } = {}) {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [transcript, setTranscript] = useState(null);
  const [error, setError] = useState("");
  const mounted = useRef(false);
  const speechJob = useRef(null);
  const captureJob = useRef(null);
  const audioLevelRef = useRef(0);

  const report = useCallback(
    (message) => {
      if (!mounted.current) return;
      setError(message);
      notify?.(message);
    },
    [notify],
  );

  const stopSpeaking = useCallback(() => {
    const previous = speechJob.current;
    speechJob.current = null;
    releaseSpeech(previous);
    if (mounted.current) {
      setSpeaking(false);
      setPreparing(false);
    }
  }, []);

  const cancelRecording = useCallback(() => {
    const previous = captureJob.current;
    captureJob.current = null;
    releaseCapture(previous);
    if (mounted.current) {
      setRecording(false);
      setTranscribing(false);
    }
  }, []);

  const consumeTranscript = useCallback(() => setTranscript(null), []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const speech = speechJob.current;
      const capture = captureJob.current;
      speechJob.current = null;
      captureJob.current = null;
      releaseSpeech(speech);
      releaseCapture(capture);
    };
  }, []);

  useEffect(() => {
    stopSpeaking();
    cancelRecording();
  }, [health?.provider, health?.mode, stopSpeaking, cancelRecording]);

  const speak = useCallback(
    async (value) => {
      const text = typeof value === "string" ? value.trim() : "";
      if (!text || !mounted.current) return false;
      if (captureJob.current) {
        report("Finish or cancel your recording before playing audio.");
        return false;
      }
      stopSpeaking();
      setError("");

      if (health?.provider === "browser") {
        if (
          !("speechSynthesis" in window) ||
          typeof SpeechSynthesisUtterance === "undefined"
        ) {
          report("Arabic read-aloud is not available in this browser.");
          return false;
        }
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "ar-SA";
        utterance.rate = 0.75;
        const arabicVoice = window.speechSynthesis
          .getVoices()
          .find(
            (voice) =>
              voice.lang.startsWith("ar") &&
              (!deviceVoicesOnly || voice.localService),
          );
        if (deviceVoicesOnly && !arabicVoice) {
          report("Install an Arabic voice on your device to use read-aloud.");
          return false;
        }
        if (arabicVoice) utterance.voice = arabicVoice;
        const job = { utterance, levelRef: audioLevelRef };
        speechJob.current = job;
        const finish = (message) => {
          if (!mounted.current || speechJob.current !== job) return;
          speechJob.current = null;
          releaseSpeech(job);
          setSpeaking(false);
          setPreparing(false);
          if (message) report(message);
        };
        utterance.onstart = () => {
          if (!mounted.current || speechJob.current !== job) return;
          clearTimeout(job.timeout);
          setPreparing(false);
          setSpeaking(true);
        };
        // There is no resume control in this flow: a paused utterance is closed.
        utterance.onpause = () => finish();
        utterance.onresume = utterance.onstart;
        utterance.onend = () => finish();
        utterance.onerror = (event) =>
          finish(
            ["canceled", "interrupted"].includes(event.error)
              ? ""
              : "The browser’s Arabic voice could not play. Please try again.",
          );
        setPreparing(true);
        job.timeout = setTimeout(() => {
          finish(
            "The browser’s Arabic voice did not start. Please try Listen again.",
          );
        }, PLAYBACK_WAIT_MS);
        try {
          window.speechSynthesis.speak(utterance);
          return true;
        } catch {
          finish(
            "The browser’s Arabic voice could not play. Please try again.",
          );
          return false;
        }
      }

      if (health?.provider !== "gemini" || health.mode !== "live") {
        report(
          "Gemini voice is not connected. Check Noor’s voice in Settings.",
        );
        return false;
      }

      const job = {
        controller: new AbortController(),
        audio: null,
        url: null,
        timedOut: false,
        playing: false,
        levelRef: audioLevelRef,
      };
      speechJob.current = job;
      prepareAudioMeter(
        job,
        () => mounted.current && speechJob.current === job,
      );
      setPreparing(true);
      job.timeout = setTimeout(() => {
        job.timedOut = true;
        job.controller.abort();
      }, SYNTHESIS_MS);
      try {
        const response = await apiFetch("/api/voice/synthesize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
          signal: job.controller.signal,
        });
        if (!response.ok)
          throw new Error(
            await responseError(
              response,
              "Gemini could not prepare the audio. Please try again.",
            ),
          );
        const blob = await response.blob();
        if (!mounted.current || speechJob.current !== job) return false;
        if (job.controller.signal.aborted)
          throw new DOMException("Cancelled", "AbortError");
        if (!blob.size || !blob.type.startsWith("audio/"))
          throw new Error(
            "Gemini returned audio that could not be played. Please try again.",
          );
        clearTimeout(job.timeout);
        job.url = URL.createObjectURL(blob);
        job.audio = new Audio(job.url);
        job.attachMeter?.();
        const finish = (message) => {
          if (!mounted.current || speechJob.current !== job) return;
          speechJob.current = null;
          releaseSpeech(job);
          setSpeaking(false);
          setPreparing(false);
          if (message) report(message);
        };
        const waiting = () => {
          if (!mounted.current || speechJob.current !== job) return;
          audioLevelRef.current = 0;
          setSpeaking(false);
          setPreparing(true);
          if (job.playbackTimeout === undefined) {
            job.playbackTimeout = setTimeout(() => {
              finish("Audio playback did not resume. Please try Listen again.");
            }, PLAYBACK_WAIT_MS);
          }
        };
        const playing = () => {
          if (!mounted.current || speechJob.current !== job) return;
          if (job.audio.paused || job.audio.ended || !job.playing) return;
          if (job.mediaSource && job.audioContext.state !== "running") {
            waiting();
            return;
          }
          clearTimeout(job.playbackTimeout);
          job.playbackTimeout = undefined;
          setPreparing(false);
          setSpeaking(true);
        };
        job.contextChanged = () => {
          if (!mounted.current || speechJob.current !== job || !job.mediaSource)
            return;
          if (job.audioContext.state === "closed") {
            finish("Audio playback was interrupted. Please try Listen again.");
          } else if (job.audioContext.state !== "running") {
            waiting();
          } else {
            playing();
          }
        };
        job.audio.onplaying = () => {
          if (!mounted.current || speechJob.current !== job) return;
          job.playing = true;
          job.audioContext?.resume().catch(() => {});
          job.attachMeter?.();
          playing();
        };
        job.audio.onwaiting = () => {
          if (!mounted.current || speechJob.current !== job) return;
          job.playing = false;
          waiting();
        };
        job.audio.onstalled = () => {
          if (job.audio.readyState < 3) job.audio.onwaiting?.();
        };
        job.audio.onpause = () => finish();
        job.audio.onabort = () => finish();
        job.audio.onemptied = () => finish();
        job.audio.onended = () => finish();
        job.audio.onerror = () =>
          finish(
            "Gemini’s audio could not play in this browser. Please try again.",
          );
        // A play promise may remain pending while a browser waits for media.
        waiting();
        await job.audio.play();
        return mounted.current && speechJob.current === job;
      } catch (failure) {
        if (!mounted.current || speechJob.current !== job) return false;
        speechJob.current = null;
        releaseSpeech(job);
        setSpeaking(false);
        setPreparing(false);
        report(
          job.timedOut
            ? "Gemini took too long to prepare the audio. Please try again."
            : failure.name === "NotAllowedError"
              ? "Your browser blocked audio playback. Click Listen to try again."
              : failure instanceof TypeError
                ? "Could not reach Gemini voice through Noor’s server. Please try again."
                : failure.message ||
                  "Gemini voice could not play. Please try again.",
        );
        return false;
      }
    },
    [health?.provider, health?.mode, deviceVoicesOnly, report, stopSpeaking],
  );

  const stopRecording = useCallback(() => {
    const job = captureJob.current;
    if (!job?.recorder || job.recorder.state === "inactive") return false;
    clearTimeout(job.timeout);
    try {
      job.recorder.stop();
      if (mounted.current) setRecording(false);
      return true;
    } catch {
      captureJob.current = null;
      releaseCapture(job);
      if (mounted.current) {
        setRecording(false);
        setTranscribing(false);
      }
      report("The recording could not finish. Please try again.");
      return false;
    }
  }, [report]);

  const startRecording = useCallback(async () => {
    if (!mounted.current || captureJob.current) return false;
    if (health?.provider !== "gemini" || health.mode !== "live") {
      report(
        health?.provider === "browser"
          ? "Use Talk’s browser microphone for browser voice input."
          : "Gemini voice is not connected. Check Noor’s voice in Settings.",
      );
      return false;
    }
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      report(
        "This browser cannot record audio. You can still type your message.",
      );
      return false;
    }
    const mimeType = supportedRecordingType();
    if (!mimeType) {
      report(
        "This browser cannot record a supported audio format. Try a browser with WebM or MP4 recording.",
      );
      return false;
    }
    stopSpeaking();
    setError("");
    const job = {
      controller: new AbortController(),
      chunks: [],
      bytes: 0,
      stream: null,
      recorder: null,
      timedOut: false,
    };
    captureJob.current = job;
    const current = () => mounted.current && captureJob.current === job;
    const fail = (message) => {
      if (!current()) return;
      captureJob.current = null;
      releaseCapture(job);
      setRecording(false);
      setTranscribing(false);
      report(message);
    };
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      if (!current()) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }
      job.stream = stream;
      const recorder = new MediaRecorder(stream, { mimeType });
      job.recorder = recorder;
      recorder.ondataavailable = (event) => {
        if (!current() || !event.data.size) return;
        job.bytes += event.data.size;
        if (job.bytes > MAX_RECORDING_BYTES) {
          fail(
            "Your recording reached the 5 MB limit. Please record a shorter message.",
          );
          return;
        }
        job.chunks.push(event.data);
      };
      recorder.onerror = () =>
        fail("The microphone recording was interrupted. Please try again.");
      recorder.onstop = async () => {
        clearTimeout(job.timeout);
        stopTracks(job);
        if (!current()) return;
        setRecording(false);
        setTranscribing(true);
        const normalizedType = (recorder.mimeType || mimeType)
          .split(";")[0]
          .trim()
          .toLowerCase();
        const blob = new Blob(job.chunks, { type: normalizedType });
        job.chunks.length = 0;
        if (!blob.size) {
          fail("No audio was recorded. Please try again.");
          return;
        }
        if (blob.size > MAX_RECORDING_BYTES) {
          fail(
            "Your recording reached the 5 MB limit. Please record a shorter message.",
          );
          return;
        }
        job.timeout = setTimeout(() => {
          job.timedOut = true;
          job.controller.abort();
        }, TRANSCRIPTION_MS);
        try {
          const data = await blobBase64(blob, job.controller.signal);
          if (!current()) return;
          if (job.controller.signal.aborted)
            throw new DOMException("Cancelled", "AbortError");
          const response = await apiFetch("/api/voice/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ data, mimeType: normalizedType }),
            signal: job.controller.signal,
          });
          if (!response.ok)
            throw new Error(
              await responseError(
                response,
                "Gemini could not transcribe the recording. Please try again.",
              ),
            );
          const payload = await response.json();
          if (!current()) return;
          if (job.controller.signal.aborted)
            throw new DOMException("Cancelled", "AbortError");
          if (typeof payload.text !== "string" || !payload.text.trim())
            throw new Error(
              "No speech was recognized. Please try again or type your message.",
            );
          setTranscript({ id: crypto.randomUUID(), text: payload.text.trim() });
          notify?.("Your transcript is ready. Check it before sending.");
        } catch (failure) {
          if (!current()) return;
          report(
            job.timedOut
              ? "Gemini transcription took too long. Please try a shorter recording."
              : failure instanceof TypeError
                ? "Could not reach Gemini transcription through Noor’s server. Please try again."
                : failure.message ||
                  "Gemini could not transcribe this recording. Please try again.",
          );
        } finally {
          if (current()) {
            captureJob.current = null;
            releaseCapture(job);
            setRecording(false);
            setTranscribing(false);
          }
        }
      };
      recorder.start(1000);
      setRecording(true);
      job.timeout = setTimeout(() => {
        if (current()) stopRecording();
      }, RECORDING_MS);
      return true;
    } catch (failure) {
      if (!current()) return false;
      fail(
        failure.name === "NotAllowedError"
          ? "Microphone access was not granted. Allow it in your browser, or type your message."
          : failure.name === "NotFoundError"
            ? "No microphone was found. Connect one, or type your message."
            : "The microphone could not start. Please try again.",
      );
      return false;
    }
  }, [
    health?.provider,
    health?.mode,
    notify,
    report,
    stopSpeaking,
    stopRecording,
  ]);

  return {
    speak,
    stopSpeaking,
    startRecording,
    stopRecording,
    cancelRecording,
    recording,
    transcribing,
    speaking,
    preparing,
    transcript,
    consumeTranscript,
    error,
    audioLevelRef,
  };
}
