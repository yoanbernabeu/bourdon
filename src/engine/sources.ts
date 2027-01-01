// The sources that hold a note by themselves: a rubbed bowl, a reed, a choir, a machine. All are computed, none recorded.
// Each one fills `l` and `r` with two layers, `beat` Hz apart; the filter, the movements and the rest of the voice come after.
import { Noise, Ramp, TAU, band, clamp, saw } from './dsp.ts';

/** What a voice lends to its source: a slow wandering, -1 to 1, one for each `k` up to 111. */
export type Wander = (k: number, seconds: number) => number;
export interface Source { render(l: Float32Array, r: Float32Array, hz: number, beat: number, body: number, n: number): void }

// ---- Bowl ---------------------------------------------------------------------------------------------------------
// How a struck or rubbed bowl rings, then the crowded tones of a gong between them. None is a harmonic but the first.
const RING = [1, 2.71, 5.12, 8.04, 11.4, 1.48, 2.09, 2.56, 3.39, 4.08, 6.23, 7.36], ROUND = 5;
const RING_LEVEL = [1, 0.85, 0.62, 0.4, 0.22, 0.34, 0.5, 0.45, 0.52, 0.46, 0.42, 0.34];

/** Metal rubbed without end, and touched by a soft mallet now and then. Every tone is a close pair, which makes it
 *  turn. BODY goes from a round bowl to a dirty gong. */
export class Bowl implements Source {
  private sr: number; private noise: Noise; private wander: Wander;
  private sin = new Float64Array(2 * RING.length); private cos = new Float64Array(2 * RING.length);
  private left = Array.from({ length: 2 * RING.length }, () => new Ramp()); private right = Array.from({ length: 2 * RING.length }, () => new Ramp());
  private since = 60; private next = 1.5; private force = 0; private rub = new Float64Array(8);
  constructor(sr: number, noise: Noise, wander: Wander) {
    this.sr = sr; this.noise = noise; this.wander = wander;
    for (let j = 0; j < this.sin.length; j++) { const p = Math.PI * noise.next(); this.sin[j] = Math.sin(p); this.cos[j] = Math.cos(p); }
  }
  render(l: Float32Array, r: Float32Array, hz: number, beat: number, body: number, n: number) {
    const { sr, noise, wander } = this;
    this.since += n / sr; this.next -= n / sr;
    if (this.next <= 0) { this.next = 11 + 5 * noise.next(); this.since = 0; this.force = 0.75 + 0.25 * noise.next(); }
    const low = clamp((130 / hz) ** 0.25, 0.7, 1.2);
    for (let c = 0; c < 2; c++) {
      const out = c ? r : l;
      for (let i = 0; i < n; i++) out[i] = 0.02 * noise.next();
      for (let m = 1; m < 3; m++) band(this.rub, (c * 2 + m - 1) * 2, hz * RING[m]!, 0.01, 1.2, sr, out, out, n);   // the stick on the rim
      for (let i = 0; i < n; i++) out[i]! *= 0.2;
    }
    for (let c = 0; c < 2; c++) for (let m = 0; m < RING.length; m++) {
      const j = c * RING.length + m, ratio = RING[m]!, f = (hz + c * beat) * ratio * (1 + (c ? 0.0008 : -0.0008) * (m ? 1 : 0.3));
      const held = m < ROUND ? 1 - 0.45 * body * (m ? 1 : 0.6) : 1.15 * body ** 1.3;
      const struck = this.force * (1 - Math.exp(-this.since / 0.025)) * Math.exp((-this.since * ratio ** 0.7) / 5) * (0.9 + 0.5 * (ratio > 2 ? 1 : 0));
      const a = f < 0.2 * sr ? 0.26 * low * RING_LEVEL[m]! * held * ((m ? 0.5 + 0.5 * wander(j, 5 + m) : 0.9 + 0.1 * wander(j, 9)) + struck) : 0;
      const place = m ? 0.75 * wander(j + 40, 13) : c ? 0.15 : -0.15, left = this.left[j]!, right = this.right[j]!;
      left.to(a * Math.sqrt(1 - place), n); right.to(a * Math.sqrt(1 + place), n);
      if (a === 0 && Math.abs(left.value) + Math.abs(right.value) < 1e-9) continue;
      const e = 2 * Math.sin(0.5 * TAU * Math.min(0.2, f / sr));
      let x = this.sin[j]!, y = this.cos[j]!;
      for (let i = 0; i < n; i++) { x += e * y; y -= e * x; l[i]! += x * left.next(); r[i]! += x * right.next(); }
      const fix = 1.5 - 0.5 * (x * x + y * y + e * x * y);
      this.sin[j] = x * fix; this.cos[j] = y * fix;
    }
  }
}

