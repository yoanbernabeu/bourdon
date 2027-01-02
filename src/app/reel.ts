// What runs on the audio thread: the engine, and the takes it plays again. They go there whole, and every gesture is applied
// at the very block where it was first heard: no clock of the page is involved. The page only copies what it is told. No browser API here.
import { Engine } from '../engine/engine.ts';
import type { Key } from '../engine/keys.ts';
import type { DrumLines } from '../engine/patterns.ts';
import type { EngineSettings, Pose } from '../engine/settings.ts';
import { Cross, between } from './cross.ts';
import { Hand } from './pad.ts';
import { Store, params } from './params.ts';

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

/** What happens at the end of a take. Morph: it melts into the next one. Wait: its last sound holds until the player asks for the next. Stop: it fades out, and the next one waits too. */
export type Pass = 'morph' | 'wait' | 'stop';
/** A take of a playlist. Without a pass it stands alone, and ends as it did when it was recorded. `seconds`: how long the crossing, or the fade, lasts. */
export interface Part { key: string; take: Take; pass?: Pass; seconds: number }
export const alone = (take: Take): Part[] => [{ key: '', take, seconds: 1 }];
export type State = 'play' | 'due' | 'cross' | 'wait' | 'fade' | 'silent';   // due: the next one comes in with the next bar
/** What the page must show: only what has changed since the last time. */
export interface Mirror extends Change { tape: [run: number, time: number]; part: string; state: State }

/** What the player did over a take. `back`: given back to the take. */
export interface Note extends Partial<Change> { at: number; beat: number; back?: string[] }
export interface Log { from: number; to: number; notes: Note[] }

/** With a `mark`, the engine answers when the message was heard. */
export type ToEngine = ({ settings: EngineSettings } | { panic: true }) & { mark?: number }
  | { play: boolean } | { record: boolean } | { piano: Key[] } | { capture: boolean }
  | { replay: Part[]; run: number; at?: number; part?: string; master?: number; patience?: number } | { replay: null }   // patience: seconds before it goes on by itself where it should wait
  | { parts: (Omit<Part, 'take'> & { take?: Take })[] }   // the playlist has changed; a take comes along when it is new
  | { next: string | null } | { hold: Change } | { back: string[] | null } | { dub: boolean };
export type Answer = { mark: number; frame: number; beat: number } | { captured: boolean; frame: number; pose: Pose } | { dubbed: Log };

/** Seconds a control takes to go back to the take. */
export const BACK = 2;
const STEP = 8, BAR = 16;   // blocks between two steps of a crossing; sixteenths
const mod = (x: number, n: number) => ((x % n) + n) % n;
const bpm = (x: number) => params.get('tempo')!.plain(x);
/** Something is played in time, or moves in time. */
const timed = (s: Store) => s.inTime() || s.on('prog') || s.on('sync');

/** A take being read: where its controls are, and its beat. */
class Deck {
  store = new Store(); hand: [number, number]; take: Take;
  /** The frame of its first sound. */
  from = 0;
  private next = 0; private beat: number; private since = 0;
  constructor(take: Take) {
    this.take = take; this.hand = [...take.hand]; this.beat = take.pose.position;
    for (const [id, x] of Object.entries(take.values)) this.store.set(id, x);
    this.store.drums.own = take.drums;
  }
  /** The next gesture that is due by then, now done. */
  turn(due: (g: Gesture) => boolean): Gesture | null {
    const g = this.take.gestures[this.next]; if (!g || !due(g)) return null;
    this.next++; this.beat = g.beat; this.since = g.at;
    for (const [id, x] of g.set) this.store.set(id, x);
    if (g.drums) this.store.drums.own = g.drums;
    if (g.hand) this.hand = g.hand;
    return g;
  }
  beatAt(time: number) { return this.beat + ((time - this.since) * this.store.plain('tempo')) / 15; }
  /** Goes through the gestures before `at` without a sound. The tails of the echo and the reverb are not there. */
  reach(at: number): Pose {
    while (this.turn((g) => g.at <= at));
    return { position: this.beatAt(at), turns: this.take.pose.turns, gate: 1, open: this.store.settings().voices.map((v) => Number(v.open)) };
  }
  /** From its start, over a crossing that leaves from another tempo: the beat it must arrive on, and the sixteenths that go by. */
  ahead(tempo: number, seconds: number) {
    let t = 0, own = this.store.plain('tempo'), beat = this.beat, since = 0, n = 0;
    const go = (to: number) => { n += tempo * (to - t) + ((own - tempo) * (to * to - t * t)) / (2 * seconds); t = to; };
    for (let i = 0, g; (g = this.take.gestures[i]) && g.at <= seconds; i++) { beat = g.beat; since = g.at; for (const [id, x] of g.set) if (id === 'tempo') { go(g.at); own = bpm(x); } }
    go(seconds);
    return { arrives: beat + ((seconds - since) * own) / 15, advance: n / 15 };
  }
}

