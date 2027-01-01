import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Autopilot, THEIRS } from '../src/app/autopilot.ts';
import { INTERVALS, Store, b, params, v } from '../src/app/params.ts';
import { FACTORY, Morph, capture } from '../src/app/scenes.ts';
import { VOICES } from '../src/engine/settings.ts';
import { Engine } from '../src/engine/engine.ts';
import { SR, db, peak, rms } from './helpers.ts';

const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function flight(scene: number, seed: number) {
  const store = new Store(), morph = new Morph(store), pilot = new Autopilot(store, () => FACTORY, dice(seed)); let now = 0;
  store.drums.use(FACTORY[scene]!.drums ?? null); morph.start(FACTORY[scene]!.values, 1, 0, true); morph.tick(1);
  pilot.start(now, scene);
  return { store, pilot, morph, go: (seconds: number, step = 0.5, each?: () => void) => { for (const end = now + seconds; now < end;) { now += step; pilot.tick(now); each?.(); } } };
}
const up = (s: Store) => Array.from({ length: VOICES }, (_, i) => i).filter((i) => s.heard(i) && s.get(v(i, 'level')) > 0.08);
const beats = (s: Store) => [0, 1, 2, 3, 4, 5].reduce((m, i) => Math.max(m, s.get(b(i, 'level'))), 0);

test('twelve hours: always moving, never empty, never sour, the tempo and the hands left alone', (t) => {
  for (const [scene, seed] of [[0, 1], [4, 2], [7, 3]] as const) {
    const { store, pilot, go } = flight(scene, seed), said = new Set<string>(), seen = new Set<string>(), roots = new Set<number>(), kept = ['master', 'tempo', 'morph', 'echo.hold', 'space.freeze', 'glide', 'equal', 'sync', 'prog'], before = kept.map((id) => store.get(id)), changes: string[] = [];
    let least = VOICES, most = 0, sum = 0, n = 0, drums = 0, rest = 0, still = 0, was = '';
    go(12 * 3600, 1, () => {
      const on = up(store); least = Math.min(least, on.length); most = Math.max(most, on.length); sum += on.length; n++; drums += Number(beats(store) > 0.05); said.add(pilot.says); roots.add(store.plain('root'));
      const names = on.map((i) => INTERVALS[store.plain(v(i, 'interval'))]!.name);
      if (names.includes('Minor 3rd') && names.includes('Major 3rd')) changes.push(names.join());
      if (n % 600 === 0) seen.add(JSON.stringify(capture(store)));
      if (n % 10 === 0) { const now = JSON.stringify(capture(store)); rest = now === was ? rest + 10 : 0; still = Math.max(still, rest); was = now; }
    });
    t.diagnostic(`${FACTORY[scene]!.name}: ${least} to ${most} voices, ${(sum / n).toFixed(1)} on average; drums ${Math.round((100 * drums) / n)} %; ${roots.size} roots; ${said.size} sayings; still for ${still} s at most`);
    assert.ok(least >= 2 && most === VOICES); assert.deepEqual(changes, []); assert.equal(seen.size, 72); assert.ok(roots.size > 5); assert.ok(still < 120);
    assert.deepEqual(kept.map((id) => store.get(id)), before);
    if (scene === 0) assert.equal(drums, 0, 'no drums if there were none'); else assert.ok(drums > 0.2 * n && drums < n);
  }
});
test('what the player touches stays theirs for a while', () => {
  const { store, go, pilot } = flight(1, 5); go(300);
  store.set('v3.level', 0.5); store.set('v2.color', 0.123); store.set('root', 0, {});   // the last one by the MIDImix
  const source = store.get('v3.source');
  go(THEIRS - 5, 0.5, () => { assert.equal(store.get('v3.level'), 0.5); assert.equal(store.get('v3.source'), source); assert.equal(store.get('v2.color'), 0.123); assert.equal(store.get('root'), 0); });
  let moved = false; go(3600, 1, () => { moved ||= store.get('v3.level') !== 0.5; }); assert.ok(moved, 'then it takes them back');
  store.set('v1.mute', 1); go(3600, 1, () => assert.ok(store.on('v1.mute')));
  pilot.stop(); go(400); assert.ok(!pilot.busy); const end = JSON.stringify(capture(store)); go(600); assert.equal(JSON.stringify(capture(store)), end, 'off: it ends its gesture and rests');
});
test('it shows its hand: most of the time several controls are turning, and only those', () => {
  const { store, pilot, go } = flight(1, 21), ids = Object.keys(capture(store)); let n = 0, sum = 0, idle = 0, before = new Map(ids.map((id) => [id, store.get(id)]));
  go(3600, 0.5, () => { const on = ids.filter((id) => pilot.moves(id)).length; n++; sum += on; idle += Number(on === 0); for (const id of ids) { if (store.get(id) !== before.get(id)) assert.ok(pilot.moves(id) || store.get(id) === before.get(id) || Math.abs(store.get(id) - before.get(id)!) < 0.05, id); } before = new Map(ids.map((id) => [id, store.get(id)])); });
  assert.ok(sum / n > 4, `${(sum / n).toFixed(1)} at a time`); assert.ok(idle < 0.05 * n, `${idle} of ${n} idle`);
  pilot.drop(); assert.ok(!ids.some((id) => pilot.moves(id)));
});
test('Morph sets the pace', () => {
  const count = (seconds: number) => { const { store, pilot, go } = flight(0, 9); store.set('morph', params.get('morph')!.position(seconds)); let n = 0, was = ''; go(7200, 1, () => { if (pilot.says !== was) { n++; was = pilot.says; } }); return n; };
  const quick = count(5), slow = count(180); assert.ok(quick > 600 && slow < 130 && slow > 30, `${quick} ${slow}`);
});
for (const [scene, seed] of [[2, 11], [5, 12]] as const) test(`it keeps its level through the night, from ${FACTORY[scene]!.name}`, (t) => {
  const { store, go } = flight(scene, seed), engine = new Engine(SR), heard: number[] = []; let top = 0;
  engine.set(store.settings()); engine.play(true);
  const run = (seconds: number, live = false) => { const size = Math.round(seconds * SR), l = new Float32Array(size), r = new Float32Array(size); for (let i = 0; i < size; i += 128) { if (live && i % 6144 === 0) { go(0.128, 0.128); engine.set(store.settings()); } const m = Math.min(128, size - i); engine.process(l.subarray(i, i + m), r.subarray(i, i + m), m); } return l; };
  run(8);
  for (let k = 0; k < 14; k++) { go(1500, 1); engine.set(store.settings()); run(6); const x = run(3, true); heard.push(db(rms(x))); top = Math.max(top, peak(x)); }
  t.diagnostic(`${heard.map((x) => x.toFixed(0)).join(' ')} dB, peak ${db(top).toFixed(1)}`);
  assert.ok(Math.min(...heard) > -30 && Math.max(...heard) < -10 && top <= 0.8911);
});
