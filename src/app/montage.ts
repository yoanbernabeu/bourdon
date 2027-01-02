// Edits a take: each one gives a new take, and the former stays as it was, for an undo. No browser API here.
import type { DrumLines } from '../engine/patterns.ts';
import { params } from './params.ts';
import type { Gesture, Take } from './reel.ts';

type Scene = NonNullable<Gesture['scene']>;
export type Value = number | DrumLines | [number, number] | Scene | true;
export interface Event { at: number; x: Value }
/** Everything that happens in a take, one control at a time. Besides the settings: `drums`, `hand`, `scene` and `panic`. */
export type Lanes = Map<string, Event[]>;
/** A piece of a take, out of it. `start`: where each control was. */
export interface Clip { length: number; lanes: Map<string, { start: Value | null; events: Event[] }> }

const STEP = 0.05, LEAST = 0.1;   // seconds between two points of a line; shortest take
const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export type Kind = 'curve' | 'step' | 'pulse' | 'hand' | 'drums' | 'mark';
export const kind = (id: string): Kind => { const p = params.get(id); return p ? (p.momentary ? 'pulse' : p.steps ? 'step' : 'curve') : id === 'hand' ? 'hand' : id === 'drums' ? 'drums' : 'mark'; };
const sliding = (id: string) => kind(id) === 'curve' || kind(id) === 'hand';
const same = (a: Value | null, b: Value | null) => a === b || (Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1]);
const mix = (a: Value, b: Value, y: number): Value => (Array.isArray(a) && Array.isArray(b) ? [a[0] + (b[0] - a[0]) * y, a[1] + (b[1] - a[1]) * y] : (a as number) + ((b as number) - (a as number)) * y);

// ---- Out of the gestures, and back into them ------------------------------------------------------------------------

export function lanes(take: Take): Lanes {
  const all: Lanes = new Map(), put = (id: string, at: number, x: Value) => { const l = all.get(id); if (l) l.push({ at, x }); else all.set(id, [{ at, x }]); };
  for (const g of take.gestures) {
    for (const [id, x] of g.set) put(id, g.at, x);
    if (g.drums) put('drums', g.at, g.drums);
    if (g.hand) put('hand', g.at, g.hand);
    if (g.scene) put('scene', g.at, g.scene);
    if (g.panic) put('panic', g.at, true);
  }
  return all;
}
/** Where a control is before anything happens; a mark has no value. */
const first = (take: Take, id: string): Value | null => (id === 'drums' ? take.drums : id === 'hand' ? take.hand : kind(id) === 'mark' ? null : take.values[id]!);
/** How many events come before `at`. */
export function rank(events: readonly { at: number }[], at: number) { let lo = 0, hi = events.length; while (lo < hi) { const m = (lo + hi) >> 1; if (events[m]!.at < at) lo = m + 1; else hi = m; } return lo; }
export function valueAt(take: Take, all: Lanes, id: string, at: number): Value | null {
  const events = all.get(id) ?? []; let i = rank(events, at); while (events[i]?.at === at) i++;
  return i ? events[i - 1]!.x : first(take, id);
}
/** Just before `at`. */
const before = (take: Take, all: Lanes, id: string, at: number) => { const events = all.get(id) ?? [], i = rank(events, at); return i ? events[i - 1]!.x : first(take, id); };

/** The beat of every moment, in sixteenths, and the moment of every beat. */
export class Count {
  private points: { at: number; beat: number; rate: number }[];
  constructor(points: { at: number; beat: number; rate: number }[]) { this.points = points; }
  static rate(x: number) { return params.get('tempo')!.plain(x) / 15; }
  /** As it was heard. */
  static of(take: Take) {
    let rate = Count.rate(take.values.tempo!); const points = [{ at: 0, beat: take.pose.position, rate }];
    for (const g of take.gestures) { for (const [id, x] of g.set) if (id === 'tempo') rate = Count.rate(x); points.push({ at: g.at, beat: g.beat, rate }); }
    return new Count(points);
  }
  /** From a start and a tempo alone. */
  static by(start: number, tempo: number, events: Event[]) {
    const points = [{ at: 0, beat: start, rate: Count.rate(tempo) }];
    for (const { at, x } of events) { const p = points.at(-1)!; points.push({ at, beat: p.beat + (at - p.at) * p.rate, rate: Count.rate(x as number) }); }
    return new Count(points);
  }
  private find(what: 'at' | 'beat', x: number) { let lo = 0, hi = this.points.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.points[m]![what] <= x) lo = m + 1; else hi = m; } return this.points[Math.max(0, lo - 1)]!; }
  beat(at: number) { const p = this.find('at', at); return p.beat + (at - p.at) * p.rate; }
  at(beat: number) { const p = this.find('beat', beat); return p.at + (beat - p.beat) / p.rate; }
  /** The closest line of a grid of `grid` sixteenths. */
  snap(at: number, grid: number) { return grid ? this.at(Math.round(this.beat(at) / grid) * grid) : at; }
}

