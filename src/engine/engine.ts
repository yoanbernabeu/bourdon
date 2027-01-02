// The whole instrument, free of any browser API: the audio worklet and the tests both run this class.
import { Beats } from './beats.ts';
import { CHUNK, Ramp, TAU, clamp, follow } from './dsp.ts';
import { Centre, Drive, Echo, Limiter, Sheen, Space } from './effects.ts';
import type { Key } from './keys.ts';
import { Skanks } from './skanks.ts';
import { VOICES, type NoteStep, type EngineSettings, type Meters, type Pose } from './settings.ts';
import { Voice, type Buses } from './voice.ts';

const MAX_BLOCK = 2048;

export class Engine {
  private sr: number;
  private settings: EngineSettings | null = null;
  private voices: Voice[]; private beats: Beats; private skanks: Skanks; private drive = new Drive(); private sheen = new Sheen();
  private echo: Echo; private space: Space; private limiter: Limiter;
  private bus: Buses;
  private master = 0; private echoLevel = 0; private spaceLevel = 0; private bloom = 0;
  private gains = new Float32Array(CHUNK);
  private out = new Ramp(); private echoOut = new Ramp(); private spaceOut = new Ramp();
  private gate = 0; private playing = false; private panicking = false;
  private echoMeter = 0; private spaceMeter = 0; private peak = 0;

  constructor(sampleRate: number) {
    this.sr = sampleRate;
    this.voices = Array.from({ length: VOICES }, (_, i) => new Voice(sampleRate, i));
    this.beats = new Beats(sampleRate); this.skanks = new Skanks(sampleRate);
    this.echo = new Echo(sampleRate); this.space = new Space(sampleRate); this.limiter = new Limiter(sampleRate);
    const b = () => new Float32Array(MAX_BLOCK);
    this.bus = { dryL: b(), dryR: b(), echoL: b(), echoR: b(), spaceL: b(), spaceR: b() };
  }

  set(settings: EngineSettings) {
    const old = this.settings?.beats, now = settings.beats;   // compared here, so that the shortest tap still strikes
    [now.sub, ...now.hits].forEach((b, i) => { if (b.hit && !(i ? old?.hits[i - 1] : old?.sub)?.hit) this.beats.hit(i); });
    settings.skanks.stabs.forEach((x, i) => { if (x.hit && !this.settings?.skanks.stabs[i]!.hit) this.skanks.hit(i); });
    if (settings.skanks.spring.crash && !this.settings?.skanks.spring.crash) this.skanks.crash();
    this.settings = settings;
  }
  /** The recorded piano, at the rate of this engine. */
  load(piano: Key[]) { this.skanks.load(piano); }
  private slot = -1; private centre = new Centre();
  private turns = new Float64Array(VOICES); private moves = new Float64Array(VOICES);
  /** The movement of each voice goes round by itself, or with the rhythm. The voices never start from the same place. */
  private turn(v: number, rate: number, cycle: number, dt: number, position: number) {
    this.turns[v] = (this.turns[v]! + rate * dt) % 1;
    return (this.moves[v] = Math.sin(TAU * (cycle ? position / cycle + v / 4 : this.turns[v]! + v / 6)));
  }
  /** The note reached at `position`, in sixteenths; undefined without any. */
  private noteAt(steps: NoteStep[], position: number): NoteStep | undefined {
    if (!steps.length) return undefined;
    let left = position % steps.reduce((sum, x) => sum + x.length, 0);
    return steps.find((x) => (left -= x.length) < 0) ?? steps.at(-1);
  }
  /** Fades in over 2 s, out over 0.6 s. */
  play(on: boolean) { if (on && !this.playing && this.gate === 0) this.beats.restart(); this.playing = on; }
  /** Fades out fast, then empties the voices, the echo and the reverb. */
  panic() { this.panicking = true; }
  /** Nothing is left of a panic: a take can begin. */
  get ready() { return !this.panicking; }
  private empty() { for (const v of this.voices) v.shut(); this.beats.shut(); this.skanks.shut(); this.echo.clear(); this.space.clear(); }
  pose(): Pose { return { position: this.beats.position, turns: Array.from(this.turns), gate: this.gate, open: this.voices.map((v) => v.open) }; }
  /** Moves the rhythm to another count, without a break in the sound. */
  seek(position: number) { this.beats.seek(position); }
  /** Starts from `pose`, out of silence. */
  begin(settings: EngineSettings, pose: Pose) {
    this.empty(); this.set(settings);
    this.voices.forEach((v, i) => v.wake(pose.open[i] ?? 0)); this.turns.set(pose.turns);
    this.beats.seek(pose.position); this.gate = pose.gate; this.playing = true;
  }

