// One drone voice: two layers a few beats apart, a saturated ladder filter, a stereo ensemble, and slow drifts that
// never line up. Nothing in it stands still: pitch, level and place of every oscillator wander on their own.
import { CHUNK, Line, Noise, Ramp, TAU, band, clamp, follow } from './dsp.ts';
import type { VoiceSettings } from './settings.ts';
import { Bowl, Choir, Hum, Reed, type Source } from './sources.ts';

const UNISON = 3, PARTIALS = 16, LOOP = 8192, BANDS = 5;
// Organ stops: which harmonics a rank of pipes is made of.
const STOPS = [1, 0.85, 0.6, 0.75, 0.3, 0.55, 0.2, 0.5, 0.22, 0.28, 0.12, 0.36, 0.12, 0.14, 0.12, 0.3];
const BREATH = [1, 2, 3, 4, 6], BREATH_LEVEL = [0.8, 0.5, 0.36, 0.28, 0.2];
const BODY_HZ = [210, 540, 2300], BODY_GAIN = [0.6, 0.45, 0.4];   // the wooden box of the string
const C2 = 65.40639;

export interface Buses { dryL: Float32Array; dryR: Float32Array; echoL: Float32Array; echoR: Float32Array; spaceL: Float32Array; spaceR: Float32Array }

const COLOR = 0, LEVEL = 1, PAN = 2, PITCH = 3, BODY = 4, FOLD = 5, VOWEL = 6;   // as in MOVES
const VOWELS = [[320, 720, 2400], [430, 880, 2500], [720, 1180, 2550], [480, 1800, 2600], [290, 2250, 3000]];   // oo, oh, ah, eh, ee
const THROAT = [0.16, 0.12, 0.1], MOUTH = [0.75, 0.8, 0.6];

export class Voice {
  /** Smoothed output level, for the display. */
  meter = 0;
  /** What this voice sounds like before its fader, for the next one to be shaken by. */
  readonly tap = new Float32Array(CHUNK);
  /** 0..1, where the fade of MUTE and SOLO stands. */
  open = 0;

  private sr: number;
  private noise: Noise;
  private more: Source[];   // the sources after Air
  private pitch = Number.NaN;   // semitones above C2, glides
  private level = 0; private swell = 0; private color = 0.5;
  private source = -1; private swap = 0;
  private phase = [new Float64Array(UNISON), new Float64Array(UNISON)];
  private sin = [new Float64Array(PARTIALS), new Float64Array(PARTIALS)];
  private cos = [new Float64Array(PARTIALS), new Float64Array(PARTIALS)];
  private ampL = Array.from({ length: 2 * PARTIALS }, () => new Ramp()); private ampR = Array.from({ length: 2 * PARTIALS }, () => new Ramp());
  private loop = [new Float32Array(LOOP), new Float32Array(LOOP)];
  private loopLp = [0, 0]; private under = [0, 0]; private delay = [new Ramp(), new Ramp()]; private write = 0; private breath = 0;
  private bp = new Float64Array(4 * BANDS); private ladder = new Float64Array(8); private cutoff = new Ramp(); private box = new Float64Array(12);
  private chaos = new Float64Array(3); private weather = new Float64Array(3); private shake = [new Line(512), new Line(512)]; private depth = new Ramp(); private resonance = 1.15;
  private vowel = 0; private dips = 0; private before = 0; private after = 0; private even = new Ramp(); private clock = 0; private turn = 0; private wandered = new Float64Array(128); private wanders: Float64Array; private pluckIn = 0.4; private pluck = 0;
  private room: Line; private roomLow = 0; private taps = Array.from({ length: 4 }, () => new Ramp());
  private driftPhase = new Float64Array(6); private driftRate = new Float64Array(6);
  private gainL = new Ramp(); private gainR = new Ramp(); private echo = new Ramp(); private space = new Ramp();
  private mod = new Float64Array(7); private folded = new Ramp(); private spoken = new Ramp(); private mouth = new Float64Array(12); private still = [0, 0];
  private mix = [new Float32Array(CHUNK), new Float32Array(CHUNK)];
  private l = new Float32Array(CHUNK); private r = new Float32Array(CHUNK);

