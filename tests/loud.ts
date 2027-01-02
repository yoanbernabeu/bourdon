import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SOURCES } from '../src/engine/settings.ts';
import { db, peak, rig, rms } from './helpers.ts';

/** One file per source, so that they run side by side. */
export function loud(source: number) {
  test(`${SOURCES[source]}: everything at full stays bounded`, () => {
    const { run } = rig((s) => {
      for (const v of s.voices) Object.assign(v, { source, level: 1, color: 1, body: 1, space: 1, echo: 1 });
      s.drive = 1; s.beats.sub.level = 1; s.beats.sub.tone = 1;
      for (const h of s.beats.hits) Object.assign(h, { level: 1, every: 1, decay: 1, tone: 1 });
      for (const k of s.skanks.stabs) Object.assign(k, { level: 1, tone: 1, echo: 1, rhythm: 10, mod: 1 + (source % 5), rate: 12, depth: 1 }); s.skanks.length = 3; Object.assign(s.skanks.echo, { level: 1, feedback: 1.05, tone: 9000 }); Object.assign(s.skanks.spring, { level: 1, decay: 8, drip: 1, tone: 9000, crash: true });
      s.master = 1; s.echo.level = 1; s.echo.feedback = 1.05; Object.assign(s.space, { level: 1, shimmer: 1, decay: 60, tone: 12000 });
    });
    const { l, r } = run(40);
    assert.ok(l.every(Number.isFinite) && Math.max(peak(l), peak(r)) <= 0.8911);
  });
  test(`${SOURCES[source]}: six voices hold their level`, (t) => {
    const { run } = rig((s) => { for (const v of s.voices) Object.assign(v, { source, level: 0.75 }); s.space.shimmer = 0.5; });
    run(8);
    const t0 = performance.now(), a = db(rms(run(8).l)), cpu = (performance.now() - t0) / 80;
    run(20);
    const last = run(8), b = db(rms(last.l));
    t.diagnostic(`${a.toFixed(1)} then ${b.toFixed(1)} dB, peak ${db(peak(last.l)).toFixed(1)}, about ${cpu.toFixed(1)} % CPU`);
    assert.ok(b > -28 && b < -10 && Math.abs(a - b) < 5);
  });
}
