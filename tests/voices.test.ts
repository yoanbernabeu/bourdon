import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SOURCES } from '../src/engine/settings.ts';
import { cents, db, peak, rig, rms, SR, solo } from './helpers.ts';

test('all faders down: silence', () => { const { l, r } = rig().run(1); assert.equal(Math.max(peak(l), peak(r)), 0); });
for (const [i, name] of SOURCES.entries()) test(`${name}: in tune, at a usable level`, (t) => {
  const { run } = rig((s) => solo(s, i));
  run(3);
  const { l } = run(5), c = cents(l, 65.40639), level = db(rms(l));
  t.diagnostic(`${c} cents, ${level.toFixed(1)} dB`);
  assert.ok(Math.abs(c) <= (name === 'Air' ? 30 : 10));   // Air is a band of noise about 35 cents wide
  assert.ok(level > -32 && level < -12);
});
test('mute fades out, then silence', () => {
  const { run } = rig((s) => { solo(s, 1); s.fade = 1; });
  run(3);
  const before = rms(run(0.2).l), mid = rms(run(0.6, (s) => { s.voices[1]!.open = false; }).l.subarray(-SR / 10));
  assert.ok(mid < before * 0.6 && mid > before * 0.02);
  run(1); assert.equal(peak(run(0.2).l), 0);
});
test('changing the source does not click', () => {
  const { run } = rig((s) => solo(s, 0));
  run(3);
  const step = (x: Float32Array) => x.reduce((m, y, i) => (i ? Math.max(m, Math.abs(y - x[i - 1]!)) : 0), 0);
  let steady = step(run(1).l), change = 0;
  for (const next of [1, 2, 3, 4, 5, 6, 7, 0]) { change = Math.max(change, step(run(0.3, (s) => { s.voices[1]!.source = next; }).l)); steady = Math.max(steady, step(run(1).l)); }
  assert.ok(change <= 1.3 * steady, `${change} against ${steady}`);
});
test('swell opens a closed fader and lets go', () => {
  const { run } = rig((s) => { solo(s, 1); s.voices[1]!.level = 0; s.fade = 1; });
  assert.equal(peak(run(1).l), 0);
  run(1.5, (s) => { s.voices[1]!.swell = true; });
  assert.ok(db(rms(run(0.3).l)) > -30);
  run(1.5, (s) => { s.voices[1]!.swell = false; }); assert.equal(peak(run(0.2).l), 0);
});
test('every source keeps its level over five octaves and the whole of Body', () => {
  for (let source = 0; source < SOURCES.length; source++) {
    const levels = [-24, 0, 36].flatMap((semis) => [0, 1].map((body) => { const { run } = rig((s) => { solo(s, source); Object.assign(s.voices[1]!, { semis, body }); }); run(1.5); return db(rms(run(2.5).l)); }));
    assert.ok(Math.min(...levels) > -36 && Math.max(...levels) < -16, `${SOURCES[source]} ${levels.map((x) => x.toFixed(1))}`);
  }
});