  constructor(sampleRate: number, index: number) {
    this.sr = sampleRate;
    this.noise = new Noise(Math.imul(0x9e3779b9, index + 1));
    this.wanders = Float64Array.from({ length: 64 }, () => 0.5 * (this.noise.next() + 1));
    const own = new Noise(Math.imul(0x6c8e9cf5, index + 1)), wander = (k: number, seconds: number) => this.wander(k, seconds);
    this.more = [Bowl, Reed, Choir, Hum].map((S) => new S(sampleRate, own, wander));
    this.room = new Line(0.03 * sampleRate);
    for (let d = 0; d < 3; d++) this.chaos[d] = [2, 3, 22][d]! + 6 * this.noise.next();
    const turn = () => 0.5 * (this.noise.next() + 1);
    for (let c = 0; c < 2; c++) {
      for (let u = 0; u < UNISON; u++) this.phase[c]![u] = turn();
      for (let k = 0; k < PARTIALS; k++) { const p = TAU * turn(); this.sin[c]![k] = Math.sin(p); this.cos[c]![k] = Math.cos(p); }
    }
    for (let d = 0; d < 6; d++) {
      this.driftPhase[d] = turn();
      this.driftRate[d] = 0.55 + 0.9 * ((0.618034 * (index * 6 + d + 1)) % 1);   // rates that never meet
    }
  }

  /** Closes the voice at once (used while the output is silent). */
  shut() { this.open = 0; this.swell = 0; this.gainL.value = this.gainR.value = 0; }

  /** Starts again from silence, `open` being where its fade stood. The level comes up in a few hundredths of a second. */
  wake(open: number) { this.shut(); this.open = open; this.level = 0; this.pitch = Number.NaN; }

  /** A slow, endless wandering between -1 and 1; each `k` (0 to 127) has its own. */
  private wander(k: number, seconds: number) {
    if (((this.turn + k) & 7) !== 0) return this.wandered[k]!;   // slow enough to be worked out one time in eight
    const a = this.wanders[k & 63]!, b = this.wanders[(k * 7 + 13) & 63]!, t = this.clock / seconds;
    return (this.wandered[k] = 0.6 * Math.sin(TAU * (t * (0.7 + 0.6 * a) + b)) + 0.4 * Math.sin(TAU * (t * (1.5 + 0.9 * b) + a)));
  }

