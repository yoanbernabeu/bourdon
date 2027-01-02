import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sound } from '../src/app/file.ts';
import { Count, align, copy, draw, erase, lanes, move, pace, paste, raise, shorten, smooth, stretch, valueAt } from '../src/app/montage.ts';
import { Store, k, params, v } from '../src/app/params.ts';
import { Reel, alone, type Gesture, type Take } from '../src/app/reel.ts';
import { SR } from './helpers.ts';

const A = v(0, 'level'), B = v(1, 'color'), HIT = k(3, 'hit'), SRC = v(0, 'source');
/** At 120 BPM a sixteenth lasts 1/8 s. */
function made(length: number, gestures: Omit<Gesture, 'beat'>[], bpm = 120): Take {
  const s = new Store(); s.set('tempo', (bpm - 30) / 150); s.set(A, 0.2);
  return { edition: 5, engine: 1, rate: SR, values: Object.fromEntries([...params.keys()].map((id) => [id, s.get(id)])), drums: s.drums.lines, hand: [0, 0], pose: { position: 0, turns: [0, 0, 0, 0, 0, 0], gate: 1, open: [1, 1, 1, 1, 1, 1] }, gestures: gestures.map((g) => ({ ...g, beat: (g.at * bpm) / 15 })), length, off: false };
}
const ramp = (id: string, from: number, to: number, a: number, b: number) => Array.from({ length: 21 }, (_, i) => ({ at: a + ((b - a) * i) / 20, set: [[id, from + ((to - from) * i) / 20]] as [string, number][] }));
const sorted = (x: Omit<Gesture, 'beat'>[]) => x.sort((p, q) => p.at - q.at);
const take = made(20, sorted([...ramp(A, 0.2, 0.8, 4, 6), ...ramp(B, 0.5, 0.1, 5, 9), { at: 5, set: [[SRC, 1 / 7]] }, { at: 7.03, set: [[HIT, 1]] }, { at: 7.1, set: [[HIT, 0]] }, { at: 12, set: [[A, 0.4]] }]));
const at = (t: Take, id: string, when: number) => valueAt(t, lanes(t), id, when) as number;
const near = (a: number, b: number, by = 0.02) => assert.ok(Math.abs(a - b) <= by, `${a} ${b}`);
const before = structuredClone(take), fine = (t: Take) => { assert.deepEqual(take, before, 'the former take has changed'); assert.ok(sound(t), 'not a sound take'); return t; };

