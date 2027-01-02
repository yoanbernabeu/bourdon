import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EDITION, EVERY, Store, params, upgrade } from '../src/app/params.ts';
import { Needle, deflect } from '../src/app/ladder.ts';
import { DUB, KIT, PAGES, SKANK, Surface } from '../src/app/surface.ts';

const setup = () => {
  const store = new Store(); let panics = 0;
  const s = new Surface(store, () => panics++, () => {});
  return { store, s, cc: (n: number, x: number) => s.message([0xb0, n, x]), down: (n: number) => s.message([0x90, n, 127]), up: (n: number) => s.message([0x80, n, 0]), panics: () => panics };
};

test('defaults are in range and survive a save', () => {
  for (const p of params.values()) assert.ok(p.def >= 0 && p.def <= 1, p.id);
  const a = new Store(); a.set('v1.level', 0.4); a.set('v2.swell', 1);
  const b = new Store(JSON.parse(JSON.stringify(a.saved())));
  assert.equal(b.get('v1.level'), 0.4); assert.equal(b.on('v2.swell'), false);
  assert.equal(new Store({ 'v1.level': 'x', 'v1.color': 7, junk: 1 }).get('v1.color'), a.get('v1.color'));
});
test('faders follow from the first touch, knobs catch up first', () => {
  const { store, s, cc } = setup();
  cc(23, 127); assert.equal(store.get('v2.level'), 1);
  const color = store.get('v1.color');
  cc(16, 127); assert.equal(store.get('v1.color'), color); assert.equal(s.waiting(0, 0), 1);
  cc(16, 10); assert.equal(store.get('v1.color'), 10 / 127); assert.equal(s.waiting(0, 0), null);
});
test('a value changed on the screen releases its knob', () => {
  const { store, cc } = setup();
  cc(19, 100); store.set('v1.level', 0.1); cc(19, 101);
  assert.equal(store.get('v1.level'), 0.1);
});
test('bank buttons change page without moving values, both together panic', () => {
  const { store, s, cc, down, up, panics } = setup();
  cc(16, 0); cc(16, 127);
  down(26); up(26); assert.equal(s.page, 1);
  const before = store.get('v1.interval'); cc(16, 126); assert.equal(store.get('v1.interval'), before);
  for (let i = 0; i < PAGES.length - 1; i++) { down(26); up(26); } assert.equal(s.page, 0);
  down(25); down(26); assert.equal(panics(), 1); assert.equal(s.page, 0);
});
test('mute, solo, swell and the effect gestures', () => {
  const { store, s, down, up } = setup();
  down(1); up(1); assert.ok(store.on('v1.mute')); assert.equal(s.lamps().get(1), true);
  down(27); down(4); up(4); up(27); assert.ok(store.on('v2.solo')); assert.ok(!store.on('v2.mute'));
  assert.ok(store.heard(1)); assert.ok(!store.heard(2));
  down(5); up(5); assert.ok(!store.on('v2.solo'));      // the other way the console may send it
  down(9); assert.ok(store.on('v3.swell')); up(9); assert.ok(!store.on('v3.swell'));
  down(19); up(19); assert.ok(store.on('echo.hold')); down(24); assert.ok(store.on('space.bloom'));
  s.forget(); assert.ok(!store.on('space.bloom'));
});
test('pitches: just and equal', () => {
  const store = new Store(); store.set('root', 9 / 11);
  assert.equal(store.note(0), 'A1'); assert.equal(store.note(2), 'E3');
  assert.ok(Math.abs(store.semis(2) - 16.01955) < 1e-4);
  store.set('equal', 1); assert.equal(store.semis(2), 16);
});
test('the Kit page has its own faders and buttons, and hands the voices back untouched', () => {
  const { store, s, cc, down, up } = setup();
  cc(19, 100); s.setPage(KIT);
  cc(19, 101); assert.equal(store.get('v1.level'), 100 / 127); assert.equal(store.get('b1.level'), 0);   // waits: the sub is at 0
  cc(19, 0); cc(19, 60); assert.equal(store.get('b1.level'), 60 / 127); assert.equal(store.get('v1.level'), 100 / 127);
  down(4); up(4); assert.ok(store.on('b2.mute') && !store.on('v2.mute')); assert.equal(s.lamps().get(4), true);
  down(27); down(7); up(7); down(16); up(16); up(27); assert.ok(store.on('b3.solo') && !store.beatHeard(3) && store.beatHeard(5) && !store.on('b6.mute'));
  down(6); assert.ok(store.on('b2.hit')); s.setPage(0); up(6); assert.ok(!store.on('b2.hit'));
  assert.equal(s.waiting(0, 3), 60 / 127); cc(19, 101); assert.equal(store.get('v1.level'), 101 / 127);
});
test('the Skank page has its own strips, and leaves the voices and the drums alone', () => {
  const { store, s, cc, down, up } = setup(); s.setPage(SKANK);
  cc(19, 0); cc(19, 90); assert.equal(store.get('k1.level'), 90 / 127); assert.equal(store.get('v1.level'), 0); assert.equal(store.get('b1.level'), 0);
  down(1); up(1); assert.ok(store.on('k1.mute') && !store.on('v1.mute') && !store.skankHeard(0)); assert.equal(s.lamps().get(1), true);
  down(27); down(16); up(16); up(27); assert.ok(store.on('k6.solo') && store.skankHeard(5) && !store.skankHeard(1));
  down(6); assert.ok(store.on('k2.hit')); s.setPage(0); up(6); assert.ok(!store.on('k2.hit'));
  s.setPage(DUB); assert.equal(s.lamps().get(25), false); assert.equal(s.lamps().get(26), true); down(1); up(1); assert.ok(!store.on('k1.mute'));
  const space = store.get('space.level'); cc(61, 0); cc(61, 127); cc(61, 20); assert.equal(store.get('spring.level'), 20 / 127); assert.equal(store.get('space.level'), space);
  down(24); assert.ok(store.on('spring.crash')); s.setPage(0); up(24); assert.ok(!store.on('spring.crash') && !store.on('space.bloom')); down(19); up(19); assert.ok(store.on('echo.hold') && !store.on('dub.hold'));
  s.setPage(SKANK); assert.equal(s.lamps().get(25), true); assert.equal(s.lamps().get(26), false); s.blink = false; assert.equal(s.lamps().get(25), false);
});
test('older saves keep their pace', () => {
  const now = EVERY.map((e) => e[1]), second = now.slice(0, -1), first = second.filter((n) => n !== 'Backbeat' && n !== 'Offbeat');
  for (const [edition, names] of [[undefined, first], [2, second], [3, now], [4, now]] as const) names.forEach((name, i) => {
    const n = names.length, s = new Store(upgrade({ 'b2.every': i / (n - 1), 'b1.every': (i + 1) / n }, edition));
    assert.equal(s.text('b2.every'), name, String(edition)); assert.equal(s.text('b1.every'), name);
    if (edition !== 3 && edition !== 4) assert.equal(new Store(upgrade({ 'b6.every': i / (n - 1) }, edition)).text('b6.every'), name);
  });
  for (const edition of [undefined, 2, 3, 4]) ['Saw', 'Organ', 'String', 'Air'].forEach((name, i) => assert.equal(new Store(upgrade({ 'v1.source': i / 3 }, edition)).text('v1.source'), name));
  assert.equal(new Store(upgrade({ 'v1.source': 1 }, EDITION)).text('v1.source'), 'Hum');
  assert.equal(new Store(upgrade({ 'b1.every': 0 }, undefined)).text('b1.every'), 'Held');
});

test('the needle: 0 VU at -6 dB, a small overshoot, then rest', () => {
  assert.equal(deflect(0), -46); assert.ok(Math.abs(deflect(0.5) - 19.5) < 1); assert.equal(deflect(3), 45); assert.ok(deflect(0.05) < deflect(0.1));
  const needle = new Needle(); let top = -46; for (let i = 0; i < 180; i++) top = Math.max(top, needle.to(20, 1 / 60));
  assert.ok(top > 20.2 && top < 27, String(top)); assert.ok(Math.abs(needle.at - 20) < 0.2);
  for (let i = 0; i < 180; i++) assert.ok(needle.to(-46, 1 / 60) >= -46); assert.ok(needle.at < -45.8);
});
