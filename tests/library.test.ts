import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Autopilot } from '../src/app/autopilot.ts';
import { read, sound, write } from '../src/app/file.ts';
import { Hand } from '../src/app/pad.ts';
import { Store, k, params, v } from '../src/app/params.ts';
import { Reel, alone, type Take, type ToEngine } from '../src/app/reel.ts';
import { lasts, render } from '../src/app/render.ts';
import { FACTORY, Morph } from '../src/app/scenes.ts';
import { Shelf, type Drawer, type Info, type List } from '../src/app/shelf.ts';
import { Tape } from '../src/app/tape.ts';
import { SR, peak } from './helpers.ts';

/** A session recorded with no sound: what moves, and when. `each` is called before every block. */
function session(seconds: number, each: (t: number, store: Store, tape: Tape) => void, edit: (s: Store) => void = () => {}) {
  const store = new Store(), hand = new Hand(), tape = new Tape(store, hand), reel = new Reel(SR), l = new Float32Array(128);
  const beats = (reel.engine as unknown as { beats: { position: number } }).beats; edit(store);
  reel.engine.process = (_l, _r, n) => { beats.position += ((n / SR) * store.plain('tempo')) / 15; };
  const post = (m: ToEngine) => { const a = reel.receive(m); if (a && !('dubbed' in a)) tape.answer(a); };
  post({ settings: store.settings() }); tape.begin(SR); post({ capture: true });
  for (let i = 0; i < (seconds * SR) / 128; i++) { each((i * 128) / SR, store, tape); const mark = tape.note(); if (mark) post({ settings: store.settings(), mark }); reel.process(l, l, 128); }
  tape.end(false); post({ capture: false });
  return tape.take!;
}
/** Every value the engine has been given, at some moments of a replay. */
function follow(take: Take, moments: number[]) {
  const reel = new Reel(SR), l = new Float32Array(128); reel.engine.process = () => {};
  reel.receive({ settings: new Store().settings() }); reel.receive({ replay: alone(take), run: 1 }); (reel.engine as unknown as { panicking: boolean }).panicking = false;
  const inside = (reel as unknown as { store: Store }).store;
  return moments.map((t) => { while ((reel.playing?.[1] ?? 0) < t) reel.process(l, l, 128); return JSON.stringify([inside.saved(), inside.drums.lines]); });
}
const small = () => session(2, (t, s) => { if (t > 0.5) s.set(v(0, 'level'), 0.5); if (t > 1) s.set('tempo', 0.5); });

