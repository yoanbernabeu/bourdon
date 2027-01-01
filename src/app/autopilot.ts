// Plays by itself for as long as it is left on. It borrows voices from the eight scenes, never the same way twice, and
// moves one thing at a time. No browser API here: the clock and the dice are given to it.
import type { DrumLines } from '../engine/patterns.ts';
import { SOURCES, VOICES } from '../engine/settings.ts';
import { INTERVALS, ROOTS, b, params, v, type Store } from './params.ts';
import { Morph, atTempo, type Scene } from './scenes.ts';

interface Track { id: string; from: number; to: number; start: number; length: number }
interface Event { at: number; voice: number; run: () => void }

/** What a voice takes from another scene, its level apart. */
const TIMBRE = ['source', 'octave', 'interval', 'body', 'color', 'motion', 'space', 'echo', 'beat', 'moves', 'rate', 'depth'];
const KIT = ['tune', 'tone', 'decay', 'every', 'divide', 'shape', 'duck'];
const ROOM = ['space.decay', 'space.shimmer', 'space.tone', 'space.level', 'echo.time', 'echo.feedback', 'echo.tone', 'echo.level', 'cross', 'drive', 'drift'];
/** Notes that rub against each other when two voices hold them. */
const CLASH: Record<string, string[]> = { 'Minor 3rd': ['Major 3rd', 'Major 2nd', 'Fourth'], 'Major 3rd': ['Minor 3rd', 'Fourth'], Fourth: ['Major 3rd', 'Minor 3rd'], 'Major 2nd': ['Minor 3rd'], 'Major 6th': ['Harm. 7th'], 'Harm. 7th': ['Major 6th'] };
const HEARD = 0.08, LEAST = 3;
/** What the player has touched is theirs for this long, in seconds. */
export const THEIRS = 240;

export class Autopilot {
  on = false;
  /** What it is doing, in words. */
  says = '';
  private store: Store; private scenes: () => Scene[]; private dice: () => number;
  private tracks = new Map<string, Track>(); private events: Event[] = [];
  private touched = new Map<string, number>(); private put = new Map<string, number>(); private now = 0; private next = 0;
  private climate = 0; private visited: number[] = []; private until = 0; private turn = 0; private want = 5; private rhythm = false; private last = '';

  constructor(store: Store, scenes: () => Scene[], dice: () => number = Math.random) {
    this.store = store; this.scenes = scenes; this.dice = dice;
    store.subscribe((id, from) => {
      if (from === this) return;
      this.tracks.delete(id);
      if (id.endsWith('.level')) this.events = this.events.filter((e) => e.voice < 0 || v(e.voice, 'level') !== id);
      if (!(from instanceof Morph)) this.touched.set(id, this.now);   // a hand, not the crossing of two scenes
    });
  }

  /** Something is still moving. Once switched off, it ends what it has begun. */
  get busy() { return this.tracks.size > 0 || this.events.length > 0; }
  /** Its hand is on this control: it is turning, or has just been set. */
  moves(id: string) { const t = this.tracks.get(id); return (t !== undefined && t.start <= this.now) || this.now - (this.put.get(id) ?? -Infinity) < 3; }
  /** Starts from the sound as it is. `climate`: the number of its scene, or -1. */
  start(now: number, climate: number) { this.on = true; this.now = now; this.home(now, climate); }
  stop() { this.on = false; this.says = ''; }
  /** Once off and done, its lights go out. */
  rest() { if (!this.on && !this.busy) this.put.clear(); }
  /** Leaves everything where it is. */
  drop() { this.stop(); this.put.clear(); this.tracks.clear(); this.events = []; }
  /** The player has chosen a scene: everything starts again from there. */
  home(now: number, climate: number, values?: Record<string, number>) {
    this.now = now; this.climate = climate; this.visited = [climate]; this.touched.clear(); this.tracks.clear(); this.events = [];
    this.rhythm = [0, 1, 2, 3, 4, 5].some((i) => (values ? values[b(i, 'level')] ?? 0 : this.store.get(b(i, 'level'))) > 0);
    this.put.clear(); this.turn = 0; this.until = this.between(18, 28); this.next = now + 3; this.want = 5; this.says = 'Autopilot. Morph sets its pace';
  }

