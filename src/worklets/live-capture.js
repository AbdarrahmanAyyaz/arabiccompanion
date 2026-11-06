// A streaming box resampler preserves fractional positions across render quanta.
// The worklet sends 40 ms, mono, signed PCM16 little-endian frames at 16 kHz.
export class Pcm16Resampler {
  constructor(inputRate, outputRate = 16000, frameSamples = 640) {
    if (!(inputRate > 0 && outputRate > 0 && frameSamples > 0))
      throw new Error("Invalid audio format");
    this.ratio = inputRate / outputRate;
    this.frameSamples = frameSamples;
    this.reset();
  }
  reset() {
    this.weight = 0;
    this.sum = 0;
    this.position = 0;
    this.buffer = new ArrayBuffer(this.frameSamples * 2);
    this.view = new DataView(this.buffer);
  }
  push(samples, send) {
    for (const sample of samples) {
      let remaining = 1;
      const value = Number.isFinite(sample)
        ? Math.max(-1, Math.min(1, sample))
        : 0;
      while (remaining > 1e-9) {
        const amount = Math.min(remaining, this.ratio - this.weight);
        this.sum += value * amount;
        this.weight += amount;
        remaining -= amount;
        if (this.weight >= this.ratio - 1e-9) {
          const averaged = Math.max(-1, Math.min(1, this.sum / this.ratio));
          this.view.setInt16(
            this.position * 2,
            Math.round(averaged * (averaged < 0 ? 32768 : 32767)),
            true,
          );
          this.position++;
          this.sum = 0;
          this.weight = 0;
          if (this.position === this.frameSamples) {
            send(this.buffer);
            this.position = 0;
            this.buffer = new ArrayBuffer(this.frameSamples * 2);
            this.view = new DataView(this.buffer);
          }
        }
      }
    }
  }
}

const WorkletBase =
  typeof AudioWorkletProcessor === "undefined"
    ? class {}
    : AudioWorkletProcessor;

export class LiveCaptureProcessor extends WorkletBase {
  constructor() {
    super();
    this.stopped = false;
    this.muted = false;
    this.generation = 0;
    this.resampler = new Pcm16Resampler(sampleRate);
    this.port.onmessage = ({ data }) => {
      if (data?.type === "stop") this.stopped = true;
      if (data?.type === "mute") {
        this.muted = Boolean(data.muted);
        this.generation = data.generation;
      }
      this.resampler.reset();
    };
  }
  process(inputs, outputs) {
    for (const output of outputs) for (const channel of output) channel.fill(0);
    if (this.stopped) return false;
    const channels = inputs[0];
    if (this.muted || !channels?.length || !channels[0]?.length) return true;
    let mono = channels[0];
    if (channels.length > 1) {
      mono = new Float32Array(channels[0].length);
      for (const channel of channels)
        for (let i = 0; i < mono.length; i++)
          mono[i] += channel[i] / channels.length;
    }
    this.resampler.push(mono, (buffer) =>
      this.port.postMessage(
        { type: "pcm", data: buffer, generation: this.generation },
        [buffer],
      ),
    );
    return true;
  }
}

if (typeof registerProcessor === "function")
  registerProcessor("noor-live-capture", LiveCaptureProcessor);