test('twenty minutes of autopilot and scenes go through a file, and play the same', async (t) => {
  let morph!: Morph, pilot!: Autopilot, next = 0, scene = 0;
  const take = session(1200, (now, store, tape) => {
    if (!morph) { morph = new Morph(store); pilot = new Autopilot(store, () => FACTORY); pilot.start(0, 0); }
    if (now < next) return; next += 0.05;
    if (now >= scene * 300) { const s = FACTORY[scene++]!; tape.announce(s.name, 60); morph.start(s.values, 60, now, false); store.drums.use(s.drums ?? null); store.touch(); }
    if (morph.running) morph.tick(now); else pilot.tick(now);
  });
  const t0 = performance.now(), file = await write([{ name: 'Long', date: 1, take }]), t1 = performance.now(), { takes: [back] } = await read(file);
  t.diagnostic(`${take.gestures.length} gestures, ${(file.size / 1e6).toFixed(1)} MB, written in ${Math.round(t1 - t0)} ms, read in ${Math.round(performance.now() - t1)} ms`);
  assert.deepEqual(back!.take, take); assert.equal(back!.name, 'Long');
  assert.deepEqual(take.gestures.filter((g) => g.scene).map((g) => g.scene!.name), FACTORY.slice(0, 4).map((s) => s.name));
  const moments = [1, 200, 333, 610, 1000, 1199]; assert.deepEqual(follow(back!.take, moments), follow(take, moments));
});
test('a file that is not sound is refused, whatever is wrong in it', async () => {
  const take = small(); assert.deepEqual(sound(take), take);
  const wrong: [string, (t: any) => void][] = [
    ['edition', (x) => { x.edition = 4; }], ['rate', (x) => { x.rate = 1; }], ['rate', (x) => { x.rate = 1e9; }], ['length', (x) => { x.length = -1; }], ['length', (x) => { x.length = 1e9; }], ['value', (x) => { x.values.master = 7; }], ['value', (x) => { x.values.master = null; x.values.drive = 'a'; }],
    ['drums', (x) => { x.drums.kick = ['x']; }], ['hand', (x) => { x.hand = [0]; }], ['pose', (x) => { x.pose.turns = [1]; }], ['position', (x) => { x.pose.position = null; }], ['gestures', (x) => { x.gestures = {}; }],
    ['time', (x) => { x.gestures[1].at = 0; }], ['end', (x) => { x.gestures[1].at = 99; }], ['id', (x) => { x.gestures[0].set = [['__proto__', 0.5]]; }], ['set', (x) => { x.gestures[0].set = [['master', 2]]; }], ['hole', (x) => { x.gestures[0] = null; }], ['scene', (x) => { x.gestures[0].scene = { name: 3 }; }],
  ];
  for (const [what, spoil] of wrong) { const x = structuredClone(take); spoil(x); assert.equal(sound(x), null, what); }
  const more = structuredClone(take) as any; more.extra = 1; more.values.constructor = 1; more.gestures[0].evil = '<b>'; assert.deepEqual(sound(more), take);
  const whole = new Uint8Array(await (await write([{ name: 'A', date: 1, take }])).arrayBuffer());
  for (const bytes of [new Uint8Array(0), new Uint8Array([1, 2, 3]), whole.slice(0, -40), new TextEncoder().encode('{"bourdon":1}')]) await assert.rejects(read(new Blob([bytes])), /damaged/);
  const zip = (x: unknown) => new Response(new Blob([JSON.stringify(x)]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  for (const x of [null, [], {}, { bourdon: 1, takes: [] }, { bourdon: 1, takes: [null] }, { bourdon: 1, takes: [{ name: 'x' }] }]) await assert.rejects(read(await zip(x)), /damaged/);
  await assert.rejects(read(await zip({ bourdon: 2, takes: [] })), /newer/);
  const { takes: [odd] } = await read(await zip({ bourdon: 1, takes: [{ name: ` \n${'x'.repeat(99)}`, date: 'z', take }] })); assert.equal(odd!.name, 'x'.repeat(24)); assert.equal(odd!.date, 0);
});
test('a small file that hides a huge one is refused', async () => {
  const mega = new Uint8Array(4e6).fill(32); let n = 0;
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({ pull(c) { if (n++ < 60) c.enqueue(mega); else c.close(); } });
  const bomb = await new Response(stream.pipeThrough(new CompressionStream('gzip'))).blob();
  assert.ok(bomb.size < 1e6); await assert.rejects(read(bomb), /too large/);
});

const memory = () => {
  const infos = new Map<string, Info>(), takes = new Map<string, Take>(), lists = new Map<string, List>(), state = { full: false };
  const d: Drawer = { all: async () => [...infos.values()].map((x) => ({ ...x })), take: async (id) => takes.get(id), put: async (i, t) => { if (state.full) throw new Error('full'); infos.set(i.id, { ...i }); if (t) takes.set(i.id, t); }, drop: async (id) => { infos.delete(id); takes.delete(id); },
    lists: async () => structuredClone([...lists.values()]), putList: async (l) => { if (state.full) throw new Error('full'); lists.set(l.id, l); }, dropList: async (id) => { lists.delete(id); } };
  return { d, state };
};
test('the shelf keeps, renames, removes and brings back, and never gives a name twice', async () => {
  const { d } = memory(), a = new Shelf(d), take = small();
  const one = a.add('Ritual', 1, take); assert.equal(one.info.name, 'Ritual'); assert.equal(await one.kept, true); assert.equal(a.fragile(one.info.id), false);
  const two = a.add('Ritual', 2, take), three = a.add('Ritual 2', 3, take); assert.equal(two.info.name, 'Ritual 2'); assert.equal(three.info.name, 'Ritual 3'); await two.kept; await three.kept;
  const held = a.infos[0]!; await a.load(); assert.equal(a.infos[0], held); assert.deepEqual(a.infos.map((x) => x.name), ['Ritual 3', 'Ritual 2', 'Ritual']);
  await a.rename(two.info, '  My   night '); const b = new Shelf(d); await b.load(); assert.deepEqual(b.infos.map((x) => x.name), ['Ritual 3', 'My night', 'Ritual']);
  assert.equal(await b.take(two.info.id), take); const gone = b.infos[1]!; assert.equal(await b.remove(gone), take); assert.equal(b.infos.length, 2);
  await b.add(gone.name, gone.date, take, gone.id).kept; await a.load(); assert.equal(a.infos.length, 3);
});
test('a browser that refuses to store still plays the take, and it is marked', async () => {
  const { d, state } = memory(); state.full = true; const a = new Shelf(d), take = small(), x = a.add('Take', 1, take);
  assert.equal(await x.kept, false); assert.equal(a.fragile(x.info.id), true); await a.load(); assert.equal(a.infos.length, 1); assert.equal(await a.take(x.info.id), take);
  await a.rename(x.info, 'Other'); assert.equal(await a.remove(x.info), take); assert.equal(a.infos.length, 0);
});

const beat = (s: Store) => { for (const id of ['echo.level', 'space.level', 'dub.level', 'spring.level', 'glide']) s.set(id, 0); s.set('tempo', 0.6); s.set(k(3, 'level'), 0.8); s.set(k(3, 'rhythm'), 0.2); };
test('the sound file is the take: same strikes, its own volume, and a fade at the end', () => {
  const take = session(4, (t, s) => { if (t > 2) s.set('tempo', 0.8); }, beat), out: Uint8Array[] = []; let last = 0;
  render(alone(take), null, (pcm, done) => { out.push(structuredClone(pcm, { transfer: [pcm.buffer] }));   // as the worker does
    assert.ok(done > last); last = done; });
  const bytes = Buffer.concat(out), x = Float32Array.from({ length: bytes.length / 6 }, (_, i) => bytes.readIntLE(6 * i, 3) / 8388608);
  assert.equal(last, 1); assert.ok(Math.abs(x.length / SR - lasts([{ length: take.length, seconds: 1 }])) < 0.01); assert.ok(peak(x) > 0.05); assert.ok(peak(x.subarray(-200)) < 1e-3);
  const reel = new Reel(SR), y = new Float32Array(4 * SR); reel.receive({ settings: new Store().settings() }); reel.receive({ replay: alone(take), run: 1 }); let n = 0;
  while (n < 3.9 * SR) { const b = y.subarray(n, n + 128); reel.process(b, new Float32Array(128), 128); if (reel.playing) n += 128; }
  let most = 0; for (let i = 0; i < 3.9 * SR; i++) most = Math.max(most, Math.abs(x[i]! - y[i]!)); assert.ok(most < 1e-6, String(most));
});
test('from the middle, the controls and the beat are where they were', () => {
  const take = session(6, (t, s) => { if (t > 2) s.set('tempo', 0.8); if (t > 3) s.set(v(0, 'level'), 0.3); if (t > 5) s.set(v(0, 'level'), 0.9); }, beat);
  const from = (at: number) => { const r = new Reel(SR), l = new Float32Array(128); r.receive({ settings: new Store().settings() }); r.receive({ replay: alone(take), run: 1, at }); while ((r.playing?.[1] ?? 0) < 4.5) r.process(l, l, 128); return { time: r.playing![1], at: r.engine.pose().position, level: (r as unknown as { store: Store }).store.get(v(0, 'level')) }; };
  const a = from(0), b = from(4.2); assert.equal(b.level, 0.3); assert.equal(a.level, 0.3);
  assert.ok(Math.abs((a.at - b.at) - ((a.time - b.time) * (30 + 150 * 0.8)) / 15) < 1e-3, `${a.at} ${b.at}`);
});
test('every value of the instrument is in a take', () => { assert.deepEqual(Object.keys(small().values).sort(), [...params.keys()].sort()); });

test('a playlist keeps its place for a take that is gone, and goes through a file with its takes', async () => {
  const { d } = memory(), a = new Shelf(d), one = a.add('One', 1, small()), two = a.add('Two', 2, small()); await one.kept; await two.kept;
  const { list, kept } = a.addList({ name: 'Night', date: 3, hold: 12, items: [{ key: 'a', take: one.info.id, pass: 'morph', seconds: 20 }, { key: 'b', take: two.info.id, pass: 'wait', seconds: 5 }, { key: 'c', take: one.info.id, pass: 'stop', seconds: 4 }] });
  assert.equal(await kept, true); assert.equal(a.addList({ ...list }).list.name, 'Night 2'); assert.equal(a.using(one.info).length, 2);
  const gone = (await a.remove(one.info))!; assert.deepEqual(a.items(list).map((x) => x.item.key), ['b']); assert.deepEqual((await a.parts(list)).map((x) => x.key), ['b']);
  a.add('One', 1, gone, one.info.id); assert.deepEqual((await a.parts(list)).map((x) => x.key), ['a', 'b', 'c']);
  const b = new Shelf(d); await b.load(); assert.deepEqual(b.lists.find((x) => x.id === list.id), list); await b.removeList(b.lists.find((x) => x.id === list.id)!); await a.load(); assert.equal(a.lists.length, 1);
  const take = small(), set = { name: 'Night', hold: 12, items: [{ take: 0, pass: 'wait' as const, seconds: 5 }] }, entries = [{ name: 'One', date: 1, take }];
  assert.deepEqual(await read(await write(entries, [set])), { takes: entries, lists: [set] });
  for (const spoil of [(x: any) => { x.items[0].take = 1; }, (x: any) => { x.items[0].take = '__proto__'; }, (x: any) => { x.items[0].pass = 'x'; }, (x: any) => { x.items[0].seconds = 1e9; }, (x: any) => { x.hold = -1; }, (x: any) => { x.items = null; }]) { const x = structuredClone(set); spoil(x); await assert.rejects(read(await write(entries, [x])), /damaged/); }
});
test('a playlist becomes one sound file: crossings, waits and silences as long as they should be', () => {
  const take = session(4, () => {}, (s) => { beat(s); s.set(k(3, 'level'), 0); s.set(v(0, 'level'), 0.7); }), part = (key: string, pass: 'morph' | 'wait' | 'stop', seconds: number) => ({ key, take, pass, seconds });
  const parts = [part('a', 'morph', 2), part('b', 'wait', 1), part('c', 'stop', 1), part('d', 'stop', 1)], out: Uint8Array[] = []; let last = 0;
  render(parts, null, (pcm, done) => { out.push(pcm); assert.ok(done >= last); last = done; }, 1.5);
  const bytes = Buffer.concat(out), x = Float32Array.from({ length: bytes.length / 6 }, (_, i) => bytes.readIntLE(6 * i, 3) / 8388608), at = (t: number, long = 0.3) => peak(x.subarray(t * SR, (t + long) * SR));
  assert.equal(last, 1); assert.ok(Math.abs(x.length / SR - lasts(parts.map((p) => ({ ...p, length: 4 })), 1.5)) < 0.3, String(x.length / SR));
  assert.ok(at(3) > 0.02 && at(6.5) > 0.02 && at(9) > 0.02); assert.ok(at(12.8) < 1e-3, String(at(12.8))); assert.ok(at(15) > 0.02); assert.ok(at(x.length / SR - 0.1, 0.1) < 1e-3);
});
