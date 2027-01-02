// The rhythm section: a sub, four struck sounds tuned to the root, and the pulse that carves the drones.
// One clock counts sixteenths. Each sound strikes every N of them, so different N drift apart and meet again.
import { CHUNK, Line, Noise, Ramp, TAU, clamp, follow } from './dsp.ts';
import { KICK_HZ, Player, drumKit, type Kit } from './kits.ts';
import { LANES, force as hardness, written } from './patterns.ts';
import type { BeatSettings } from './settings.ts';
import type { Buses } from './voice.ts';

const C2 = 65.40639;
const KICK = 0, TOM = 1, METAL = 2, NOISE = 3;
const SKIN = [1, 1.59, 2.14, 2.3, 2.65, 2.92, 3.5];
const GONG = [1, 1.48, 1.93, 2.55, 3.17, 3.92, 4.71, 5.83, 6.79, 8.11, 9.67, 11.23, 13.41, 15.87];
const BELL = [1, 2, 2.4, 3, 4, 5.33, 6.02, 8.34, 9.1, 11.2, 13.7, 16.3, 19.1, 23.2];
const SENDS = [{ echo: 0, space: 0.12 }, { echo: 0.14, space: 0.45 }, { echo: 0.22, space: 0.6 }, { echo: 0.3, space: 0.35 }];

/** Ringing modes. A strike brings each one back up to its force along the swing it is in: never a click, and never
 *  a blow that cancels the one before. */
class Modes {
  private re: Float64Array; private im: Float64Array; private goal: Float64Array;
  constructor(count: number) { this.re = new Float64Array(count); this.im = new Float64Array(count); this.goal = new Float64Array(count); }
  strike(mode: number, amount: number) {
    const size = Math.hypot(this.re[mode]!, this.im[mode]!);
    if (size < 0.05 * amount) this.re[mode]! += amount; else if (size < amount) this.goal[mode] = amount;
  }
  render(mode: number, hz: number, tau: number, sr: number, out: Float32Array, n: number) {
    let a = this.re[mode]!, b = this.im[mode]!;
    if (a * a + b * b < 1e-12 || hz > 0.45 * sr) { this.re[mode] = this.im[mode] = 0; return; }
    if (this.goal[mode]! > 0) {   // about 3 ms to get there
      const size = Math.hypot(a, b), up = Math.min(this.goal[mode]! / size, Math.exp((3 * n) / (0.003 * sr))), each = up ** (1 / n);
      if (up * size >= 0.999 * this.goal[mode]!) this.goal[mode] = 0;
      const w = (TAU * hz) / sr, c = each * Math.cos(w), s = each * Math.sin(w);
      for (let i = 0; i < n; i++) { const x = c * a - s * b; b = s * a + c * b; a = x; out[i]! += b; }
      this.re[mode] = a; this.im[mode] = b;
      return;
    }
    const d = Math.exp(-1 / (tau * sr)), w = (TAU * hz) / sr, c = d * Math.cos(w), s = d * Math.sin(w);
    for (let i = 0; i < n; i++) { const x = c * a - s * b; b = s * a + c * b; a = x; out[i]! += b; }
    this.re[mode] = a; this.im[mode] = b;
  }
  clear() { this.re.fill(0); this.im.fill(0); this.goal.fill(0); }
}

/** A burst of coloured noise, different on each side: the stick, the wires, the wash of a cymbal. */
class Burst {
  private env = 0; private z = new Float64Array(4); private noise: Noise;
  constructor(noise: Noise) { this.noise = noise; }
  hit(v: number) { this.env = Math.max(this.env, v); }
  clear() { this.env = 0; this.z.fill(0); }
  render(l: Float32Array, r: Float32Array, hz: number, k: number, tau: number, gain: number, sr: number, n: number) {
    if (this.env < 1e-5) return;
    const g = Math.tan((0.5 * TAU * Math.min(hz, 0.4 * sr)) / sr), a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, fall = Math.exp(-1 / (tau * sr)), from = this.env;
    for (let c = 0; c < 2; c++) {
      const x = c ? r : l;
      let s1 = this.z[c * 2]!, s2 = this.z[c * 2 + 1]!, e = from;
      for (let i = 0; i < n; i++) {
        const v3 = this.noise.next() * e - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
        s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; e *= fall;
        x[i]! += gain * k * v1;
      }
      this.z[c * 2] = s1; this.z[c * 2 + 1] = s2; this.env = e;
    }
  }
}

