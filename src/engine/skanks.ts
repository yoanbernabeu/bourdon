// Six stabs striking one chord, short and sharp: what cuts through a wall of bass. Two keyboards, clean, then four
// synthesizers. They follow the clock of the drums, are laid on top of the pulse instead of being chopped by it, and leave
// the low end to the sub.
import type { Beats } from './beats.ts';
import { CHUNK, Noise, Ramp, TAU, band, clamp, follow, saw } from './dsp.ts';
import { Modulator, Spring } from './dub.ts';
import { Echo } from './effects.ts';
import { FIGURES, force as hardness, written } from './patterns.ts';
import { Rotor, keyboard, nearest, type Key, type Keyboard } from './keys.ts';
import type { SkankSettings } from './settings.ts';
import type { Buses } from './voice.ts';

const NOTES = 4, TWINS = 2, C2 = 65.40639;

interface Sound {
  wave: Keyboard | 'saw' | 'pulse';
  twins: number;     // oscillators a note, on each side
  wide: number;      // cents between the furthest two
  low: number;       // semitones above C2: the chord is folded into the octave that starts here
  hold: number; sag: number; fall: number;       // seconds: held at LENGTH 50, fading while held, let go
  dark: number; reach: number;                   // cutoff in Hz at TONE 0, octaves up to TONE 100
  open: number; snap: number;                    // octaves opened by the strike at TONE 50, seconds to close again
  q: number;         // width of the filter: 1.4 is flat, 0.2 whistles
  cut: number;       // Hz, high-pass
  blip: number; settle: number;                  // semitones the strike starts from, seconds to come down
  tick: number;      // noise of the contact
  push: number;      // saturation, 0 for none
  space: number; gain: number;                   // space: how much goes to the spring
  even: number;      // dB given back from TONE 100 to TONE 0: a closed filter takes the loudness away
  bite: number;      // how far TONE brings the upper mids forward
}
const SOUNDS: Sound[] = [
  // Piano: a concert grand struck hard, the dampers fall at once
  { wave: 'piano', twins: 1, wide: 0, low: 21, hold: 0.095, sag: 9, fall: 0.01, dark: 800, reach: 4.4, open: 0.5, snap: 0.06, q: 1.4, cut: 260, blip: 0, settle: 0.004, tick: 0, push: 0, space: 0.16, gain: 0.5, even: 13, bite: 1 },
  // Organ: drawbars, percussion and a turning cabinet, a flat top and a clean stop
  { wave: 'organ', twins: 1, wide: 0, low: 19, hold: 0.1, sag: 9, fall: 0.01, dark: 450, reach: 3.4, open: 0.3, snap: 0.06, q: 1.4, cut: 170, blip: 0, settle: 0.004, tick: 0, push: 0, space: 0.14, gain: 0.58, even: 4, bite: 0.8 },
  // Razor: a stack of saws cut off clean
  { wave: 'saw', twins: 2, wide: 22, low: 24, hold: 0.07, sag: 0.25, fall: 0.009, dark: 620, reach: 4.2, open: 2.2, snap: 0.045, q: 0.8, cut: 300, blip: 7, settle: 0.004, tick: 0.25, push: 2.4, space: 0.16, gain: 0.5, even: 0, bite: 0 },
  // Square: the cheap keyboard of the eighties, hollow and dry
  { wave: 'pulse', twins: 1, wide: 7, low: 26, hold: 0.085, sag: 0.6, fall: 0.006, dark: 620, reach: 4.2, open: 0.8, snap: 0.05, q: 1.1, cut: 280, blip: 0, settle: 0.004, tick: 0.12, push: 1.5, space: 0.12, gain: 0.5, even: 0, bite: 0 },
  // Acid: the filter does the talking
  { wave: 'saw', twins: 1, wide: 9, low: 19, hold: 0.1, sag: 0.3, fall: 0.012, dark: 260, reach: 3.7, open: 2.2, snap: 0.05, q: 0.24, cut: 240, blip: 0, settle: 0.004, tick: 0.05, push: 2.6, space: 0.14, gain: 0.5, even: 0, bite: 0 },
  // Dub chord: softer and longer, made for the echo
  { wave: 'saw', twins: 2, wide: 16, low: 17, hold: 0.15, sag: 0.16, fall: 0.07, dark: 200, reach: 4.6, open: 2.2, snap: 0.1, q: 0.6, cut: 190, blip: 0, settle: 0.004, tick: 0, push: 1.5, space: 0.4, gain: 0.62, even: 0, bite: 0 },
];

