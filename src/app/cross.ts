// How one take becomes the next, while both go on playing: as two scenes do, but both ends move. No browser API here.
import { LANES, type DrumLines } from '../engine/patterns.ts';
import { VOICES } from '../engine/settings.ts';
import { b, params, v, type Store } from './params.ts';

type Kind = 'slide' | 'flip' | 'next' | { dip: number } | { turn: number };   // next: as the take that comes, at once; the others begin their turn at 0..0.5

/** Between two places of a value; a choice has nothing between, and changes halfway. */
export const between = (id: string, from: number, to: number, x: number) => (params.get(id)!.steps ? (x < 0.5 ? from : to) : from + (to - from) * Math.min(1, x));

export class Cross {
  /** How far it is, 0 to 1. */
  x = 0;
  private from: Store; private to: Store;
  private kinds = new Map<string, Kind>(); private fading: boolean[];
  constructor(from: Store, to: Store) {
    this.from = from; this.to = to;
    // A voice that changes source or note closes, changes while it is silent and opens again. The voices take turns, so the sound never empties.
    const changing = Array.from({ length: VOICES }, (_, i) => i).filter((i) => ['source', 'interval', 'octave'].some((what) => from.get(v(i, what)) !== to.get(v(i, what))));
    const turns = new Map(changing.map((i, n) => [i, changing.length > 1 ? (0.5 * n) / (changing.length - 1) : 0.25]));
    for (const p of params.values()) {
      const turn = p.id[0] === 'v' ? turns.get(Number(p.id[1]) - 1) : undefined;
      this.kinds.set(p.id, turn !== undefined ? (p.id.endsWith('.level') ? { dip: turn } : { turn })
        : /^(b[1-5]\.every|k\d\.rhythm)$/.test(p.id) && to.get(p.id.replace(/every|rhythm/, 'level')) > 0 ? 'next' : p.steps ? 'flip' : 'slide');
    }
    this.fading = LANES.map((_, i) => !to.get(b(i, 'level')) && from.get(b(i, 'level')) > 0);
  }
  value(id: string) {
    const kind = this.kinds.get(id)!, from = this.from.get(id), to = this.to.get(id), { x } = this;
    if (kind === 'next' || x >= 1) return to;
    if (kind === 'flip') return x < 0.5 ? from : to;
    if (kind === 'slide') return from + (to - from) * x;
    const y = Math.min(1, Math.max(0, (x - ('dip' in kind ? kind.dip : kind.turn)) / 0.5));
    if ('turn' in kind) return y < 0.5 ? from : to;
    return y < 0.45 ? from * (1 - y / 0.45) : y < 0.55 ? 0 : (to * (y - 0.55)) / 0.45;
  }
  /** The grid follows at once. A sound that fades out keeps its line until it is gone. */
  get drums(): DrumLines { return this.x >= 1 ? this.to.drums.lines : Object.fromEntries(LANES.map((lane, i) => [lane, (this.fading[i] ? this.from : this.to).drums.lines[lane]])) as DrumLines; }
}
