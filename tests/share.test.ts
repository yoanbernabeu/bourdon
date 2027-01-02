import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { STEPPA } from '../src/app/steppa.ts';
import { STARTER } from '../src/engine/patterns.ts';
import { EDITION, params } from '../src/app/params.ts';
import { FACTORY, Scenes } from '../src/app/scenes.ts';
import { decode, encode, former, second, table, third } from '../src/app/share.ts';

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
  for (const bad of ['', 'x', '%%%', link.slice(0, -1), link.slice(0, 200), 'z' + link.slice(1), link.slice(0, 90) + (link[90] === 'B' ? 'C' : 'B') + link.slice(91), 'A'.repeat(300), 'A'.repeat(9000)]) assert.equal(decode(bad), null, bad.slice(0, 20));
});
const print = (x: typeof table) => createHash('sha256').update(x.map((x) => `${x.id}:${x.top}`).join()).digest('hex').slice(0, 16);
test('links already sent stay readable: when this fails, raise EDITION and keep the former table', () => {
  assert.equal(print(former), 'c5cd2849164c5c61'); assert.equal(print(second), '7bec6631de4768d9'); assert.equal(print(third), '8d1a8784ea5e2e76'); assert.equal(print(table), 'be7455a04ee4a5fe');
  const steppa = decode('AwZTdGVwcGF9VhSzNmYHUEQAEzUwqAAeahRgAmZCJpyZpM0NRgAGVozLM7_wiapMyTMFOgABlaADMzMyqNpwAEzY97MwTWXCzMZmqs6EABMwZpAADr5meZv_6ta4ZmTMHAQADHozMIAAAAczAABjGMcXM4zIT1rMw2ZTNgM1szDZkzNkzZmdmSmZTNLM3mZGaAAGjMQAAADczJmAAEgAZmJ6wZmzMDAABIQyogBQcKC7sZoAAzN0WMyWqmZ7IzPUiMyRWqIilikFCkUBSCgFCYpBQpFAUgoBQmUikUikcApAACkEoAUgABSCUAAHJxOJxOE4nE43CcTicThOJxONwO5A')!;   // sent before the Dub page
  const dub = decode(STEPPA)!; assert.equal(dub.name, 'Steppa dub'); assert.ok(dub.values['k1.level']! > 0.8 && dub.values['k1.mod']! > 0);   // on the home page and in the README
  assert.ok(readFileSync(new URL('../README.md', import.meta.url), 'utf8').includes(`#s=${STEPPA})`));
  assert.equal(steppa.name, 'Steppa'); assert.ok(Math.abs(steppa.values['k1.level']! - 0.85) < 1e-3); assert.equal(steppa.values['dub.time'], undefined);
  const old = decode('AQhEZWVwIHNlYawFwpmWZgUSWAAmYIFgAD1yZvMzM1LGJAATMCPpmSTdmbmbMwJjrmZJmCnQAA3TGZzN_-VG35mEzI7_mYVgcz5m__pobYACZqPO5mHr2Z____la2MAEAAcBAAISwAAAAAABnMAAGMYxgWZgAgPW5nBM2ZmBM1_8Fmf_2TNZmAkIZUQAoOFAIimaAAszaXDDLVMztczNcvsyorVcTSwAAHAADgABwAA9IAAAAApAAAAAAOAI')!;   // sent when there were four sources
  assert.equal(old.name, 'Deep sea');
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((i) => { const p = params.get(`v${i}.source`)!; return p.text(p.plain(old.values[p.id]!)); }), ['Organ', 'Saw', 'Air', 'Air', 'Organ', 'Organ']);
});
test('a scene that came by a link is found again after a reload', () => {
  const guest = decode(encode({ ...FACTORY[1]!, drums: STARTER }))!, s = new Scenes(JSON.parse(JSON.stringify({ edition: EDITION, slots: [], current: -1, guest })));
  assert.equal(s.now!.name, 'Tanpura'); assert.deepEqual(s.guest!.values, guest.values); assert.equal(new Scenes({ guest: 4 }).now, null);
});
