// The drums at high Punch or Tone. Every sound is computed once, before the music starts, which leaves room for far more
// detail than a live voice could afford: dozens of ringing modes, the air of a room. Several takes of each, so that no
// two strikes in a row are the same.
import { Noise, TAU, clamp } from './dsp.ts';

export interface Take { l: Float32Array; r: Float32Array }
export interface Kit { kick: Take[]; rim: Take[]; closed: Take[]; open: Take[] }
export const KICK_HZ = 65.40639;   // the note the kicks are made on
const TAKES = 3;

const amp = (db: number) => 10 ** (db / 20);

class Sheet implements Take {
  l: Float32Array; r: Float32Array; private sr: number; private noise: Noise;
  constructor(sr: number, seconds: number, noise: Noise) { this.sr = sr; this.noise = noise; this.l = new Float32Array(Math.round(seconds * sr)); this.r = this.l.slice(); }
  /** A decaying partial that starts `drop` higher and settles within `settle` seconds. */
  mode(hz: number, level: number, tau: number, drop = 0, settle = 0.01, pan = 0, attack = 0.0006) {
    if (hz > 0.45 * this.sr) return;
    const { sr, l, r } = this, fall = Math.exp(-1 / (tau * sr)), bend = Math.exp(-1 / (settle * sr)), up = Math.exp(-1 / (attack * sr));
    let phase = 0, e = level, d = drop, a = 1; const n = Math.min(l.length, Math.round(8 * tau * sr));
    for (let i = 0; i < n; i++) {
      phase += (TAU * hz * (1 + d)) / sr; d *= bend; e *= fall; a *= up;
      const y = e * (1 - a) * Math.sin(phase); l[i]! += y * (1 - pan); r[i]! += y * (1 + pan);
    }
  }
  /** Noise in one band: a fast fall, then a slow one that starts `tail` dB lower. `level` is its true loudness. */
  hiss(hz: number, level: number, fast: number, tail: number, slow: number, attack: number, at = 0, wide = 0.45, q = 0.75) {
    const { sr } = this, fc = Math.min(hz, 0.4 * sr), g = Math.tan((Math.PI * fc) / sr), k = 1 / q, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
    const even = level * k / Math.sqrt((Math.PI * fc * k) / sr / 3 + 1e-9), a = Math.exp(-1 / (fast * sr)), b = Math.exp(-1 / (slow * sr)), up = Math.exp(-1 / (attack * sr)), start = Math.round(at * sr);
    const z = [0, 0, 0, 0]; let e = 1, f = amp(tail), u = 1;
    for (let i = start; i < this.l.length; i++) {
      e *= a; f *= b; u *= up; if (e + f < 1e-4) break;
      const env = even * (e + f) * (1 - u), mid = this.noise.next(), side = wide * this.noise.next();
      for (let c = 0; c < 2; c++) {
        const v3 = env * (mid + (c ? side : -side)) - z[c + 2]!, v1 = a1 * z[c]! + a2 * v3, v2 = z[c + 2]! + a2 * z[c]! + a3 * v3;
        z[c] = 2 * v1 - z[c]!; z[c + 2] = 2 * v2 - z[c + 2]!; (c ? this.r : this.l)[i]! += v1;
      }
    }
  }
  /** The room: a cloud of reflections that thins out and gets darker. */
  room(level: number, seconds: number, first: number, dark: number) {
    const { sr } = this, soft = 1 - Math.exp((-TAU * dark) / sr), cut = 1 - Math.exp((-TAU * 160) / sr);
    const dry = this.l.map((x, i) => 0.5 * (x + this.r[i]!)); let y = 0, w = 0;
    for (let i = 0; i < dry.length; i++) { y += soft * (dry[i]! - y); w += cut * (y - w); dry[i] = y - w; }
    for (const x of [this.l, this.r]) for (let t = 0; t < 36; t++) {
      const late = first + seconds * ((t + 0.5 + 0.5 * this.noise.next()) / 36) ** 1.4, d = Math.round(late * sr), g = level * 0.52 * Math.exp((-3 * (late - first)) / seconds) * (this.noise.next() > 0 ? 1 : -1);
      for (let i = d; i < x.length; i++) x[i]! += g * dry[i - d]!;
    }
  }
  /** Tape and console: rounds the peak, then brings it back to full scale and fades the end out. */
  finish(drive: number, dark = 0): Take {
    let top = 1e-9; for (const x of [this.l, this.r]) for (const y of x) top = Math.max(top, Math.abs(y));
    const out = Math.tanh(drive), soft = dark ? 1 - Math.exp((-TAU * dark) / this.sr) : 1, end = Math.min(this.l.length, Math.round(0.03 * this.sr));
    for (const x of [this.l, this.r]) {
      let z = 0;
      for (let i = 0; i < x.length; i++) { z += soft * (Math.tanh((drive * x[i]!) / top) / out - z); x[i] = z * Math.min(1, (x.length - i) / end); }
    }
    return { l: this.l, r: this.r };
  }
}

