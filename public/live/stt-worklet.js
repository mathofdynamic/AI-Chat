// stt-worklet.js — AudioWorklet: microphone at the device rate -> 16 kHz mono Float32, posted in 40 ms chunks.
// Open the AudioContext at the device's own rate: forcing 16 kHz gives silence on some setups.
class SttResampler extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;  // e.g. 3 at 48 kHz
    this.t = 0;                       // read position into the current block (fractional)
    this.prevIn = 0;                  // last raw sample of the previous block
    this.prevSmooth = 0;              // last smoothed sample of the previous block
    this.out = [];
  }

  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;
    const n = input.length, r = this.ratio;
    // 3-tap average as a simple low-pass before downsampling
    const smooth = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const a = j > 0 ? input[j - 1] : this.prevIn, b = input[j], c = j + 1 < n ? input[j + 1] : b;
      smooth[j] = r >= 2 ? (a + b + c) / 3 : b;
    }
    // linear interpolation at 16 kHz positions
    let t = this.t;
    while (t < n - 1) {
      const k = Math.floor(t), f = t - k, a = k < 0 ? this.prevSmooth : smooth[k];
      this.out.push(a + (smooth[k + 1] - a) * f);
      t += r;
    }
    this.t = t - n;
    this.prevIn = input[n - 1];
    this.prevSmooth = smooth[n - 1];
    if (this.out.length >= 640) {  // 40 ms at 16 kHz
      const chunk = Float32Array.from(this.out);
      this.out = [];
      this.port.postMessage(chunk, [chunk.buffer]);
    }
    return true;
  }
}
registerProcessor("stt-resampler", SttResampler);