  render(s: VoiceSettings, glide: number, driftSeconds: number, fade: number, bloom: number, cross: number, other: Float32Array, out: Buses, at: number, n: number, shift = 0, move = 0) {
    const semis = s.semis + shift;
    this.drifts(n / this.sr, driftSeconds);
    const dt = n / this.sr, quick = follow(dt, 0.03);
    this.clock += dt; this.turn++;
    for (let d = 0; d < 6; d++) this.driftPhase[d] = (this.driftPhase[d]! + (this.driftRate[d]! * dt) / driftSeconds) % 1;
    this.open = clamp(this.open + (s.open ? dt : -dt) / fade, 0, 1);
    this.swell = clamp(this.swell + (s.swell ? dt : -dt) / Math.max(1, fade), 0, 1);
    this.level += (s.level - this.level) * quick;
    this.color += (s.color - this.color) * quick;
    this.pitch = Number.isNaN(this.pitch) ? semis : this.pitch + (semis - this.pitch) * follow(dt, glide / 4);

    // The movement: one target at a time, changed without a jump.
    const { mod } = this, d = s.depth, settle = follow(dt, 0.012);
    for (let t = 0; t < mod.length; t++) mod[t]! += ((t !== s.moves ? 0 : t < FOLD ? d * move : t === FOLD ? d * (0.5 + 0.5 * move) : d) - mod[t]!) * settle;
    this.vowel += (move - this.vowel) * settle; this.dips += ((s.moves === LEVEL ? d : 0) - this.dips) * settle;

    // A new source comes in through a short dip, never a click.
    if (this.source < 0) this.source = s.source;
    if (this.source !== s.source) {
      this.swap = Math.max(0, this.swap - dt / 0.04);
      if (this.swap === 0) this.source = s.source;
    } else this.swap = Math.min(1, this.swap + dt / 0.04);

    const rise = this.swell * this.swell * (3 - 2 * this.swell);
    const fader = this.level + (Math.max(this.level, 0.9) - this.level) * rise;
    const hz = C2 * 2 ** ((this.pitch + 7 * mod[PITCH]! * mod[PITCH]! * mod[PITCH]!) / 12);   // from a vibrato to a fifth
    const balance = 0.55 * clamp((C2 / hz) ** 0.35, 0.5, 1.2);   // high voices sit back
    const gain = balance * fader ** 2.2 * this.open * this.open * this.swap * (1 - 0.5 * this.dips + 0.5 * mod[LEVEL]!) ** 2 * (1 - 0.45 * s.motion * (0.5 + 0.35 * this.drift(2) - 0.15 * this.weather[2]!));
    const pan = clamp(0.6 * s.motion * this.drift(4) + 0.9 * mod[PAN]!, -0.95, 0.95);
    this.gainL.to(gain * Math.min(1, 1 - pan), n);
    this.gainR.to(gain * Math.min(1, 1 + pan), n);
    this.echo.to(s.echo, n);
    this.space.to(s.space + (1 - s.space) * bloom, n);
    if (gain < 1e-6 && this.gainL.value < 1e-6 && this.gainR.value < 1e-6) {
      this.gainL.value = this.gainR.value = 0;
      this.echo.value = s.echo; this.space.value = s.space;
      this.meter *= 0.9; this.tap.fill(0);
      this.pitch = semis;   // unheard: nothing to glide from
      return;
    }

    const beat = s.beat, tracking = (hz / C2) ** 0.35;
    const cutoff = clamp(230 * tracking * 2 ** (6.3 * clamp(this.color + 0.25 * rise + 0.45 * mod[COLOR]! + 0.16 * mod[VOWEL]!, 0, 1) + s.motion * (1.1 * this.drift(0) + 1.5 * this.weather[0]!)), 60, 17000);
    const body = clamp(s.body + 0.45 * s.motion * this.weather[1]! + 0.5 * mod[BODY]!, 0, 1);
    this.resonance = 1.15 + 1.5 * s.motion * Math.max(0, 0.35 + this.weather[2]!);
    if (this.source === 0) this.saw(hz, beat, body, n);
    else if (this.source === 1) this.organ(hz, beat, body, cutoff, n);
    else if (this.source === 2) this.string(hz, beat, body, n);
    else if (this.source === 3) this.air(hz, beat, body, n);
    else this.more[this.source - 4]!.render(this.l, this.r, hz, beat, body, n);
    const shaped = Math.max(mod[FOLD]!, mod[VOWEL]!), was = shaped > 1e-4 ? this.energy(n) : 0;
    this.fold(mod[FOLD]!, n);
    this.speak(mod[VOWEL]!, n);
    this.balance(shaped, was, n);
    this.filter(cutoff, n);
    this.shaken(cross, other, n);
    this.centre(n);
    for (let i = 0; i < n; i++) this.tap[i] = 0.5 * (this.l[i]! + this.r[i]!);
    this.ensemble(0.5 + 0.35 * s.motion, n);

    let sum = 0;
    for (let i = 0; i < n; i++) {
      const a = this.l[i]! * this.gainL.next(), b = this.r[i]! * this.gainR.next();
      const e = this.echo.next(), w = this.space.next(), j = at + i;
      out.dryL[j]! += a; out.dryR[j]! += b;
      out.echoL[j]! += a * e; out.echoR[j]! += b * e;
      out.spaceL[j]! += a * w; out.spaceR[j]! += b * w;
      sum += a * a + b * b;
    }
    this.meter += (Math.sqrt(sum / (2 * n)) - this.meter) * follow(dt, 0.12);
  }

  private drift(d: number) { return 0.6 * Math.sin(TAU * this.driftPhase[d]!) + 0.4 * Math.sin(TAU * this.driftPhase[d + 1]!); }