  // ---- The clock --------------------------------------------------------------------------------------------------

  tick(now: number) {
    this.now = now;
    for (const t of [...this.tracks.values()]) {
      if (now < t.start) continue;
      const x = Math.min(1, (now - t.start) / t.length), y = x * x * (3 - 2 * x);
      this.store.set(t.id, x === 1 ? t.to : t.from + (t.to - t.from) * y, this);
      if (x === 1) this.tracks.delete(t.id);
    }
    const due = this.events.filter((e) => e.at <= now);
    if (due.length) { this.events = this.events.filter((e) => e.at > now); for (const e of due) e.run(); }
    if (this.on && now >= this.next) this.move();
  }

  /** The length of a gesture: MORPH, but never hurried. */
  private get length() { return Math.max(8, this.store.plain('morph')) * this.between(0.8, 1.5); }

  private move() {
    const long = this.length, ways: [number, string, () => string | null][] = [
      [5, 'voice', () => this.voice(long)], [3, 'light', () => this.light(long)], [2, 'front', () => this.front(long)], [2, 'matter', () => this.matter(long)], [2, 'room', () => this.room(long)], [this.turn > 8 ? 0.7 : 0, 'root', () => this.root()],
    ];
    this.next = this.now + long * this.between(0.25, 0.6);   // gestures overlap: two or three at any time
    if (this.turn >= this.until) { this.turn = 0; this.until = this.between(18, 34); const said = this.travel(long); if (said) { this.says = said; this.last = 'travel'; return; } }
    this.turn++;
    if (this.dice() < 0.3) this.want = Math.round(this.between(LEAST + 0.5, VOICES));
    for (let tries = 0; tries < 8; tries++) {
      const open = ways.filter((w) => w[0] && (w[1] !== this.last || w[1] === 'voice')); let at = this.dice() * open.reduce((s, w) => s + w[0], 0);
      const way = open.find((w) => (at -= w[0]) < 0) ?? open[0]!, said = way[2]();
      if (said) { this.says = said; this.last = way[1]; return; }
    }
  }

  // ---- The gestures: each one says what it does, or null when the moment is wrong ------------------------------------

  /** A voice leaves, and comes back as another; or only leaves, or only comes, so that the sound thins out and fills up again. */
  private voice(long: number): string | null {
    if (this.events.some((e) => e.voice >= 0)) return null;   // one at a time
    const heard = this.heard(), free = this.free(), silent = free.filter((i) => !heard.includes(i) && this.store.heard(i)), sounding = free.filter((i) => heard.includes(i));
    if (heard.length > this.want && heard.length > LEAST) {
      const i = this.pick(sounding.filter((x) => x > 0)); if (i === undefined) return null;   // the lowest never just leaves
      this.slide(v(i, 'level'), 0, long); return `Voice ${i + 1} leaves`;
    }
    const comes = heard.length < this.want && silent.length > 0, i = this.pick(comes ? silent : sounding);
    if (i === undefined || (!comes && heard.length < LEAST)) return null;
    const found = this.borrow(i); if (!found) return null;
    if (!comes) this.slide(v(i, 'level'), 0, 0.42 * long);
    this.events.push({ at: this.now + (comes ? 0 : 0.46 * long), voice: i, run: () => {
      for (const [id, x] of Object.entries(found.values)) if (!this.held(id)) this.write(id, x);
      this.slide(v(i, 'level'), found.level, 0.5 * long);
    } });
    const name = SOURCES[params.get(v(i, 'source'))!.plain(found.values[v(i, 'source')]!)]!;
    return `Voice ${i + 1}: ${name} comes in`;
  }

