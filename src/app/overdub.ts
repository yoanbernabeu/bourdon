// Writes what the player did over a take into a copy of it. No browser API here.
import type { DrumLines } from '../engine/patterns.ts';
import { between } from './cross.ts';
import { params } from './params.ts';
import { BACK, type Gesture, type Log, type Take } from './reel.ts';

const STEP = 0.025;   // seconds between two points of the way back
type Value = number | DrumLines | [number, number];
/** From the first touch until it is given back, a control follows the player: what the take did with it there is gone. Then it goes back softly, as it was heard. */
export function overdub(take: Take, log: Log): Take {
  const own: Gesture[] = [], spans = new Map<string, [from: number, to: number][]>(), open = new Map<string, number>(), last = new Map<string, Value>(), { length } = take;
  const gesture = (at: number, beat: number, id: string, x: Value): Gesture => (id === 'drums' ? { at, beat, set: [], drums: x as DrumLines } : id === 'hand' ? { at, beat, set: [], hand: x as [number, number] } : { at, beat, set: [[id, x as number]] });
  // Where the take itself has each control, over time.
  const ways = new Map<string, [at: number, x: Value][]>();
  const way = (id: string) => {
    let w = ways.get(id);
    if (!w) {
      ways.set(id, w = [[-1, id === 'drums' ? take.drums : id === 'hand' ? take.hand : take.values[id]!]]);
      for (const g of take.gestures) { const x = id === 'drums' ? g.drums : id === 'hand' ? g.hand : g.set.findLast(([y]) => y === id)?.[1]; if (x !== undefined) w.push([g.at, x]); }
    }
    return w;
  };
  const taped = (id: string, at: number) => way(id).findLast(([t]) => t <= at)![1];
  const touched = (id: string, after: number) => log.notes.find((n) => n.at > after && (id === 'drums' ? n.drums : id === 'hand' ? n.hand : n.set?.some(([y]) => y === id)))?.at ?? Infinity;
  const close = (id: string, at: number, beat: number) => {
    const from = open.get(id); if (from === undefined) return;
    open.delete(id); let to = at; const mine = last.get(id)!, p = params.get(id);
    if (at < length && !p?.momentary) {
      if (id === 'drums') own.push(gesture(at, beat, id, taped(id, at)));
      else {
        const until = Math.min(at + BACK, touched(id, at), length); to = until;
        for (let n = 1, now = at; now < until; n++) {
          now = Math.min(at + n * STEP, until); const y = now >= at + BACK ? 1 : (now - at) / BACK, x = taped(id, now);
          own.push(gesture(now, beat, id, id === 'hand' ? [0, 1].map((i) => (mine as number[])[i]! + ((x as number[])[i]! - (mine as number[])[i]!) * y) as [number, number] : y >= 1 ? x : between(id, mine as number, x as number, y)));
        }
      }
    }
    spans.set(id, [...spans.get(id) ?? [], [from, to]]);
  };
  for (const n of log.notes) {
    const write = (id: string, x: Value) => { if (!open.has(id)) open.set(id, n.at); last.set(id, x); };
    for (const [id, x] of n.set ?? []) write(id, x);
    if (n.drums) write('drums', n.drums);
    if (n.hand) write('hand', n.hand);
    if (n.set?.length || n.drums || n.hand) own.push({ at: Math.min(n.at, length), beat: n.beat, set: n.set ?? [], ...(n.drums && { drums: n.drums }), ...(n.hand && { hand: n.hand }) });
    for (const [id, x] of n.set ?? []) if (params.get(id)!.momentary && !x) close(id, n.at, n.beat);
    for (const id of n.back ?? []) close(id, n.at, n.beat);
  }
  for (const id of [...open.keys()]) close(id, log.to, 0);

  const gone = (id: string, at: number) => spans.get(id)?.some(([from, to]) => at >= from && at <= to) ?? false, kept: Gesture[] = [];
  for (const g of take.gestures) {
    const { drums, hand, ...rest } = g, set = g.set.filter(([id]) => !gone(id, g.at));
    const x: Gesture = { ...rest, set, ...(drums && !gone('drums', g.at) && { drums }), ...(hand && !gone('hand', g.at) && { hand }) };
    if (set.length || x.drums || x.hand || x.panic || x.scene) kept.push(x);
  }
  // The way back has no count on the beat yet; and once the player has had the tempo, every count that follows is another.
  const tempo = (x: number) => params.get('tempo')!.plain(x) / 15; let rate = tempo(take.values.tempo!), at = 0, beat = take.pose.position;
  const sure = new Set(spans.has('tempo') ? [] : kept);
  const gestures = [...kept, ...own].sort((a, b) => a.at - b.at).map((g) => {
    beat = sure.has(g) ? g.beat : beat + (g.at - at) * rate; at = g.at;
    for (const [id, x] of g.set) if (id === 'tempo') rate = tempo(x);
    return { ...g, beat };
  });
  return { ...structuredClone(take), gestures };
}
