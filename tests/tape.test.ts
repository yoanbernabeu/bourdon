import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hand } from '../src/app/pad.ts';
import { Store, b, k, params, v } from '../src/app/params.ts';
import { overdub } from '../src/app/overdub.ts';
import { Reel, alone, type Log, type Part, type Pass, type Take, type ToEngine } from '../src/app/reel.ts';
import { Tape } from '../src/app/tape.ts';
import { FIGURES } from '../src/engine/patterns.ts';
import { SR, peak } from './helpers.ts';

/** The page and the audio thread, without the browser: what `main.ts` and `processor.ts` do. */
function bench(edit: (s: Store) => void = () => {}) {
  const store = new Store(), hand = new Hand(), tape = new Tape(store, hand), reel = new Reel(SR), out: Float32Array[] = [];
  let log: Log | null = null;
  edit(store);
  const post = (m: ToEngine) => { const a = reel.receive(structuredClone(m)); if (!a) return; if ('dubbed' in a) log = structuredClone(a.dubbed); else tape.answer(structuredClone(a)); };
  const send = () => { if (!tape.playing) return post({ settings: hand.lean(store.settings()), mark: tape.note() }); const mine = tape.touched(); if (mine) post({ hold: mine }); if (tape.released) back(['hand']); };
  const back = (ids: string[] | null = null) => { tape.back(ids ?? undefined); post({ back: ids }); };
  let ended = -1, off = false; const follow = () => { const m = reel.mirror(); if (m && tape.playing) tape.follow(structuredClone(m)); }; reel.onEnd = (run, o) => { follow(); ended = run; off = o; };
  const run = (seconds: number) => {
    const n = Math.ceil((seconds * SR) / 128) * 128, x = new Float32Array(n);
    for (let i = 0; i < n; i += 128) { reel.process(x.subarray(i, i + 128), new Float32Array(128), 128); if (i % 1536 === 0) follow(); }
    out.push(x); return x;
  };
  const set = (id: string, x: number) => { store.set(id, x); send(); };
  const tap = (id: string) => { set(id, 1); set(id, 0); };
  send(); post({ play: true });
  return {
    store, hand, tape, reel, run, set, tap, send, post, back, get ended() { return ended; }, get off() { return off; }, get log() { return log!; },
    roll(parts: Part[]) { tape.start(parts[0]!.take, 0, parts[0]!.key); post({ replay: parts, run: tape.run, part: parts[0]!.key, master: store.get('master') }); while (!reel.playing) run(128 / SR); out.length = 0; },
    record() { tape.begin(SR); post({ capture: true }); },
    finish(): Take { tape.end(false); post({ capture: false }); return tape.take!; },
    replay() { tape.start(tape.take!); post({ replay: alone(tape.take!), run: tape.run, master: store.get('master') }); while (!reel.playing) run(128 / SR); out.length = 0; },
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
  assert.equal(x.store.get(v(0, 'level')), 0.7); assert.deepEqual(x.store.drums.lines, grid);
  x.stop(); assert.equal(x.hand.x, 0.5); assert.equal(x.store.get(k(0, 'hit')), 0);
  for (const p of params.values()) if (p.momentary) assert.equal(x.store.get(p.id), 0);
});
test('what the player touches leaves the take, the rest goes on, and the volume is never touched', () => {
  const x = bench(); x.run(0.1); x.record(); x.run(0.2); x.set(v(0, 'level'), 0.7); x.set('master', 0.3); x.run(0.2); x.set(v(0, 'level'), 0.9); x.set(v(1, 'level'), 0.6); x.run(0.2); x.finish();
  x.set('master', 0.55); x.replay(); x.run(0.1); x.set(v(0, 'level'), 0.2); x.run(0.6);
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
    r.receive({ replay: alone({ edition: 5, engine: 1, rate: SR, values: { ...values, [v(0, 'level')]: 0 }, drums: store.drums.lines, hand: [0, 0], pose: { position: 0, turns: [], gate: 1, open: [] }, gestures: g, length: 99, off: false }), run: 1, master: 0.5 });
    (r.engine as unknown as { process: () => void }).process = () => {}; (r.engine as unknown as { panicking: boolean }).panicking = false;   // the gestures alone
    const t0 = performance.now(); for (let i = 0; i < (40 * SR) / 128; i++) r.process(l, l, 128); return performance.now() - t0;
  };
  const extra = (time(reel, gestures) - time(quiet, [])) / 800; t.diagnostic(`${extra.toFixed(3)} ms for a step of a crossing, out of 2.7 ms for a block`);
  assert.ok(extra < 0.9);
});