export class Reel {
  engine: Engine;
  /** Called when everything has been played: the sound stays as it is, unless `off`. */
  onEnd: (run: number, off: boolean) => void = () => {};
  private sr: number; private frame = 0; private block = 128; private blocks = 0; private run = 0;
  private parts: Part[] = []; private part: Part | null = null; private place = 0; private patience: number | undefined;
  private deck: Deck | null = null; private waiting = false; private start = 0; private pose: Pose | null = null;
  private old: Deck | null = null; private cross: Cross | null = null; private began = 0; private frames = 1; private bend = 0;   // frames of the crossing
  private due: { place: number; deck: Deck; seconds: number; tempo: number; phase: number | null } | null = null;
  private fade: { from: number; frames: number } | null = null; private held = 0;   // held: since which frame the last sound holds
  /** What the engine hears. */
  private store = new Store(); private hand = new Hand();
  private mine = new Map<string, number>(); private myDrums: DrumLines | null = null; private myHand: [number, number] | null = null;
  private going = new Map<string, { from: number; start: number }>(); private goingHand: { from: [number, number]; start: number } | null = null;
  private shown = new Map<string, number>(); private shownDrums: DrumLines | null = null; private shownHand: [number, number] = [0, 0];
  private log: Log | null = null;
  constructor(sampleRate: number) { this.sr = sampleRate; this.engine = new Engine(sampleRate); }

  /** Which replay is running, and how far its take is, in seconds. */
  get playing(): [run: number, time: number] | null { return this.deck && !this.waiting ? [this.run, this.time] : null; }
  private get time() { return (this.frame - this.deck!.from) / this.sr; }
  get state(): State {
    return this.due ? 'due' : this.cross ? 'cross' : this.fade ? (this.frame - this.fade.from < this.fade.frames ? 'fade' : 'silent') : this.held ? 'wait' : 'play';
  }

  receive(data: ToEngine): Answer | undefined {
    const { engine, frame } = this;
    if ('settings' in data) { if (!this.deck) engine.set(data.settings); }
    else if ('panic' in data) engine.panic();
    else if ('play' in data) engine.play(data.play);
    else if ('piano' in data) engine.load(data.piano);
    else if ('capture' in data) return { captured: data.capture, frame, pose: engine.pose() };
    else if ('hold' in data) this.hold(data.hold);
    else if ('back' in data) this.back(data.back);
    else if ('dub' in data) return this.dub(data.dub);
    else if ('next' in data) this.ask(data.next);
    else if ('parts' in data) this.change(data.parts);
    else if ('replay' in data) {
      if (!data.replay?.length) { if (this.fade) engine.panic(); this.deck = this.old = this.cross = this.due = this.fade = null; return; }   // out of a silence, the sound comes back slowly
      this.parts = data.replay; this.run = data.run; this.patience = data.patience; this.log = null;
      this.mine.clear(); this.going.clear(); this.shown.clear(); this.myDrums = this.myHand = this.goingHand = this.shownDrums = null; this.shownHand = [0, 0];
      if (data.master !== undefined) this.mine.set('master', data.master);   // on the instrument, the volume belongs to the player
      this.cut(Math.max(0, this.parts.findIndex((p) => p.key === data.part)), data.at);
    }
    return 'mark' in data && data.mark !== undefined ? { mark: data.mark, frame, beat: engine.pose().position } : undefined;
  }

  process(l: Float32Array, r: Float32Array, frames: number) {
    this.block = frames;
    if (this.deck) this.move();
    this.engine.process(l, r, frames);
    this.frame += frames; this.blocks++;
  }

