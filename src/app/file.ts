// A take inside a file: what `.bourdon` holds, and the care taken with one that comes from elsewhere. No browser API here but streams.
import { VOICES } from '../engine/settings.ts';
import { valid } from './drums.ts';
import { EDITION, params } from './params.ts';
import type { Gesture, Pass, Take } from './reel.ts';
import { tidy } from './share.ts';

/** Raise it when the layout of the file changes, and keep reading the former ones. */
const FORMAT = 1;
const MOST = 2e8, LONGEST = 24 * 3600, TAKES = 200;   // characters once opened, seconds, takes
export interface Entry { name: string; date: number; take: Take }
/** A playlist, whose takes are in the same file: `take` is their rank. */
export interface Setlist { name: string; hold: number; items: { take: number; pass: Pass; seconds: number }[] }
export const PASSES: readonly Pass[] = ['morph', 'wait', 'stop'];
/** Longest crossing or fade, and longest wait in a sound file, in seconds. */
export const MOST_SECONDS = 180;

/** A Bourdon that knows no playlist still finds the takes. */
export const write = (takes: Entry[], lists: Setlist[] = []): Promise<Blob> => squeeze(JSON.stringify({ bourdon: FORMAT, takes, ...(lists.length && { lists }) }));
async function squeeze(text: string) { return new Blob([await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()], { type: 'application/octet-stream' }); }

/** The takes and the playlists of a file. Throws an error that can be shown. */
export async function read(file: Blob): Promise<{ takes: Entry[]; lists: Setlist[] }> {
  const damaged = () => new Error('This file is damaged, or is not a Bourdon file');
  if (file.size > MOST / 4) throw new Error('This file is too large');
  let x: { bourdon?: unknown; takes?: unknown; lists?: unknown };
  const parts: string[] = []; let size = 0;
  const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { done, value } = await reader.read().catch(() => { throw damaged(); });
    if (done) break;
    if ((size += value.length) > MOST) { void reader.cancel().catch(() => {}); throw new Error('This file is too large'); }   // a small file can hide a huge one
    parts.push(value);
  }
  try { x = JSON.parse(parts.join('')); } catch { throw damaged(); }
  if (!x || typeof x !== 'object' || typeof x.bourdon !== 'number') throw damaged();
  if (x.bourdon > FORMAT) throw new Error('This file comes from a newer Bourdon. Reload the page');
  if (!Array.isArray(x.takes) || !x.takes.length || x.takes.length > TAKES) throw damaged();
  const takes = x.takes.map((e: Partial<Entry> | null): Entry => {
    if ((e?.take as Partial<Take> | undefined)?.edition as number > EDITION) throw new Error('This file comes from a newer Bourdon. Reload the page');
    const take = sound(e?.take);
    if (!take) throw damaged();
    return { name: tidy(typeof e!.name === 'string' ? e!.name : ''), date: within(e!.date, 0, 8e15) ? e!.date as number : 0, take };
  });
  if (x.lists !== undefined && (!Array.isArray(x.lists) || x.lists.length > TAKES)) throw damaged();
  const lists = ((x.lists ?? []) as (Partial<Setlist> | null)[]).map((l): Setlist => {
    if (!l || !within(l.hold, 0, MOST_SECONDS) || !Array.isArray(l.items) || l.items.length > TAKES) throw damaged();
    return { name: tidy(typeof l.name === 'string' ? l.name : ''), hold: l.hold, items: l.items.map((i) => {
      if (!i || !Number.isInteger(i.take) || !takes[i.take] || !PASSES.includes(i.pass) || !within(i.seconds, 1, MOST_SECONDS)) throw damaged();
      return { take: i.take, pass: i.pass, seconds: i.seconds };
    }) };
  });
  return { takes, lists };
}

const within = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && x >= lo && x <= hi;
const row = (x: unknown, n: number, lo: number, hi: number): x is number[] => Array.isArray(x) && x.length === n && x.every((y) => within(y, lo, hi));

/** A copy that holds nothing but what a take needs, or null if anything in it is wrong. */
export function sound(x: unknown): Take | null {
  const t = x as Partial<Take> | null | undefined;
  // There is one edition so far. When EDITION is raised, the former detents must be brought over here, in `values` and in each gesture.
  if (!t || typeof t !== 'object' || t.edition !== EDITION || !within(t.engine, 1, 1e6) || !within(t.rate, 8000, 192000) || !within(t.length, 0, LONGEST)) return null;
  const drums = valid(t.drums), { values, pose, hand } = t;
  if (!drums || !row(hand, 2, -1, 1) || !values || typeof values !== 'object' || !pose || typeof pose !== 'object') return null;
  if (!within(pose.position, 0, 1e9) || !row(pose.turns, VOICES, 0, 1) || !within(pose.gate, 0, 1) || !row(pose.open, VOICES, 0, 1) || !Array.isArray(t.gestures)) return null;
  const all: Record<string, number> = {};
  for (const p of params.values()) { const v = (values as Record<string, unknown>)[p.id] ?? p.def; if (!within(v, 0, 1)) return null; all[p.id] = v; }
  const gestures: Gesture[] = []; let last = 0;
  for (const g of t.gestures as (Partial<Gesture> | null)[]) {
    if (!g || typeof g !== 'object' || !within(g.at, last, t.length) || !within(g.beat, 0, 1e9) || !Array.isArray(g.set)) return null;
    last = g.at;
    if (!g.set.every((s: unknown) => Array.isArray(s) && s.length === 2 && params.has(s[0]) && within(s[1], 0, 1))) return null;
    const out: Gesture = { at: g.at, beat: g.beat, set: g.set.map(([id, v]) => [id, v]) };
    if (g.drums !== undefined) { const d = valid(g.drums); if (!d) return null; out.drums = d; }
    if (g.hand !== undefined) { if (!row(g.hand, 2, -1, 1)) return null; out.hand = [g.hand[0], g.hand[1]]; }
    if (g.panic) out.panic = true;
    if (g.scene !== undefined) { if (!g.scene || typeof g.scene.name !== 'string' || !within(g.scene.seconds, 0, 600)) return null; out.scene = { name: tidy(g.scene.name), seconds: g.scene.seconds }; }
    gestures.push(out);
  }
  return { edition: EDITION, engine: t.engine, rate: t.rate, values: all, drums, hand: [hand[0]!, hand[1]!], pose: { position: pose.position, turns: [...pose.turns], gate: pose.gate, open: [...pose.open] }, gestures, length: t.length, off: t.off === true };
}