  /** Two or three voices open, or close. */
  private light(long: number) {
    const some = this.some(this.heard().filter((i) => !this.held(v(i, 'color'))), 3 + Math.floor(3 * this.dice())); if (!some.length) return null;
    const up = this.dice() < 0.5 ? 1 : -1;
    for (const i of some) { this.nudge(v(i, 'color'), up * this.between(0.08, 0.2), 0.28, 0.78, long * this.between(0.7, 1.2)); if (this.dice() < 0.5) this.nudge(v(i, 'space'), this.either(0.06, 0.18), 0.25, 0.95, long); }
    return up > 0 ? 'The light comes up' : 'The light goes down';
  }
  /** One voice steps forward while the others make room. */
  private front(long: number) {
    const heard = this.heard(), i = this.pick(heard.filter((x) => this.free().includes(x))); if (i === undefined || this.events.some((e) => e.voice >= 0)) return null;
    for (const k of heard) if (this.free().includes(k)) this.nudge(v(k, 'level'), k === i ? this.between(0.06, 0.14) : -this.between(0.02, 0.06), 0.3, 0.82, long);
    return `Voice ${i + 1} steps forward`;
  }
  /** What a voice is made of changes, or how it moves. */
  private matter(long: number) {
    const i = this.pick(this.heard().filter((x) => this.free().includes(x))); if (i === undefined) return null;
    this.nudge(v(i, 'body'), this.either(0.15, 0.4), 0.05, 0.95, long); this.nudge(v(i, 'motion'), this.either(0.1, 0.25), 0.3, 1, long); this.nudge(v(i, 'beat'), this.either(0.04, 0.12), 0.1, 0.5, long);
    if (this.store.get(v(i, 'depth')) > 0) { this.nudge(v(i, 'depth'), this.either(0.1, 0.25), 0.15, 0.85, long); this.nudge(v(i, 'rate'), this.either(0.04, 0.1), 0.05, 0.6, long); }
    return `Voice ${i + 1} changes its grain`;
  }
  /** The walls move: towards those of the scene it is heading for, and never quite. */
  private room(long: number) {
    const there = this.values(), some = this.some(ROOM.filter((id) => !this.held(id)), 4); if (!some.length) return null;
    for (const id of some) { const x = there[id] ?? this.store.get(id); this.slide(id, clamp(x + this.either(0.02, 0.09), 0, id === 'echo.feedback' ? 0.78 : id === 'drive' ? 0.5 : id === 'cross' ? 0.6 : 0.96), 1.4 * long); }
    return 'The room changes shape';
  }
  /** Everyone moves to a neighbouring note. */
  private root() {
    if (this.held('root') || this.store.on('prog') || this.events.length) return null;
    const to = (this.store.plain('root') + this.pick([5, 7, 5, 7, 5, 7, 2, 10, 3, 9])!) % 12;
    this.write('root', params.get('root')!.position(to));
    return `Everyone moves to ${ROOTS[to]}`;
  }
  /** Heads for another scene: its voices, its room, and its drums if there were some to begin with. Never its tempo. */
  private travel(long: number): string | null {
    if (this.events.length) return null;
    const scenes = this.scenes(), k = this.pick(scenes.map((_, i) => i).filter((i) => !this.visited.includes(i))); if (k === undefined) return null;
    this.climate = k; this.visited = [...this.visited, k].slice(-4);
    const { drums } = scenes[k]!, values = this.values();
    for (const id of ROOM) if (!this.held(id) && values[id] !== undefined) this.slide(id, values[id]!, 2 * long);
    if (this.rhythm && ![0, 1, 2, 3, 4, 5].some((i) => this.strip(i))) {
      for (let i = 0; i < 6; i++) this.slide(b(i, 'level'), 0, 0.5 * long);
      this.events.push({ at: this.now + 0.55 * long, voice: -1, run: () => {
        if ([0, 1, 2, 3, 4, 5].some((i) => this.strip(i))) return;   // taken back by the player meanwhile
        for (let i = 0; i < 6; i++) { for (const what of KIT) { const id = b(i, what), x = values[id]; if (x !== undefined && params.has(id)) this.write(id, x); } this.slide(b(i, 'level'), values[b(i, 'level')] ?? 0, 0.6 * long); }
        if (drums && !this.held('drums')) this.grid(drums);
      } });
    }
    return `Drifting towards ${scenes[k]!.name}`;
  }

  // ---- Helpers ----------------------------------------------------------------------------------------------------