interface Sends { echoL: Float32Array; echoR: Float32Array; springL: Float32Array; springR: Float32Array }

class Stab {
  private p: Sound; private sr: number; private noise: Noise;
  private phase = new Float64Array(2 * NOTES * TWINS); private hz = new Float64Array(NOTES); private count = 0;
  private z = new Float64Array(8);
  keys: Key[] | null; private rotor: Rotor | null; private mod: Modulator; private held: Key[] = []; private rate = new Float64Array(NOTES); private place = 0;   // a keyboard: its keys under the fingers, and how far into them
  private age = 0; private left = 0; private goal = 0; private env = 0; private bright = 1; private tick = 0; private thrown = false; private low = false;
  private echo = new Ramp(); private gain = new Ramp(); private fader = 0;
  private x = [new Float32Array(CHUNK), new Float32Array(CHUNK)]; private dry = new Float32Array(CHUNK); private teeth = new Float64Array(8); private tone = 0.5;
  constructor(sr: number, p: Sound, seed: number) { this.sr = sr; this.p = p; this.noise = new Noise(seed); this.keys = p.wave === 'piano' || p.wave === 'organ' ? keyboard(p.wave, sr) : null; this.rotor = p.wave === 'organ' ? new Rotor(sr) : null; this.mod = new Modulator(sr); this.phase.forEach((_, i) => { this.phase[i] = 0.5 + 0.5 * this.noise.next(); }); }
  clear() { this.env = this.goal = this.left = this.tick = 0; this.z.fill(0); this.teeth.fill(0); this.gain.value = 0; this.rotor?.clear(); this.mod.clear(); }

  /** `length`: times the length of the sound. `chord`: semitones above C2, in any octave. `low`: an octave down. */
  strike(force: number, chord: number[], length: number, thrown: boolean, low: boolean) {
    const { p } = this, from = p.low - (low ? 12 : 0); this.low = low;
    const notes = chord.slice(0, NOTES).map((x) => from + ((((x - from) % 12) + 12) % 12)).sort((x, y) => x - y);
    if (p.wave === 'piano') while (notes.length < NOTES) notes.push(notes[notes.length - chord.length]! + 12);   // two hands: the octave is doubled
    this.count = notes.length; this.place = 0;
    notes.forEach((x, i) => {
      this.hz[i] = C2 * 2 ** (x / 12);
      if (this.keys) { const key = nearest(this.keys, x); this.held[i] = key; this.rate[i] = 2 ** ((x - key.semis) / 12); }
    });
    this.age = 0; this.goal = force; this.left = p.hold * length; this.bright = force; this.tick = p.tick * force; this.thrown = thrown;
  }