  /** Six saws, each with its own place and its own unsteady pitch, and a pulse that widens and narrows. BODY spreads them. */
  private saw(hz: number, beat: number, body: number, n: number) {
    const { l, r } = this, width = 0.0007 + 0.0075 * body * body, wide = clamp((hz - 30) / 110, 0.3, 1);   // lows stay in the middle
    l.fill(0, 0, n); r.fill(0, 0, n);
    for (let c = 0; c < 2; c++) for (let u = 0; u < UNISON; u++) {
      const k = c * UNISON + u, off = 1 + width * (u - 1) + 0.0016 * this.wander(k, 7);
      const inc = Math.min(0.45, ((hz + c * beat) * off) / this.sr), inv = 1 / inc;
      const place = wide * (c ? 1 : -1) * [0.95, 0.35, -0.7][u]!, gl = 0.2 * Math.sqrt(1 - place), gr = 0.2 * Math.sqrt(1 + place);
      const pulse = u === 1 ? 0.75 : 0, duty = 0.5 + 0.3 * this.wander(20 + c, 9);
      let p = this.phase[c]![u]!;
      for (let i = 0; i < n; i++) {
        let y = 2 * p - 1;
        if (p < inc) { const t = p * inv; y -= t + t - t * t - 1; } else if (p > 1 - inc) { const t = (p - 1) * inv; y -= t * t + t + t + 1; }
        if (pulse) {
          let q = p + duty; if (q >= 1) q -= 1;
          let z = 2 * q - 1;
          if (q < inc) { const t = q * inv; z -= t + t - t * t - 1; } else if (q > 1 - inc) { const t = (q - 1) * inv; z -= t * t + t + t + 1; }
          y -= pulse * z;
        }
        l[i]! += gl * y; r[i]! += gr * y;
        p += inc; if (p >= 1) p -= 1;
      }
      this.phase[c]![u] = p;
    }
  }

  /** Sixteen harmonics per layer. Each one swells, fades and crosses the room by itself. BODY pulls the high stops. */
  private organ(hz: number, beat: number, body: number, cutoff: number, n: number) {
    const { l, r } = this, slope = 1.55 - 1.15 * body;
    for (let i = 0; i < n; i++) { this.breath += 0.4 * (this.noise.next() - this.breath); l[i] = r[i] = 0.035 * this.breath; }   // wind in the pipes
    for (let c = 0; c < 2; c++) for (let k = 0; k < PARTIALS; k++) {
      const j = c * PARTIALS + k, f = (hz + c * beat) * (k + 1) * (1 + 0.0007 * this.wander(j, 11));
      const a = f < 0.2 * this.sr && f < 5 * cutoff ? 0.3 * STOPS[k]! * (k + 1) ** -slope * (k ? 0.62 + 0.38 * this.wander(j + 40, 6) : 1) : 0;
      const place = k === 0 ? (c ? 0.3 : -0.3) : 0.9 * this.wander(j + 80, 14), right = this.ampR[j]!, left = this.ampL[j]!;
      left.to(a * Math.sqrt(1 - place), n); right.to(a * Math.sqrt(1 + place), n);
      if (a === 0 && Math.abs(left.value) + Math.abs(right.value) < 1e-9) continue;   // the filter would swallow it
      const e = 2 * Math.sin(0.5 * TAU * Math.min(0.2, f / this.sr));
      let x = this.sin[c]![k]!, y = this.cos[c]![k]!, gl = left.value, gr = right.value;
      const dl = left.step, dr = right.step;
      for (let i = 0; i < n; i++) { x += e * y; y -= e * x; gl += dl; gr += dr; l[i] = l[i]! + x * gl; r[i] = r[i]! + x * gr; }
      left.value = gl; right.value = gr;
      const fix = 1.5 - 0.5 * (x * x + y * y + e * x * y);   // stays on its circle whatever the glides do
      this.sin[c]![k] = x * fix; this.cos[c]![k] = y * fix;
    }
  }

