import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHORDS, Store, k } from '../src/app/params.ts';
import { FACTORY, Morph } from '../src/app/scenes.ts';
import { cutPiano } from '../src/engine/keys.ts';
import { MODS, Modulator } from '../src/engine/dub.ts';
import { FIGURES } from '../src/engine/patterns.ts';
import { STABS, type EngineSettings } from '../src/engine/settings.ts';
import { SR, cents, db, peak, rig, rms } from './helpers.ts';

const named = (name: string) => FIGURES.findIndex((x) => x[0] === name);
const SQUARE = STABS.indexOf('Square');
const dry = (s: EngineSettings) => { s.echo.level = 0; s.space.level = 0; s.skanks.echo.level = s.skanks.spring.level = 0; s.glide = 0; s.beats.chance = 0; s.beats.tempo = 120; };
const alone = (which: number, edit: (s: EngineSettings) => void = () => {}) => rig((s) => { dry(s); Object.assign(s.skanks.stabs[which]!, { level: 0.75, rhythm: named('Backbeat'), echo: 0 }); edit(s); });

test('the rhythms are well written', () => {
  for (const [name, bars] of FIGURES) { assert.ok([1, 2, 4].includes(bars.length), name); for (const bar of bars) assert.match(bar, /^[.1-9a-i]{16}$/, name); }
});
test('each stab is sharp: there at once, gone before the next beat, no low end, level with the others', (t) => {
  STABS.forEach((name, i) => {
    const { run } = alone(i); run(4); const x = run(2).l, at = (from: number, to: number) => x.subarray(Math.round(from * SR), Math.round(to * SR));
    const most = peak(x), top = db(most), first = x.findIndex((y) => Math.abs(y) >= 0.05 * most);
    let low = 0; const lows = x.map((y) => (low += (1 - Math.exp((-2 * Math.PI * 110) / SR)) * (y - low)));
    t.diagnostic(`${name}: peak ${top.toFixed(1)} dB, held at ${db(rms(at(0.52, 0.57))).toFixed(1)} dB, starts at ${((1000 * first) / SR).toFixed(1)} ms, below 110 Hz ${(db(rms(lows)) - db(rms(x))).toFixed(1)} dB`);
    assert.ok(top > -17 && top < -6, `${name} ${top}`);
    assert.ok(Math.abs(first / SR - 0.5) < 0.006, `${name} ${first / SR}`);   // on two; the limiter looks 2 ms ahead
    assert.ok(db(peak(at(0.95, 1.45))) < top - 45, name);
    assert.ok(db(rms(lows)) < db(rms(x)) - 9, name);
  });
});
test('Tone is felt all along its way, and hardly changes the level', (t) => {
  STABS.forEach((name, i) => {
    const heard = [0, 0.25, 0.5, 0.75, 1].map((tone) => {
      const { run } = alone(i, (s) => { s.skanks.stabs[i]!.tone = tone; }); run(2); const { l, r } = run(4), x = l.map((y, j) => y + r[j]!);   // eight strikes: the cabinet turns
      return [db(rms(x.map((y, j) => (j ? y - x[j - 1]! : 0)))) - db(rms(x)), db(rms(x))] as const;
    });
    t.diagnostic(`${name}: brightness ${heard.map((h) => h[0].toFixed(1)).join(' ')}, level ${heard.map((h) => h[1].toFixed(1)).join(' ')} dB`);
    heard.slice(1).forEach((h, j) => assert.ok(h[0] > heard[j]![0] + 0.2, `${name} ${j}`));
    const levels = heard.map((h) => h[1]); assert.ok(Math.max(...levels) - Math.min(...levels) < 6, name);
  });
});
test('the piano and the organ are clean: the notes of the chord, and nothing between them', (t) => {
  for (const name of ['Piano', 'Organ']) {
    const { run } = alone(STABS.indexOf(name as 'Piano'), (s) => { s.skanks.chord = [0, 7]; s.skanks.length = 3; s.skanks.stabs[0]!.tone = s.skanks.stabs[1]!.tone = 0.6; }); run(4.5); const x = run(0.25).l;
    const at = (semis: number) => { const w = (2 * Math.PI * 65.40639 * 2 ** (semis / 12)) / SR; let a = 0, b = 0; x.forEach((y, i) => { const h = y * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length)); a += h * Math.cos(w * i); b += h * Math.sin(w * i); }); return db(Math.hypot(a, b)); };
    const note = Math.max(at(24), at(31)), between = Math.max(at(27.5), at(33.9), at(41), at(45.5)); t.diagnostic(`${name}: ${(note - between).toFixed(0)} dB above what lies between`);
    assert.ok(note - between > 40, name);
  }
});
test('the chord is in tune with the drones, and follows their notes', () => {
  const store = new Store(); store.set('chord', 0);
  for (const shift of [0, 5]) {
    const { run } = alone(SQUARE, (s) => { s.skanks.chord = store.settings().skanks.chord; s.skanks.length = 3.3; s.skanks.stabs[SQUARE]!.rhythm = named('Run'); if (shift) s.notes = [{ slot: 0, shift, length: 16 }]; });
    run(2); assert.ok(Math.abs(cents(run(2).l, 65.40639 * 2 ** ((shift ? 29 : 36) / 12), 5)) <= 15, String(shift));
  }
  store.set('chord', 1 / (CHORDS.length - 1)); assert.ok(Math.abs(store.settings().skanks.chord[1]! - 3.1564) < 1e-3); store.set('equal', 1); assert.deepEqual(store.settings().skanks.chord, [0, 3, 7]);
});
test('the bubble is a plain pump, low down', () => {
  const play = (rhythm: string) => { const { run } = alone(1, (s) => { s.skanks.chord = [0, 7]; s.skanks.stabs[1]!.rhythm = named(rhythm); }); run(4); const { l, r } = run(2); return l.map((y, i) => 0.5 * (y + r[i]!)); };
  const x = play('Bubble'), level = (from: number) => db(rms(x.subarray(Math.round(from * SR), Math.round((from + 0.1) * SR)))), hits = [0.25, 0.75, 1.25, 1.75].map(level);
  assert.ok(Math.max(...hits) - Math.min(...hits) < 3);   // the cabinet turns for (const beat of [0.005, 0.5, 1, 1.5]) assert.ok(level(beat) < hits[0]! - 30);
  const turns = (y: Float32Array) => { let n = 0; for (let i = 1; i < y.length; i++) n += Number(y[i - 1]! < 0 && y[i]! >= 0); return n; }; assert.ok(turns(play('Offbeat')) > 1.5 * turns(x));
});
test('the recorded piano plays in tune between its notes, and the cabinet keeps turning between strikes', () => {
  const slot = 0.6 * SR, tape = new Float32Array(13 * slot); for (let i = 0; i < tape.length; i++) { const k = Math.floor(i / slot); tape[i] = 0.3 * Math.sin((2 * Math.PI * 65.40639 * 2 ** ((9 + 3 * k) / 12) * (i % slot)) / SR); }
  const { engine, run } = alone(0, (s) => { s.skanks.chord = [1]; s.skanks.length = 3.3; }); engine.load(cutPiano(tape, tape)); run(4.5);
  assert.ok(Math.abs(cents(run(0.3).l, 65.40639 * 2 ** (25 / 12), 5)) <= 15);
  const organ = alone(1); organ.run(4.5); const once = rms(organ.run(0.1).l); organ.run(0.9); const again = rms(organ.run(0.1).l); assert.ok(Math.abs(db(once) - db(again)) > 0.02 && Math.abs(db(once) - db(again)) < 4);
});
test('the pulse chops the drones, not the skanks', () => {
  const level = (depth: number) => { const { run } = alone(0, (s) => { Object.assign(s.beats.pulse, { depth, every: 4, offset: 0, shape: 1, duck: 1 }); }); run(2); return rms(run(2).l); };
  assert.equal(level(1), level(0));
});
test('muted means silent; a throw is heard anyway, and comes back in the echo', () => {
  const { engine, run } = alone(0, (s) => { s.skanks.stabs[0]!.open = false; s.skanks.echo.level = 1; s.skanks.echo.time = 0.5; s.skanks.stabs[0]!.rhythm = named('Run'); });
  assert.equal(peak(run(2).l), 0);
  run(0.1, (s) => { const pressed = structuredClone(s); pressed.skanks.stabs[0]!.hit = true; engine.set(pressed); });
  const x = run(1).l; assert.ok(peak(x.subarray(0.38 * SR, 0.55 * SR)) > 0.05);
  engine.panic(); run(0.5); assert.ok(peak(run(0.5).l) < 1e-6);
});
test('every modulation moves the sound from one stab to the next, keeps its level, and leaves no trace when it is off', (t) => {
  MODS.forEach((name, mod) => {
    const { run } = alone(SQUARE, (s) => { Object.assign(s.skanks.stabs[SQUARE]!, { mod, rate: 0.35, depth: 1 }); }); run(2.45);
    const hits = Array.from({ length: 6 }, () => { const x = run(0.2).l; run(0.8); return x; }), shape = (x: Float32Array) => db(rms(x.map((y, j) => (j ? y - x[j - 1]! : 0)))) - db(rms(x));
    const colours = hits.map((x) => shape(x)), levels = hits.map((x) => db(rms(x))), spread = (x: number[]) => Math.max(...x) - Math.min(...x), mean = levels.reduce((a, b) => a + b) / 6;
    t.diagnostic(`${name}: level ${mean.toFixed(1)} dB, colour moves by ${spread(colours).toFixed(1)}, level by ${spread(levels).toFixed(1)} dB`);
    const moves = spread(colours) + spread(levels); assert.ok(name === 'Off' ? moves < 1 : moves > 0.5, `${name} ${moves}`); assert.ok(mean > -32 && mean < -18, name);
  });
});
test('the phaser digs deeper as Depth goes up, and its notches travel', () => {
  const dig = (depth: number, at: number) => {
    const m = new Modulator(SR), h = new Float32Array(8192), put = (x: Float32Array) => m.process(x, new Float32Array(32), 32, MODS.indexOf('Phaser'), depth); m.turn(at, 1);
    for (let i = 0; i < 2000; i++) put(new Float32Array(32));
    for (let i = 0; i < h.length; i += 32) { const x = new Float32Array(32); if (!i) x[0] = 1; put(x); h.set(x, i); }
    let low = 99, where = 0;
    for (let f = 150; f < 1200; f *= 1.02) { let a = 0, b = 0; h.forEach((y, i) => { const w = (2 * Math.PI * f * i) / SR; a += y * Math.cos(w); b += y * Math.sin(w); }); const g = 10 * Math.log10(a * a + b * b); if (g < low) { low = g; where = f; } }
    return [low, where] as const;
  };
  const [a, b, c] = [0.35, 0.7, 1].map((d) => dig(d, 0)[0]); assert.ok(a! < -2 && b! < a! - 2 && c! < b! - 6, `${a} ${b} ${c}`);
  assert.ok(Math.abs(Math.log2(dig(1, 0)[1] / dig(1, 0.12)[1])) > 0.5);
});
test('the echo of the skanks keeps the beat; that of the drones does not hear them', () => {
  const store = new Store(); store.set('tempo', (120 - 30) / 150); assert.ok(Math.abs(store.settings().skanks.echo.time - 0.375) < 1e-9);
  const { run } = alone(3, (s) => { s.echo.level = 1; s.echo.time = 0.2; s.skanks.echo.level = 1; s.skanks.echo.time = 0.375; s.skanks.stabs[3]!.echo = 1; s.skanks.stabs[3]!.rhythm = named('Lone'); });
  run(0.5); const x = run(0.6).l; assert.ok(peak(x.subarray(0.37 * SR, 0.45 * SR)) > 0.03); assert.ok(peak(x.subarray(0.2 * SR, 0.34 * SR)) < 0.01);
});
test('the spring answers, bangs, dies away, and is stopped by a panic', (t) => {
  const spring = (edit: (s: EngineSettings) => void = () => {}) => alone(3, (s) => { Object.assign(s.skanks.spring, { level: 0.5, decay: 2, drip: 0.6, tone: 4000 }); edit(s); });
  const one = spring((s) => { s.skanks.stabs[3]!.open = false; }); one.run(4);   // the instrument has opened
  const head = one.run(0.7, (s) => { s.skanks.stabs[3]!.open = true; }).l, tail = one.run(2.3, (s) => { s.skanks.stabs[3]!.open = false; }).l, a = Float32Array.from([...head, ...tail]), wet = (from: number) => db(rms(a.subarray(from * SR, (from + 0.25) * SR)));
  t.diagnostic(`${[0.75, 1.25, 1.75, 2.5].map((x) => wet(x).toFixed(0)).join(' ')} dB`); assert.ok(wet(0.75) > -45 && wet(0.75) < -20 && wet(2.5) < wet(0.75) - 20);
  const { engine, run } = spring((s) => { s.skanks.stabs[3]!.open = false; }); assert.equal(peak(run(2).l), 0);
  run(0, (s) => { const p = structuredClone(s); p.skanks.spring.crash = true; engine.set(p); }); const bang = peak(run(0.5).l); t.diagnostic(`bang ${db(bang).toFixed(1)} dB`); assert.ok(db(bang) > -22 && db(bang) < -4);
  engine.panic(); run(0.5); assert.ok(peak(run(0.5).l) < 1e-6);
});
test('chance leaves out the light strikes only', () => {
  const count = (rhythm: string, chance: number) => { const { run } = alone(SQUARE, (s) => { s.beats.chance = chance; s.skanks.length = 0.3; s.skanks.stabs[SQUARE]!.rhythm = named(rhythm); }); run(2); const x = run(8).l, w = (SR * 60) / 120 / 4; let n = 0; for (let i = 0; i < 64; i++) n += Number(peak(x.subarray(i * w, (i + 0.5) * w)) > 0.02); return n; };
  assert.equal(count('Backbeat', 0), 8); assert.equal(count('Backbeat', 1), 8);
  assert.equal(count('Gallop', 0), 40); const some = count('Gallop', 1); assert.ok(some >= 24 && some < 37, String(some));
});
test('a scene of the factory takes the skanks away; one of the player brings them back at once in their rhythm', () => {
  const store = new Store(), m = new Morph(store); store.set(k(0, 'level'), 0.7); assert.ok(store.inTime());
  const rhythm = store.get(k(2, 'rhythm')); m.start({ ...FACTORY[2]!.values, [k(0, 'level')]: 0, [k(2, 'level')]: 0.6, [k(2, 'rhythm')]: 0 }, 10, 0, false);
  assert.notEqual(rhythm, 0); assert.equal(store.get(k(2, 'rhythm')), 0); m.tick(5); assert.ok(store.get(k(0, 'level')) < 0.4); m.tick(10); assert.equal(store.get(k(0, 'level')), 0);
  m.start(FACTORY[0]!.values, 1, 20, true); m.tick(21); assert.ok(STABS.every((_, i) => store.get(k(i, 'level')) === 0));
});