  /** What has changed for the eye since the last call. What the player holds is not in it. */
  mirror(): Mirror | null {
    if (!this.playing) return null;
    const { store, mine, shown, hand } = this, set: Change['set'] = [], drums = store.drums.lines;
    for (const id of params.keys()) { const x = store.get(id); if (!mine.has(id) && shown.get(id) !== x) { shown.set(id, x); set.push([id, x]); } }
    const m: Mirror = { tape: this.playing, part: this.part!.key, state: this.state, set };
    if (!this.myDrums && this.shownDrums !== drums) m.drums = this.shownDrums = drums;
    if (!this.myHand && (this.shownHand[0] !== hand.x || this.shownHand[1] !== hand.y)) m.hand = this.shownHand = [hand.x, hand.y];
    return m;
  }

  // ---- The values -------------------------------------------------------------------------------------------------

  /** Where the takes want a control; then where it is, with the hand of the player. */
  private taped(id: string) { return this.cross ? this.cross.value(id) : this.deck!.store.get(id); }
  private value(id: string) {
    const own = this.mine.get(id); if (own !== undefined) return own;
    const g = this.going.get(id), x = this.taped(id);
    return g ? between(id, g.from, x, (this.frame - g.start) / (BACK * this.sr)) : x;
  }
  private lean(): [number, number] {
    if (this.myHand) return this.myHand;
    const mix = (a: [number, number], b: [number, number], x: number): [number, number] => [a[0] + (b[0] - a[0]) * x, a[1] + (b[1] - a[1]) * x];
    const taped = this.cross ? mix(this.old!.hand, this.deck!.hand, this.cross.x) : this.deck!.hand, g = this.goingHand;
    return g ? mix(g.from, taped, Math.min(1, (this.frame - g.start) / (BACK * this.sr))) : taped;
  }
  private update(ids: Iterable<string>) {
    for (const id of ids) this.store.set(id, this.value(id));
    this.store.drums.own = this.myDrums ?? (this.cross ? this.sewn() : this.deck!.store.drums.lines);
    [this.hand.x, this.hand.y] = this.lean();
  }
  private seam: { a: DrumLines; b: DrumLines; lines: DrumLines } | null = null;
  /** The grid of a crossing, made once for two grids. */
  private sewn() {
    const a = this.old!.store.drums.lines, b = this.deck!.store.drums.lines;
    if (this.seam?.a !== a || this.seam.b !== b) this.seam = { a, b, lines: this.cross!.drums };
    return this.seam.lines;
  }
  private settings() {
    const s = this.hand.lean(this.store.settings());
    if (this.cross && this.bend) s.beats.tempo += this.bend;
    if (this.fade) s.master *= Math.max(0, 1 - (this.frame - this.fade.from) / this.fade.frames);
    return s;
  }
  private tell() { if (!this.waiting) this.engine.set(this.settings()); }

  // ---- The hand of the player -------------------------------------------------------------------------------------