// ---- Playlists, and the hand of the player over a take -------------------------------------------------------------

/** A take made by hand: what it starts from, and how long it is. */
const made = (length: number, edit: (s: Store) => void, gestures: Take['gestures'] = [], position = 0): Take => { const s = new Store(); edit(s); return { edition: 5, engine: 1, rate: SR, values: Object.fromEntries([...params.keys()].map((id) => [id, s.get(id)])), drums: s.drums.lines, hand: [0, 0], pose: { position, turns: [0, 0, 0, 0, 0, 0], gate: 1, open: [1, 1, 1, 1, 1, 1] }, gestures, length, off: false }; };
const part = (key: string, take: Take, pass: Pass, seconds: number): Part => ({ key, take, pass, seconds });
const skank = (bpm: number) => (s: Store) => { dry(s); s.set('tempo', (bpm - 30) / 150); s.set(k(3, 'level'), 0.8); s.set(k(3, 'rhythm'), rhythm('Backbeat')); };
const position = (x: ReturnType<typeof bench>) => x.reel.engine.pose().position;
/** How far the rhythm is from that of the take, in sixteenths. */
const astray = (x: ReturnType<typeof bench>, bpm: number, from = 0) => { const d = position(x) - from - (x.reel.playing![1] * bpm) / 15; return d - 16 * Math.round(d / 16); };

