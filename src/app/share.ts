// A scene inside a link: the whole sound is written after the # of the address, so no server ever sees it.
import { BARS, LANES, STEPS, type DrumLines } from '../engine/patterns.ts';
import { valid } from './drums.ts';
import { params, upgrade } from './params.ts';
import { ids, type Scene } from './scenes.ts';

/** Raise it when `table` changes, and keep the former table to read the links already sent. */
const EDITION = 4;
/** What a link holds, in order: the setting, and the bits it takes. A choice is written exactly, a sweep in 4096 steps. */
export const table = ids.map((id) => { const { steps } = params.get(id)!; return { id, top: steps ? steps - 1 : 4095, bits: steps ? Math.ceil(Math.log2(steps)) : 12 }; });
/** Links sent before the Dub page came, then before the Skank page, then those of the first days, which knew four sources. */
export const third = table.filter((x) => !/^(k\d\.(mod|rate|depth)$|dub\.|spring\.)/.test(x.id));
export const second = third.filter((x) => !/^(k\d\.|chord)/.test(x.id));
export const former = second.map((x) => (x.id.endsWith('.source') ? { ...x, top: 3, bits: 2 } : x));

class Writer {
  bytes: number[] = []; private n = 0;
  put(x: number, bits: number) { for (let i = bits - 1; i >= 0; i--, this.n++) { if (this.n % 8 === 0) this.bytes.push(0); this.bytes[this.n >> 3]! |= ((x >> i) & 1) << (7 - (this.n % 8)); } }
}
class Reader {
  private bytes: Uint8Array; private n = 0;
  constructor(bytes: Uint8Array) { this.bytes = bytes; }
  take(bits: number) { let x = 0; for (; bits > 0; bits--, this.n++) { if (this.n >> 3 >= this.bytes.length) throw new Error('too short'); x = (x << 1) | ((this.bytes[this.n >> 3]! >> (7 - (this.n % 8))) & 1); } return x; }
}
/** Tells a link that lost its end, or a letter, on the way. */
const sum = (bytes: ArrayLike<number>) => { let h = 0xffff; for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]! << 8; for (let k = 0; k < 8; k++) h = (h & 0x8000 ? (h << 1) ^ 0x1021 : h << 1) & 0xffff; } return h; };

export const tidy = (name: string) => name.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 24) || 'Untitled';

export function encode(scene: Scene & { drums: DrumLines }) {
  const w = new Writer(), name = new TextEncoder().encode(tidy(scene.name));
  w.put(EDITION, 8); w.put(name.length, 8); name.forEach((c) => w.put(c, 8));
  for (const { id, top, bits } of table) w.put(Math.round(Math.min(1, Math.max(0, scene.values[id] ?? params.get(id)!.def)) * top), bits);
  for (const lane of LANES) scene.drums[lane].forEach((line, bar) => {
    const same = bar > 0 && line === scene.drums[lane][bar - 1];
    if (bar > 0) w.put(Number(same), 1);
    if (!same) for (const c of line) {
      w.put(Number(c !== '.'), 1);
      if (c !== '.') { const open = c >= 'a'; w.put(Number(open), 1); w.put(open ? c.charCodeAt(0) - 96 : Number(c), 4); }
    }
  });
  const check = sum(w.bytes);
  return btoa(String.fromCharCode(...w.bytes, check >> 8, check & 255)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The scene of a link, or null when the link is damaged. */
export function decode(text: string): Scene | null {
  if (text.length > 4000) return null;
  try {
    const all = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), bytes = all.subarray(0, -2);
    if (all.length < 4 || sum(bytes) !== (all.at(-2)! << 8 | all.at(-1)!)) return null;
    const r = new Reader(bytes);
    const edition = r.take(8);
    if (edition < 1 || edition > EDITION) return null;
    const name = tidy(new TextDecoder().decode(Uint8Array.from({ length: r.take(8) }, () => r.take(8))));
    const read = Object.fromEntries((edition === 1 ? former : edition === 2 ? second : edition === 3 ? third : table).map(({ id, top, bits }) => [id, Math.min(1, r.take(bits) / top)]));
    const values = (edition === 1 ? upgrade(read, 4) : read) as Record<string, number>;
    const lines = Object.fromEntries(LANES.map((lane) => {
      const bars: string[] = [];
      for (let bar = 0; bar < BARS; bar++) bars.push(bar > 0 && r.take(1) ? bars[bar - 1]! : Array.from({ length: STEPS }, () => { if (!r.take(1)) return '.'; const open = r.take(1), force = r.take(4); return open ? String.fromCharCode(96 + force) : String(force); }).join(''));
      return [lane, bars];
    }));
    const drums = valid(lines);
    return drums && { name, about: '', values, drums };
  } catch { return null; }
}
