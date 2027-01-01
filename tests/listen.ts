import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FACTORY, Morph } from '../src/app/scenes.ts';
import { Store } from '../src/app/params.ts';
import { Engine } from '../src/engine/engine.ts';
import { SR, db, peak, rms } from './helpers.ts';

/** The app without its screen: scenes are launched, time passes, the sound comes out. */
function app() {
  const store = new Store(), engine = new Engine(SR), morph = new Morph(store); let now = 0;
  engine.set(store.settings()); engine.play(true);
  const run = (seconds: number) => {
    const n = Math.round(seconds * SR), l = new Float32Array(n), r = new Float32Array(n);
    for (let i = 0; i < n; i += 128) {
      if (morph.running && Math.floor((now * 20)) !== Math.floor((now + 128 / SR) * 20)) { morph.tick(now); engine.set(store.settings()); }
      const m = Math.min(128, n - i); engine.process(l.subarray(i, i + m), r.subarray(i, i + m), m); now += m / SR;
    }
    return l;
  };
  return { store, run, launch: (i: number, seconds: number, silent = false) => { morph.start(FACTORY[i]!.values, seconds, now, silent); engine.set(store.settings()); } };
}
/** Half of the scenes per file, so that they run side by side. */
export function listen(half: number) {
  for (let i = half * 4; i < half * 4 + 4; i++) test(`scene ${FACTORY[i]!.name}`, (t) => {
    const { run, launch } = app();
    launch(i, 3, true); run(10);
    const x = run(14), level = db(rms(x)), top = db(peak(x));
    t.diagnostic(`${level.toFixed(1)} dB, peak ${top.toFixed(1)}`);
    assert.ok(level > -23 && level < -12);
    // crossing to the next one: never empty, never a jump
    const next = (i + 1) % FACTORY.length;
    launch(next, 12);
    const y = run(12), levels = Array.from({ length: 24 }, (_, k) => db(rms(y.subarray(k * SR / 2, (k + 1) * SR / 2))));
    t.diagnostic(`to ${FACTORY[next]!.name}: between ${Math.min(...levels).toFixed(1)} and ${Math.max(...levels).toFixed(1)} dB`);
    assert.ok(Math.min(...levels) > -36 && Math.max(...levels) < -8);
  });
}