  /** The values of the scene it is heading for, at the tempo that is playing. */
  private values() { const scene = this.scenes()[this.climate]; return scene ? atTempo(scene.values, this.store.plain('tempo'), true) : {}; }
  private grid(lines: DrumLines) { this.store.drums.use(lines); this.store.touch(this); }
  private held(id: string) { return this.now - (this.touched.get(id) ?? -Infinity) < THEIRS; }
  private strip(i: number) { return ['level', ...KIT].some((k) => this.held(b(i, k))); }
  /** Voices whose fader and nature the player has left alone for a while. */
  private free() { return Array.from({ length: VOICES }, (_, i) => i).filter((i) => !['level', 'mute', 'solo', 'source', 'octave', 'interval'].some((k) => this.held(v(i, k)))); }
  /** Voices that sound, or are on their way up. */
  private heard() { return Array.from({ length: VOICES }, (_, i) => i).filter((i) => this.store.heard(i) && (this.tracks.get(v(i, 'level'))?.to ?? this.store.get(v(i, 'level'))) > HEARD); }

  /** A voice of the same rank in another scene, a little changed, that agrees with those that are sounding. */
  private borrow(i: number) {
    const scenes = this.scenes(), { store } = this, interval = (x: number) => INTERVALS[params.get(v(0, 'interval'))!.plain(x)]!.name;
    const others = this.heard().filter((k) => k !== i).map((k) => interval(store.get(v(k, 'interval'))));
    for (let tries = 0; tries < 24; tries++) {
      const from = tries < 12 && this.dice() < 0.6 && scenes[this.climate] ? this.climate : Math.floor(this.dice() * scenes.length), rank = i === 0 || tries > 16 ? i : clamp(i + Math.round(this.between(-1.4, 1.4)), 1, VOICES - 1);
      const s = scenes[from]!.values, level = s[v(rank, 'level')] ?? 0; if (level < 0.15) continue;
      const values: Record<string, number> = {};
      for (const k of TIMBRE) values[v(i, k)] = s[v(rank, k)] ?? params.get(v(i, k))!.def;
      if (i > 0 && this.dice() < 0.25) values[v(i, 'interval')] = params.get(v(i, 'interval'))!.position(this.dice() < 0.5 ? 0 : INTERVALS.findIndex((x) => x.name === 'Fifth'));
      const mine = interval(values[v(i, 'interval')]!), source = values[v(i, 'source')]!;
      if (others.some((x) => CLASH[x]?.includes(mine) || CLASH[mine]?.includes(x))) continue;
      if (tries < 16 && source === store.get(v(i, 'source')) && values[v(i, 'interval')] === store.get(v(i, 'interval'))) continue;   // it would be the same again
      for (const [k, by] of [['body', 0.18], ['color', 0.1], ['motion', 0.15], ['space', 0.1], ['echo', 0.1], ['beat', 0.06]] as const) values[v(i, k)] = clamp(values[v(i, k)]! + by * this.between(-1, 1), 0, 1);
      return { values, level: clamp(level * this.between(0.88, 1.06), 0.22, 0.85) };
    }
    return null;
  }
  /** Sets a value at once. */
  private write(id: string, x: number) { if (x !== this.store.get(id)) { this.put.set(id, this.now); this.store.set(id, x, this); } }
  private slide(id: string, to: number, length: number) {
    if (this.held(id)) return;
    const from = this.store.get(id);
    if (from === to) { this.tracks.delete(id); return; }
    this.tracks.set(id, { id, from, to, start: this.now, length });
  }
  /** Moves a value by some amount, and turns back at the edges. */
  private nudge(id: string, by: number, lo: number, hi: number, length: number) {
    const x = this.store.get(id), to = x + by;
    if (this.tracks.has(id)) return;
    this.slide(id, clamp(to > hi || to < lo ? x - by : to, Math.min(lo, x), Math.max(hi, x)), length);
  }
  private between(lo: number, hi: number) { return lo + (hi - lo) * this.dice(); }
  private either(lo: number, hi: number) { return (this.dice() < 0.5 ? -1 : 1) * this.between(lo, hi); }
  private pick<T>(list: readonly T[]): T | undefined { return list[Math.floor(this.dice() * list.length)]; }
  private some<T>(list: readonly T[], n: number) { const rest = [...list], out: T[] = []; while (rest.length && out.length < n) out.push(rest.splice(Math.floor(this.dice() * rest.length), 1)[0]!); return out; }
}
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