  process(l: Float32Array, r: Float32Array, frames: number) {
    const s = this.settings;
    l.fill(0, 0, frames); r.fill(0, 0, frames);
    if (!s) return;
    const bus = this.bus, gain = this.gains;
    for (const b of Object.values(bus) as Float32Array[]) b.fill(0, 0, frames);
    for (let at = 0; at < frames; at += CHUNK) {
      const n = Math.min(CHUNK, frames - at), dt = n / this.sr, quick = follow(dt, 0.03);
      if (this.panicking) {
        this.gate -= dt / 0.15;
        if (this.gate <= 0) { this.empty(); this.panicking = false; }
      } else this.gate += this.playing ? dt / 2 : -dt / 0.6;
      this.gate = clamp(this.gate, 0, 1);
      this.bloom += ((s.space.bloom ? 1 : 0) - this.bloom) * follow(dt, 0.4);
      const position = this.beats.position + (dt * s.beats.tempo) / 15, step = this.noteAt(s.notes, position);   // where the rhythm is about to be
      const glide = step ? Math.min(s.glide, (0.6 * step.length * 15) / s.beats.tempo) : s.glide;   // must arrive well before the next note
      this.slot = step?.slot ?? -1; this.beats.shift = step?.shift ?? 0;
      for (let v = 0; v < VOICES; v++) this.voices[v]!.render(s.voices[v]!, glide, s.drift, s.fade, this.bloom, s.cross, this.voices[(v + VOICES - 1) % VOICES]!.tap, bus, at, n, step?.shift ?? 0, this.turn(v, s.voices[v]!.rate, s.voices[v]!.cycle, dt, position));
      this.centre.process(bus.dryL, bus.dryR, at, n, this.sr);
      this.beats.render(s.beats, glide, s.fade, bus, at, n);
      this.skanks.render(s.skanks, s.beats.chance, this.beats.shift, this.beats, bus, at, n);   // after the pulse, which carves the drones only
      this.echo.process(bus.echoL, bus.echoR, at, n, s.echo);
      this.space.process(bus.spaceL, bus.spaceR, at, n, s.space);

      this.master += (s.master ** 2.2 - this.master) * quick;
      this.echoLevel += (s.echo.level - this.echoLevel) * quick;
      this.spaceLevel += (s.space.level - this.spaceLevel) * quick;
      this.out.to(1.3 * this.master * this.gate * this.gate, n);
      this.echoOut.to(this.echoLevel, n);
      this.spaceOut.to(1.4 * this.spaceLevel, n);
      let es = 0, ss = 0;
      for (let i = at; i < at + n; i++) {
        const g = this.out.next(), e = this.echoOut.next(), w = this.spaceOut.next();
        const el = e * bus.echoL[i]!, er = e * bus.echoR[i]!, sl = w * bus.spaceL[i]!, sr = w * bus.spaceR[i]!;
        l[i] = bus.dryL[i]! + el + sl; r[i] = bus.dryR[i]! + er + sr;
        gain[i - at] = g;
        es += el * el + er * er; ss += sl * sl + sr * sr;
      }
      this.sheen.process(l, r, at, n, this.sr);
      this.drive.process(l, r, at, n, s.drive, quick);
      for (let i = 0; i < n; i++) { l[at + i]! *= gain[i]!; r[at + i]! *= gain[i]!; }
      const slow = follow(dt, 0.12);
      this.echoMeter += (Math.sqrt(es / (2 * n)) - this.echoMeter) * slow;
      this.spaceMeter += (Math.sqrt(ss / (2 * n)) - this.spaceMeter) * slow;
    }
    this.limiter.process(l, r, frames);
    for (let i = 0; i < frames; i++) this.peak = Math.max(this.peak, Math.abs(l[i]!), Math.abs(r[i]!));
  }

  /** Levels since the last call. */
  meters(): Meters {
    const m = { voices: this.voices.map((v) => v.meter * this.gate), moves: Array.from(this.moves), echo: this.echoMeter * this.gate, space: this.spaceMeter * this.gate, peak: this.peak, beats: Array.from(this.beats.meters, (x) => x * this.gate), skanks: Array.from(this.skanks.meters, (x) => x * this.gate), dub: this.skanks.dub * this.gate, spring: this.skanks.sprung * this.gate, pulse: this.beats.pushed * this.gate, beat: (this.beats.position / 4) % 1, position: this.beats.position, note: this.slot };
    this.peak = 0; this.beats.meters.fill(0); this.skanks.meters.fill(0);
    return m;
  }
}
