// Two keyboards for the skanks, and nothing in them is distorted: a chord holds the notes of its keys, and no others.
// The organ is computed note by note before the music starts, then goes through a cabinet that turns. The piano is a real
// one, a few recorded notes; until they are loaded, and where they cannot be, a computed piano stands in.
import { Line, TAU, follow } from './dsp.ts';

/** One note, left and right. */
export interface Key { semis: number; l: Float32Array; r: Float32Array }
export type Keyboard = 'piano' | 'organ';
const LOW = 6, KEYS = 21, STEP = 2, SECONDS = 0.6, C2 = 65.40639;   // a key every tone: the others are bent by a semitone at most

/** Partials of a note: frequency, loudness, and seconds to fade (0: it is held). */
type Partial = [hz: number, level: number, fade: number];
/** Steel strings: each partial a hair too high, the upper ones fading first. That fast fall of the top is the bite of the attack. */
const piano = (hz: number): Partial[] => [
  ...Array.from({ length: 30 }, (_, i): Partial => {
    const k = i + 1, f = k * hz * Math.sqrt(1 + 0.00012 * k * k);
    return [f, (0.55 + 0.45 * Math.abs(Math.sin((Math.PI * k) / 8))) / (1 + (f / 2300) ** 1.7), 0.6 / (1 + 0.28 * k)];
  }),
  [1130, 0.1, 0.005], [2370, 0.08, 0.003],   // the hammer on the string
];
// Drawbars 4 2 8 7 5 5 1 2 4, from 16' to 1': each is a wheel, a pure tone.
const BARS = [[0.5, 0.25], [1.5, 0.12], [1, 1], [2, 0.8], [3, 0.5], [4, 0.5], [5, 0.12], [6, 0.2], [8, 0.36]] as const;
/** The wheels, the percussion on the third harmonic, and the small click of nine contacts closing. */
const organ = (hz: number): Partial[] => [...BARS.map(([k, level]): Partial => [k * hz, level, 0]), [3 * hz, 0.7, 0.06], [3100, 0.07, 0.0015], [4700, 0.05, 0.001]];

function note(sr: number, semis: number, kind: Keyboard): Key {
  const n = Math.round(SECONDS * sr), hz = C2 * 2 ** (semis / 12), up = (kind === 'organ' ? 0.0012 : 0.0003) * sr;
  const [l, r] = [-1, 1].map((side) => {
    const out = new Float32Array(n); let power = 0;
    for (const [f, a, fade] of (kind === 'organ' ? organ : piano)(hz * 2 ** ((side * (kind === 'organ' ? 2.5 : 0.8)) / 1200))) {
      if (f > Math.min(14000, 0.42 * sr)) continue;
      const d = fade ? Math.exp(-1 / (fade * sr)) : 1, w = (TAU * f) / sr, co = d * Math.cos(w), si = d * Math.sin(w); let x = a, y = 0;
      for (let i = 0; i < n; i++) { const z = co * x - si * y; y = si * x + co * y; x = z; out[i]! += y; }
      if (!fade || fade > 0.02) power += a * a;
    }
    const level = (kind === 'organ' ? 0.5 : 0.25) / Math.sqrt(power);
    for (let i = 0; i < n; i++) out[i]! *= level * Math.min(1, i / up, (n - i) / 400);
    return out;
  }) as [Float32Array, Float32Array];
  return { semis, l, r };
}

/** The recorded piano, as art/piano.mjs lays it out: a note every minor third from A2, each in its own slot. */
const TAKES = 13, FIRST = 9, APART = 3, LOUD = 2.9;   // as loud as the computed one
export function cutPiano(l: Float32Array, r: Float32Array): Key[] {
  const slot = Math.floor(l.length / TAKES), sr = slot / SECONDS;
  /** The hammer, a little ahead of the strings. */
  const cut = (x: Float32Array, i: number) => x.slice(i * slot, (i + 1) * slot).map((y, t) => LOUD * y * (1 + 0.6 * Math.exp(-t / (0.008 * sr))));
  return Array.from({ length: TAKES }, (_, i) => ({ semis: FIRST + APART * i, l: cut(l, i), r: cut(r, i) }));
}

const baked = new Map<string, Key[]>();
/** Computed on the first call. */
export function keyboard(kind: Keyboard, sr: number): Key[] {
  const name = `${kind} ${sr}`; let keys = baked.get(name);
  if (!keys) { keys = Array.from({ length: KEYS }, (_, i) => note(sr, LOW + STEP * i, kind)); baked.set(name, keys); }
  return keys;
}
export const nearest = (keys: Key[], semis: number) => keys.reduce((a, b) => (Math.abs(b.semis - semis) < Math.abs(a.semis - semis) ? b : a));


/** The turning cabinet: a horn for the top and a drum for the bottom, each at its own speed and never quite in step. What
 *  turns towards a microphone is louder, brighter and a little sharper; what turns away, the reverse. */
export class Rotor {
  private sr: number; private line: Line; private deep: Line; private horn = 0; private drum = 0.3; private speed = 0.5; private split = 0; private splitTwo = 0; private dull = [0, 0];
  constructor(sr: number) { this.sr = sr; this.line = new Line(0.012 * sr); this.deep = new Line(0.012 * sr); }
  clear() { this.line.clear(); this.deep.clear(); this.split = this.splitTwo = this.dull[0] = this.dull[1] = 0; }
  /** `fast`, 0 to 1: from a slow swirl to a full tremolo. The motors take their time. */
  aim(fast: number, dt: number) { this.speed += (fast - this.speed) * follow(dt, 0.5); }
  /** Turns without a sound, so that no two strikes meet it at the same place. */
  turn(dt: number) { this.horn = (this.horn + 0.8 * 10 ** this.speed * dt) % 1; this.drum = (this.drum + 1 - 0.7 * 9.4 ** this.speed * dt) % 1; }
  process(l: Float32Array, r: Float32Array, n: number) {
    const { sr } = this, a = 1 - Math.exp((-TAU * 800) / sr), dark = 1 - Math.exp((-TAU * 2600) / sr), ms = sr / 1000;
    for (let i = 0; i < n; i++) {
      this.turn(1 / sr);
      const x = 0.5 * (l[i]! + r[i]!); this.split += a * (x - this.split); this.splitTwo += a * (this.split - this.splitTwo);
      this.deep.push(this.splitTwo); this.line.push(x - this.splitTwo);
      for (let c = 0; c < 2; c++) {   // two microphones, a quarter of a turn apart; then what comes back from the wood behind
        const near = Math.cos(TAU * (this.horn - 0.25 * c)), low = Math.cos(TAU * (this.drum - 0.25 * c));
        const direct = this.line.tapLinear((1.2 - 0.22 * near) * ms), back = this.line.tapLinear((4.3 + 0.22 * near) * ms);
        this.dull[c]! += dark * (direct - this.dull[c]!);
        const front = 0.5 + 0.5 * near, top = this.dull[c]! + (direct - this.dull[c]!) * (0.25 + 0.75 * front);
        (c ? r : l)[i] = (0.74 + 0.3 * front) * top + 0.16 * back + (0.95 + 0.14 * low) * this.deep.tapLinear((1.2 - 0.1 * low) * ms);
      }
    }
  }
}
