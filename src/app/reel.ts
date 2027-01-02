// What runs on the audio thread: the engine, and the take it plays again. A take goes there whole, and every gesture is applied
// at the very block where it was first heard: no clock of the page is involved. No browser API here.
import { Engine } from '../engine/engine.ts';
import type { Key } from '../engine/keys.ts';
import type { DrumLines } from '../engine/patterns.ts';
import type { EngineSettings, Pose } from '../engine/settings.ts';
import { Hand } from './pad.ts';
import { Store } from './params.ts';

/** What changed together. */
export interface Change { set: [id: string, position: number][]; drums?: DrumLines; hand?: [x: number, y: number]; panic?: true }
/** Raise it when the same settings no longer sound the same: a take remembers which engine it was played on. */
export const ENGINE = 1;
/** `at`: seconds since the start of the take; `beat`: sixteenths since the start of the rhythm. */
export interface Gesture extends Change { at: number; beat: number; scene?: { name: string; seconds: number } }   // scene: it began to come in here
export interface Take {
  edition: number; engine: number; rate: number;   // of the settings, of the sound; frames per second
  values: Record<string, number>; drums: DrumLines; hand: [number, number];   // the sound it starts from
  pose: Pose; gestures: Gesture[]; length: number;
  off: boolean;   // it ended with Power
}

/** With a `mark`, the engine answers when the message was heard. */
export type ToEngine = ({ settings: EngineSettings } | { panic: true }) & { mark?: number }
  | { play: boolean } | { record: boolean } | { piano: Key[] } | { capture: boolean }
  | { replay: Take; run: number; at?: number; master?: number } | { replay: null } | { hold: Change };
export type Answer = { mark: number; frame: number; beat: number } | { captured: boolean; frame: number; pose: Pose };

export class Reel {
  engine: Engine;
  /** Called when a take has reached its end: the sound stays as it is. */
  onEnd: (run: number) => void = () => {};
  private sr: number; private frame = 0;
  private take: Take | null = null; private run = 0; private waiting = false; private from = 0; private next = 0; private start = 0; private pose: Pose | null = null;
  private store = new Store(); private hand = new Hand(); private held = new Set<string>();
  constructor(sampleRate: number) { this.sr = sampleRate; this.engine = new Engine(sampleRate); }

  /** Which replay is running, and how far it is, in seconds. */
  get playing(): [run: number, time: number] | null { return this.take && !this.waiting ? [this.run, (this.frame - this.from) / this.sr] : null; }

  receive(data: ToEngine): Answer | undefined {
    const { engine, frame } = this;
    if ('settings' in data) { if (!this.take) engine.set(data.settings); }
    else if ('panic' in data) engine.panic();
    else if ('play' in data) engine.play(data.play);
    else if ('piano' in data) engine.load(data.piano);
    else if ('capture' in data) return { captured: data.capture, frame, pose: engine.pose() };
    else if ('hold' in data) this.hold(data.hold);
    else if ('replay' in data) {
      this.take = data.replay;
      if (!data.replay) return;
      const { values, drums, hand } = data.replay;
      this.run = data.run; this.waiting = true; this.next = 0;
      this.store = new Store(); for (const [id, x] of Object.entries(values)) this.store.set(id, x);
      this.store.drums.own = drums; [this.hand.x, this.hand.y] = hand;
      this.held.clear(); this.start = Math.min(data.at ?? 0, data.replay.length);
      if (data.master !== undefined) { this.held.add('master'); this.store.set('master', data.master); }   // on the instrument, the volume belongs to the player
      this.pose = this.start > 0 ? this.reach(data.replay, this.start) : data.replay.pose;
      engine.panic();   // whatever is playing makes room first
    }
    return 'mark' in data && data.mark !== undefined ? { mark: data.mark, frame, beat: engine.pose().position } : undefined;
  }

  process(l: Float32Array, r: Float32Array, frames: number) {
    const { take } = this;
    if (take && this.waiting && this.engine.ready) { this.waiting = false; this.from = this.frame - Math.round(this.start * this.sr); this.engine.begin(this.settings(), this.pose!); }
    if (take && !this.waiting) {
      const now = this.frame - this.from;
      // One after the other, even within a block: a tap is pressed and released.
      for (let g; (g = take.gestures[this.next]) && Math.round(g.at * this.sr) <= now; this.next++) this.apply(g);
      if (now >= Math.round(take.length * this.sr)) { this.take = null; this.onEnd(this.run); }
    }
    this.engine.process(l, r, frames);
    this.frame += frames;
  }

  /** Goes through the gestures before `at` without a sound. The tails of the echo and the reverb are not there. */
  private reach(take: Take, at: number): Pose {
    let beat = take.pose.position, since = 0;
    for (let g; (g = take.gestures[this.next]) && g.at <= at; this.next++) { this.absorb(g); beat = g.beat; since = g.at; }
    return { position: beat + ((at - since) * this.store.plain('tempo')) / 15, turns: take.pose.turns, gate: 1, open: this.store.settings().voices.map((v) => Number(v.open)) };
  }
  private settings() { return this.hand.lean(this.store.settings()); }
  private apply(g: Gesture) {
    if (g.panic) this.engine.panic();
    this.absorb(g); this.engine.set(this.settings());
  }
  private absorb(g: Gesture) {
    for (const [id, x] of g.set) if (!this.held.has(id)) this.store.set(id, x);
    if (g.drums && !this.held.has('drums')) this.store.drums.own = g.drums;
    if (g.hand && !this.held.has('hand')) [this.hand.x, this.hand.y] = g.hand;
  }
  /** What the player touches during a replay leaves the take; the rest goes on. */
  private hold(c: Change) {
    if (!this.take) return;
    for (const [id, x] of c.set) { this.held.add(id); this.store.set(id, x); }
    if (c.drums) { this.held.add('drums'); this.store.drums.own = c.drums; }
    if (c.hand) { this.held.add('hand'); [this.hand.x, this.hand.y] = c.hand; }
    if (!this.waiting) this.engine.set(this.settings());
  }
}