// ---- Rim ---------------------------------------------------------------------------------------------------------

/** A stick laid across the drum: wood on the rim, hardly any wires. */
function rim(sr: number, noise: Noise) {
  const x = new Sheet(sr, 0.45, noise), some = (a: number) => 1 + a * noise.next();
  for (const [hz, db, tau] of [[238, -9, 0.03], [472, -3, 0.022], [815, -5, 0.02], [1240, -8, 0.015], [1730, 0, 0.017], [2480, -4, 0.012], [3390, -9, 0.009], [4720, -14, 0.006]] as const) x.mode(hz * some(0.006), amp(db) * some(0.15), tau * some(0.1), 0.02, 0.004, 0.2 * noise.next(), 0.0003);
  x.hiss(2600, amp(-4), 0.002, -60, 0.002, 0.0002); x.hiss(5200, amp(-16), 0.02, -14, 0.07, 0.001);
  x.room(0.6, 0.22, 0.008, 5000);
  return x.finish(1.5);
}
// ---- Kicks ------------------------------------------------------------------------------------------------------

interface Kick { sweep: number; settle: number; punch: number; body: number; shell: number; click: number; clickHz: number; air: number; room: number; drive: number }
function kick(sr: number, k: Kick, noise: Noise) {
  const x = new Sheet(sr, 0.65, noise), some = (a: number) => 1 + a * noise.next();
  // the skin: from the blow down to its note, in two stages, held by the tension of the drum
  let phase = 0; const { l, r } = x;
  for (let i = 0; i < l.length; i++) {
    const t = i / sr, hz = KICK_HZ * (1 + k.sweep * Math.exp(-t / k.settle) + 5 * k.punch * Math.exp(-t / 0.0035));
    phase += hz / sr; const e = Math.min(1, t / 0.0012) * Math.exp(-((t / k.body) ** 1.7)), y = e * (Math.sin(TAU * phase) + 0.09 * Math.sin(2 * TAU * phase));
    l[i]! += y; r[i]! += y;
  }
  for (const [ratio, db, tau] of [[2.15, 0, 0.022], [3.4, -7, 0.016], [4.9, -11, 0.012]] as const) x.mode(KICK_HZ * ratio * some(0.01), amp(k.shell + db), tau, 0.25, 0.008);
  x.hiss(k.clickHz * some(0.04), amp(k.click), 0.0028, -26, 0.012, 0.0002, 0, 0.05, 0.9); x.hiss(k.clickHz * 2.3, amp(k.click - 6), 0.0018, -60, 0.002, 0.0002, 0, 0.05);
  x.hiss(420, amp(k.click - 3), 0.007, -30, 0.02, 0.0006, 0, 0.1); x.hiss(7000, amp(k.air), 0.012, -12, 0.035, 0.001, 0.002);
  x.room(k.room, 0.16, 0.006, 3500);
  return x.finish(k.drive);
}

// ---- Hats -------------------------------------------------------------------------------------------------------

