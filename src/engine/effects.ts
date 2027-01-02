import { Line, Ramp, TAU, clamp, follow } from './dsp.ts';
import type { EngineSettings } from './settings.ts';

/** Tape echo: filters and saturation in the loop, so repeats darken; the pitch dives when the time changes. */
export class Echo {
  private sr: number;
  private lines: Line[];
  private delay = [0, 0]; private wow = 0; private wowPhase = 0;
  private input = new Ramp(); private feedback = new Ramp(); private held = new Ramp();
  private low = new Float64Array(2); private high = new Float64Array(4);
  constructor(sampleRate: number) {
    this.sr = sampleRate;
    this.lines = [0, 1].map(() => new Line(3.2 * sampleRate));
  }
  clear() { for (const l of this.lines) l.clear(); this.low.fill(0); this.high.fill(0); }

  process(l: Float32Array, r: Float32Array, at: number, n: number, s: EngineSettings['echo'], cut = 60) {
    const dt = n / this.sr;
    const target = Math.round(clamp(s.time * (s.double ? 0.5 : 1), 0.03, 3) * this.sr);
    this.input.to(s.hold ? 0 : 1, n);
    this.feedback.to(s.hold ? 1 : s.feedback, n);
    this.held.to(s.hold ? 1 : 0, n);
    this.wow += ((s.hold ? 0 : 5) - this.wow) * follow(dt, 0.2);
    if (this.wow < 0.01) this.wow = 0;
    this.wowPhase = (this.wowPhase + 0.41 * dt) % 1;
    if (this.delay[0] === 0) this.delay.fill(target);
    const slide = 1 - Math.exp(-1 / (0.25 * this.sr));
    const aim = [0, 0.31].map((p) => target + this.wow * (1 + Math.sin(TAU * (this.wowPhase + p))));   // the two sides waver apart
    const lowA = 1 - Math.exp((-TAU * cut) / this.sr), highA = 1 - Math.exp((-TAU * s.tone) / this.sr);
    for (let i = 0; i < n; i++) {
      const g = this.input.next(), fb = this.feedback.next(), hold = this.held.next();
      for (let c = 0; c < 2; c++) {
        const gap = aim[c]! - this.delay[c]!;
        this.delay[c] = Math.abs(gap) < 0.002 ? aim[c]! : this.delay[c]! + gap * slide;
        const buf = c ? r : l, line = this.lines[c]!, back = line.tapCubic(this.delay[c]!);
        const dry = g * buf[at + i]! + fb * back;
        let x = dry;
        this.low[c]! += lowA * (x - this.low[c]!); x -= this.low[c]!;
        this.high[c]! += highA * (x - this.high[c]!); x = this.high[c]!;
        this.high[c + 2]! += highA * (x - this.high[c + 2]!); x = this.high[c + 2]!;
        // A held loop goes round untouched, for as long as it is held.
        line.push(Math.tanh(x) * (1 - hold) + clamp(dry, -1.5, 1.5) * hold);
        buf[at + i] = back;
      }
    }
  }
}

const LINES = 16;
const LENGTHS = [0.0411, 0.0463, 0.0509, 0.0547, 0.0593, 0.0641, 0.0689, 0.0737, 0.0787, 0.0839, 0.0897, 0.0953, 0.1019, 0.1087, 0.1153, 0.1221];   // seconds

/** Feedback delay network with an octave-up shimmer in the loop, and a freeze that keeps the tail for ever. */
export class Space {
  private sr: number;
  private lines: Line[]; private len: number[]; private damp = new Float64Array(LINES);
  private diffusers: Line[]; private diffLen: number[];
  private out = new Float64Array(LINES);
  private mod = 1; private modPhase = 0;
  private input = new Ramp(); private frozen = new Ramp(); private gains = LENGTHS.map(() => new Ramp());
  private shimmer = new Ramp();
  private shift = [new Line(8192), new Line(8192)]; private shiftAt = 0; private window: number;
  private shLow = new Float64Array(2); private shHigh = new Float64Array(2); private shOut = new Float64Array(2);
  private tone = new Float64Array(2); private cut = new Float64Array(2);
  constructor(sampleRate: number) {
    this.sr = sampleRate;
    this.len = LENGTHS.map((t) => Math.round(t * sampleRate));
    this.lines = this.len.map((n) => new Line(n + 64));
    this.diffLen = [0.0048, 0.0036, 0.0127, 0.0093, 0.0051, 0.0033, 0.0121, 0.0097].map((t) => Math.round(t * sampleRate));
    this.diffusers = this.diffLen.map((n) => new Line(n));
    this.window = 2 * Math.round(0.045 * sampleRate);
  }
  clear() {
    for (const l of [...this.lines, ...this.diffusers, ...this.shift]) l.clear();
    for (const a of [this.damp, this.shLow, this.shHigh, this.shOut, this.tone, this.cut]) a.fill(0);
  }

