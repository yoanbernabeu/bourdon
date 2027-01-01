// The pattern the player writes for the drums. No browser API here.
import { BARS, LANES, STARTER, STEPS, type DrumLines } from '../engine/patterns.ts';

/** Rows of the grid. The noise takes two: cut short, or left ringing. */
export const ROWS = [
  { name: 'Sub', strip: 0, lane: 'sub', other: false }, { name: 'Kick', strip: 1, lane: 'kick', other: false }, { name: 'Tom', strip: 2, lane: 'tom', other: false },
  { name: 'Metal', strip: 3, lane: 'metal', other: false }, { name: 'Noise', strip: 4, lane: 'noise', other: false }, { name: 'Noise, open', strip: 4, lane: 'noise', other: true },
] as const;
export const ALL = -1;
const write = (force: number, other: boolean) => (force <= 0 ? '.' : other ? String.fromCharCode(96 + force) : String(force));

/** The lines if they are sound, or null. */
export function valid(x: unknown): DrumLines | null {
  const lines = x as Partial<Record<string, unknown>> | null | undefined;
  const good = !!lines && typeof lines === 'object' && LANES.every((lane) => { const l = lines[lane]; return Array.isArray(l) && l.length === BARS && l.every((s: unknown) => typeof s === 'string' && (lane === 'noise' ? /^[.1-9a-i]{16}$/ : /^[.1-9]{16}$/).test(s)); });
  return good ? (Object.fromEntries(LANES.map((lane) => [lane, [...(lines[lane] as string[])]])) as DrumLines) : null;
}
/** Older saves held one version for each style: keeps that of the style that was playing, `groove` being its position. */
function older(saved: unknown, groove: unknown) {
  const name = ['Techno', 'Dub techno', 'Steppa', 'DnB', 'Jungle', 'Reggae'][typeof groove === 'number' ? Math.round(groove * 5) : -1];
  const x = name && saved && typeof saved === 'object' ? (saved as Record<string, { tom?: unknown } | undefined>)[name] : undefined;
  if (!x || !Array.isArray(x.tom)) return null;
  return valid({ ...x, sub: STARTER.sub, tom: x.tom.map((l) => String(l).replace(/[a-i]/g, (c) => String(c.charCodeAt(0) - 96))) });
}

export class Drums {
  /** The player's version, or null while the grid is as it came. */
  own: DrumLines | null;
  private past: { own: DrumLines | null } | null = null;
  constructor(saved?: unknown, groove?: unknown) { this.own = valid((saved as { lines?: unknown } | null | undefined)?.lines) ?? older(saved, groove); }
  get lines() { return this.own ?? STARTER; }

  /** How hard a square strikes, 0 for not at all, and whether every bar shown agrees on it. */
  at(row: number, bar: number, step: number) {
    const { lane, other } = ROWS[row]!, lines = this.lines[lane];
    const forces = (bar === ALL ? lines : [lines[bar]!]).map((l) => { const c = l[step]!; return c === '.' || c >= 'a' !== other ? 0 : other ? c.charCodeAt(0) - 96 : Number(c); });
    return { force: Math.max(...forces), whole: forces.every((f) => f > 0) };
  }
  put(row: number, bar: number, step: number, force: number) {
    const { lane, other } = ROWS[row]!, { lines } = this;
    this.own = { ...lines, [lane]: lines[lane].map((l, i) => (bar === ALL || bar === i ? l.slice(0, step) + write(Math.min(9, Math.round(force)), other) + l.slice(step + 1) : l)) };
    this.past = null;
  }
  toggle(row: number, bar: number, step: number) { this.put(row, bar, step, this.at(row, bar, step).whole ? 0 : row < 2 ? 9 : 7); }

  /** What follows replaces the grid, and can be undone until the next square is written. `again`: the same change goes on, undone as one. */
  use(lines: DrumLines | null, again = false) {
    if (JSON.stringify(lines ?? STARTER) === JSON.stringify(this.lines)) return;
    if (!again) this.past = { own: this.own }; this.own = lines && structuredClone(lines);
  }
  clear(bar: number) { this.use(Object.fromEntries(LANES.map((lane) => [lane, this.lines[lane].map((l, i) => (bar === ALL || bar === i ? '.'.repeat(STEPS) : l))])) as DrumLines); }
  get undoes() { return this.past !== null; }
  undo() { if (this.past) this.own = this.past.own; this.past = null; }
}
