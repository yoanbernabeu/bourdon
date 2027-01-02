// The ladders of lamps beside the faders: up at once, down slowly enough to be read.
import type { Meters } from '../engine/settings.ts';
import { KIT, SKANK } from './surface.ts';

const FLOOR = -42, FALL = 1.1;   // dB at the foot of the ladder; whole ladders per second
/** 0 to 1 along the ladder. */
export const height = (level: number) => (level <= 0 ? 0 : Math.min(1, Math.max(0, 1 - (20 * Math.log10(level)) / FLOOR)));

/** What each of the 9 ladders shows: the 8 strips of a page, then the master. */
export function heights(m: Meters, page: number): number[] {
  const steady = (x: number) => height(2 * x);   // an average, shown on the scale of the peaks
  const strips = page >= SKANK ? m.skanks.map(height) : page >= KIT ? [...m.beats.map(height), m.pulse] : m.voices.map(steady);   // the pulse makes no sound: it shows how far it pushes the drones back
  return [...strips, steady(page >= SKANK ? m.dub : m.echo), steady(page >= SKANK ? m.spring : m.space), height(m.peak)];
}
/** Where the needle of the meter points, in degrees, for an amplitude: 0 VU stands 6 dB under the ceiling. */
export const deflect = (level: number) => (level <= 0.001 ? -46 : Math.min(45, -42 + 84 * ((2 * level) / 1.4125) ** 0.9));
/** A needle has weight: it swings to its place, a little past it, and settles. */
export class Needle {
  at = -46; private speed = 0;
  to(angle: number, dt: number) {
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.008) { const h = Math.min(left, 0.008); this.speed += h * (170 * (angle - this.at) - 19 * this.speed); this.at += h * this.speed; }
    if (this.at < -46) { this.at = -46; this.speed = Math.max(0, -0.25 * this.speed); } else if (this.at > 46) { this.at = 46; this.speed = Math.min(0, -0.25 * this.speed); }
    return this.at;
  }
}
export const fall = (shown: number, now: number, dt: number) => Math.max(now, shown - FALL * dt, 0);
