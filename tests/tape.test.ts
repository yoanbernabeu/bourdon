import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hand } from '../src/app/pad.ts';
import { Store, b, k, params, v } from '../src/app/params.ts';
import { Reel, type Take, type ToEngine } from '../src/app/reel.ts';
import { Tape } from '../src/app/tape.ts';
import { FIGURES } from '../src/engine/patterns.ts';
import { SR, peak } from './helpers.ts';

/** The page and the audio thread, without the browser: what `main.ts` and `processor.ts` do. */
function bench(edit: (s: Store) => void = () => {}) {
  const store = new Store(), hand = new Hand(), tape = new Tape(store, hand), reel = new Reel(SR), out: Float32Array[] = [];
  edit(store);
  const post = (m: ToEngine) => { const a = reel.receive(structuredClone(m)); if (a) tape.answer(structuredClone(a)); };
  const send = () => { if (!tape.playing) return post({ settings: hand.lean(store.settings()), mark: tape.note() }); const mine = tape.touched(); if (mine) post({ hold: mine }); };
  let ended = -1; reel.onEnd = (run) => { ended = run; };
  const run = (seconds: number) => {
    const n = Math.ceil((seconds * SR) / 128) * 128, x = new Float32Array(n);
    for (let i = 0; i < n; i += 128) { reel.process(x.subarray(i, i + 128), new Float32Array(128), 128); if (tape.playing && reel.playing) tape.follow(reel.playing[1]); }
    out.push(x); return x;
  };
  const set = (id: string, x: number) => { store.set(id, x); send(); };
  const tap = (id: string) => { set(id, 1); set(id, 0); };
  send(); post({ play: true });
  return {
    store, hand, tape, reel, run, set, tap, send, get ended() { return ended; },
    record() { tape.begin(SR); post({ capture: true }); },
    finish(): Take { tape.end(false); post({ capture: false }); return tape.take!; },
    replay() { tape.start(tape.take!); post({ replay: tape.take!, run: tape.run, master: store.get('master') }); while (!reel.playing) run(128 / SR); out.length = 0; },
    stop() { tape.stop(); post({ replay: null }); send(); },
  };
}
const FIRST = 128;   // `replay` has already run the first block of the take
/** Where the sound rises out of silence, in frames. */
function strikes(x: Float32Array, floor = 0.05) {
  const top = peak(x) * floor, at: number[] = []; let quiet = SR;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]!) > top) { if (quiet > 0.1 * SR) at.push(i); quiet = 0; } else quiet++;
  return at;
}
const dry = (s: Store) => { for (const id of ['echo.level', 'space.level', 'dub.level', 'spring.level', 'glide']) s.set(id, 0); s.set('tempo', (140 - 30) / 150); };
const rhythm = (name: string) => FIGURES.findIndex((x) => x[0] === name) / (FIGURES.length - 1);