  /** What the player touches during a replay leaves the take; the rest goes on. */
  private hold(c: Change) {
    if (!this.deck) return;
    const ids = c.set.map(([id]) => id);
    for (const [id, x] of c.set) {
      this.going.delete(id); this.shown.set(id, x);
      if (params.get(id)!.momentary && !x) this.mine.delete(id); else this.mine.set(id, x);   // a button that is let go is the take's again
    }
    if (c.drums) this.myDrums = this.shownDrums = c.drums;
    if (c.hand) { this.myHand = this.shownHand = c.hand; this.goingHand = null; }
    this.note({ ...c, set: c.set.filter(([id]) => id !== 'master') });
    this.update(ids); this.tell();
  }
  /** Gives controls back to the take, softly. Null: all of them. */
  private back(ids: string[] | null) {
    if (!this.deck) return;
    const some = (ids ?? [...this.mine.keys(), 'drums', 'hand']).filter((id) => id !== 'master' && (this.mine.has(id) || (id === 'drums' && this.myDrums) || (id === 'hand' && this.myHand)));
    if (!some.length) return;
    this.note({ back: some });
    for (const id of some) {
      if (id === 'drums') this.myDrums = null;
      else if (id === 'hand') { this.goingHand = { from: this.myHand!, start: this.frame }; this.myHand = null; }
      else { this.going.set(id, { from: this.mine.get(id)!, start: this.frame }); this.mine.delete(id); }
    }
    this.update(params.keys()); this.tell();
  }
  /** Writes down what the player does over the take. What was already in their hand counts. */
  private dub(on: boolean): Answer | undefined {
    if (on) {
      if (!this.deck || this.parts.length > 1) return undefined;
      const from = this.playing ? this.time : this.start;
      this.log = { from, to: -1, notes: [] };
      const set = [...this.mine].filter(([id]) => id !== 'master');
      if (set.length || this.myDrums || this.myHand) this.note({ set, ...(this.myDrums && { drums: this.myDrums }), ...(this.myHand && { hand: this.myHand }) });
      return undefined;
    }
    const { log } = this; this.log = null; if (!log) return undefined;
    if (log.to < 0) log.to = this.playing ? this.time : log.from;
    return { dubbed: log };
  }
  private note(x: Partial<Note>) { if (this.log && this.log.to < 0 && (x.set?.length || x.drums || x.hand || x.back)) this.log.notes.push({ at: this.playing ? this.time : this.start, beat: this.playing ? this.engine.pose().position : this.pose!.position, ...x }); }

  // ---- From one take to the next ----------------------------------------------------------------------------------

  /** The player asks for a take, or for the next one. */
  private ask(key: string | null) {
    const place = key === null ? this.place + 1 : this.parts.findIndex((p) => p.key === key);
    if (!this.deck || !this.parts[place]) return;
    if (this.waiting || this.fade) this.cut(place); else this.go(place);
  }
  /** Begins a take out of silence. */
  private cut(place: number, at = 0) {
    this.place = place; this.part = this.parts[place]!; const { take } = this.part;
    this.old = this.cross = this.due = this.fade = null; this.held = 0;
    this.deck = new Deck(take); this.start = Math.min(at, take.length); this.waiting = true;
    this.pose = this.start > 0 ? this.deck.reach(this.start) : take.pose;
    this.update(params.keys());
    this.engine.panic();   // whatever is playing makes room first
  }
  /** The next take comes in: now, or with the next bar when both are in time. */
  private go(place: number) {
    if (this.cross) {   // in the middle of another crossing: from the sound as it is
      const { take, from } = this.deck!;
      const still = new Deck({ ...take, values: Object.fromEntries([...params.keys()].map((id) => [id, params.get(id)!.momentary ? 0 : this.taped(id)])), drums: this.sewn(), hand: [this.hand.x, this.hand.y], gestures: [], length: 0, pose: { ...take.pose, position: this.engine.pose().position } });
      still.from = from; this.deck = still; this.old = this.cross = null; this.bend = 0;
    }
    const { pass, seconds } = this.part!;
    this.due = { place, deck: new Deck(this.parts[place]!.take), seconds: Math.max(0.05, pass === 'stop' ? 3 : seconds), tempo: -1, phase: null };
  }
  /** Both decks turn from here on. True when it has begun. */
  private enter(): boolean {
    const due = this.due!, a = this.deck!, b = due.deck, free = !this.mine.has('tempo') && !this.going.has('tempo'), tempo = a.store.plain('tempo');
    this.bend = 0;
    if (free && timed(b.store)) {
      if (tempo !== due.tempo) { const { arrives, advance } = b.ahead(tempo, due.seconds); due.tempo = tempo; due.phase = arrives - advance; }
      if (timed(a.store)) {
        const step = (tempo * this.block) / this.sr / 15, late = mod(this.engine.pose().position - due.phase! + 1e-6, BAR);
        if (late > 1.01 * step) return false;
        this.bend = (-15 * late) / due.seconds;   // what is missing within a block is made up on the way
      } else this.engine.seek(mod(due.phase!, BAR));
    }
    this.place = due.place; this.part = this.parts[due.place]!; this.due = null; this.held = 0;
    this.old = a; this.deck = b; b.from = this.frame; this.cross = new Cross(a.store, b.store); this.seam = null;
    this.began = this.frame; this.frames = due.seconds * this.sr;
    return true;
  }
  /** The crossing is over: the rhythm takes the count of the take, whole bars at once when it is on its beat. */
  private land() {
    this.old = this.cross = null; this.bend = 0;
    this.update(params.keys()); this.tell();
    if (this.mine.has('tempo')) return;
    const now = this.engine.pose().position, to = this.deck!.beatAt(this.time), bars = BAR * Math.round((to - now) / BAR);
    if (Math.abs(to - now - bars) > 0.06) this.engine.seek(to); else if (bars) this.engine.seek(now + bars);
  }