const WALLS = [[0.0053, 0.0119, 0.0177, 0.0263, 0.0371], [0.0071, 0.0133, 0.0209, 0.0297, 0.0419]], BOUNCE = [0.5, -0.42, 0.34, -0.26, 0.2];
/** The place where the drums stand: first bounces off the walls, a short tail, and the glue of a console bus. */
class Studio {
  private lines: Line[]; private tails: Line[]; private low = new Float64Array(4); private sr: number;
  constructor(sr: number) { this.sr = sr; this.lines = [0, 1].map(() => new Line(0.05 * sr)); this.tails = [0.0531, 0.0613].map((t) => new Line(t * sr)); }
  clear() { for (const x of [...this.lines, ...this.tails]) x.clear(); this.low.fill(0); }
  /** `room` is what goes to the walls; the result is added to `l` and `r`, then both are glued. */
  process(l: Float32Array, r: Float32Array, roomL: Float32Array, roomR: Float32Array, n: number) {
    const soft = 1 - Math.exp((-TAU * 7000) / this.sr), cut = 1 - Math.exp((-TAU * 130) / this.sr), z = this.low;
    const tail = [0.0531, 0.0613].map((t) => Math.round(t * this.sr)), taps = WALLS.map((w) => w.map((t) => Math.round(t * this.sr)));
    for (let i = 0; i < n; i++) {
      const back = [0, 0];
      for (let c = 0; c < 2; c++) {
        const x = c ? roomR[i]! : roomL[i]!;
        z[c]! += soft * (x - z[c]!); z[c + 2]! += cut * (z[c]! - z[c + 2]!);
        const line = this.lines[c]!, w = taps[c]!;
        for (let t = 0; t < 5; t++) back[c]! += BOUNCE[t]! * line.tap(w[t]!);
        line.push(z[c]! - z[c + 2]!);
      }
      const p = this.tails[0]!.tap(tail[0]!), q = this.tails[1]!.tap(tail[1]!);
      this.tails[0]!.push(0.45 * back[0]! + 0.52 * q); this.tails[1]!.push(0.45 * back[1]! - 0.52 * p);
      l[i] = Math.tanh(1.15 * (l[i]! + back[0]! + 0.6 * p)) * 0.95; r[i] = Math.tanh(1.15 * (r[i]! + back[1]! + 0.6 * q)) * 0.95;
    }
  }
}
const ROOM = [0.12, 0.5, 0.4, 0.22];   // kick, tom, metal, noise: how much of each reaches the walls

export class Beats {
  /** Sixteenths since the start. */
  position = 0;
  /** Where the last chunk began, and whether it was the very first: for the skanks, which share this clock. */
  before = 0; first = true;
  /** Set by the engine: how far the bass moves with the notes of the drones. The drums stay on the root. */
  shift = 0;
  /** Sub, kick, tom, metal, noise: loudest level since the display last asked. */
  meters = new Float64Array(5);
  /** How far the pulse and the kick push the drones back, 0 to 1. */
  get pushed() { return 1 - this.carve.value; }

  private sr: number;
  private fresh = true;               // the first strike falls on the start itself
  private noise = new Noise(77171);
  private pending = new Uint8Array(5);
  /** On the grid: sixteenths from the last strike of each sound to its next one, so that a lone gong rings out. */
  private gaps = new Float64Array(5).fill(4);
  private levels = Array.from({ length: 5 }, () => new Ramp()); private smooth = new Float64Array(5);
  private mixL = new Float32Array(CHUNK); private mixR = new Float32Array(CHUNK); private roomL = new Float32Array(CHUNK); private roomR = new Float32Array(CHUNK);
  private studio: Studio; private idle = 0;
  private a = new Float32Array(CHUNK); private b = new Float32Array(CHUNK);