// ---- Reed ---------------------------------------------------------------------------------------------------------
const REEDS = [[1, 0.62, 0.3], [1.0021, 0.5, -0.6], [2, 0.3, 0.5]] as const;   // pitch, level, place
const BOX = [[620, 0.5, 0.5], [1450, 0.35, 0.8], [2900, 0.3, 0.6]] as const;     // Hz, width, level

/** Three brass reeds a layer, as in a harmonium, on bellows that are pushed, then pulled. BODY goes from a soft reed in
 *  a closed box to a thin one that talks through the nose. */
export class Reed implements Source {
  private sr: number; private wander: Wander; private noise: Noise;
  private phase = new Float64Array(2 * REEDS.length); private bellows = 0; private box = new Float64Array(12); private felt = [0, 0]; private air = 0; private push = new Ramp();
  private dry = new Float32Array(64);
  constructor(sr: number, noise: Noise, wander: Wander) { this.sr = sr; this.noise = noise; this.wander = wander; this.bellows = 0.5 + 0.5 * noise.next(); for (let j = 0; j < 6; j++) this.phase[j] = 0.5 + 0.5 * noise.next(); }
  render(l: Float32Array, r: Float32Array, hz: number, beat: number, body: number, n: number) {
    const { sr, wander, noise } = this;
    this.bellows = (this.bellows + (n / sr) * (0.19 + 0.05 * wander(0, 17))) % 1;
    const turn = Math.abs(Math.sin(Math.PI * this.bellows)), wind = 1 - 0.55 * Math.exp(-9 * turn) + 0.08 * wander(1, 3);   // a short loss of breath when they change way
    const duty = 0.44 - 0.3 * body ** 0.8, even = (1.2 * 0.68 ** body * clamp((hz / 130) ** 0.2, 1, 1.6)) / Math.sqrt(duty * (1 - duty));   // as loud whatever BODY does
    const dull = 1 - Math.exp((-TAU * Math.min(0.3 * sr, hz * (2.5 + 22 * body) * wind + 250)) / sr);
    l.fill(0, 0, n); r.fill(0, 0, n);
    for (let c = 0; c < 2; c++) for (let u = 0; u < REEDS.length; u++) {
      const j = c * REEDS.length + u, [ratio, level, side] = REEDS[u]!, place = (c ? -1 : 1) * side * clamp((hz - 30) / 110, 0.25, 1);
      const inc = Math.min(0.45, ((hz + c * beat) * ratio * (1 + 0.0012 * (wind - 1) + 0.0004 * wander(4 + j, 6))) / sr), inv = 1 / inc, a = 0.15 * even * level * (0.85 + 0.15 * wander(12 + j, 5)), gl = a * Math.sqrt(1 - place), gr = a * Math.sqrt(1 + place);
      let p = this.phase[j]!;
      for (let i = 0; i < n; i++) {
        let q = p + duty; if (q >= 1) q -= 1;
        const y = saw(p, inc, inv) - saw(q, inc, inv);
        l[i]! += gl * y; r[i]! += gr * y;
        p += inc; if (p >= 1) p -= 1;
      }
      this.phase[j] = p;
    }
    this.push.to(wind, n);
    for (let c = 0; c < 2; c++) {
      const x = c ? r : l, { dry } = this; let z = this.felt[c]!;
      for (let i = 0; i < n; i++) { z += dull * (x[i]! - z); x[i] = z; }
      this.felt[c] = z;
      dry.set(x.subarray(0, n));
      for (let m = 0; m < BOX.length; m++) band(this.box, (c * 3 + m) * 2, BOX[m]![0] * (c ? 1.04 : 1), BOX[m]![1], BOX[m]![2] * (0.25 + 1.1 * body), sr, dry, x, n);
    }
    for (let i = 0; i < n; i++) { const w = this.push.next(); this.air += 0.25 * (noise.next() - this.air); const s = 0.006 * this.air; l[i] = w * (l[i]! + s); r[i] = w * (r[i]! - s); }
  }
}

