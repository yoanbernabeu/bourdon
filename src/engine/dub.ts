// What a dub engineer keeps at hand for the skanks alone: a modulation on each stab, and a spring to throw them into.
import { Line, Noise, Ramp, TAU, follow } from './dsp.ts';

/** What the Dub page can do to a stab. */
export const MODS = ['Off', 'Phaser', 'Flanger', 'Chorus', 'Pan', 'Wah'] as const;
const STAGES = 6;

/** One modulation at a time. It keeps turning between the strikes, so that no two stabs fall at the same place of it. */
export class Modulator {
  private sr: number; private at = 0; private kind = 0; private depth = 0;
  private z = new Float64Array(4 * STAGES); private back = [0, 0]; private lines: Line[]; private delay = [new Ramp(), new Ramp()];
  constructor(sr: number) { this.sr = sr; this.lines = [0, 1].map(() => new Line(0.02 * sr)); }
  clear() { this.z.fill(0); this.back.fill(0); for (const l of this.lines) l.clear(); }
  turn(rate: number, dt: number) { this.at = (this.at + rate * dt) % 1; }
  process(l: Float32Array, r: Float32Array, n: number, kind: number, depth: number) {
    if (kind !== this.kind) { this.kind = kind; this.clear(); this.depth = 0; for (const d of this.delay) d.value = 0; }
    if (!kind) return;
    const { sr, z } = this, d = (this.depth += (depth - this.depth) * follow(n / sr, 0.02)), what = MODS[kind];
    for (let c = 0; c < 2; c++) {
      const x = c ? r : l, move = Math.sin(TAU * (this.at + (what === 'Pan' ? 0 : 0.2 * c)));
      if (what === 'Phaser') {   // three notches that sweep over four octaves, and what stands between them rings a little
        const g = Math.tan((Math.PI * 850 * 2 ** (2 * d * move)) / sr), a = (g - 1) / (g + 1), feed = 0.6 * d, o = 2 * STAGES * c; let back = this.back[c]!;
        for (let i = 0; i < n; i++) {
          const u = x[i]! + feed * back; let y = u;
          for (let s = 0; s < STAGES; s++) { const j = o + 2 * s, w = a * y + z[j]! - a * z[j + 1]!; z[j] = y; z[j + 1] = w; y = w; }
          back = y; x[i] = (1 - 0.6 * feed) * (u + 0.5 * d * (y - u));
        }
        this.back[c] = back;
      } else if (what === 'Flanger' || what === 'Chorus') {
        const thin = what === 'Flanger', ms = thin ? 0.35 + 1.7 * d * (1 + move) : 7 + 2.5 * d * move, line = this.lines[c]!, ramp = this.delay[c]!, feed = thin ? 0.62 * d : 0;
        if (!ramp.value) ramp.value = (ms * sr) / 1000;
        ramp.to((ms * sr) / 1000, n);
        for (let i = 0; i < n; i++) { const y = line.tapLinear(ramp.next()); line.push(x[i]! + feed * y); x[i] = (1 - 0.25 * d) * x[i]! + 0.65 * d * y; }
      } else if (what === 'Pan') {
        const side = c ? move : -move, ramp = this.delay[c]!; ramp.to(Math.SQRT2 * Math.sin((Math.PI / 4) * (1 + d * side)), n);
        for (let i = 0; i < n; i++) x[i]! *= ramp.next();
      } else {   // Wah: a narrow band that walks up and down
        const k = 0.5, g = Math.tan((Math.PI * 1000 * 2 ** (1.6 * move)) / sr), a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2; let s1 = z[2 * c]!, s2 = z[2 * c + 1]!;
        for (let i = 0; i < n; i++) { const v3 = x[i]! - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; x[i] = (1 - 0.9 * d) * x[i]! + 1.9 * d * k * v1; }
        z[2 * c] = s1; z[2 * c + 1] = s2;
      }
    }
  }
}

const COILS = [[0.0331, 0.0427], [0.0367, 0.0463]], SECTIONS = 20, STRETCH = 4;
/** A tank of springs, two for each side. In a coil the lows travel faster than the highs: every bounce is a little chirp,
 *  drawn out further at each return. */
export class Spring {
  private sr: number; private lines: Line[]; private coils: Float64Array[]; private low = new Float64Array(4); private cut = new Float64Array(2); private tone = new Float64Array(2);
  private place = 0; private quiet = 9; private kick = 0; private rumble = 0; private noise = new Noise(60517); private bite = 0.5;
  constructor(sr: number) { this.sr = sr; this.lines = COILS.flat().map((t) => new Line(t * sr)); this.coils = this.lines.map(() => new Float64Array(2 * SECTIONS * STRETCH)); }
  clear() { for (const l of this.lines) l.clear(); for (const c of this.coils) c.fill(0); this.low.fill(0); this.cut.fill(0); this.tone.fill(0); this.kick = this.rumble = 0; this.quiet = 9; }
  /** Somebody bangs on the tank. */
  crash() { this.kick = 1; }

  process(l: Float32Array, r: Float32Array, n: number, s: { decay: number; drip: number; tone: number }) {
    const { sr } = this, dt = n / sr; let heard = this.kick > 1e-4;
    for (let i = 0; i < n && !heard; i++) heard = Math.abs(l[i]!) + Math.abs(r[i]!) > 1e-6;
    this.quiet = heard ? 0 : this.quiet + dt; if (this.quiet > 1.5 * s.decay + 0.5) { l.fill(0, 0, n); r.fill(0, 0, n); return; }
    this.bite += (s.drip - this.bite) * follow(dt, 0.05);
    const a = 0.3 + 0.42 * this.bite, damp = 1 - Math.exp((-TAU * 4300) / sr), cut = 1 - Math.exp((-TAU * 180) / sr), tone = 1 - Math.exp((-TAU * s.tone) / sr), fall = Math.exp(-1 / (0.05 * sr)), dull = 1 - Math.exp((-TAU * 700) / sr);
    const gains = COILS.flat().map((t) => 10 ** ((-3 * (t + 0.004)) / s.decay));
    for (let i = 0; i < n; i++) {
      let bang = 0; if (this.kick > 1e-4) { this.rumble += dull * (this.kick * this.noise.next() - this.rumble); bang = 2.6 * this.rumble + 0.2 * this.kick * this.noise.next(); this.kick *= fall; }
      const spot = this.place; this.place = (spot + 1) % STRETCH;
      for (let c = 0; c < 2; c++) {
        const x = c ? r : l; this.cut[c]! += cut * (x[i]! - this.cut[c]!); const dry = x[i]! - this.cut[c]! + bang; let wet = 0;
        for (let t = 0; t < 2; t++) {
          const j = 2 * c + t, line = this.lines[j]!, z = this.coils[j]!, back = line.tap(Math.round(COILS[c]![t]! * sr));
          this.low[j]! += damp * (back - this.low[j]!); let y = dry + (t ? -1 : 1) * gains[j]! * this.low[j]!;
          for (let k = 0; k < SECTIONS; k++) { const q = 2 * (k * STRETCH + spot), w = a * y + z[q]! - a * z[q + 1]!; z[q] = y; z[q + 1] = w; y = w; }
          line.push(y); wet += t ? -back : back;
        }
        this.tone[c]! += tone * (wet - this.tone[c]!); x[i] = 0.6 * this.tone[c]!;
      }
    }
  }
}