  private subPitch = Number.NaN; private subPhase = 0; private subHeld = 0; private subHit = 0; private subAmp = new Ramp(); private subRise = 0; private subTone = 0.4;
  private kickPhase = 0; private kickHz = C2; private kickAmp = 0; private kickTo = 0; private kickBend = 0; private snap = 0; private felt = new Burst(this.noise); private beater = new Burst(this.noise); private second = 0; private secondVelocity = 0;
  private skin = new Modes(SKIN.length); private tomHz = 98; private tomBend = 0; private stick = new Burst(this.noise); private rim: Player;
  private metal = [new Modes(GONG.length), new Modes(GONG.length)]; private metalHz = 131; private mallet = new Burst(this.noise); private wash = new Burst(this.noise);
  private hiss = 0; private hissTo = 0; private band = new Float64Array(4); private hats: Player; private kit: Kit; private kicks: Player; private hatOpen = false;
  private depth = 0; private dip = 0; private dipped = 0; private carve = new Ramp();
  private duckOnly = new Ramp();

  constructor(sampleRate: number) { this.sr = sampleRate; this.studio = new Studio(sampleRate); this.kit = drumKit(sampleRate); this.kicks = new Player(sampleRate, 11); this.rim = new Player(sampleRate, 23); this.hats = new Player(sampleRate, 37); this.carve.value = this.duckOnly.value = 1; }

  /** Strikes by hand, 0 = sub to 4 = noise. Heard even when the sound is muted. */
  hit(which: number) { this.pending[which] = 1; }
  restart() { this.position = 0; this.fresh = true; }
  seek(position: number) { this.position = position; this.fresh = position === 0; }
  shut() {
    this.pending.fill(0);
    this.subHeld = this.subHit = this.subRise = this.subAmp.value = 0;
    this.kickAmp = this.kickTo = this.snap = this.second = 0;
    for (const x of [this.felt, this.beater, this.stick, this.kicks, this.rim, this.hats, this.mallet, this.wash, this.studio]) x.clear();
    this.skin.clear(); this.metal[0]!.clear(); this.metal[1]!.clear();
    this.hiss = this.hissTo = this.dip = 0; this.band.fill(0);
  }