  /** Two strings, bowed very lightly and plucked now and then, over a curved bridge that makes them sing (as on a
   *  tanpura), in a wooden box. BODY opens them. */
  private string(hz: number, beat: number, body: number, n: number) {
    const bright = 0.35 + 0.6 * body, mask = LOOP - 1, start = this.write;
    const seed = this.l;   // scratch: the excitation, shared by both strings
    this.pluckIn -= n / this.sr;
    if (this.pluckIn <= 0) { this.pluckIn = 1.6 + 2.2 * (this.noise.next() + 1); this.pluck = 3.5 + 1.5 * this.noise.next(); }
    let br = this.breath;
    const soft = 1 - Math.exp((-TAU * hz * (2.5 + 5 * body)) / this.sr), even = 0.55 * Math.sqrt((2 - soft) / soft);   // a finger, not a hiss: follows the note, same energy
    const fall = Math.exp(-1 / Math.min(0.0035 * this.sr, (0.4 * this.sr) / hz));
    for (let i = 0; i < n; i++) { br += soft * (this.noise.next() - br); seed[i] = even * br * (0.45 + this.pluck); this.pluck *= fall; }
    this.breath = br;
    for (let c = 0; c < 2; c++) {
      const f = (hz + c * beat) * (1 + 0.0006 * this.wander(c, 8)), period = Math.min(LOOP - 12, this.sr / f - (1 - bright) / bright), d = this.delay[c]!;
      if (d.value <= 0) d.value = period;
      d.to(period, n);
      const g = 10 ** (-3 / (13 * f)), push = (c ? -14 : 14) * Math.sqrt(1 - g * g), curve = Math.min(2.5, 0.003 * period) * (0.3 + body);
      const buf = this.loop[c]!, out = this.mix[c]!;
      let lp = this.loopLp[c]!, w = start;
      for (let i = 0; i < n; i++) {
        const t = d.next() - curve * clamp(lp, -1, 1), ti = Math.floor(t), x0 = buf[(w - ti) & mask]!, x1 = buf[(w - ti - 1) & mask]!;
        lp += bright * (x0 + (t - ti) * (x1 - x0) - lp);
        buf[w] = clamp(g * lp + push * seed[i]!, -4, 4);
        w = (w + 1) & mask;
        out[i] = lp;
      }
      this.loopLp[c] = lp;
      this.write = w;
    }
    const sink = 1 - Math.exp((-TAU * 0.25 * Math.max(0, hz - C2)) / this.sr);   // the loop also holds on to what lies below the note: unheard, but it would choke the filter
    for (let c = 0; c < 2; c++) { const x = this.mix[c]!; let z = this.under[c]!; for (let i = 0; i < n; i++) { z += sink * (x[i]! - z); x[i]! -= z; } this.under[c] = z; }
    const a = this.mix[0]!, b = this.mix[1]!, up = Math.max(0, Math.log2(hz / C2)), near = 0.17 * Math.min(1.3, (C2 / hz) ** 0.8) * 10 ** ((5 * up + 1.7 * up * up) / 20), far = 0.25 * near;
    for (let i = 0; i < n; i++) { this.l[i] = near * a[i]! + far * b[i]!; this.r[i] = far * a[i]! + near * b[i]!; }
    for (let c = 0; c < 2; c++) {
      const x = c ? this.r : this.l, dry = this.mix[c]!;
      dry.set(x);
      for (let m = 0; m < 3; m++) this.band(this.box, c * 6 + m * 2, BODY_HZ[m]! * (c ? 1.07 : 1), 0.5, BODY_GAIN[m]!, dry, x, n);
    }
  }

  /** Noise through tuned bands, the note and four harmonics that come and go like a far choir. BODY narrows them. */
  private air(hz: number, beat: number, body: number, n: number) {
    const k = 0.12 * 0.03 ** body;
    for (let c = 0; c < 2; c++) {
      const out = c ? this.r : this.l, src = this.mix[c]!;
      for (let i = 0; i < n; i++) { src[i] = this.noise.next(); out[i] = 0; }
      for (let b = 0; b < BANDS; b++) {
        const f = (hz + c * beat) * BREATH[b]!, move = b ? 0.6 + 0.4 * this.wander(c * BANDS + b, 7) : 1;
        this.band(this.bp, (c * BANDS + b) * 2, f, k, BREATH_LEVEL[b]! * move * 0.45 * Math.sqrt((k * this.sr) / f), src, out, n);   // same loudness at any width
      }
    }
  }

