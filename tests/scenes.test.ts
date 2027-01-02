import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FACTORY, atTempo, blank, Morph, Scenes, capture } from '../src/app/scenes.ts';
import { Store, params } from '../src/app/params.ts';
import { Surface } from '../src/app/surface.ts';
import { header, pack } from '../src/engine/wav.ts';

test('a crossing arrives exactly, and leaves to the player what they touch', () => {
  const store = new Store(), m = new Morph(store); store.set('master', 0.33); store.set('space.freeze', 1);
  m.start(FACTORY[2]!.values, 10, 0, false);
  m.tick(3); store.set('drive', 0.9); m.tick(6); m.tick(10);
  assert.ok(!m.running); assert.equal(store.get('drive'), 0.9); assert.equal(store.get('master'), 0.33); assert.ok(store.on('space.freeze'));
  store.set('drive', FACTORY[2]!.values.drive!); const now = capture(store); for (const [id, x] of Object.entries(FACTORY[2]!.values)) assert.equal(now[id], x, id);
});
test('a voice changes note and source only while its fader is down', () => {
  const store = new Store(), m = new Morph(store); m.start(FACTORY[0]!.values, 1, 0, true); m.tick(1);
  let changes = 0; store.subscribe((id) => { const k = /^(v\d)\.(source|interval|octave)$/.exec(id); if (k) { changes++; assert.equal(store.get(`${k[1]}.level`), 0, id); } });
  m.start(FACTORY[4]!.values, 20, 5, false); for (let t = 5; t <= 25.05; t += 0.05) m.tick(t);
  assert.ok(changes > 4 && !m.running);
});
test('factory positions are in range, damaged saves are ignored', () => {
  for (const s of FACTORY) for (const [id, x] of Object.entries(s.values)) { assert.ok(x >= 0 && x <= 1, `${s.name} ${id}`); assert.ok(Math.abs(params.get(id)!.position(params.get(id)!.plain(x)) - x) < 0.51, id); }
  for (const junk of [null, 3, {}, { slots: 'x', current: 99 }, { slots: [{ name: 4 }, 7] }]) assert.equal(new Scenes(junk).get(1).name, 'Tanpura');
  assert.equal(new Scenes({ slots: [{ name: 'Mine', values: { drive: 1 } }], current: 0 }).get(0).name, 'Mine');
});
test('SOLO held + REC ARM launches a scene; its faders wait on the console', () => {
  const store = new Store(), launched: number[] = [], m = new Morph(store);
  const s = new Surface(store, () => {}, () => {}, (i) => { launched.push(i); s.scene = i; m.start(FACTORY[i]!.values, 1, 0, true); m.tick(1); });
  s.message([0x90, 27, 127]); s.message([0x90, 9, 127]); assert.deepEqual(launched, [2]); assert.equal(s.lamps().get(9), true); assert.ok(!store.on('v3.swell'));
  s.message([0x80, 9, 0]); s.message([0x80, 27, 0]); assert.equal(s.lamps().get(9), false);
  const level = store.get('v1.level'); s.message([0xb0, 19, 2]); assert.equal(store.get('v1.level'), level);
  s.message([0xb0, 19, 127]); assert.equal(store.get('v1.level'), 1);
});
test('24-bit WAV', () => {
  const out = new Uint8Array(12); pack(new Float32Array([1, -1]), new Float32Array([0, 0.5]), 2, out, 0);
  assert.deepEqual([...out], [255, 255, 127, 0, 0, 0, 1, 0, 128, 0, 0, 64]);
  const h = new DataView(header(48000, 600).buffer); assert.equal(h.getUint32(40, true), 600); assert.equal(h.getUint32(28, true), 288000);
});
test('a scene follows the tempo of whoever is playing', () => {
  const store = new Store();
  assert.ok(!store.inTime()); store.set('b2.level', 0.7); assert.ok(store.inTime()); store.set('b2.mute', 1); assert.ok(!store.inTime());
  for (const s of FACTORY) { const x = atTempo(s.values, 174, true); assert.equal(params.get('tempo')!.plain(x.tempo!).toFixed(0), '174'); assert.ok(x['echo.time']! >= 0 && x['echo.time']! <= 1); }
});

test('reset puts every level at zero and the rest as it came, and can be undone', () => {
  const store = new Store(), morph = new Morph(store), came = capture(new Store());
  morph.start(FACTORY[2]!.values, 3, 0, true); morph.tick(3);
  store.set('master', 0.3);
  const before = capture(store);
  morph.start(blank(), 1.5, 10, false); morph.tick(11.5);
  for (const [id, x] of Object.entries(capture(store))) assert.equal(x, id.endsWith('.level') ? 0 : came[id], id);
  assert.equal(store.get('master'), 0.3);
  morph.start(before, 1.5, 20, false); morph.tick(21.5);
  assert.deepEqual(capture(store), before);
});
