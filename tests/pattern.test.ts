import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL, Drums, ROWS, valid } from '../src/app/drums.ts';
import { EDITION, Store, c } from '../src/app/params.ts';
import { FACTORY, Morph, Scenes, capture } from '../src/app/scenes.ts';
import { PATTERN, Surface } from '../src/app/surface.ts';
import { LANES, STARTER, type DrumLines } from '../src/engine/patterns.ts';
import { cents, peak, rig } from './helpers.ts';

const no = () => Array(4).fill('.'.repeat(16)) as string[], empty = (): DrumLines => ({ sub: no(), kick: no(), tom: no(), metal: no(), noise: no() });
test('a square can be written, in one bar or in all, then undone', () => {
  const d = new Drums(), KICK = 1, OPEN = 5; assert.equal(d.own, null);
  assert.deepEqual(d.at(KICK, ALL, 0), { force: 9, whole: true });
  d.toggle(KICK, 1, 2); assert.deepEqual(d.at(KICK, ALL, 2), { force: 9, whole: false }); assert.equal(d.at(KICK, 0, 2).force, 0);
  d.toggle(KICK, ALL, 2); assert.ok(d.at(KICK, ALL, 2).whole); d.toggle(KICK, ALL, 2); assert.equal(d.at(KICK, ALL, 2).force, 0);
  d.put(OPEN, 0, 3, 4); assert.equal(d.at(OPEN, 0, 3).force, 4); assert.equal(d.at(4, 0, 3).force, 0); assert.equal(d.lines.noise[0]![3], 'd');
  const mine = JSON.stringify(d.own); assert.equal(JSON.stringify(new Drums(JSON.parse(`{"lines":${mine}}`)).own), mine);
  d.clear(ALL); assert.ok(ROWS.every((_, r) => d.at(r, ALL, 0).force === 0)); d.undo(); assert.equal(JSON.stringify(d.own), mine);
  d.use(null); assert.equal(d.own, null); d.undo(); assert.equal(JSON.stringify(d.own), mine);
  for (const junk of [null, 3, { lines: 4 }, { lines: { kick: ['x'] } }, { Steppa: 4 }]) assert.equal(new Drums(junk, 0.4).own, null);
  assert.equal(STARTER.kick[0], '9...9...9...9...');
});
test('the pattern written for a style before there was only one is kept', () => {
  const old = { kick: no(), tom: Array(4).fill('....8.......g...'), metal: no(), noise: Array(4).fill('..6...f.........') };
  const d = new Drums({ Steppa: old }, 0.4); assert.equal(d.lines.tom[0], '....8.......7...'); assert.equal(d.lines.noise[0], '..6...f.........');
  assert.equal(new Drums({ Steppa: old }, 0).own, null);
});
test('the engine plays the grid, sub included', () => {
  for (const which of [0, 1]) {
    const { run } = rig((s) => { s.echo.level = s.space.level = 0; s.beats.tempo = 120; const x = which ? s.beats.hits[0]! : s.beats.sub; Object.assign(x, { level: 0.8, every: -1, tone: 0.7, decay: 0.1 }); s.beats.drums = { ...empty(), [which ? 'kick' : 'sub']: Array(4).fill('........9.......') }; });
    run(2); const { l } = run(2); assert.ok(peak(l.subarray(0, 47000)) < 0.02); assert.ok(peak(l.subarray(48000, 60000)) > 0.1);
  }
});
test('Tune moves the pitch of a drum', () => {
  const turns = (tune: number) => { const { run } = rig((s) => { s.echo.level = s.space.level = 0; s.beats.tempo = 120; Object.assign(s.beats.hits[0]!, { level: 0.8, every: 16, tone: 0.6, decay: 0.6, tune }); }); run(4); const { l } = run(0.5); let n = 0; for (let i = 3000; i < 12000; i++) if (l[i - 1]! < 0 && l[i]! >= 0) n++; return n; };
  assert.ok(turns(12) > 1.5 * turns(0));
});
test('the buttons of the console write the chosen row, and nothing is muted', () => {
  const store = new Store(), s = new Surface(store, () => {}, () => {}), pressed: number[] = []; let row = -1;
  s.grid = { lit: (i) => i === 9, press: (i) => pressed.push(i), choose: (r) => { row = r; } }; s.setPage(PATTERN);
  const tap = (n: number) => { s.message([0x90, n, 127]); s.message([0x80, n, 0]); };
  tap(1); tap(22); tap(3); tap(24); assert.deepEqual(pressed, [0, 7, 8, 15]); assert.ok(!store.on('b1.mute') && !store.on('b1.hit') && !store.on('space.bloom'));
  assert.equal(s.lamps().get(6), true); assert.equal(s.lamps().get(4), false);
  assert.equal(s.lamps().get(25), true); s.blink = false; assert.equal(s.lamps().get(25), false);
  s.message([0x90, 27, 127]); tap(10); tap(5); s.message([0x80, 27, 0]); assert.equal(row, 1); assert.equal(pressed.length, 4);
});
const LENGTH = { off: 0, two: 2 / 9, four: 4 / 9 };
const notes = (store: Store, lines: [number, number][]) => { store.set('prog', 1); for (let i = 0; i < 8; i++) { const [note, beats] = lines[i] ?? [0, LENGTH.off]; store.set(c(i, 'note'), note / 11); store.set(c(i, 'beats'), beats); } };
test('notes: semitones the short way round, lengths in beats, and only when switched on', () => {
  const store = new Store(); assert.equal(store.settings().notes.length, 0); store.set('prog', 1);
  assert.deepEqual(store.settings().notes, [{ slot: 0, shift: 0, length: 16 }, { slot: 1, shift: -4, length: 16 }, { slot: 2, shift: 3, length: 8 }, { slot: 3, shift: -2, length: 8 }]);
});
test('the drones move to each note in time', () => {
  const store = new Store(); notes(store, [[0, LENGTH.four], [5, LENGTH.two], [3, LENGTH.two]]);
  const { engine, run } = rig((s) => { s.notes = store.settings().notes; s.beats.tempo = 60; s.echo.level = s.space.level = 0; Object.assign(s.voices[1]!, { source: 1, level: 0.8, beat: 0, motion: 0, semis: 0 }); }), seen: number[] = [];
  for (const [wait, shift] of [[2.2, 0], [1.7, 5], [1, 3]] as const) {   // well inside each note
    run(wait); const { l } = run(1); seen.push(engine.meters().note);
    assert.ok(Math.abs(cents(l, 65.40639 * 2 ** (shift / 12))) <= 30, `${shift}`);
  }
  assert.deepEqual(seen, [0, 1, 2]);
});
test('a scene of the factory keeps the notes and switches them off; a scene of the player brings its own', () => {
  const store = new Store(), m = new Morph(store); notes(store, [[7, LENGTH.four]]); const mine = capture(store);
  m.start(FACTORY[1]!.values, 1, 0, true); m.tick(1); assert.ok(!store.on('prog')); assert.equal(store.get('c1.note'), 7 / 11);
  store.set('c1.note', 0); m.start(mine, 1, 2, true); m.tick(3); assert.ok(store.on('prog')); assert.equal(store.get('c1.note'), 7 / 11);
  for (const s of FACTORY) for (const [i, lane] of LANES.entries()) {   // what a scene plays is what its grid shows
    const struck = s.drums![lane].join('').replaceAll('.', '').length > 0, up = s.values[`b${i + 1}.level`]! > 0, held = i === 0 && s.values['b1.every'] === 0;
    assert.ok(valid(s.drums)); assert.equal(struck, up && !held, `${s.name} ${lane}`); if (!held) assert.equal(s.values[`b${i + 1}.every`], 1, `${s.name} ${lane}`);
  }
  assert.deepEqual(new Scenes({ edition: EDITION, slots: [{ name: 'Mine', values: mine, drums: { ...empty(), kick: STARTER.kick } }], current: 0 }).get(0).drums!.kick, STARTER.kick);
  assert.equal(new Scenes({ edition: EDITION, slots: [{ name: 'Mine', values: mine, drums: 7 }], current: 0 }).get(0).drums, undefined);
});
test('a lone gong of the grid rings as long as one struck at that pace', () => {
  const tail = (every: number) => { const { run } = rig((s) => { s.echo.level = s.space.level = 0; s.beats.tempo = 60; Object.assign(s.beats.hits[2]!, { level: 0.8, every, tone: 0.1, decay: 0.8 }); s.beats.drums = { ...empty(), metal: ['9...............', '.'.repeat(16), '9...............', '.'.repeat(16)] }; }); run(10); return peak(run(1).l); };
  assert.ok(Math.abs(20 * Math.log10(tail(-1) / tail(32))) < 1.5, `${tail(-1)} ${tail(32)}`);
});
