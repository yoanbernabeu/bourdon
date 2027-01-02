import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fall, height, heights } from '../src/app/ladder.ts';
import { KIT, SKANK } from '../src/app/surface.ts';
import type { EngineSettings } from '../src/engine/settings.ts';
import { SR, cents, db, peak, rig, rms, solo } from './helpers.ts';

const dry = (s: EngineSettings) => { s.echo.level = 0; s.space.level = 0; s.glide = 0; s.beats.chance = 0; s.beats.tempo = 120; };
/** Times, in seconds, at which the sound jumps up (measured in blocks of 10 ms). */
function onsets(x: Float32Array, gap = 0.1) {
  const w = SR / 100, times: number[] = [], tops = Array.from({ length: Math.floor(x.length / w) }, (_, i) => peak(x.subarray(i * w, (i + 1) * w)));
  tops.forEach((top, i) => {
    if (i && top > 0.02 && top > 2.5 * Math.max(...tops.slice(Math.max(0, i - 3), i)) && (!times.length || i / 100 - times.at(-1)! > gap)) times.push(i / 100);
  });
  return times;
}

test('each sound keeps its own time', (t) => {
  for (const [which, every] of [[0, 4], [1, 3], [3, 5]] as const) {
    const { run } = rig((s) => { dry(s); Object.assign(s.beats.hits[which]!, { level: 1, every, decay: 0, tone: 0.8 }); });
    const step = (every * 15) / 120, found = onsets(run(8.05).l).filter((x) => x > 0.97), first = Math.ceil(1 / step);
    t.diagnostic(`${which}: ${found.length} strikes, first at ${found[0]}`);
    assert.equal(found.length, Math.floor(8.05 / step) - first + 1);
    found.forEach((x, i) => assert.ok(Math.abs(x - (first + i) * step) < 0.021, `${x}`));
  }
});
test('the kick is a heart at low punch, a single blow at high punch', () => {
  const count = (tone: number) => { const { run } = rig((s) => { dry(s); Object.assign(s.beats.hits[0]!, { level: 1, every: 16, decay: 0.05, tone }); }); run(1); return onsets(run(2).l, 0.2).length; };
  assert.equal(count(0), 2); assert.equal(count(0.8), 1);
});
test('levels of the rhythm, alone, faders at 75', (t) => {
  for (let i = 0; i < 5; i++) {
    const { run } = rig((s) => { dry(s); s.beats.sub.open = i === 0; (i ? s.beats.hits[i - 1]! : s.beats.sub).level = 0.75; if (i) s.beats.hits[i - 1]!.every = 4; });
    run(3); const p = db(peak(run(5).l));
    t.diagnostic(`${['sub', 'kick', 'tom', 'metal', 'noise'][i]} peak ${p.toFixed(1)} dB`);
    assert.ok(p > -26 && p < -5);
  }
});
test('the sub divides the root', () => {
  for (const [divide, hz] of [[2, 65.406], [3, 43.604], [4, 32.703]] as const) {
    const { run } = rig((s) => { dry(s); Object.assign(s.beats.sub, { level: 0.8, divide }); s.fade = 0.1; });
    run(3); assert.ok(Math.abs(cents(run(4).l, hz)) <= 10);
  }
});
test('muted means no strike, a hit by hand still sounds', () => {
  const { run } = rig((s) => { dry(s); Object.assign(s.beats.hits[1]!, { level: 0.8, open: false }); });
  assert.equal(peak(run(4).l), 0);
  const { engine, run: go } = rig((s) => { dry(s); Object.assign(s.beats.hits[1]!, { level: 0.8, open: false }); });
  go(3);
  // pressed and released between two audio blocks
  go(0.1, (s) => { const pressed = structuredClone(s); pressed.beats.hits[1]!.hit = true; engine.set(pressed); });
  assert.ok(peak(go(0.5).l) > 0.05);
});
test('the pulse and the kick carve the drones', (t) => {
  const range = (edit: (s: EngineSettings) => void) => {
    const { run } = rig((s) => { dry(s); solo(s, 1); edit(s); }); run(4);
    const x = run(4).l, w = SR / 20, levels = Array.from({ length: 80 }, (_, i) => rms(x.subarray(i * w, (i + 1) * w)));
    return db(Math.max(...levels)) - db(Math.min(...levels));
  };
  const still = range(() => {}), pulse = range((s) => { s.beats.pulse.depth = 1; });
  t.diagnostic(`${still.toFixed(1)} dB still, ${pulse.toFixed(1)} dB with the pulse`);
  assert.ok(still < 5 && pulse > 15);
  const { run } = rig((s) => { dry(s); s.beats.pulse.duck = 1; solo(s, 1); s.beats.hits[0]!.level = 0.8; s.beats.hits[0]!.every = 8; }); run(4);
  assert.ok(run(2).l.every(Number.isFinite));
});
test('drive thickens without jumping in level, and is transparent at zero', (t) => {
  const level = (drive: number) => { const { run } = rig((s) => { for (const v of s.voices) v.level = 0.75; s.drive = drive; }); run(5); return db(rms(run(4).l)); };
  const [a, half, full] = [level(0), level(0.5), level(1)];
  t.diagnostic(`${a!.toFixed(1)}, ${half!.toFixed(1)}, ${full!.toFixed(1)} dB`);
  assert.ok(Math.abs(half! - a!) < 5 && Math.abs(full! - a!) < 7);
});
test('chance leaves strikes out', () => {
  const count = (chance: number) => { const { run } = rig((s) => { dry(s); s.beats.chance = chance; Object.assign(s.beats.hits[3]!, { level: 1, every: 2, decay: 0.05 }); }); return onsets(run(20).l).length; };
  const all = count(0), some = count(1); assert.ok(some < all * 0.6 && some > 5, `${all} ${some}`);
});
test('the kick never misses a beat, whatever the chance', () => {
  const { run } = rig((s) => { dry(s); s.beats.chance = 1; Object.assign(s.beats.hits[0]!, { level: 0.8, every: 4, tone: 0.1 }); });
  const x = run(32).l, tops = Array.from({ length: 63 }, (_, i) => db(rms(x.subarray((i + 1) * SR / 2, (i + 1) * SR / 2 + SR / 10))));
  assert.ok(Math.min(...tops.slice(4)) > Math.max(...tops) - 1);
});
test('offbeat falls between the beats, backbeat on two and four', () => {
  for (const [every, offset, first, step] of [[4, 2, 0.25, 0.5], [8, 4, 0.5, 1]] as const) {
    const { run } = rig((s) => { dry(s); Object.assign(s.beats.hits[3]!, { level: 1, every, offset, decay: 0, tone: 0.9 }); });
    const found = onsets(run(6).l).filter((x) => x > 1.1), from = Math.ceil((1.1 - first) / step);
    assert.ok(found.length >= 4); found.forEach((x, i) => assert.ok(Math.abs(x - (first + (from + i) * step)) < 0.021, `${every} ${x}`));
  }
});
test('fast strikes are even, and heard one by one', (t) => {
  for (const [which, tone, decay, tempo] of [[1, 0, 1, 56], [1, 0, 1, 124], [1, 0.3, 0.6, 97], [2, 0.15, 0.75, 97], [0, 0.12, 1, 124]] as const) {
    const { run } = rig((s) => { dry(s); s.beats.tempo = tempo; Object.assign(s.beats.hits[which]!, { level: 0.75, every: 1, tone, decay }); });
    const step = (15 / tempo) * SR; run((step * 16) / SR);
    const x = run((step * 64) / SR).l, top = (i: number, a: number, b: number) => db(rms(x.subarray(Math.round((i + a) * step), Math.round((i + b) * step))));
    const tops = Array.from({ length: 60 }, (_, i) => top(i, 0, 0.8)), falls = tops.map((p, i) => p - top(i, 0.8, 0.98));
    const spread = Math.max(...tops) - Math.min(...tops), fall = falls.reduce((a, b) => a + b) / 60;
    t.diagnostic(`${['kick', 'tom', 'metal'][which]} at ${tempo}: ${spread.toFixed(1)} dB apart, falls by ${fall.toFixed(1)} dB`);
    assert.ok(spread < 3 && fall > (which === 2 ? 2 : 4));
  }
});
test('cross changes the timbre, not the level', (t) => {
  const go = (cross: number) => { const { run } = rig((s) => { dry(s); s.cross = cross; for (const v of s.voices) Object.assign(v, { level: 0.7, motion: 0 }); }); run(4); return run(4).l; };
  const a = go(0), b = go(1), bright = (x: Float32Array) => db(rms(x.map((y, i) => (i ? y - x[i - 1]! : 0)))) - db(rms(x));
  t.diagnostic(`level ${(db(rms(b)) - db(rms(a))).toFixed(1)} dB, brightness ${(bright(b) - bright(a)).toFixed(1)} dB`);
  assert.ok(Math.abs(db(rms(b)) - db(rms(a))) < 3 && bright(b) - bright(a) > 1);
});
test('the ladders: the pulse shows its push, every page has nine', () => {
  const { engine, run } = rig((s) => { dry(s); Object.assign(s.beats.hits[0]!, { level: 1, every: 4 }); s.beats.pulse.depth = 1; });
  run(0.5); engine.meters(); run(2); const m = engine.meters();
  for (const page of [0, KIT, SKANK]) { const h = heights(m, page); assert.equal(h.length, 9); assert.ok(h.every((x) => x >= 0 && x <= 1)); }
  assert.ok(heights(m, KIT)[1]! > 0.3); assert.equal(height(0), 0); assert.equal(height(1), 1); assert.equal(fall(1, 0, 10), 0); assert.equal(fall(0.2, 0.9, 0.1), 0.9);
});