test('two takes in time cross without losing the beat, whatever their tempos', (t) => {
  for (const [from, to, seconds, start] of [[100, 126, 6, 5], [140, 70, 3, 11.3], [120, 120, 10, 0]] as const) {
    const x = bench(), parts = [part('a', made(seconds + 2.37, skank(from)), 'morph', seconds), part('b', made(40, skank(to), [], start), 'wait', 1)];
    x.roll(parts); const states = new Set<string>(); let last = position(x), worst = 0;
    while (x.tape.part === 'a' || x.reel.state === 'cross') { x.run(0.0107); states.add(x.reel.state); const now = position(x), d = now - last; if (x.reel.state === 'cross') worst = Math.max(worst, Math.abs(d - Math.round(d / 16) * 16)); last = now; }
    assert.ok(states.has('cross')); assert.ok(worst < 0.2, `a jump of ${worst}`);
    const lost = astray(x, to, start); x.run(5); t.diagnostic(`${from} to ${to} in ${seconds} s: ${(lost * 15000 / to).toFixed(2)} ms off the beat`);
    assert.ok(Math.abs(lost * 15000 / to) < 3); assert.ok(Math.abs(position(x) - start - (x.reel.playing![1] * to) / 15) < 0.06, 'the count of the take itself');
  }
});
test('a voice that changes source is silent when it does, and the others go on', () => {
  const a = made(3, (s) => { dry(s); s.set(v(0, 'level'), 0.8); s.set(v(1, 'level'), 0.6); }), b = made(9, (s) => { dry(s); s.set(v(0, 'level'), 0.6); s.set(v(0, 'source'), 1 / 7); s.set(v(1, 'level'), 0.3); });
  const x = bench(); x.roll([part('a', a, 'morph', 2), part('b', b, 'wait', 1)]); const inside = (x.reel as unknown as { store: Store }).store; let source = inside.get(v(0, 'source')), changes = 0, last = inside.get(v(1, 'level'));
  for (let i = 0; i < 500; i++) { x.run(128 / SR); const s = inside.get(v(0, 'source')); if (s !== source) { changes++; source = s; assert.ok(inside.get(v(0, 'level')) < 0.05); } assert.ok(inside.get(v(1, 'level')) <= last + 1e-9); last = inside.get(v(1, 'level')); }
  for (let i = 0; i < 900; i++) { x.run(128 / SR); const s = inside.get(v(0, 'source')); if (s !== source) { changes++; source = s; assert.ok(inside.get(v(0, 'level')) < 0.05); } }
  assert.equal(changes, 1); assert.equal(inside.get(v(0, 'level')), 0.6); assert.equal(inside.get(v(1, 'level')), 0.3); assert.equal(x.store.get(v(1, 'level')), 0.3);
});
test('wait holds the last sound until the player asks, stop leaves a silence, and the end is the end', () => {
  const drone = (level: number) => made(1, (s) => { dry(s); s.set(v(0, 'level'), level); }), x = bench();
  x.roll([part('a', drone(0.8), 'wait', 0.5), part('b', drone(0.7), 'stop', 0.5), part('c', drone(0.6), 'stop', 0.5)]);
  x.run(5); assert.equal(x.reel.state, 'wait'); assert.equal(x.tape.part, 'a'); assert.ok(peak(x.run(0.5)) > 0.02);
  x.post({ next: null }); x.run(0.2); assert.equal(x.reel.state, 'cross'); assert.equal(x.tape.part, 'b'); x.run(2); assert.equal(x.reel.state, 'silent'); assert.ok(peak(x.run(1)) < 1e-3); assert.equal(x.ended, -1);
  x.post({ next: null }); x.run(0.8); assert.equal(x.tape.part, 'c'); assert.ok(peak(x.run(0.1)) > 0.02); x.run(1.5); assert.equal(x.ended, x.tape.run); assert.equal(x.off, true);
  x.stop(); assert.ok(peak(x.run(1)) < 1e-3, 'nothing comes back');
});
test('the player can jump anywhere, even in the middle of a crossing, without a click', () => {
  const drone = (level: number, root = 0) => made(20, (s) => { dry(s); s.set(v(0, 'level'), level); s.set('root', root); }), x = bench();
  const click = (y: Float32Array) => { let m = 0; for (let i = 1; i < y.length; i++) m = Math.max(m, Math.abs(y[i]! - y[i - 1]!)); return m; };
  x.roll([part('a', drone(0.8), 'morph', 3), part('b', drone(0.5), 'wait', 3), part('c', drone(0.8), 'wait', 1)]); x.run(3); const steady = click(x.run(1));
  x.post({ next: null }); const y = [x.run(1)]; x.post({ next: 'c' }); y.push(x.run(0.5)); assert.equal(x.tape.part, 'c'); y.push(x.run(3.5)); x.post({ next: 'a' }); y.push(x.run(2)); assert.equal(x.tape.part, 'a');
  for (const z of y) assert.ok(click(z) < 1.6 * steady, `${click(z)} ${steady}`);
});
test('a playlist can be edited while it plays', () => {
  const drone = (level: number, length = 2) => made(length, (s) => { dry(s); s.set(v(0, 'level'), level); }), x = bench(), a = part('a', drone(0.8), 'morph', 0.5), b = part('b', drone(0.7), 'morph', 0.5), c = part('c', drone(0.6), 'morph', 0.5), bare = ({ take: _, ...p }: Part) => p;
  x.roll([a, b, c]); x.run(0.5); x.post({ parts: [bare(a), bare(c), part('d', drone(0.5), 'wait', 0.5), bare(b)] }); x.run(1.5); assert.equal(x.tape.part, 'c');
  x.post({ parts: [{ key: 'd', pass: 'wait', seconds: 0.5 }, bare(b)] }); x.run(1.5); assert.equal(x.tape.part, 'd', 'the one that is heard was taken out: what followed it follows');
  x.run(5); assert.equal(x.reel.state, 'wait'); x.post({ parts: [{ key: 'd', pass: 'wait', seconds: 0.5 }] }); x.run(0.1); assert.equal(x.ended, x.tape.run); assert.equal(x.off, false);
});
test('a button that is let go is the take\'s again, and Return gives back the rest softly', () => {
  const id = v(0, 'level'), x = bench(), take = made(20, (s) => { dry(s); s.set(id, 0.8); }, [{ at: 1.5, beat: 0, set: [[k(3, 'hit'), 1]] }, { at: 1.6, beat: 0, set: [[k(3, 'hit'), 0]] }, { at: 4, beat: 0, set: [[id, 0.7]] }]);
  x.roll(alone(take)); x.run(0.5); x.tap(k(3, 'hit')); assert.equal(x.tape.mine, false); x.set(id, 0.2); assert.equal(x.tape.mine, true); x.run(1.05); assert.equal(x.store.get(k(3, 'hit')), 1, 'the throw of the take');
  x.run(3); assert.equal(x.store.get(id), 0.2); x.back(); assert.equal(x.tape.mine, false); let last = 0.2;
  for (let i = 0; i < 22; i++) { x.run(0.1); const now = x.store.get(id); assert.ok(now >= last - 1e-9 && now - last < 0.06, `${last} ${now}`); last = now; } assert.equal(last, 0.7);
  x.back(); x.hand.x = 0.5; (x.hand as unknown as { down: boolean }).down = true; x.send(); assert.equal(x.tape.mine, true); (x.hand as unknown as { down: boolean }).down = false; x.hand.x = 0; x.send(); assert.equal(x.tape.mine, false, 'the porthole comes back by itself');
});
test('an overdub, played again, is what was heard; the take itself does not change', () => {
  const ids = [v(0, 'level'), v(1, 'level'), v(2, 'source'), 'tempo', k(3, 'hit')], wave = (i: number) => 0.5 + 0.4 * Math.sin(i / 7), grid = new Store(); grid.drums.put(1, 0, 3, 5);
  const gestures: Take['gestures'] = Array.from({ length: 190 }, (_, i) => ({ at: i / 20, beat: (i / 20) * (140 / 15), set: [[v(0, 'level'), wave(i)], [v(1, 'level'), wave(i + 9)], [v(2, 'source'), (i >> 5) / 7]] }));
  const take = made(10, dry, gestures), before = structuredClone(take), x = bench(), read = (r: Reel) => { const s = (r as unknown as { store: Store; hand: Hand }); return [...ids.map((id) => s.store.get(id)), s.hand.x, JSON.stringify(s.store.drums.lines)]; };
  x.roll(alone(take)); x.run(0.7); x.set(v(0, 'level'), 0.11); x.run(0.3); x.post({ dub: true });
  const heard: unknown[][] = []; const go = (n: number) => { for (let i = 0; i < n; i++) { x.run(0.1); heard.push([x.reel.playing![1], ...read(x.reel)]); } };
  go(5); x.set(v(0, 'level'), 0.3); x.set(v(2, 'source'), 1); go(8); x.back([v(0, 'level')]); go(6); x.set(v(0, 'level'), 0.9); x.set('master', 0.1); go(4); x.run(0.04); x.back(); go(24);   // off the beat of the measure: a choice turns halfway, within one step
  x.store.drums.own = grid.drums.lines; x.store.touch(); x.hand.x = 0.4; (x.hand as unknown as { down: boolean }).down = true; x.send(); x.set(k(3, 'hit'), 1); go(2); x.set(k(3, 'hit'), 0); go(5); x.back(); go(24); x.post({ dub: false });
  const copy = overdub(take, x.log); assert.deepEqual(take, before); assert.ok(copy.gestures.every((g, i) => !i || g.at >= copy.gestures[i - 1]!.at)); assert.equal(copy.values.master, take.values.master); assert.ok(!copy.gestures.some((g) => g.set.some(([id]) => id === 'master')));
  const y = new Reel(SR), l = new Float32Array(128); y.receive({ settings: new Store().settings() }); y.receive({ replay: alone(copy), run: 1 });
  let worst = 0; for (const [at, ...was] of heard) {
    while ((y.playing?.[1] ?? 0) < (at as number)) y.process(l, l, 128); const now = read(y);
    was.forEach((w, i) => { if (typeof w === 'number' && i !== 2 && i !== 4) worst = Math.max(worst, Math.abs(w - (now[i] as number))); else assert.equal(now[i], w, `${ids[i] ?? 'grid'} at ${at}`); });
  }
  assert.ok(worst < 0.03, String(worst));
});
test('an overdub that stops in the middle goes back to the take, and a new tempo moves the count', () => {
  const take = made(10, dry, [{ at: 1, beat: 9.33, set: [[v(0, 'level'), 0.6]] }, { at: 9, beat: 84, set: [[v(1, 'level'), 0.5]] }]);
  const copy = overdub(take, { from: 2, to: 4, notes: [{ at: 3, beat: 28, set: [[v(0, 'level'), 0.1], ['tempo', 0.2]] }] });
  const at = (id: string, t: number) => copy.gestures.filter((g) => g.at <= t).flatMap((g) => g.set).findLast((s) => s[0] === id)![1];
  assert.equal(at(v(0, 'level'), 3.9), 0.1); assert.equal(at(v(0, 'level'), 6), 0.6); assert.ok(Math.abs(at(v(0, 'level'), 5) - 0.35) < 0.02); assert.equal(at('tempo', 6.01), take.values.tempo);
  const g = copy.gestures.at(-1)!; assert.equal(g.at, 9); assert.ok(g.beat < 80, String(g.beat));
  assert.deepEqual(overdub(take, { from: 0, to: 10, notes: [] }), take);
});
