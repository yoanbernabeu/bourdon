import assert from 'node:assert/strict';
import { test } from 'node:test';
import { db, peak, rig, rms, solo } from './helpers.ts';

test('freeze keeps the reverb for ever, and lets it go', (t) => {
  const { run } = rig((s) => { solo(s, 1); s.space.level = 1; s.voices[1]!.space = 1; s.space.decay = 4; s.fade = 0.1; });
  run(6);
  run(2, (s) => { s.space.freeze = true; s.voices[1]!.open = false; });
  const a = db(rms(run(2).l)); run(30); const b = db(rms(run(2).l));
  t.diagnostic(`${a.toFixed(2)} then ${b.toFixed(2)} dB`);
  assert.ok(a > -40 && Math.abs(a - b) < 1);
  run(8, (s) => { s.space.freeze = false; }); assert.ok(db(rms(run(1).l)) < b - 35);
});
test('hold keeps the echo going round', (t) => {
  const { run } = rig((s) => { solo(s, 1); s.echo.level = 1; s.voices[1]!.echo = 1; s.fade = 0.1; });
  run(6);
  run(3, (s) => { s.echo.hold = true; s.voices[1]!.open = false; });
  const a = db(rms(run(2.7).l)); run(30); const b = db(rms(run(2.7).l));
  t.diagnostic(`${a.toFixed(2)} then ${b.toFixed(2)} dB`);
  assert.ok(a > -40 && Math.abs(a - b) < 0.5);
});
test('panic empties everything', () => {
  const { engine, run } = rig((s) => { solo(s, 0); s.space.level = 1; s.space.freeze = true; s.echo.level = 1; s.echo.hold = true; });
  run(4, (s) => { s.space.freeze = false; s.echo.hold = false; });
  engine.panic();
  run(0.3, (s) => { s.voices[1]!.open = false; });
  assert.equal(peak(run(3).l), 0);
});