  /** `out` holds the drones: they are carved first, then the rhythm is laid on top. */
  render(s: BeatSettings, glide: number, fade: number, out: Buses, at: number, n: number) {
    const dt = n / this.sr, sixteenth = 15 / s.tempo;
    this.before = this.position; this.first = this.fresh;
    const { before } = this, now = (this.position = before + dt / sixteenth);
    /** The character of the grid reached at this very moment, '.' for none. */
    const read = (lane: (typeof LANES)[number]) => (this.fresh || Math.floor(now) !== Math.floor(before) ? written(s.drums[lane], this.fresh ? 0 : Math.floor(now)) : '.');
    const due = (every: number, offset: number) => (this.fresh && !offset) || Math.floor((now - offset) / every) !== Math.floor((before - offset) / every);
    /** Velocity of a strike, 0 for none. CHANCE leaves strikes out and makes the others uneven, but never touches
     *  the sub and the kick: they hold the time. */
    const velocity = (which: number, every: number, offset: number, open: boolean) => {
      if (this.pending[which]) { this.pending[which] = 0; return 1; }
      if (!open) return 0;
      let force = 1;
      if (every < 0) {
        const c = read(LANES[which]!);
        if (c === '.') return 0;
        if (which === 4) this.hatOpen = c >= 'a';
        const line = s.drums[LANES[which]!], here = Math.floor(now);
        let gap = 1; while (gap < 32 && written(line, here + gap) === '.') gap++;
        this.gaps[which] = gap;
        force = hardness(c);
      } else {
        if (!due(every, offset)) return 0;
        if (which === 4) this.hatOpen = false;
      }
      if (which < 2 || force > 0.75 && every < 0) return force;   // the frame of a rhythm stays up
      const luck = 0.5 * (this.noise.next() + 1);
      return luck < s.chance * 0.7 ? 0 : force *= 1 - 0.55 * s.chance * 0.5 * (this.noise.next() + 1);
    };

    const { sub } = s, subVelocity = velocity(0, sub.every || 1e9, sub.offset, sub.open && sub.every !== 0);
    const strikes = s.hits.map((h, i) => velocity(i + 1, h.every, h.offset, h.open));
    this.fresh = false;

    const quick = follow(dt, 0.02);
    [sub, ...s.hits].forEach((x, i) => { this.smooth[i]! += (x.level ** 2.2 - this.smooth[i]!) * quick; this.levels[i]!.to(this.smooth[i]!, n); });

    this.kickStrike(s, strikes[KICK]!, sixteenth, dt, 0.5 * (s.hits[KICK]!.every < 0 ? this.gaps[1]! : s.hits[KICK]!.every) * sixteenth);
    this.carveDrones(s, strikes[KICK]!, now, sixteenth, dt, out, at, n);
    this.renderSub(s, subVelocity, sixteenth, glide, fade, dt, out, at, n);
    // A sound is choked just enough for the next strike to be heard as one.
    const room = (which: number, share: number) => share * (s.hits[which]!.every < 0 ? this.gaps[which + 1]! : s.hits[which]!.every) * sixteenth;
    for (const x of [this.mixL, this.mixR, this.roomL, this.roomR]) x.fill(0);
    this.idle += dt;
    this.renderKick(s, room(KICK, 0.45), out, at, n);
    this.renderTom(s, strikes[TOM]!, room(TOM, 0.55), dt, out, at, n);
    this.renderMetal(s, strikes[METAL]!, room(METAL, 1.1), out, at, n);
    this.renderNoise(s, strikes[NOISE]!, out, at, n);
    if (this.idle > 1.5) return;   // the room has long been silent
    this.studio.process(this.mixL, this.mixR, this.roomL, this.roomR, n);
    for (let i = 0; i < n; i++) { out.dryL[at + i]! += this.mixL[i]!; out.dryR[at + i]! += this.mixR[i]!; }
  }

  private add(which: number, l: Float32Array, r: Float32Array, out: Buses, at: number, n: number) {
    const send = SENDS[which]!, level = this.levels[which + 1]!, room = ROOM[which]!;
    let top = 0;
    for (let i = 0; i < n; i++) {
      const g = level.next(), x = g * l[i]!, y = g * r[i]!, j = at + i;
      this.mixL[i]! += x; this.mixR[i]! += y; this.roomL[i]! += room * x; this.roomR[i]! += room * y;
      out.echoL[j]! += send.echo * x; out.echoR[j]! += send.echo * y;
      out.spaceL[j]! += send.space * x; out.spaceR[j]! += send.space * y;
      top = Math.max(top, Math.abs(x), Math.abs(y));
    }
    if (top > 1e-5) this.idle = 0;
    this.meters[which + 1] = Math.max(this.meters[which + 1]!, top);
  }

  /** The drones breathe with the pulse and step back at each kick. */
  private carveDrones(s: BeatSettings, kick: number, now: number, sixteenth: number, dt: number, out: Buses, at: number, n: number) {
    const { pulse } = s, every = pulse.double ? pulse.every / 2 : pulse.every, t = (((now - pulse.offset) / every) % 1 + 1) % 1;
    const rise = clamp(0.5 * (1 - pulse.shape) ** 1.5, 0.006 / (every * sixteenth), 0.5);   // swell to strike
    const curve = (x: number) => x * x * (3 - 2 * x);
    const breath = t < rise ? curve(t / rise) : curve(1 - (t - rise) / (1 - rise)) ** (1 + 2.5 * pulse.shape);
    this.depth += (pulse.depth - this.depth) * follow(dt, 0.05);
    if (kick) this.dip = Math.max(this.dip, kick * Math.min(1, 1.6 * s.hits[KICK]!.level));
    else this.dip *= Math.exp(-dt / 0.22);
    this.dipped += (this.dip - this.dipped) * follow(dt, 0.004);
    const duck = 1 - 0.95 * pulse.duck * this.dipped;
    this.duckOnly.to(duck, n);
    this.carve.to(duck * (1 - this.depth * (1 - breath)), n);
    for (let i = at; i < at + n; i++) {
      const g = this.carve.next();
      out.dryL[i]! *= g; out.dryR[i]! *= g; out.echoL[i]! *= g; out.echoR[i]! *= g; out.spaceL[i]! *= g; out.spaceR[i]! *= g;
    }
  }

