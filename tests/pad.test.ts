import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hand, Taps } from '../src/app/pad.ts';
import { Store } from '../src/app/params.ts';

test('a finger on the porthole leans on the sound and gives it back', () => {
  const s = new Store().settings(), before = JSON.stringify(s), hand = new Hand();
  assert.equal(hand.lean(s), s);
  hand.hold(5, 1);   // out of the pad: held at the edge
  for (let i = 0; i < 20; i++) assert.ok(hand.tick(0.025));
  const up = hand.lean(s);
  up.voices.forEach((v, i) => { const was = s.voices[i]!; assert.ok(v.color > was.color && v.space > was.space && v.color <= 1 && v.space <= 1 && v.echo <= 1); assert.equal(v.level, was.level); assert.equal(v.semis, was.semis); });
  up.skanks.stabs.forEach((k, i) => { const was = s.skanks.stabs[i]!; assert.ok(k.tone > was.tone && k.echo > was.echo && k.echo <= 1); assert.equal(k.level, was.level); });
  hand.leave(); hand.tick(0.025);
  assert.ok(hand.y > 0.9, 'lets go slowly');
  let n = 0; while (hand.tick(0.025)) assert.ok(++n < 400);
  assert.equal(hand.lean(s), s); assert.equal(JSON.stringify(s), before);
});

test('a held sound stays, then goes back once let go', () => {
  const s = new Store().settings(), hand = new Hand();
  hand.hold(0.5, 0.8); hand.held = true; hand.leave();
  let n = 0; while (hand.tick(0.025)) assert.ok(++n < 400);
  assert.equal(hand.x, 0.5); assert.equal(hand.y, 0.8); assert.notEqual(hand.lean(s), s);
  hand.held = false; hand.leave(); n = 0; while (hand.tick(0.025)) assert.ok(++n < 400);
  assert.equal(hand.lean(s), s);
});

test('a double tap is two short, still, close touches', () => {
  const two = (gap: number, dx = 0, drag = 0, long = 60) => { const t = new Taps(); assert.equal(t.down(0, 0, 0), false); t.move(drag, 0); t.up(long); return t.down(gap, dx, 0); };
  assert.equal(two(200), true); assert.equal(two(600), false); assert.equal(two(200, 80), false); assert.equal(two(200, 0, 20), false); assert.equal(two(390, 0, 0, 300), false);
  const t = new Taps(); t.down(0, 0, 0); t.up(50); assert.equal(t.down(150, 0, 0), true); t.up(200); assert.equal(t.down(300, 0, 0), false, 'a third tap does not undo the second');
});