test('erasing leaves a straight line, or the former sound when nothing follows', () => {
  const x = fine(erase(take, [A], 4, 7)); near(at(x, A, 3.9), 0.2); near(at(x, A, 5.5), 0.5); near(at(x, A, 7), 0.8); near(at(x, A, 13), 0.4); assert.equal(at(x, B, 7), at(take, B, 7));
  const y = fine(erase(take, [B], 4, 10)); assert.ok(!lanes(y).has(B) || !lanes(y).get(B)!.length); near(at(y, B, 15), take.values[B]!);
  const z = fine(erase(take, [HIT], 7.05, 8)); near(at(z, HIT, 7.06), 0); const w = fine(erase(take, [A, B, HIT, SRC], 0, 20)); assert.equal(w.gestures.length, 0);
});
test('a move goes later or earlier, and what it leaves is still', () => {
  const x = fine(move(take, [A], 4, 7, 3)); near(at(x, A, 6.9), 0.2); near(at(x, A, 8), 0.5, 0.04); near(at(x, A, 9.5), 0.8); near(at(x, A, 13), 0.4);
  const y = fine(move(take, [A], 4, 7, -2)); near(at(y, A, 3), 0.5, 0.04); near(at(y, A, 6), 0.8); near(at(y, A, 13), 0.4);
  near(at(fine(move(take, [A], 4, 7, -99)), A, 1), 0.5, 0.04); assert.equal(fine(move(take, [A], 11, 20, 5)).length, 25);
});
test('a piece is pasted elsewhere, and past the end the take grows', () => {
  const clip = copy(take, [A, HIT], 4, 8), x = fine(paste(take, clip, 13)); near(at(x, A, 14), 0.5, 0.04); near(at(x, A, 16.9), 0.8); near(at(x, A, 17), 0.4); near(at(x, HIT, 16.05), 1); near(at(x, HIT, 16.2), 0);
  const y = fine(paste(take, clip, 18)); assert.equal(y.length, 22); near(at(y, A, 21.5), 0.8);
});
test('stretching, smoothing, raising and drawing', () => {
  const x = fine(stretch(take, [A], 4, 7, 2)); near(at(x, A, 6), 0.5, 0.04); near(at(x, A, 9), 0.8); near(at(x, A, 13), 0.4); near(at(fine(stretch(take, [A], 4, 7, 0.5)), A, 4.5), 0.5, 0.05);
  const rough = made(10, Array.from({ length: 100 }, (_, i) => ({ at: i / 10, set: [[A, 0.5 + (i % 2 ? 0.2 : -0.2)]] as [string, number][] }))), y = smooth(rough, [A], 2, 8); assert.ok(sound(y));
  const l = lanes(y).get(A)!.filter((e) => e.at > 3 && e.at < 7).map((e) => e.x as number); assert.ok(Math.max(...l) - Math.min(...l) < 0.1); assert.equal(at(y, A, 1.05), at(rough, A, 1.05)); assert.equal(at(y, A, 8.55), at(rough, A, 8.55));
  const z = fine(raise(take, [A, SRC], 5, 10, 0.1)); near(at(z, A, 8), 0.9); near(at(z, A, 4.9), at(take, A, 4.9)); near(at(z, A, 10), 0.8); near(at(z, SRC, 6), 2 / 7, 1e-9);
  const d = fine(draw(take, A, [{ at: 15, x: 0.9 }, { at: 13, x: 0.1 }])); near(at(d, A, 14), 0.5, 0.03); near(at(d, A, 15), 0.4); near(at(d, A, 12.9), 0.4);
});
test('strikes go to the grid with their length, and nothing else moves', () => {
  const x = fine(align(take, [HIT, A], 0, 20, 4)), l = lanes(x).get(HIT)!; near(l[0]!.at, 7, 1e-9); near(l[1]!.at, 7.07, 1e-9); assert.deepEqual(lanes(x).get(A), lanes(take).get(A));
  const two = made(4, [{ at: 1.01, set: [[HIT, 1]] }, { at: 1.05, set: [[HIT, 0]] }, { at: 1.1, set: [[HIT, 1]] }, { at: 1.2, set: [[HIT, 0]] }]), y = lanes(align(two, [HIT], 0, 4, 4)).get(HIT)!;
  assert.deepEqual(y.map((e) => e.x), [1, 0, 1, 0]); assert.ok(y.every((e, i) => !i || e.at >= y[i - 1]!.at));
});
test('a stretch of time is taken out of everything', () => {
  const x = fine(shorten(take, 5, 8)); assert.equal(x.length, 17); near(at(x, A, 5), 0.8); near(at(x, A, 9), 0.4); near(at(x, B, 5.9), at(take, B, 8.9), 0.01); near(at(x, SRC, 5), 1 / 7, 1e-9); near(at(x, HIT, 5), 0); near(x.gestures.at(-1)!.beat, 72, 1e-6);
  assert.equal(shorten(take, 0, 20), take);
});
test('another tempo keeps the strikes on their beats, and the fades as long as they were', () => {
  const x = fine(pace(take, 0.5)); assert.ok(Math.abs(x.length - 40) < 1e-6); const old = Count.of(take), now = Count.of(x), a = lanes(take).get(HIT)!, b = lanes(x).get(HIT)!;
  near(now.beat(b[0]!.at), old.beat(a[0]!.at), 1e-6); near(b[1]!.at - b[0]!.at, 0.07, 1e-6); near(at(x, A, 8), 0.2, 0.01); near(at(x, A, 9), 0.5, 0.04); near(at(x, A, 10), 0.8); near(at(x, A, 24), 0.4);
  const changing = made(20, [{ at: 4, set: [['tempo', 0.2]] }, { at: 10, set: [[HIT, 1]] }, { at: 10.1, set: [[HIT, 0]] }]); changing.gestures.slice(1).forEach((g) => { g.beat = 32 + (g.at - 4) * 4; });
  const y = pace(changing, 1.5); assert.ok(sound(y)); near(Count.of(y).beat(lanes(y).get(HIT)![0]!.at), 56, 1e-6); near(params.get('tempo')!.plain(at(y, 'tempo', 15)), 90, 1e-6);
  const scene = made(20, [{ at: 8, set: [[A, 0.3]], scene: { name: 'X', seconds: 4 } }, { at: 10, set: [[SRC, 0]] }, { at: 12, set: [[A, 0.9]] }], 60), z = lanes(pace(scene, 2)); near(z.get('scene')![0]!.at, 4); near(z.get(SRC)![0]!.at, 6); near(z.get(A)![1]!.at, 8);
});
test('what is heard is what was edited, beat included', () => {
  const x = move(take, [A, HIT], 4, 8, 2), r = new Reel(SR), l = new Float32Array(128), store = (r as unknown as { store: Store }).store; assert.ok(store);
  r.engine.process = () => {}; r.receive({ settings: new Store().settings() }); r.receive({ replay: alone(x), run: 1 }); (r.engine as unknown as { panicking: boolean }).panicking = false;
  for (const t of [3, 6.5, 7.5, 9.05, 9.5, 13, 19]) { while ((r.playing?.[1] ?? 0) < t) r.process(l, l, 128); for (const id of [A, B, HIT, SRC]) near((r as unknown as { store: Store }).store.get(id), at(x, id, r.playing![1] - 128 / SR), 1e-9); }
  for (const g of x.gestures) near(g.beat, g.at * 8, 1e-6);
});
test('a take as long as a set is edited at once', (t) => {
  const long = made(1200, Array.from({ length: 24000 }, (_, i) => ({ at: i / 20, set: [A, B, 'echo.level', 'space.level'].map((id, n): [string, number] => [id, 0.5 + 0.4 * Math.sin(i / (30 + n))]) })));
  const t0 = performance.now(); move(long, [A, B], 100, 900, 5); const t1 = performance.now(); smooth(long, [A], 0, 1200); const t2 = performance.now(); pace(long, 1.1); t.diagnostic(`move ${Math.round(t1 - t0)} ms, smooth ${Math.round(t2 - t1)} ms, tempo ${Math.round(performance.now() - t2)} ms`);
  assert.ok(performance.now() - t0 < 3000);
});