/** Gestures again. `count`: null when the beats must be counted anew. */
function close(take: Take, all: Lanes, length: number, count: Count | null): Take {
  const flat: { at: number; k: number; id: string; x: Value }[] = [];
  for (const [id, events] of all) { let last = -1, k = 0; for (const e of events) { const at = clamp(e.at, 0, length); k = at === last ? k + 1 : 0; last = at; flat.push({ at, k, id, x: e.x }); } }
  flat.sort((a, b) => a.at - b.at || a.k - b.k);   // what changed at the same moment changes together, unless it is the same control twice
  const beats = count ?? Count.by(take.pose.position, take.values.tempo!, all.get('tempo') ?? []), gestures: Gesture[] = []; let at = -1, k = -1, g!: Gesture;
  for (const e of flat) {
    if (e.at !== at || e.k !== k) { ({ at, k } = e); gestures.push(g = { at, beat: Math.max(0, beats.beat(at)), set: [] }); }
    if (e.id === 'drums') g.drums = e.x as DrumLines; else if (e.id === 'hand') g.hand = e.x as [number, number]; else if (e.id === 'scene') g.scene = e.x as Scene; else if (e.id === 'panic') g.panic = true; else g.set.push([e.id, e.x as number]);
  }
  return { ...take, gestures, length };
}
const counted = (take: Take, ids: Iterable<string>) => ([...ids].includes('tempo') ? null : Count.of(take));

/** Puts other events between `a` and `b`; then the control is again where the take wants it. */
function put(take: Take, all: Lanes, id: string, a: number, b: number, events: Event[], resume = true) {
  const old = all.get(id) ?? [], i = rank(old, a), rest = old.slice(rank(old, b)), to = valueAt(take, all, id, b); let last = i ? old[i - 1]!.x : first(take, id);
  const some: Event[] = []; for (const e of events) { if (kind(id) === 'mark' || !same(e.x, last)) some.push(e); last = e.x; }
  if (resume && kind(id) !== 'mark' && rest[0]?.at !== b && !same(last, to)) some.push({ at: b, x: to! });
  all.set(id, [...old.slice(0, i), ...some, ...rest]);
}
/** A straight line, without its first point. */
function line(a: number, b: number, from: Value, to: Value): Event[] {
  const n = Math.max(1, Math.ceil((b - a) / STEP)), out: Event[] = []; let last: Value = from;
  for (let i = 1; i < n; i++) { const x = mix(from, to, i / n), far = Array.isArray(x) ? Math.hypot(x[0] - (last as number[])[0]!, x[1] - (last as number[])[1]!) : Math.abs((x as number) - (last as number)); if (far >= 0.002) { out.push({ at: a + ((b - a) * i) / n, x }); last = x; } }
  return out;
}

// ---- The edits ------------------------------------------------------------------------------------------------------

