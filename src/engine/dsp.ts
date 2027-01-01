export const TAU = 2 * Math.PI;
export const CHUNK = 32;   // settings are read and ramped every CHUNK frames

export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

/** One-pole coefficient: the share of the way covered in `dt` seconds with a time constant `tau`. */
export const follow = (dt: number, tau: number) => (tau <= 0 ? 1 : 1 - Math.exp(-dt / tau));

/** A value that reaches its target at the end of the chunk, one step per frame. */
export class Ramp {
  value = 0;
  step = 0;
  to(target: number, n: number) { this.step = (target - this.value) / n; }
  next() { return (this.value += this.step); }
}

export class Noise {
  private s: number;
  constructor(seed: number) { this.s = seed | 0 || 1; }
  /** -1..1 */
  next() {
    let s = this.s;
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    this.s = s;
    return s * 4.6566128730774e-10;
  }
}

/** Circular delay line, power-of-two size. */
export class Line {
  readonly data: Float32Array;
  private mask: number;
  private at = 0;
  constructor(minLength: number) {
    let size = 16;
    while (size < minLength + 8) size <<= 1;
    this.data = new Float32Array(size);
    this.mask = size - 1;
  }
  push(x: number) { this.data[this.at] = x; this.at = (this.at + 1) & this.mask; }
  /** The sample pushed `d` pushes ago (1 = the last one). */
  tap(d: number) { return this.data[(this.at - d) & this.mask]!; }
  tapLinear(d: number) {
    const i = Math.floor(d), f = d - i, a = this.tap(i);
    return f === 0 ? a : a + f * (this.tap(i + 1) - a);
  }
  tapCubic(d: number) {
    const i = Math.floor(d), f = d - i, x0 = this.tap(i);
    if (f === 0) return x0;   // a loop held at a whole length loses nothing
    const xm1 = this.tap(i - 1), x1 = this.tap(i + 1), x2 = this.tap(i + 2);
    const c = (x1 - xm1) * 0.5, v = x0 - x1, w = c + v, a = w + v + (x2 - x0) * 0.5;
    return ((a * f - (w + a)) * f + c) * f + x0;
  }
  clear() { this.data.fill(0); }
}

/** A saw without the noise of its edge, -1..1: `p` its phase, `inc` its step, `inv` = 1 / inc. */
export const saw = (p: number, inc: number, inv: number) => {
  const y = 2 * p - 1;
  if (p < inc) { const t = p * inv; return y - (t + t - t * t - 1); }
  if (p > 1 - inc) { const t = (p - 1) * inv; return y - (t * t + t + t + 1); }
  return y;
};

/** Adds a band of `src` to `out`, `k` being its width over its frequency. Two numbers of `state` from `j`. */
export function band(state: Float64Array, j: number, hz: number, k: number, gain: number, sr: number, src: Float32Array, out: Float32Array, n: number) {
  const g = Math.tan((0.5 * TAU * Math.min(0.45 * sr, hz)) / sr), a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
  let s1 = state[j]!, s2 = state[j + 1]!;
  for (let i = 0; i < n; i++) {
    const v3 = src[i]! - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    out[i]! += gain * v1;
  }
  state[j] = s1; state[j + 1] = s2;
}