  private move() {
    const { engine, sr } = this, deck = this.deck!;
    if (this.waiting) {
      if (!engine.ready) return;
      this.waiting = false; deck.from = this.frame - Math.round(this.start * sr);
      this.update(params.keys()); engine.begin(this.settings(), this.pose!);
    }
    if (this.due) this.enter();
    if (this.cross) {
      this.cross.x = Math.min(1, (this.frame - this.began) / this.frames);
      if (this.cross.x >= 1) this.land();
    }
    // One after the other, even within a block: a tap is pressed and released.
    for (const d of [this.old, this.deck!]) if (d) {
      const now = this.frame - d.from, heard = !this.cross || (d === this.old) === this.cross.x < 0.5;
      for (let g; (g = d.turn((x) => Math.round(x.at * sr) <= now));) { if (g.panic && heard) engine.panic(); this.update(g.set.map(([id]) => id)); this.tell(); }
    }
    if ((this.cross || this.fade || this.going.size || this.goingHand) && this.blocks % STEP === 0) {
      if (this.cross) this.cross.x = Math.min(0.9999, (this.frame + (STEP * this.block) / 2 - this.began) / this.frames);   // the middle of the step: the beats add up
      this.update(params.keys()); this.tell();
      for (const [id, g] of this.going) if (this.frame - g.start > BACK * sr) this.going.delete(id);
      if (this.goingHand && this.frame - this.goingHand.start > BACK * sr) this.goingHand = null;
    }
    if (!this.cross && !this.due) this.pass();
  }
  /** At the end of a take, or a little before. */
  private pass() {
    const { frame, sr } = this, { pass, seconds, take } = this.part!, now = frame - this.deck!.from, end = Math.round(take.length * sr), next = this.parts[this.place + 1];
    if (this.fade) {
      const silent = frame - this.fade.from - this.fade.frames; if (silent < 0) return;
      if (!next) return this.finish(true);
      if (this.patience !== undefined && silent > sr) this.cut(this.place + 1);
      return;
    }
    if (next && pass === 'morph') { if (now >= end - seconds * sr) this.go(this.place + 1); return; }
    if (now < end) return;
    if (pass === 'stop') this.fade = { from: frame, frames: Math.max(0.05, seconds) * sr };
    else if (!next) this.finish(!pass && take.off);
    else { this.held ||= frame; if (this.patience !== undefined && frame - this.held >= this.patience * sr) this.go(this.place + 1); }
  }
  private finish(off: boolean) {
    if (this.log && this.log.to < 0) this.log.to = this.part!.take.length;
    this.onEnd(this.run, off);
    if (this.fade) { this.engine.panic(); this.engine.play(false); }   // nothing must come back with the settings of the page
    this.deck = this.fade = null;
  }
  /** The playlist has been edited while it plays: the take that is heard goes on, wherever it now stands. */
  private change(parts: (Omit<Part, 'take'> & { take?: Take })[]) {
    if (!this.deck) return;
    const known = new Map(this.parts.map((p) => [p.key, p])), fresh = parts.map((p): Part => ({ ...p, take: p.take ?? known.get(p.key)!.take }));
    const at = (key: string) => fresh.findIndex((p) => p.key === key), after = this.parts.slice(this.place + 1).find((p) => at(p.key) >= 0), coming = this.due && this.parts[this.due.place]!.key;
    const here = at(this.part!.key);
    this.place = here >= 0 ? here : after ? at(after.key) - 1 : fresh.length - 1;   // taken out: what followed it still does
    if (here >= 0) this.part = fresh[here]!;
    this.parts = fresh;
    if (this.due) { const place = at(coming!); if (place >= 0) this.due.place = place; else this.due = null; }
  }
}