/** The movement is gone: a straight line between its two ends; or nothing at all, when nothing follows. */
export function erase(take: Take, ids: Iterable<string>, a: number, b: number): Take {
  const all = lanes(take), from = new Map(all);
  for (const id of ids) {
    const old = from.get(id); if (!old) continue;
    const goes = rank(old, b) < old.length && b < take.length, was = before(take, from, id, a), to = valueAt(take, from, id, b);
    put(take, all, id, a, goes ? b : Infinity, kind(id) === 'pulse' && was ? [{ at: a, x: 0 }] : goes && sliding(id) ? line(a, b, was!, to!) : [], goes);
  }
  return close(take, all, take.length, counted(take, ids));
}
export function copy(take: Take, ids: Iterable<string>, a: number, b: number): Clip {
  const all = lanes(take), last = b >= take.length ? Infinity : b;
  return { length: b - a, lanes: new Map([...ids].map((id) => { const events = all.get(id) ?? []; return [id, { start: before(take, all, id, a), events: events.slice(rank(events, a), rank(events, last)).map((e) => ({ at: e.at - a, x: e.x })) }]; })) };
}
const lay = (id: string, { start, events }: { start: Value | null; events: Event[] }, at: number, by = 1): Event[] => [...(start === null ? [] : [{ at, x: kind(id) === 'pulse' ? 0 : start }]), ...events.map((e) => ({ at: at + e.at * by, x: id === 'scene' ? { ...(e.x as Scene), seconds: Math.min(600, (e.x as Scene).seconds * by) } : e.x }))];
/** Over what was there. The take grows when the piece goes past its end. */
export function paste(take: Take, clip: Clip, at: number): Take {
  const all = lanes(take), from = new Map(all), length = Math.max(take.length, at + clip.length);
  for (const [id, x] of clip.lanes) { all.set(id, from.get(id) ?? []); put(take, all, id, at, at + clip.length, lay(id, x, at), at + clip.length < take.length); if (!all.get(id)!.length) all.delete(id); }
  return close(take, all, length, counted(take, clip.lanes.keys()));
}
/** Later or earlier. What it leaves behind is still: as it was before it, or as it has become. */
export function move(take: Take, ids: Iterable<string>, a: number, b: number, by: number): Take {
  by = Math.max(by, -a); if (!by) return take;
  const all = lanes(take), clip = copy(take, ids, a, b), lo = Math.min(a, a + by), hi = Math.max(b, b + by), length = Math.max(take.length, b + by);
  for (const [id, x] of clip.lanes) if (all.has(id)) put(take, all, id, lo, hi >= take.length ? Infinity : hi, lay(id, x, a + by), hi < take.length);
  return close(take, all, length, counted(take, ids));
}
/** Slower above 1, faster below. */
export function stretch(take: Take, ids: Iterable<string>, a: number, b: number, by: number): Take {
  const all = lanes(take), clip = copy(take, ids, a, b), end = Math.max(b, a + (b - a) * by), length = Math.max(take.length, end);
  for (const [id, x] of clip.lanes) if (all.has(id)) put(take, all, id, a, end >= take.length ? Infinity : end, lay(id, x, a, by), end < take.length);
  return close(take, all, length, counted(take, ids));
}
/** Rounds off the curves. Both ends stay where they are. */
export function smooth(take: Take, ids: Iterable<string>, a: number, b: number): Take {
  const all = lanes(take), from = new Map(all), wide = clamp((b - a) / 10, 0.2, 3);
  for (const id of ids) {
    if (!sliding(id) || !from.has(id)) continue;
    const n = Math.max(2, Math.ceil((b - a) / STEP)), x = Array.from({ length: n + 1 }, (_, i) => (i ? valueAt : before)(take, from, id, a + ((b - a) * i) / n)!), out: Event[] = [];
    for (let i = 0; i <= n; i++) {
      const w = Math.min(i, n - i, Math.round((wide * n) / (b - a))); let sum: Value = Array.isArray(x[i]) ? [0, 0] : 0, weight = 0;
      for (let j = -w; j <= w; j++) { const k = 1 + Math.cos((Math.PI * j) / (w + 1)), y = x[i + j]!; weight += k; sum = Array.isArray(sum) ? [sum[0] + k * (y as number[])[0]!, sum[1] + k * (y as number[])[1]!] : (sum as number) + k * (y as number); }
      const y: Value = Array.isArray(sum) ? [sum[0] / weight, sum[1] / weight] : clamp((sum as number) / weight);
      if (i < n) out.push({ at: a + ((b - a) * i) / n, x: y });
    }
    put(take, all, id, a, b, out);
  }
  return close(take, all, take.length, counted(take, ids));
}
/** Higher or lower, by a part of the whole travel; a choice moves by one. */
export function raise(take: Take, ids: Iterable<string>, a: number, b: number, by: number): Take {
  const all = lanes(take), clip = copy(take, ids, a, b);
  for (const [id, { start, events }] of clip.lanes) {
    const k = kind(id); if (!all.has(id) || (k !== 'curve' && k !== 'step')) continue;
    const d = k === 'step' ? Math.sign(by) / (params.get(id)!.steps! - 1) : by, up = (x: Value) => clamp((x as number) + d);
    put(take, all, id, a, b, [{ at: a, x: up(start!) }, ...events.map((e) => ({ at: a + e.at, x: up(e.x) }))], b < take.length);
  }
  return close(take, all, take.length, counted(take, ids));
}
/** A curve drawn by hand, from its first point to its last. */
export function draw(take: Take, id: string, points: Event[]): Take {
  if (points.length < 2) return take;
  const all = lanes(take), sorted = [...points].sort((x, y) => x.at - y.at), a = sorted[0]!.at, b = sorted.at(-1)!.at, out: Event[] = [sorted[0]!];
  for (let i = 1; i < sorted.length; i++) { const p = sorted[i - 1]!, q = sorted[i]!; if (kind(id) === 'curve') out.push(...line(p.at, q.at, p.x, q.x)); out.push(q); }
  all.set(id, all.get(id) ?? []); put(take, all, id, a, b, out.filter((e) => e.at < b), b < take.length);
  return close(take, all, take.length, counted(take, [id]));
}
/** Throws and strikes go to the closest line of the grid, in sixteenths. */
export function align(take: Take, ids: Iterable<string>, a: number, b: number, grid: number): Take {
  const all = lanes(take), count = Count.of(take);
  for (const id of ids) {
    const old = all.get(id); if (!old || kind(id) !== 'pulse') continue;
    let by = 0, free = 0; const out: Event[] = [];
    for (const e of old) {
      if (e.x) { by = e.at >= a && e.at < b ? clamp(count.snap(e.at, grid), 0, take.length) - e.at : 0; if (e.at + by < free) by = free - e.at; }
      const at = Math.min(take.length, Math.max(out.at(-1)?.at ?? 0, e.at + by)); if (!e.x) free = at; out.push({ at, x: e.x });
    }
    all.set(id, out);
  }
  return close(take, all, take.length, count);
}
/** Takes a stretch of time out of everything; what follows comes sooner. */
export function shorten(take: Take, a: number, b: number): Take {
  const length = take.length - (b - a); if (length < LEAST) return take;
  const all = lanes(take), from = new Map(all), by = b - a;
  for (const [id, old] of from) {
    const rest = old.slice(rank(old, b)).map((e) => ({ at: e.at - by, x: e.x })), was = before(take, from, id, a), now = before(take, from, id, b);
    all.set(id, [...old.slice(0, rank(old, a)), ...(kind(id) !== 'mark' && !same(was, now) ? [{ at: a, x: now! }] : []), ...rest]);
  }
  return close(take, all, length, null);
}
/** Another tempo, `by` times the former. What was struck stays on its beat; a move begins on its beat, and lasts as long as before. */
export function pace(take: Take, by: number): Take {
  const { plain, position } = params.get('tempo')!, all = lanes(take), from = Count.of(take), turn = (x: Value) => clamp(position(plain(x as number) * by));
  const start = turn(take.values.tempo!), points = [{ at: 0, beat: take.pose.position, rate: Count.rate(start) }], tempo: Event[] = [];
  for (const e of all.get('tempo') ?? []) { const p = points.at(-1)!, beat = from.beat(e.at), at = p.at + (beat - p.beat) / p.rate, x = turn(e.x); points.push({ at, beat, rate: Count.rate(x) }); tempo.push({ at, x }); }
  const to = new Count(points), length = Math.max(LEAST, to.at(from.beat(take.length))), when = (at: number) => to.at(from.beat(at));
  const scenes = (all.get('scene') ?? []).map((e) => ({ from: e.at, to: e.at + (e.x as Scene).seconds }));
  for (const [id, old] of all) {
    if (id === 'tempo') { all.set(id, tempo); continue; }
    let anchor = -Infinity, last = -Infinity; const out: Event[] = [];
    for (const e of old) {
      // A scene that comes in is one move for all its controls. Otherwise a curve goes on until it rests, and a button until it is let go.
      const scene = scenes.findLast((s) => e.at >= s.from && e.at <= s.to);
      if (scene) anchor = scene.from; else if (!(sliding(id) ? e.at - last < 0.5 : kind(id) === 'pulse' && !e.x)) anchor = e.at;
      last = e.at; const at = when(anchor) + e.at - anchor;
      while (out.length && out.at(-1)!.at > at) out.pop();   // the next move has begun meanwhile
      out.push({ at, x: e.x });
    }
    all.set(id, out);
  }
  return close({ ...take, values: { ...take.values, tempo: start } }, all, length, null);
}
