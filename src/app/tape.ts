// The page's side of a take: collects the gestures while it is recorded, and turns the controls while it plays again.
// No browser API here. The sound itself is replayed by `reel.ts`, on the audio thread.
import type { Hand } from './pad.ts';
import { EDITION, params, type Store } from './params.ts';
import { ENGINE, type Answer, type Change, type Gesture, type Mirror, type State, type Take } from './reel.ts';

export class Tape {
  /** The take that is playing, or was recorded last. */
  take: Take | null = null;
  capturing = false; playing = false;
  /** Seconds into the take that is heard, which one of the playlist it is, and what happens there. */
  time = 0; part = ''; state: State = 'play';
  /** What the player does is being written over the take. */
  dubbing = false;
  run = 0;
  private store: Store; private hand: Hand;
  private draft: Take | null = null; private from = 0; private rate = 1;
  private changed = new Set<string>(); private lean: [number, number] = [0, 0];
  private scene: Gesture['scene'];
  private marks = new Map<number, Gesture>(); private mark = 0;
  private held = new Set<string>(); private at: [number, number] = [0, 0];

  constructor(store: Store, hand: Hand) {
    this.store = store; this.hand = hand;
    store.subscribe((id, from) => { if (from !== this && (this.capturing || this.playing)) this.changed.add(id); });
  }

  // ---- Recording --------------------------------------------------------------------------------------------------

  begin(rate: number) {
    const { store, hand } = this;
    this.rate = rate; this.capturing = true; this.changed.clear(); this.marks.clear(); this.scene = undefined; this.lean = [hand.x, hand.y];
    this.draft = { edition: EDITION, engine: ENGINE, rate, values: Object.fromEntries([...params.keys()].map((id) => [id, store.get(id)])), drums: structuredClone(store.drums.lines), hand: [hand.x, hand.y], pose: { position: 0, turns: [], gate: 1, open: [] }, gestures: [], length: 0, off: false };
  }
  /** A scene begins to come in: the next gesture says so. */
  announce(name: string, seconds: number) { if (this.capturing) this.scene = { name, seconds }; }
  /** What has changed since the last message, as a gesture waiting for its time. Gives the mark to send along. */
  note(panic = false): number | undefined {
    if (!this.capturing) return undefined;
    const c = this.changes(this.hand.x !== this.lean[0] || this.hand.y !== this.lean[1]);
    if (!c && !panic) return undefined;
    this.marks.set(++this.mark, { at: 0, beat: 0, ...(c ?? { set: [] }), ...(panic && { panic: true as const }), ...(this.scene && { scene: this.scene }) });
    this.scene = undefined;
    return this.mark;
  }
  end(off: boolean) { this.capturing = false; if (this.draft) this.draft.off = off; }
  /** The engine says when something was heard. True when this completes the take. */
  answer(a: Exclude<Answer, { dubbed: unknown }>) {
    const { draft } = this;
    if (!draft) return false;
    if ('mark' in a) {
      const g = this.marks.get(a.mark);
      if (g) { this.marks.delete(a.mark); draft.gestures.push({ ...g, at: (a.frame - this.from) / this.rate, beat: a.beat }); }
      return false;
    }
    if (a.captured) { this.from = a.frame; draft.pose = a.pose; return false; }
    draft.length = (a.frame - this.from) / this.rate; this.take = draft; this.draft = null;
    return true;
  }

  // ---- Replay -----------------------------------------------------------------------------------------------------

  /** `part`: the take of the playlist it begins with. */
  start(take: Take, at = 0, part = '') {
    this.take = take; this.playing = true; this.run++; this.changed.clear(); this.held = new Set(['master']);
    this.time = at; this.part = part; this.state = 'play'; this.dubbing = false; this.at = [...take.hand];
    if (!at) this.put({ set: Object.entries(take.values), drums: take.drums });
  }
  /** Something is in the hand of the player, and has left the take. */
  get mine() { return this.playing && this.held.size > 1; }
  holds(id: string) { return this.playing && id !== 'master' && this.held.has(id); }
  /** What the player has just touched: theirs until they give it back. A button that is let go is the take's again. */
  touched(): Change | null {
    const c = this.changes(this.hand.busy || this.held.has('hand'));
    for (const [id, x] of c?.set ?? []) if (params.get(id)!.momentary && !x) this.held.delete(id); else this.held.add(id);
    if (c?.drums) this.held.add('drums');
    if (c?.hand) this.held.add('hand');
    return c;
  }
  /** The finger has left the porthole, and the sound has come back from it. */
  get released() { return this.held.has('hand') && !this.hand.busy && !this.hand.x && !this.hand.y; }
  /** The take has these controls again, or all of them. */
  back(ids?: string[]) { for (const id of ids ?? [...this.held]) if (id !== 'master') this.held.delete(id); }
  /** Brings the controls where the sound is. */
  follow(m: Mirror) { [, this.time] = m.tape; this.part = m.part; this.state = m.state; this.put(m); }
  /** The player has the whole instrument again, as it sounds now. */
  stop() {
    this.playing = this.dubbing = false; this.changed.clear();
    for (const p of params.values()) if (p.momentary && !this.held.has(p.id)) this.store.set(p.id, 0, this);
    if (!this.held.has('hand')) [this.hand.x, this.hand.y] = this.at;
  }

  private put(c: Change) {
    for (const [id, x] of c.set) if (!this.held.has(id)) this.store.set(id, x, this);
    if (c.drums && !this.held.has('drums')) { this.store.drums.use(c.drums, true); this.store.touch(this); }
    if (c.hand) this.at = c.hand;
  }
  private changes(leant: boolean): Change | null {
    const { store, changed, hand } = this;
    if (!changed.size && !leant) return null;
    const c: Change = { set: [...changed].filter((id) => id !== 'drums').map((id) => [id, store.get(id)]) };
    if (changed.has('drums')) c.drums = structuredClone(store.drums.lines);
    if (leant) c.hand = this.lean = [hand.x, hand.y];
    changed.clear();
    return c;
  }
}