  process(l: Float32Array, r: Float32Array, at: number, n: number, s: EngineSettings['space']) {
    const dt = n / this.sr, W = this.window, half = W / 2, y = this.out;
    this.input.to(s.freeze ? 0 : 1, n);
    this.frozen.to(s.freeze ? 1 : 0, n);
    this.shimmer.to(s.freeze ? 0 : 0.8 * s.shimmer, n);
    this.mod += ((s.freeze ? 0 : 1) - this.mod) * follow(dt, 0.3);
    if (this.mod < 0.002) this.mod = 0;
    this.modPhase = (this.modPhase + 0.13 * dt) % 1;
    const depth = LENGTHS.map((_, j) => (this.mod === 0 ? 0 : this.mod * 9 * (1 + Math.sin(TAU * (this.modPhase * (1 + 0.21 * j) + j / LINES)))));
    LENGTHS.forEach((t, j) => this.gains[j]!.to(s.freeze ? 1 : 10 ** ((-3 * t) / s.decay), n));
    // The input is scaled by the tail's own energy: a drone keeps its level whatever the decay.
    const meanGain = 10 ** ((-3 * 0.084) / s.decay), feed = Math.sqrt(1 - meanGain * meanGain);
    const dampA = 1 - Math.exp((-TAU * 10500) / this.sr), cutA = 1 - Math.exp((-TAU * 95) / this.sr), toneA = 1 - Math.exp((-TAU * s.tone) / this.sr);
    const upA = 1 - Math.exp((-TAU * 4500) / this.sr), downA = 1 - Math.exp((-TAU * 220) / this.sr);
    for (let i = 0; i < n; i++) {
      const g = this.input.next() * feed, sh = this.shimmer.next(), fz = this.frozen.next();
      // The lows stay out of the room, where they only make mud.
      this.cut[0]! += cutA * (l[at + i]! - this.cut[0]!); this.cut[1]! += cutA * (r[at + i]! - this.cut[1]!);
      let a = g * (l[at + i]! - 0.8 * this.cut[0]! + sh * this.shOut[0]!), b = g * (r[at + i]! - 0.8 * this.cut[1]! + sh * this.shOut[1]!);
      for (let d = 0; d < 8; d++) {
        const line = this.diffusers[d]!, back = line.tap(this.diffLen[d]!), x = d < 4 ? a : b, w = x + 0.62 * back;
        line.push(w);
        if (d < 4) a = back - 0.62 * w; else b = back - 0.62 * w;
      }
      for (let j = 0; j < LINES; j++) {
        const x = this.lines[j]!.tapCubic(this.len[j]! + depth[j]!);
        this.damp[j]! += dampA * (x - this.damp[j]!);
        y[j] = (this.damp[j]! + (x - this.damp[j]!) * fz) * this.gains[j]!.next();
      }
      let wetL = 0, wetR = 0;
      for (let j = 0; j < LINES; j += 4) {
        wetL += y[j]! - y[j + 1]! + y[j + 2]! - y[j + 3]!;
        wetR += y[j]! + y[j + 1]! - y[j + 2]! - y[j + 3]!;
      }
      wetL *= 0.3535; wetR *= 0.3535;
      // Hadamard mix: loses nothing and adds nothing, the decay comes from the gains alone.
      for (let h = 1; h < LINES; h <<= 1)
        for (let j = 0; j < LINES; j += h << 1)
          for (let k = j; k < j + h; k++) { const p = y[k]!, q = y[k + h]!; y[k] = p + q; y[k + h] = p - q; }
      for (let j = 0; j < LINES; j++) this.lines[j]!.push(y[j]! * 0.25 + 0.5 * (j & 1 ? b : a));

      // Octave up: two heads running through a window at twice the speed, each silent when it jumps back.
      this.shiftAt = (this.shiftAt + 1) % W;
      const d0 = W - this.shiftAt, d1 = d0 > half ? d0 - half : d0 + half, w0 = Math.sin((0.5 * TAU * d0) / W) ** 2;
      for (let c = 0; c < 2; c++) {
        const line = this.shift[c]!, x = c ? wetR : wetL;
        const up = line.tap(d0) * w0 + line.tap(d1) * (1 - w0);
        line.push(x);
        this.shHigh[c]! += upA * (up - this.shHigh[c]!);
        this.shLow[c]! += downA * (this.shHigh[c]! - this.shLow[c]!);
        this.shOut[c] = Math.tanh(this.shHigh[c]! - this.shLow[c]!);
      }
      this.tone[0]! += toneA * (wetL - this.tone[0]!);
      this.tone[1]! += toneA * (wetR - this.tone[1]!);
      l[at + i] = this.tone[0]!; r[at + i] = this.tone[1]!;
    }
  }
}