  /** A sine two octaves above the root, divided by a whole number. TONE adds the harmonics small speakers need. */
  private renderSub(s: BeatSettings, velocity: number, sixteenth: number, glide: number, fade: number, dt: number, out: Buses, at: number, n: number) {
    const { sub } = s, target = s.root + this.shift + 12 - 12 * Math.log2(sub.divide), level = this.levels[0]!;
    this.subPitch = Number.isNaN(this.subPitch) ? target : this.subPitch + (target - this.subPitch) * follow(dt, glide / 4);
    this.subHeld = clamp(this.subHeld + (sub.open && !sub.every ? dt : -dt) / (sub.every ? 0.1 : fade), 0, 1);
    if (velocity) this.subHit = velocity;
    else this.subHit *= Math.exp(-dt / (sub.every ? clamp(0.1 * 16 ** sub.decay * (sub.every < 0 ? this.gaps[0]! : sub.every) * sixteenth, 0.06, 4) : 0.8));
    this.subRise += (this.subHit - this.subRise) * follow(dt, 0.006);
    const held = this.subHeld * this.subHeld;
    this.subAmp.to(held + this.subRise * (1 - 0.5 * held), n);
    this.subTone += (sub.tone - this.subTone) * follow(dt, 0.03);
    if (this.subAmp.value < 1e-5 && held === 0 && this.subRise < 1e-5) { this.duckOnly.value += this.duckOnly.step * n; level.value += level.step * n; return; }
    const inc = (C2 * 2 ** (this.subPitch / 12)) / this.sr, push = 0.6 + 2.6 * this.subTone, even = 0.35 * this.subTone, gain = 0.75 / Math.tanh(push);
    let top = 0;
    for (let i = 0; i < n; i++) {
      this.subPhase += inc; if (this.subPhase >= 1) this.subPhase -= 1;
      const p = TAU * this.subPhase, x = gain * Math.tanh(push * (Math.sin(p) + even * Math.sin(2 * p))) * this.subAmp.next() * level.next() * this.duckOnly.next();
      out.dryL[at + i]! += x; out.dryR[at + i]! += x;
      top = Math.max(top, Math.abs(x));
    }
    this.meters[0] = Math.max(this.meters[0]!, top);
  }

  /** The root, brought into the octave where a kick lives (41 to 82 Hz). */
  private low(root: number) { const hz = C2 * 2 ** (root / 12); return hz >= 82 ? hz / 2 : hz; }

