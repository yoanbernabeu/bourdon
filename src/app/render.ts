// Takes turned into sound without playing them: the same engine, as fast as it can go. No browser API here.
import type { Key } from '../engine/keys.ts';
import { FRAME, pack } from '../engine/wav.ts';
import { Store } from './params.ts';
import { Reel, type Part } from './reel.ts';

const BLOCK = 128, PART = FRAME * BLOCK * 200, FADE = 0.65;   // as when Power goes off
/** About how long it lasts, in seconds. Two takes in time may wait for the bar before they cross. `hold`: how long a take waits for the player who is not there. */
export const lasts = (parts: readonly { length: number; pass?: Part['pass']; seconds: number }[], hold = 0) =>
  parts.reduce((t, { length, pass, seconds }, i) => t + length + (pass === 'stop' ? seconds + (i < parts.length - 1 ? 1 : 0) : i === parts.length - 1 ? 0 : pass === 'morph' ? -Math.min(seconds, length) : hold), FADE);

/** Hands over the sound, 24-bit stereo, half a second at a time, and says how far it is, 0 to 1. */
export function render(parts: Part[], piano: Key[] | null, give: (pcm: Uint8Array<ArrayBuffer>, done: number) => void, hold = 0) {
  const { rate } = parts[0]!.take, reel = new Reel(rate), l = new Float32Array(BLOCK), r = new Float32Array(BLOCK), about = lasts(parts.map((p) => ({ ...p, length: p.take.length })), hold) * rate;
  let out = new Uint8Array(PART), at = 0, n = 0, left = Infinity;
  reel.onEnd = () => { left = Math.ceil((FADE * rate) / BLOCK); };
  if (piano) reel.receive({ piano });
  reel.receive({ settings: new Store().settings() }); reel.receive({ replay: parts, run: 1, patience: hold });
  for (let begun = false; left > 0;) {
    const last = left < Infinity;
    if (last) { left--; reel.receive({ play: false }); }
    reel.process(l, r, BLOCK);
    begun ||= reel.playing !== null || left < Infinity;
    if (!begun) continue;
    pack(l, r, BLOCK, out, at); at += BLOCK * FRAME; n += BLOCK;
    if (at === PART || left === 0) { give(at === PART ? out : out.slice(0, at), left === 0 ? 1 : Math.min(0.99, n / about)); out = new Uint8Array(PART); at = 0; }   // once given, `out` may be gone to another thread
  }
}