// ---- Choir --------------------------------------------------------------------------------------------------------
// Where the throat rings for oo, oh, ah, eh, ee: Hz, then level. The last two are what makes it a voice.
const THROAT = [
  [350, 600, 2700, 2900, 1, 0.32, 0.1, 0.1], [430, 820, 2600, 2850, 1, 0.5, 0.16, 0.14], [680, 1120, 2600, 2900, 1, 0.75, 0.3, 0.22],
  [420, 1750, 2600, 3200, 1, 0.55, 0.4, 0.24], [300, 2050, 2800, 3300, 1, 0.6, 0.48, 0.3],
];
const WIDE = [95, 110, 170, 200];   // Hz
const SINGERS = 4;

/** Four singers a side, none with the same vibrato, who never breathe together. BODY moves their mouths, from oo through
 *  ah to ee. */
export class Choir implements Source {
  private sr: number; private wander: Wander; private noise: Noise;
  private phase = new Float64Array(2 * SINGERS); private shake = new Float64Array(2 * SINGERS); private folds = new Float64Array(4); private mouth = new Float64Array(16);
  private level = Array.from({ length: 2 * SINGERS }, () => new Ramp()); private src = new Float32Array(64);
  constructor(sr: number, noise: Noise, wander: Wander) { this.sr = sr; this.noise = noise; this.wander = wander; for (let j = 0; j < 2 * SINGERS; j++) { this.phase[j] = 0.5 + 0.5 * noise.next(); this.shake[j] = 0.5 + 0.5 * noise.next(); } }
  render(l: Float32Array, r: Float32Array, hz: number, beat: number, body: number, n: number) {
    const { sr, wander, noise, src } = this, high = clamp(Math.log2(hz / 150), 0, 2.5);
    const at = clamp((body + 0.05 * wander(30, 8)) * (THROAT.length - 1), 0, THROAT.length - 1.001), k = Math.floor(at), mix = at - k, a = THROAT[k]!, b = THROAT[k + 1]!;
    const voice = (4.6 + 7 * body * (1 - body)) * 2 ** (-0.3 * high);   // as loud on every vowel
    const soft = 1 - Math.exp((-TAU * Math.min(0.3 * sr, 380 + 2.5 * hz)) / sr);
    for (let c = 0; c < 2; c++) {
      src.fill(0, 0, n);
      for (let u = 0; u < SINGERS; u++) {
        const j = c * SINGERS + u;
        this.shake[j] = (this.shake[j]! + ((4.7 + 0.28 * ((j * 3) % 8 / 2) + 0.3 * wander(j, 4)) * n) / sr) % 1;
        const vibrato = (0.0035 + 0.0025 * wander(8 + j, 5)) * Math.sin(TAU * this.shake[j]!) + 0.0022 * wander(16 + j, 3.5);
        const inc = Math.min(0.45, ((hz + (u & 1) * beat) * (1 + vibrato)) / sr), inv = 1 / inc, level = this.level[j]!;
        level.to(0.3 * (0.72 + 0.28 * wander(24 + j, 6)), n);
        let p = this.phase[j]!;
        for (let i = 0; i < n; i++) { src[i]! += level.next() * saw(p, inc, inv); p += inc; if (p >= 1) p -= 1; }
        this.phase[j] = p;
      }
      let y = this.folds[c * 2]!, z = this.folds[c * 2 + 1]!; const out = c ? r : l;
      for (let i = 0; i < n; i++) { y += soft * (src[i]! - y); z += 0.5 * (noise.next() - z); src[i] = voice * (y + 0.018 * z); out[i] = 0.1 * voice * y; }
      this.folds[c * 2] = y; this.folds[c * 2 + 1] = z;
      for (let m = 0; m < 4; m++) {
        let f = a[m]! * (b[m]! / a[m]!) ** mix * (1 + 0.06 * high) * (c ? 1.02 : 0.98); if (m === 0) f = Math.max(f, 1.05 * hz); else if (m === 1) f = Math.max(f, 1.9 * hz);   // a high singer opens up to reach the note
        const width = (WIDE[m]! + 0.25 * hz) / f;
        band(this.mouth, (c * 4 + m) * 2, f, width, (a[m + 4]! + (b[m + 4]! - a[m + 4]!) * mix) * width * (1 + 0.9 * m) * 1.05, sr, src, out, n);
      }
    }
  }
}