test('a throw played again falls at the same moment, to the block', (t) => {
  const x = bench((s) => { dry(s); s.set(k(3, 'level'), 0.8); s.set(k(3, 'mute'), 1); });
  x.run(3.3); x.record();
  const live = new Float32Array(SR * 6); let n = 0;
  const go = (s: number) => { const y = x.run(s); live.set(y, n); n += y.length; };
  for (const wait of [0.311, 0.777, 1.203, 0.449]) { go(wait); x.tap(k(3, 'hit')); } go(0.7);
  const take = x.finish(); assert.equal(take.gestures.length, 8);
  x.run(1); x.replay(); const again = x.run(n / SR), a = strikes(live.subarray(0, n)), c = strikes(again).map((f) => f + FIRST);
  t.diagnostic(`live ${a.join(' ')}, again ${c.join(' ')}`);
  assert.equal(a.length, 4); assert.equal(c.length, 4);
  a.forEach((f, i) => assert.ok(Math.abs(f - c[i]!) <= 48, `${f} ${c[i]}`));   // one millisecond: no two attacks are alike
});
test('the skanks fall back on the same beats, wherever the take began and whatever the tempo did', () => {
  const x = bench((s) => { dry(s); s.set(k(3, 'level'), 0.8); s.set(k(3, 'rhythm'), rhythm('Backbeat')); });
  x.run(1.717); x.record(); const parts = [x.run(1.9)]; x.set('tempo', 0.4); parts.push(x.run(2.1)); x.set('tempo', 0.8); parts.push(x.run(1.5));
  x.finish(); x.run(0.9); x.replay();
  const live = Float32Array.from(parts.flatMap((p) => [...p])), a = strikes(live).filter((f) => f > 0.5 * SR), c = strikes(x.run(live.length / SR)).map((f) => f + FIRST).filter((f) => f > 0.5 * SR);
  assert.ok(a.length > 4); assert.equal(a.length, c.length);
  a.forEach((f, i) => assert.ok(Math.abs(f - c[i]!) <= 48, `${f} ${c[i]}`));
});
test('the controls, the grid and the porthole come back as they were, then the player has everything again', () => {
  const x = bench(); x.run(0.2);
  x.record(); x.run(0.3); x.set(v(0, 'level'), 0.7); x.run(0.2); x.store.drums.put(1, 0, 3, 5); x.store.touch(); x.send();
  x.run(0.1); x.hand.x = 0.5; x.send(); x.run(0.1); x.set(k(0, 'hit'), 1); x.run(0.1);
  const take = x.finish(), grid = structuredClone(x.store.drums.lines);
  assert.ok(Math.abs(take.length - 0.8) < 0.02, String(take.length)); assert.ok(take.gestures.every((g, i) => i === 0 || g.at >= take.gestures[i - 1]!.at));
  x.hand.x = 0; x.set(k(0, 'hit'), 0); x.set(v(0, 'level'), 0.1); x.store.drums.clear(-1); x.store.touch(); x.send();
  x.replay(); assert.equal(x.store.get(v(0, 'level')), take.values[v(0, 'level')]);
  x.run(1); assert.equal(x.ended, x.tape.run); assert.equal(x.reel.playing, null);
  x.tape.follow(Infinity); assert.equal(x.store.get(v(0, 'level')), 0.7); assert.deepEqual(x.store.drums.lines, grid);
  x.stop(); assert.equal(x.hand.x, 0.5); assert.equal(x.store.get(k(0, 'hit')), 0);
  for (const p of params.values()) if (p.momentary) assert.equal(x.store.get(p.id), 0);
});
test('what the player touches leaves the take, the rest goes on, and the volume is never touched', () => {
  const x = bench(); x.run(0.1); x.record(); x.run(0.2); x.set(v(0, 'level'), 0.7); x.set('master', 0.3); x.run(0.2); x.set(v(0, 'level'), 0.9); x.set(v(1, 'level'), 0.6); x.run(0.2); x.finish();
  x.set('master', 0.55); x.replay(); x.run(0.1); x.set(v(0, 'level'), 0.2); x.run(0.6); x.tape.follow(Infinity);
  assert.equal(x.store.get(v(0, 'level')), 0.2); assert.equal(x.store.get(v(1, 'level')), 0.6); assert.equal(x.store.get('master'), 0.55);
  const heard = (x.reel as unknown as { store: Store }).store;
  assert.equal(heard.get(v(0, 'level')), 0.2); assert.equal(heard.get(v(1, 'level')), 0.6); assert.equal(heard.get('master'), 0.55);
});
test('a take can be stopped and started again, and begins without a click', () => {
  const x = bench((s) => { dry(s); s.set(v(0, 'level'), 0.8); s.set(b(5, 'level'), 0); }); x.run(5); x.record(); x.run(1.5); x.finish();
  x.replay(); x.run(0.3); x.stop(); assert.equal(x.reel.playing, null); x.run(0.2); x.replay();
  const y = x.run(1.2); let jump = 0, steady = 0;
  for (let i = 1; i < y.length; i++) { const d = Math.abs(y[i]! - y[i - 1]!); if (i < 0.05 * SR) jump = Math.max(jump, d); else if (i > 0.6 * SR) steady = Math.max(steady, d); }
  assert.ok(peak(y.subarray(SR / 2)) > 0.01); assert.ok(jump <= 1.5 * steady, `${jump} ${steady}`);
});
test('a busy take is light for the audio thread', (t) => {
  const reel = new Reel(SR), store = new Store(), ids = [...params.values()].filter((p) => !p.momentary).map((p) => p.id), values = Object.fromEntries(ids.map((id) => [id, store.get(id)]));
  const gestures = Array.from({ length: 800 }, (_, i) => ({ at: i / 20, beat: 0, set: ids.slice(0, 100).map((id): [string, number] => [id, (i % 100) / 100]) }));
  const quiet = new Reel(SR), l = new Float32Array(128), time = (r: Reel, g: typeof gestures) => {
    r.receive({ settings: store.settings() }); r.receive({ play: true });
    r.receive({ replay: { edition: 5, engine: 1, rate: SR, values: { ...values, [v(0, 'level')]: 0 }, drums: store.drums.lines, hand: [0, 0], pose: { position: 0, turns: [], gate: 1, open: [] }, gestures: g, length: 99, off: false }, run: 1, master: 0.5 });
    (r.engine as unknown as { process: () => void }).process = () => {}; (r.engine as unknown as { panicking: boolean }).panicking = false;   // the gestures alone
    const t0 = performance.now(); for (let i = 0; i < (40 * SR) / 128; i++) r.process(l, l, 128); return performance.now() - t0;
  };
  const extra = (time(reel, gestures) - time(quiet, [])) / 800; t.diagnostic(`${extra.toFixed(3)} ms for a step of a crossing, out of 2.7 ms for a block`);
  assert.ok(extra < 0.9);
});