  /** Returns the loudest level. */
  render(s: SkankSettings['stabs'][number], out: Buses, at: number, n: number, sends: Sends) {
    const { p, sr } = this, dt = n / sr;
    this.tone += (s.tone - this.tone) * follow(dt, 0.02); this.rotor?.aim(this.tone, dt); this.mod.turn(s.rate, dt);
    this.fader += (s.level ** 2.2 - this.fader) * follow(dt, 0.02);
    if (this.left <= 0 && this.env < 1e-4) { if (this.env) this.clear(); this.rotor?.turn(dt); return 0; }
    this.env += this.left > 0 ? (this.goal - this.env) * follow(dt, 0.0006) : -this.env * follow(dt, p.fall);
    this.goal *= Math.exp(-dt / p.sag);
    this.gain.to(p.gain * this.fader * this.env * 10 ** ((p.even * (0.55 - this.tone)) / 20), n);
    this.echo.to(this.thrown ? 1.3 : s.echo, n);

    const snap = this.bright * Math.exp(-this.age / p.snap), bend = 2 ** ((p.blip * Math.exp(-this.age / p.settle)) / 12), each = 0.8 / Math.sqrt(this.count * p.twins);
    for (let c = 0; c < 2; c++) {
      const x = this.x[c]!.fill(0);
      if (this.keys) for (let k = 0; k < this.count; k++) {
        const key = c ? this.held[k]!.r : this.held[k]!.l, rate = this.rate[k]!, loud = 1 / Math.sqrt(this.count);
        for (let i = 0; i < n; i++) {
          const q = (this.place + i) * rate, j = q | 0, f = q - j; if (j + 2 >= key.length) break;
          const a = j ? key[j - 1]! : 0, b = key[j]!, d = key[j + 1]!, e = key[j + 2]!;
          x[i]! += loud * (b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a))));
        }
      }
      else for (let k = 0; k < this.count; k++) for (let t = 0; t < p.twins; t++) {
        const place = (t + 0.5 * c) / (p.twins - 0.5) - 0.5, inc = Math.min(0.45, (this.hz[k]! * bend * 2 ** ((p.wide * place) / 1200)) / sr), inv = 1 / inc, j = 2 * (k * TWINS + t) + c;
        let phase = this.phase[j]!;
        const gap = p.wave === 'pulse' ? 0.36 : 0;
        for (let i = 0; i < n; i++) {
          phase += inc; if (phase >= 1) phase -= 1;
          let y = saw(phase, inc, inv);
          if (gap) { const q = phase + gap; y -= saw(q >= 1 ? q - 1 : q, inc, inv); }
          x[i]! += each * y;
        }
        this.phase[j] = phase;
      }
    }
    // The keyboards bite with TONE: the upper mids come forward, then some air. Filters only, nothing is bent.
    if (p.bite) for (let c = 0; c < 2; c++) {
      this.dry.set(this.x[c]!);
      for (const [j, hz, wide, more] of [[0, 3200, 1.1, 2.5], [2, 7500, 1.2, 1.5]] as const) band(this.teeth, 4 * c + j, hz, wide, wide * more * p.bite * 1.7 * this.tone * this.tone, sr, this.dry, this.x[c]!, n);
    }
    this.place += n; this.age += dt; this.left -= dt;

    const fc = clamp(p.dark * 2 ** (p.reach * this.tone + p.open * (0.4 + 1.2 * this.tone) * snap), 60, 0.4 * sr), g = Math.tan((0.5 * TAU * fc) / sr), a1 = 1 / (1 + g * (g + p.q)), a2 = g * a1, a3 = g * a2;
    const cut = 1 - Math.exp((-TAU * p.cut * (this.low ? 0.6 : 1)) / sr), blunt = Math.exp(-1 / (0.0015 * sr)), from = this.tick;
    for (let c = 0; c < 2; c++) {
      const x = this.x[c]!, o = 4 * c; let s1 = this.z[o]!, s2 = this.z[o + 1]!, h1 = this.z[o + 2]!, h2 = this.z[o + 3]!, tick = from;
      for (let i = 0; i < n; i++) {
        tick *= blunt;
        const v3 = x[i]! - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
        s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
        const w = v2 + tick * this.noise.next(); h1 += cut * (w - h1); const y = w - h1; h2 += cut * (y - h2);
        x[i] = p.push ? Math.tanh(p.push * (y - h2)) : y - h2;
      }
      this.z[o] = s1; this.z[o + 1] = s2; this.z[o + 2] = h1; this.z[o + 3] = h2; this.tick = tick;
    }
    const [l, r] = this.x as [Float32Array, Float32Array]; let top = 0; this.rotor?.process(l, r, n); this.mod.process(l, r, n, s.mod, s.depth);
    for (let i = 0; i < n; i++) {
      const v = this.gain.next(), e = this.echo.next(), a = v * l[i]!, b = v * r[i]!, j = at + i;
      out.dryL[j]! += a; out.dryR[j]! += b; sends.echoL[i]! += e * a; sends.echoR[i]! += e * b; sends.springL[i]! += 2 * p.space * a; sends.springR[i]! += 2 * p.space * b;
      top = Math.max(top, Math.abs(a), Math.abs(b));
    }
    return top;
  }
}

