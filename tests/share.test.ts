import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { STARTER } from '../src/engine/patterns.ts';
import { params } from '../src/app/params.ts';
import { FACTORY, Scenes } from '../src/app/scenes.ts';
import { decode, encode, table } from '../src/app/share.ts';

test('a scene goes through a link and comes back the same', (t) => {
  for (const s of FACTORY) {
    const link = encode({ ...s, drums: s.drums ?? STARTER }), back = decode(link)!;
    t.diagnostic(`${s.name}: ${link.length} letters`);
    assert.ok(link.length < 700 && /^[\w-]+$/.test(link)); assert.equal(back.name, s.name); assert.deepEqual(back.drums, s.drums ?? STARTER);
    for (const { id } of table) { const p = params.get(id)!, was = s.values[id] ?? p.def, is = back.values[id]!; assert.ok(Math.abs(is - was) <= (p.steps ? 1e-9 : 1 / 8190 + 1e-9), id); if (p.steps) assert.equal(p.plain(is), p.plain(was), id); }
  }
  const drums = { ...STARTER, noise: ['i..9...a........', ...STARTER.noise.slice(1)] };
  const own = decode(encode({ name: ' Été 夜 🌙\n', about: '', values: {}, drums }))!; assert.equal(own.name, 'Été 夜 🌙'); assert.deepEqual(own.drums, drums);
});
test('a damaged link is refused', () => {
  const link = encode({ ...FACTORY[0]!, drums: STARTER });
  for (const bad of ['', 'x', '%%%', link.slice(0, -1), link.slice(0, 200), 'B' + link.slice(1), link.slice(0, 90) + (link[90] === 'B' ? 'C' : 'B') + link.slice(91), 'A'.repeat(300), 'A'.repeat(9000)]) assert.equal(decode(bad), null, bad.slice(0, 20));
});
test('links already sent stay readable: when this fails, raise EDITION and keep the former table', () => {
  assert.equal(createHash('sha256').update(table.map((x) => `${x.id}:${x.top}`).join()).digest('hex').slice(0, 16), 'c5cd2849164c5c61');
});
test('a scene that came by a link is found again after a reload', () => {
  const guest = decode(encode({ ...FACTORY[1]!, drums: STARTER }))!, s = new Scenes(JSON.parse(JSON.stringify({ edition: 4, slots: [], current: -1, guest })));
  assert.equal(s.now!.name, 'Tanpura'); assert.deepEqual(s.guest!.values, guest.values); assert.equal(new Scenes({ guest: 4 }).now, null);
});
