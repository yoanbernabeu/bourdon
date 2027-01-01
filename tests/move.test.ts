import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Centre } from '../src/engine/effects.ts';
import { Store } from '../src/app/params.ts';
import { MOVES, SOURCES, type EngineSettings } from '../src/engine/settings.ts';
import { SR, cents, db, peak, rig, rms, solo } from './helpers.ts';

const moving = (what: (typeof MOVES)[number], rate: number, depth: number, source = 0) => rig((s: EngineSettings) => { solo(s, source); Object.assign(s.voices[1]!, { moves: MOVES.indexOf(what), rate, depth, color: 0.6 }); });
const levels = (x: Float32Array, seconds: number) => Array.from({ length: Math.floor(x.length / (seconds * SR)) }, (_, i) => db(rms(x.subarray(i * seconds * SR, (i + 1) * seconds * SR))));
const bright = (x: Float32Array) => db(rms(x.map((y, i) => (i ? y - x[i - 1]! : 0)))) - db(rms(x));
const range = (x: number[]) => Math.max(...x) - Math.min(...x);

test('Level breathes, Pan crosses the room, Color opens and closes, Pitch bends', () => {
  const still = range(levels(moving('Level', 1, 0).run(4).l.subarray(2 * SR), 0.1));
  { const { run } = moving('Level', 1, 1); run(3); assert.ok(range(levels(run(2).l, 0.1)) > still + 12); }
  { const { run } = moving('Pan', 0.5, 1); run(3, (s) => { s.voices[1]!.semis = 24; });   // the lows stay in the middle
     const { l, r } = run(2), a = levels(l, 0.2), b = levels(r, 0.2), side = a.map((x, i) => x - b[i]!); assert.ok(Math.max(...side) > 6 && Math.min(...side) < -6, String(side)); }
  { const { run } = moving('Color', 0.5, 1); run(3); const { l } = run(2), b = Array.from({ length: 10 }, (_, i) => bright(l.subarray(i * SR * 0.2, (i + 1) * SR * 0.2))); assert.ok(range(b) > 8); }
  { const { run } = moving('Pitch', 0.01, 0.5, 1); run(3); const c = Math.abs(cents(run(2).l, 65.406)); assert.ok(c > 30 && c < 120, String(c)); }
});
test('Fold and Vowel change the timbre of every source and keep its level', (t) => {
  for (const [source, name] of SOURCES.entries()) for (const what of ['Fold', 'Vowel'] as const) {
    const go = (depth: number) => { const { run } = moving(what, 1, depth, source); run(3); return run(3).l; }, a = go(0), b = go(1);
    t.diagnostic(`${name} ${what}: ${(db(rms(b)) - db(rms(a))).toFixed(1)} dB, brighter by ${(bright(b) - bright(a)).toFixed(1)} dB`);
    assert.ok(Math.abs(db(rms(b)) - db(rms(a))) < 5 && Math.abs(bright(b) - bright(a)) > 0.7, `${name} ${what}`);
  }
});
test('changing what moves does not click', () => {
  const { run } = moving('Fold', 0.5, 0.8), step = (x: Float32Array) => x.reduce((m, y, i) => (i ? Math.max(m, Math.abs(y - x[i - 1]!)) : 0), 0);
  run(3); let before = step(run(2).l);   // a whole turn on each side of the change
  for (let k = 0; k < 7; k++) { const x = step(run(0.4, (s) => { s.voices[1]!.moves = k; }).l), after = step(run(2).l); assert.ok(x < 1.3 * Math.max(before, after), `${MOVES[k]} ${before} ${x} ${after}`); before = after; }
});
test('Sync ties the movements to the tempo', () => {
  const store = new Store(); store.set('tempo', (120 - 30) / 150); assert.match(store.text('v1.rate'), / s$/); assert.equal(store.settings().voices[0]!.cycle, 0);
  store.set('sync', 1); assert.equal(store.text('v1.rate'), '32 beats'); assert.equal(store.settings().voices[0]!.cycle, 128);
  store.set('v1.rate', 1); assert.equal(store.text('v1.rate'), '1/4 beat');
  const { run } = rig((s) => { solo(s, 1); s.beats.tempo = 120; Object.assign(s.voices[1]!, { moves: 1, cycle: 4, depth: 1 }); });   // once a beat, a quarter turn ahead: loudest on the beat
  run(4); const x = levels(run(4).l, 0.125); for (let i = 0; i < 8; i++) assert.ok(x[4 * i]! > x[4 * i + 2]! - 0.5 && Math.max(x[4 * i]!, x[4 * i + 3]!) > Math.min(x[4 * i + 1]!, x[4 * i + 2]!) + 8, String(x));
});
test('no voice leans to one side, and the lows are the same left and right', () => {
  for (let source = 0; source < SOURCES.length; source++) {
    const { run } = rig((s) => { for (const v of s.voices) Object.assign(v, { source, level: 0.7 }); }); run(5); const { l, r } = run(6);
    assert.ok(Math.abs(l.reduce((a, b) => a + b, 0) / l.length) < 0.004, SOURCES[source]);
    let a = 0, b = 0, a2 = 0, b2 = 0, m = 0, d = 0; const k = 1 - Math.exp((-2 * Math.PI * 50) / SR);
    for (let i = 0; i < l.length; i++) { a += k * (l[i]! - a); b += k * (r[i]! - b); a2 += k * (a - a2); b2 += k * (b - b2); m += (a2 + b2) ** 2; d += (a2 - b2) ** 2; }
    assert.ok(d < 0.2 * m, `${SOURCES[source]} ${d / m}`); assert.ok(peak(l) < 0.9);
  }
});
test('bringing the lows to the centre keeps their sign and the level of everything', () => {
  for (const hz of [35, 120, 1000]) {
    const l = new Float32Array(SR).map((_, i) => Math.sin((2 * Math.PI * hz * i) / SR)), r = l.slice(), x = l.slice(); new Centre().process(l, r, 0, SR, SR);
    assert.ok(Math.abs(db(rms(l)) - db(rms(x))) < 0.3); assert.ok(l.every((y, i) => y === r[i]));
    if (hz === 35) assert.ok(l.reduce((a, y, i) => a + y * x[i]!, 0) / x.reduce((a, y) => a + y * y, 0) > 0.7);
  }
});