  private band(state: Float64Array, j: number, hz: number, k: number, gain: number, src: Float32Array, out: Float32Array, n: number) { band(state, j, hz, k, gain, this.sr, src, out, n); }

  private energy(n: number) { let e = 0; for (let i = 0; i < n; i++) e += this.l[i]! * this.l[i]! + this.r[i]! * this.r[i]!; return e / n; }
  /** Whatever the timbre does, the voice stays as loud as it was: a slow hand on the gain. */
  private balance(shaped: number, was: number, n: number) {
    if (shaped > 1e-4) { const slow = follow(n / this.sr, 0.25); this.before += (was - this.before) * slow; this.after += (this.energy(n) - this.after) * slow; }
    this.even.to(shaped > 1e-4 ? clamp(Math.sqrt((this.before + 1e-6) / (this.after + 1e-6)), 0.4, 3) - 1 : 0, n);   // held as a distance from 1
    if (shaped <= 1e-4 && Math.abs(this.even.value) < 1e-5) { this.even.value = 0; return; }
    for (let i = 0; i < n; i++) { const g = 1 + this.even.next(); this.l[i]! *= g; this.r[i]! *= g; }
  }

  /** Folds the top of the wave back on itself, again and again: brass, then glass. Before the filter, so COLOR tames it. */
  private fold(amount: number, n: number) {
    this.folded.to(amount, n);
    if (amount < 1e-4 && this.folded.value < 1e-4) { this.folded.value = 0; return; }
    const { l, r } = this, from = this.folded.value, { step } = this.folded;
    for (const x of [l, r]) for (let i = 0; i < n; i++) {
      const a = from + step * (i + 1), wet = Math.min(1, 3 * a), push = 1 + 9 * a * a + 2 * a;
      x[i] = x[i]! * (1 - wet) + wet * 0.5 * Math.sin(2 * push * x[i]!) * push ** -0.3;
    }
    this.folded.value = from + step * n;
  }

  /** A mouth that goes from oo to ee and back: three resonances of the throat, laid over the voice. */
  private speak(amount: number, n: number) {
    this.spoken.to(amount, n);
    if (amount < 1e-4 && this.spoken.value < 1e-4) { this.spoken.value = 0; return; }
    const at = clamp((0.5 + 0.5 * this.vowel) * (VOWELS.length - 1), 0, VOWELS.length - 1.001), k = Math.floor(at), f = at - k, a = VOWELS[k]!, b = VOWELS[k + 1]!;
    const from = this.spoken.value, { step } = this.spoken;
    for (let c = 0; c < 2; c++) {
      const x = c ? this.r : this.l, src = this.mix[c]!; src.set(x);
      for (let i = 0; i < n; i++) x[i]! *= 1 - 0.8 * (from + step * i);
      for (let m = 0; m < 3; m++) this.band(this.mouth, c * 6 + m * 2, a[m]! * (b[m]! / a[m]!) ** f * (c ? 1.02 : 0.98), THROAT[m]!, amount * MOUTH[m]!, src, x, n);
    }
    this.spoken.value = from + step * n;
  }

  /** Keeps the wave centred on zero: strings and the ladder lean to one side, which would eat the room of the others. */
  private centre(n: number) {
    const a = 1 - Math.exp((-TAU * 7) / this.sr);
    for (let c = 0; c < 2; c++) {
      const x = c ? this.r : this.l; let z = this.still[c]!;
      for (let i = 0; i < n; i++) { z += a * (x[i]! - z); x[i]! -= z; }
      this.still[c] = z;
    }
  }