interface Hat { from: number; tilt: number; short: number; long: number; drive: number; dark?: number }
/** Two cymbals: a crowd of partials too dense to be a note, and the breath between them. */
function hat(sr: number, h: Hat, open: boolean, noise: Noise) {
  const tau = open ? h.long : h.short, x = new Sheet(sr, Math.min(1.1, open ? 3.4 * tau : 0.2), noise), some = (a: number) => 1 + a * noise.next();
  const count = open ? 72 : 90;
  for (let m = 0; m < count; m++) {
    const u = (m + 0.5 + 0.48 * noise.next()) / count, hz = h.from * (16500 / h.from) ** u, near = Math.log2(hz / 8500);
    x.mode(hz, 0.075 * amp(-3.2 * near * near + h.tilt * near) * (0.35 + 0.65 * Math.abs(noise.next())), tau * (open ? 1.25 - 0.6 * u : 1) * some(0.35), 0, 0.01, 0.6 * noise.next(), open ? 0.0012 : 0.0004);
  }
  x.hiss(3300, amp(-24), 0.6 * tau, -20, tau, 0.0005, 0, 0.7); x.hiss(6800, amp(-13), 0.9 * tau, -16, 1.6 * tau, 0.0005, 0, 0.7); x.hiss(11500, amp(-11 + h.tilt), 0.9 * tau, -15, 1.6 * tau, 0.0005, 0, 0.7);
  x.hiss(5200, amp(-12), 0.0014, -60, 0.002, 0.0002, 0, 0.2);   // the tip of the stick
  return x.finish(h.drive, h.dark);
}

// ---- The kit ----------------------------------------------------------------------------------------------------

const KICK: Kick = { sweep: 1.9, settle: 0.028, punch: 1, body: 0.19, shell: -20, click: -9, clickHz: 3000, air: -46, room: 0.12, drive: 1.7 };
const HAT: Hat = { from: 3800, tilt: 1, short: 0.03, long: 0.2, drive: 1.4 };

const baked = new Map<number, Kit>();
/** Computed on the first call. */
export function drumKit(sr: number): Kit {
  let kit = baked.get(sr);
  if (!kit) {
    const takes = (salt: number, f: (noise: Noise) => Take) => Array.from({ length: TAKES }, (_, t) => f(new Noise(7919 + 104729 * salt + 1299709 * (t + 1))));
    kit = { kick: takes(1, (n) => kick(sr, KICK, n)), rim: takes(2, (n) => rim(sr, n)), closed: takes(3, (n) => hat(sr, HAT, false, n)), open: takes(4, (n) => hat(sr, HAT, true, n)) };
    baked.set(sr, kit);
  }
  return kit;
}

/** Plays the takes. A new strike lets the one before go within a few milliseconds. Softer is also darker. */
export class Player {
  private sr: number; private last = 0; private noise: Noise;
  private voices = Array.from({ length: 3 }, () => ({ take: null as Take | null, at: 0, rate: 1, gain: 0, fall: 1, out: 1, soft: 1, zl: 0, zr: 0 })); private next = 0;
  constructor(sr: number, seed: number) { this.sr = sr; this.noise = new Noise(seed); }
  clear() { for (const v of this.voices) v.take = null; }
  strike(takes: Take[], force: number, rate: number, tau: number, bright = 0, choke = 0.006) {
    this.last = (this.last + 1 + Math.floor(1.49 * (0.5 + 0.5 * this.noise.next()))) % takes.length;
    for (const v of this.voices) if (v.take) v.out = Math.exp(-1 / (choke * this.sr));
    const v = this.voices[this.next]!; this.next = (this.next + 1) % this.voices.length;
    v.take = takes[this.last]!; v.at = 0; v.rate = rate * (1 + 0.006 * this.noise.next()); v.gain = force; v.out = 1; v.zl = v.zr = 0;
    v.fall = Math.exp(-1 / (tau * this.sr)); v.soft = 1 - Math.exp((-TAU * 1600 * 2 ** (4.2 * clamp(force, 0, 1) + bright)) / this.sr);
    if (force > 0.95 && bright >= 0) v.soft = 1;
  }
  render(l: Float32Array, r: Float32Array, gain: number, n: number) {
    for (const v of this.voices) {
      if (!v.take) continue;
      const a = v.take.l, b = v.take.r, end = a.length - 3;
      for (let i = 0; i < n; i++) {
        const j = v.at | 0; if (j >= end) { v.take = null; break; }
        const f = v.at - j, read = (x: Float32Array) => { const p = j ? x[j - 1]! : 0, q = x[j]!, s = x[j + 1]!, t = x[j + 2]!; return q + 0.5 * f * (s - p + f * (2 * p - 5 * q + 4 * s - t + f * (3 * (q - s) + t - p))); };
        v.zl += v.soft * (read(a) - v.zl); v.zr += v.soft * (read(b) - v.zr);
        l[i]! += gain * v.gain * v.zl; r[i]! += gain * v.gain * v.zr;
        v.gain *= v.fall * v.out; v.at += v.rate;
      }
      if (v.gain < 1e-5) v.take = null;
    }
  }
}
