// A take turned into sound without playing it: the same engine, as fast as it can go. No browser API here.
import type { Key } from '../engine/keys.ts';
import { FRAME, pack } from '../engine/wav.ts';
import { Store } from './params.ts';
import { Reel, type Take } from './reel.ts';

const BLOCK = 128, PART = FRAME * BLOCK * 200, FADE = 0.65;   // as when Power goes off
/** Frames of the whole file, the last fade included. */
export const frames = (take: Take) => Math.ceil(take.length * take.rate / BLOCK) * BLOCK + Math.ceil((FADE * take.rate) / BLOCK) * BLOCK;

/** Hands over the sound, 24-bit stereo, half a second at a time, and says how far it is, 0 to 1. */
export function render(take: Take, piano: Key[] | null, give: (pcm: Uint8Array<ArrayBuffer>, done: number) => void) {
  const reel = new Reel(take.rate), l = new Float32Array(BLOCK), r = new Float32Array(BLOCK), all = frames(take), fade = all - Math.ceil((FADE * take.rate) / BLOCK) * BLOCK;
  let out = new Uint8Array(PART), at = 0, n = 0, ended = false;
  reel.onEnd = () => { ended = true; };
  if (piano) reel.receive({ piano });
  reel.receive({ settings: new Store().settings() }); reel.receive({ replay: take, run: 1 });
  while (n < all) {
    if (n === fade) reel.receive({ play: false });
    reel.process(l, r, BLOCK);
    if (!reel.playing && !ended) continue;   // the take has not begun
    pack(l, r, BLOCK, out, at); at += BLOCK * FRAME; n += BLOCK;
    if (at === PART || n === all) { give(at === PART ? out : out.slice(0, at), n / all); out = new Uint8Array(PART); at = 0; }   // once given, `out` may be gone to another thread
  }
}