  /** Low PUNCH is a heart: soft, and beating twice. High PUNCH is a club kick. */
  private kickStrike(s: BeatSettings, velocity: number, sixteenth: number, dt: number, longest: number) {
    const { tone, decay } = s.hits[KICK]!, every = s.hits[KICK]!.every < 0 ? this.gaps[1]! : s.hits[KICK]!.every, real = clamp((tone - 0.25) / 0.12, 0, 1);   // from the heart to the drum of the kit
    let v = velocity;
    if (velocity) { this.secondVelocity = 0.6 * velocity * clamp(1 - 2.5 * tone, 0, 1); this.second = this.secondVelocity > 0.02 && every > 4 && every * sixteenth > 0.9 ? 0.29 : 0; }   // on every beat, or fast, it must stay one clean blow
    else if (this.second > 0 && (this.second -= dt) <= 0) v = this.secondVelocity;
    if (!v) return;
    this.kickHz = this.low(s.root) * 2 ** (s.hits[KICK]!.tune / 12);
    if (real > 0) this.kicks.strike(this.kit.kick, v * real, this.kickHz / KICK_HZ, Math.min(longest, 0.09 * 16 ** decay), 3 * (tone - 0.5), 0.012);
    if (real === 1) return;
    v *= 1 - real;
    if (this.kickAmp < 0.001) this.kickPhase = 0;
    this.kickTo = v; this.kickBend = this.snap = 1;
    this.felt.hit(v * (1 - tone)); this.beater.hit(v * (0.12 + 0.88 * tone));
  }
  private renderKick(s: BeatSettings, longest: number, out: Buses, at: number, n: number) {
    const { tone, decay } = s.hits[KICK]!, sr = this.sr, { a, b } = this;
    a.fill(0); b.fill(0);
    if (this.kickTo > 0 || this.kickAmp > 1e-5) {
      const rise = 1 / ((0.009 - 0.0082 * tone) * sr), fall = Math.exp(-1 / (Math.min(longest, 0.07 * 14 ** decay) * sr)), bend = Math.exp(-1 / ((0.055 - 0.02 * tone) * sr)), snap = Math.exp(-1 / (0.0045 * sr));
      const sweep = 0.8 + 2.6 * tone, crack = 14 * tone, push = 1.2 + 2.6 * tone, gain = 1.12 / Math.tanh(push);
      for (let i = 0; i < n; i++) {
        if (this.kickTo > 0) { this.kickAmp += rise; if (this.kickAmp >= this.kickTo) { this.kickAmp = this.kickTo; this.kickTo = 0; } } else this.kickAmp *= fall;
        this.kickBend *= bend; this.snap *= snap;
        this.kickPhase = (this.kickPhase + (this.kickHz * (1 + sweep * this.kickBend * this.kickBend + crack * this.snap)) / sr) % 1;
        const p = TAU * this.kickPhase, e = this.kickAmp * (0.55 + 0.45 * this.kickAmp * this.kickAmp);   // a blow first, then the body
        a[i] = b[i] = gain * (Math.tanh(push * e * (Math.sin(p) + 0.12 * Math.sin(2 * p)) + 0.1 * e) - 0.1 * e);
      }
    }
    this.felt.render(a, b, 190, 1.2, 0.02, 1.6, sr, n);          // the soft side of the mallet
    this.beater.render(a, b, 2700, 1.3, 0.005, 1.1, sr, n);      // its hard side
    this.kicks.render(a, b, 1, n);
    this.add(KICK, a, b, out, at, n);
  }

  /** TONE goes from a deep ritual skin, a fifth above the kick, to a stick on the rim. */
  private renderTom(s: BeatSettings, velocity: number, longest: number, dt: number, out: Buses, at: number, n: number) {
    const { tone, decay } = s.hits[TOM]!, wire = clamp((tone - 0.45) / 0.4, 0, 1), tau = Math.min(longest, 0.1 * 20 ** decay) * (1 - 0.72 * wire), { a, b } = this;
    if (velocity) {
      this.tomHz = 1.5 * this.low(s.root) * 2 ** (wire + s.hits[TOM]!.tune / 12); this.tomBend = 1;
      for (let m = 0; m < SKIN.length; m++) if (wire < 1) this.skin.strike(m, (1 - wire) * velocity * (0.42 + 0.28 * tone) ** m * (0.94 + 0.06 * this.noise.next()));
      this.stick.hit(velocity * (1 - wire));
      if (wire > 0) this.rim.strike(this.kit.rim, velocity * wire, 2 ** (1.1 * (tone - 0.8) + s.hits[TOM]!.tune / 12), Math.min(longest, 0.12 * 12 ** decay));
    } else this.tomBend *= Math.exp(-dt / 0.045);
    a.fill(0); b.fill(0);
    for (let m = 0; m < SKIN.length; m++) this.skin.render(m, this.tomHz * SKIN[m]! * (1 + (0.22 + 0.4 * tone) * this.tomBend * this.tomBend), tau / (1 + 0.9 * m), this.sr, a, n);
    for (let i = 0; i < n; i++) { const y = Math.tanh(1.05 * a[i]!) * (0.92 - 0.3 * wire); a[i] = y; b[i] = 0.8 * y; }
    this.stick.render(a, b, 420 + 2600 * tone, 1.4, 0.009, 0.9 - 0.2 * tone, this.sr, n);
    this.rim.render(a, b, 0.95, n);
    this.add(TOM, a, b, out, at, n);
  }