export class Skanks {
  /** Loudest level of each since the display last asked. */
  meters = new Float64Array(SOUNDS.length);
  /** What comes back from their echo and their spring, for the display. */
  dub = 0; sprung = 0;
  private echo: Echo; private spring: Spring; private sr: number; private back = new Ramp(); private wet = new Ramp();
  private sends: Sends = { echoL: new Float32Array(CHUNK), echoR: new Float32Array(CHUNK), springL: new Float32Array(CHUNK), springR: new Float32Array(CHUNK) };
  private stabs: Stab[]; private pending = new Uint8Array(SOUNDS.length); private noise = new Noise(4242);
  constructor(sr: number) { this.sr = sr; this.echo = new Echo(sr); this.spring = new Spring(sr); this.stabs = SOUNDS.map((p, i) => new Stab(sr, p, 991 + 37 * i)); }
  /** The recorded piano has arrived. */
  load(piano: Key[]) { this.stabs[0]!.keys = piano; }
  /** By hand, the whole stab thrown into the echo. Heard even when it is muted. */
  hit(which: number) { this.pending[which] = 1; }
  shut() { this.pending.fill(0); for (const x of [...this.stabs, this.echo, this.spring]) x.clear(); }
  crash() { this.spring.crash(); }

  /** `clock` has just moved on. `shift`: where the notes of the drones stand, which the chord follows. */
  render(s: SkankSettings, chance: number, shift: number, clock: Beats, out: Buses, at: number, n: number) {
    const { echoL, echoR, springL, springR } = this.sends; for (const x of [echoL, echoR, springL, springR]) x.fill(0);
    const step = Math.floor(clock.position), moved = clock.first || step !== Math.floor(clock.before);
    s.stabs.forEach((p, i) => {
      const stab = this.stabs[i]!, strike = (force: number, thrown: boolean) => stab.strike(force, s.chord.map((x) => x + shift), s.length, thrown, FIGURES[p.rhythm]![2] ?? false);
      if (this.pending[i]) { this.pending[i] = 0; strike(1, true); }
      else if (moved && p.open) {
        const c = written(FIGURES[p.rhythm]![1], clock.first ? 0 : step), force = hardness(c);
        // Like the drums: CHANCE leaves out the light strikes, never those that hold the rhythm.
        if (force && (force > 0.75 || 0.5 * (this.noise.next() + 1) >= 0.7 * chance)) strike(force, c >= 'a');
      }
      this.meters[i] = Math.max(this.meters[i]!, stab.render(p, out, at, n, this.sends));
    });
    // Their own echo, thin at both ends so that the repeats leave room for the bass; a little of it drips into the spring.
    this.echo.process(echoL, echoR, 0, n, s.echo, 260);
    for (let i = 0; i < n; i++) { springL[i]! += 0.25 * echoL[i]!; springR[i]! += 0.25 * echoR[i]!; }
    this.spring.process(springL, springR, n, s.spring);
    this.back.to(this.back.value + (s.echo.level - this.back.value) * follow(n / this.sr, 0.03), n); this.wet.to(this.wet.value + (s.spring.level - this.wet.value) * follow(n / this.sr, 0.03), n);
    let heard = 0, sprung = 0;
    for (let i = 0; i < n; i++) {
      const e = this.back.next(), w = 1.6 * this.wet.next(), a = e * echoL[i]!, b = e * echoR[i]!, c = w * springL[i]!, d = w * springR[i]!;
      out.dryL[at + i]! += a + c; out.dryR[at + i]! += b + d; heard += a * a + b * b; sprung += c * c + d * d;
    }
    const slow = follow(n / this.sr, 0.12); this.dub += (Math.sqrt(heard / (2 * n)) - this.dub) * slow; this.sprung += (Math.sqrt(sprung / (2 * n)) - this.sprung) * slow;
  }
}