/** Look-ahead limiter, always on: nothing leaves above -1 dBFS. */
export class Limiter {
  private n: number; private delayL: Float32Array; private delayR: Float32Array; private want: Float32Array; private held: Float32Array;
  private at = 0; private gain = 1; private sum: number; private release: number;
  constructor(sampleRate: number) {
    this.n = Math.round(0.002 * sampleRate);
    this.delayL = new Float32Array(this.n); this.delayR = new Float32Array(this.n);
    this.want = new Float32Array(this.n).fill(1); this.held = new Float32Array(this.n).fill(1);
    this.sum = this.n;
    this.release = 1 - Math.exp(-1 / (0.3 * sampleRate));
  }
  process(l: Float32Array, r: Float32Array, frames: number) {
    const N = this.n;
    for (let i = 0; i < frames; i++) {
      const peak = Math.max(Math.abs(l[i]!), Math.abs(r[i]!)), ask = peak > 0.89 ? 0.89 / peak : 1, k = this.at;
      this.want[k] = ask;
      let low = 1;
      if (this.gain < 1 || ask < 1) for (let j = 0; j < N; j++) if (this.want[j]! < low) low = this.want[j]!;
      this.gain = low < this.gain ? low : this.gain + (low - this.gain) * this.release;
      if (this.gain > 0.999999) this.gain = 1;
      this.sum += this.gain - this.held[k]!;
      this.held[k] = this.gain;
      if (k === 0) { this.sum = 0; for (let j = 0; j < N; j++) this.sum += this.held[j]!; }   // no rounding drift
      const g = this.sum / N;
      this.at = (k + 1) % N;
      const outL = this.delayL[this.at]!, outR = this.delayR[this.at]!;
      this.delayL[k] = l[i]!; this.delayR[k] = r[i]!;
      l[i] = clamp(outL * g, -0.891, 0.891); r[i] = clamp(outR * g, -0.891, 0.891);
    }
  }
}

/** Below 120 Hz or so the two sides of the drones become one: solid on large speakers, and nothing is lost in mono.
 *  The middle turns its phase as the sides do, otherwise two detuned sides would start to beat.
 *  The lowest notes keep their sign, so they add to the sub instead of cancelling it. */
export class Centre {
  private z = [0, 0, 0];
  process(l: Float32Array, r: Float32Array, at: number, n: number, sr: number) {
    const a = 1 - Math.exp((-TAU * 120) / sr), z = this.z;
    for (let i = at; i < at + n; i++) {
      let m = 0.5 * (l[i]! + r[i]!), h = 0.5 * (l[i]! - r[i]!);
      z[0]! += a * (h - z[0]!); h -= z[0]!; z[1]! += a * (h - z[1]!); h -= z[1]!;
      z[2]! += a * (m - z[2]!); m = 2 * z[2]! - m;
      l[i] = m - h; r[i] = m + h;
    }
  }
}

/** Opens the top of the mix, as the output stage of a good desk does. */
export class Sheen {
  private low = [0, 0];
  process(l: Float32Array, r: Float32Array, at: number, n: number, sr: number) {
    const a = 1 - Math.exp((-TAU * 2600) / sr);
    for (let c = 0; c < 2; c++) {
      const x = c ? r : l;
      let y = this.low[c]!;
      for (let i = at; i < at + n; i++) { y += a * (x[i]! - y); x[i]! += 0.9 * (x[i]! - y); }
      this.low[c] = Math.abs(y) < 1e-9 ? 0 : y;
    }
  }
}

/** Warm saturation of the whole mix. Averaged between samples, which keeps the harsh aliases out. */
export class Drive {
  private amount = 0; private last = [0, 0];
  process(l: Float32Array, r: Float32Array, at: number, n: number, amount: number, quick: number) {
    this.amount += (amount - this.amount) * quick;
    if (this.amount < 0.001 && amount === 0) { this.last[0] = l[at + n - 1]!; this.last[1] = r[at + n - 1]!; return; }
    const push = 1 + 15 * this.amount * this.amount, wet = Math.min(1, 6 * this.amount), back = push ** -0.62;
    const area = (x: number) => { const y = Math.abs(x); return y + Math.log1p(Math.exp(-2 * y)); };   // of tanh
    for (let c = 0; c < 2; c++) {
      const x = c ? r : l;
      let was = this.last[c]!;
      for (let i = at; i < at + n; i++) {
        const dry = x[i]!, p = push * dry, q = push * was, d = p - q;
        const y = Math.abs(d) < 1e-4 ? Math.tanh(0.5 * (p + q)) : (area(p) - area(q)) / d;
        x[i] = dry + wet * (back * y - dry);
        was = dry;
      }
      this.last[c] = was;
    }
  }
}