// ---- Hum ----------------------------------------------------------------------------------------------------------
/** A transformer: the note, and above all its octave, as iron hums at twice the mains. BODY loosens the plates: they
 *  buzz, they spark, and a motor starts to turn behind. */
export class Hum implements Source {
  private sr: number; private wander: Wander; private noise: Noise;
  private phase = [0, 0.37]; private rotor = 0; private spark = [1, 1]; private was = [0, 0]; private hiss = [0, 0];
  constructor(sr: number, noise: Noise, wander: Wander) { this.sr = sr; this.noise = noise; this.wander = wander; this.rotor = 0.5 + 0.5 * noise.next(); }
  render(l: Float32Array, r: Float32Array, hz: number, beat: number, body: number, n: number) {
    const { sr, wander, noise } = this, dirt = body ** 1.2, heavy = 0.5 + 0.18 * wander(0, 9);
    const edge = Math.min(3 + 70 * dirt, (sr / (30 * hz)) ** 2), mean = 1 / Math.sqrt(TAU * edge), buzz = (0.1 + 0.75 * dirt) * (0.8 + 0.2 * wander(1, 4));   // as sharp as the sample rate allows
    const turns = hz / 2 ** Math.max(0, Math.ceil(Math.log2(hz / 9))) / sr, lurch = 0.6 * dirt;
    const near = clamp((hz - 30) / 200, 0.1, 0.6);
    l.fill(0, 0, n); r.fill(0, 0, n);
    let t = this.rotor;
    for (let c = 0; c < 2; c++) {
      const inc = ((hz + c * beat) * (1 + 0.0005 * wander(4 + c, 7) + 0.0012 * dirt * wander(6 + c, 2))) / sr, lead = 0.42 * Math.sqrt(1 + near), other = 0.42 * Math.sqrt(1 - near), a = c ? l : r, b = c ? r : l;
      let p = this.phase[c]!, spark = this.spark[c]!, was = this.was[c]!, z = this.hiss[c]!; t = this.rotor;
      for (let i = 0; i < n; i++) {
        const s = Math.sin(TAU * p), d = Math.cos(TAU * p), s2 = 2 * s * d, c2 = 1 - 2 * s * s, s4 = 2 * s2 * c2, c4 = 1 - 2 * s2 * s2;
        const hit = Math.exp(edge * (c2 - 1));
        if (c2 < 0 && was >= 0) spark = 1 + 0.55 * dirt * noise.next();   // no two sparks alike, changed while none is lit
        was = c2; z += 0.6 * (noise.next() - z);
        const turn = 1 - lurch * (0.5 - 0.5 * Math.cos(TAU * t)) ** 2;
        const y = (0.62 * s + heavy * (0.8 * s2 + 0.6 * c2) + 0.2 * (s4 + 0.5 * c4) + 0.1 * (s4 * c2 + c4 * s2) + buzz * (2.2 * (hit - mean) * spark + 1.6 * dirt * hit * z)) * turn;
        a[i]! += lead * y; b[i]! += other * y;
        p += inc; if (p >= 1) p -= 1;
        t += turns; if (t >= 1) t -= 1;
      }
      this.phase[c] = p; this.spark[c] = spark; this.was[c] = was; this.hiss[c] = z;
    }
    this.rotor = t;
  }
}