  /** Transistor ladder: four poles, some resonance, and a saturated input that thickens whatever goes in. */
  private filter(hz: number, n: number) {
    if (this.cutoff.value <= 0) this.cutoff.value = hz;
    const from = this.cutoff.value;
    this.cutoff.value = hz;
    for (let c = 0; c < 2; c++) {
      const x = c ? this.r : this.l, z = this.ladder, o = c * 4;
      const g = Math.tan((0.5 * TAU * 0.5 * (from + hz) * (c ? 1.04 : 0.96)) / this.sr), G = g / (1 + g), h = 1 / (1 + g), k = this.resonance, solve = 1 / (1 + k * G * G * G * G);
      let a = z[o]!, b = z[o + 1]!, d = z[o + 2]!, e = z[o + 3]!;
      for (let i = 0; i < n; i++) {
        const back = h * (e + G * (d + G * (b + G * a)));
        const u = Math.tanh(1.5 * ((1 + 0.6 * k) * x[i]! - k * back) * solve + 0.12) - 0.1194;   // leans to one side: even harmonics
        let v = (u - a) * G, y = v + a; a = y + v;
        v = (y - b) * G; y = v + b; b = y + v;
        const two = y;
        v = (y - d) * G; y = v + d; d = y + v;
        v = (y - e) * G; y = v + e; e = y + v;
        x[i] = 1.15 * (0.5 * y + 0.5 * two);
      }
      z[o] = a; z[o + 1] = b; z[o + 2] = d; z[o + 3] = e;
    }
  }

  /** The weather inside a voice: a Lorenz attractor, slowed down to the pace of DRIFT. It circles one mood, then falls
   *  into the other without warning, and never comes back the same way. Moves brightness, body and resonance together. */
  private drifts(dt: number, seconds: number) {
    const c = this.chaos, w = this.weather, h = Math.min(0.01, (2.2 * dt) / seconds), [x, y, z] = c as unknown as [number, number, number];
    c[0] = x + h * 10 * (y - x); c[1] = y + h * (x * (28 - z) - y); c[2] = z + h * (x * y - (8 / 3) * z);
    const slow = follow(dt, 0.02 * seconds);
    w[0]! += (c[0]! / 16 - w[0]!) * slow; w[1]! += (c[1]! / 20 - w[1]!) * slow; w[2]! += ((c[2]! - 24) / 18 - w[2]!) * slow;
  }

  /** CROSS: the neighbour's sound pushes this one back and forth in time, fast enough to change its timbre. */
  private shaken(cross: number, other: Float32Array, n: number) {
    const far = 0.0008 * this.sr;
    this.depth.to(cross * cross * far, n);
    const from = this.depth.value, step = this.depth.step;
    for (let c = 0; c < 2; c++) {
      const x = c ? this.r : this.l, line = this.shake[c]!;
      let d = from;
      for (let i = 0; i < n; i++) { d += step; line.push(x[i]!); x[i] = line.tapCubic(far + 4 + d * clamp(1.6 * other[i]!, -1, 1)); }
    }
    this.depth.value = from + step * n;
  }

  /** String-machine ensemble: four wavering copies, two a side. The lows are left alone, so they stay solid. */
  private ensemble(amount: number, n: number) {
    const { l, r, taps } = this, low = 1 - Math.exp((-TAU * 160) / this.sr);
    for (let t = 0; t < 4; t++) {
      const ms = 7 + 3.1 * t + 1.9 * this.wander(120 + t, 2.2 + 0.7 * t) + 0.12 * Math.sin(TAU * (5.6 + 0.37 * t) * this.clock), at = 0.001 * ms * this.sr;
      if (taps[t]!.value <= 0) taps[t]!.value = at;
      taps[t]!.to(at, n);
    }
    const dry = 1 - 0.25 * amount, wet = 0.95 * amount;
    for (let i = 0; i < n; i++) {
      const m = 0.5 * (l[i]! + r[i]!);
      this.roomLow += low * (m - this.roomLow);
      this.room.push(m - this.roomLow);
      const a = this.room.tapCubic(taps[0]!.next()), b = this.room.tapCubic(taps[1]!.next()), c = this.room.tapCubic(taps[2]!.next()), d = this.room.tapCubic(taps[3]!.next());
      l[i] = dry * l[i]! + wet * (a - c); r[i] = dry * r[i]! + wet * (b - d);
    }
  }
}