  /** TONE goes from a gong to a bell, by way of sheet metal. The two sides are a hair apart, so it shimmers. */
  private renderMetal(s: BeatSettings, velocity: number, longest: number, out: Buses, at: number, n: number) {
    const { tone, decay } = s.hits[METAL]!, tau = Math.min(longest, 0.14 * 80 ** decay), sheet = 1 - Math.abs(2 * tone - 1), { a, b } = this;
    if (velocity) { this.metalHz = 2 * C2 * 2 ** ((s.root + s.hits[METAL]!.tune) / 12); this.mallet.hit(velocity); this.wash.hit(velocity); }
    for (let c = 0; c < 2; c++) {
      const x = (c ? b : a).fill(0), bank = this.metal[c]!;
      for (let m = 0; m < GONG.length; m++) {
        if (velocity) bank.strike(m, 0.24 * velocity * (0.86 + 0.06 * tone) ** m * (0.9 + 0.1 * this.noise.next()));
        const ratio = GONG[m]! + (BELL[m]! - GONG[m]!) * tone;
        bank.render(m, this.metalHz * ratio + c * (0.5 + 0.45 * m), tau / (1 + 0.28 * m), this.sr, x, n);
      }
      for (let i = 0; i < n; i++) x[i] = Math.tanh(x[i]!);
    }
    this.mallet.render(a, b, 700 + 4800 * tone, 1.2, 0.006, 0.5, this.sr, n);
    this.wash.render(a, b, 6200, 1.5, 0.06 + 0.28 * tau, 0.045 + 0.3 * sheet, this.sr, n);
    this.add(METAL, a, b, out, at, n);
  }

  /** Low TONE: breath and steam, that a long DECAY makes swell. High TONE: the hats of the kit; a closed one cuts an open one. */
  private renderNoise(s: BeatSettings, velocity: number, out: Buses, at: number, n: number) {
    const { tone, decay } = s.hits[NOISE]!, top = clamp((tone - 0.4) / 0.3, 0, 1), { a, b } = this;
    if (velocity) {
      this.hissTo = velocity * (1 - top); if (this.hiss > this.hissTo) this.hiss = this.hissTo;
      if (top > 0) this.hats.strike(this.kit[this.hatOpen ? 'open' : 'closed'], velocity * top, 2 ** (0.8 * (tone - 0.85) + s.hits[NOISE]!.tune / 12), (this.hatOpen ? 0.3 : 0.06) * 12 ** decay);
    }
    a.fill(0); b.fill(0);
    if (this.hissTo > 0 || this.hiss >= 1e-5) {
      const tau = 0.02 * 75 ** decay, rise = 1 / ((0.0012 + 0.35 * decay * decay * tau) * this.sr), fall = Math.exp(-1 / (tau * this.sr));
      const g = Math.tan((0.5 * TAU * 250 * 36 ** tone * 2 ** (s.hits[NOISE]!.tune / 12)) / this.sr), k = 0.9, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, from = this.hiss, to = this.hissTo;
      for (let c = 0; c < 2; c++) {
        const x = c ? b : a; let s1 = this.band[c * 2]!, s2 = this.band[c * 2 + 1]!;
        this.hiss = from; this.hissTo = to;
        for (let i = 0; i < n; i++) {
          if (this.hissTo > 0) { this.hiss += rise; if (this.hiss >= this.hissTo) { this.hiss = this.hissTo; this.hissTo = 0; } } else this.hiss *= fall;
          const v3 = this.noise.next() * this.hiss - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
          s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; x[i] = Math.tanh(v1);
        }
        this.band[c * 2] = s1; this.band[c * 2 + 1] = s2;
      }
    }
    this.hats.render(a, b, 0.5, n);
    this.add(NOISE, a, b, out, at, n);
  }
}
