import { Engine } from '../src/engine/engine.ts';
import type { EngineSettings } from '../src/engine/settings.ts';
import { Store, v } from '../src/app/params.ts';

export const SR = 48000;
export const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-9));
export const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, y) => s + y * y, 0) / x.length);
export const peak = (x: Float32Array) => x.reduce((m, y) => Math.max(m, Math.abs(y)), 0);

/** The instrument with its default settings, changed by `edit`. */
export function rig(edit: (s: EngineSettings) => void = () => {}) {
  const engine = new Engine(SR), settings = new Store().settings();
  edit(settings);
  engine.set(settings); engine.play(true);
  const run = (seconds: number, change?: (s: EngineSettings) => void) => {
    if (change) { change(settings); engine.set(settings); }
    const n = Math.round(seconds * SR), l = new Float32Array(n), r = new Float32Array(n);
    for (let i = 0; i < n; i += 128) engine.process(l.subarray(i, Math.min(n, i + 128)), r.subarray(i, Math.min(n, i + 128)), Math.min(128, n - i));
    return { l, r };
  };
  return { engine, run };
}
export const solo = (s: EngineSettings, source: number) => {
  Object.assign(s.voices[1]!, { source, level: 0.8, beat: 0, motion: 0 });
  s.echo.level = 0; s.space.level = 0; s.glide = 0;
};
/** Strongest frequency around `near`, in cents from it. */
export function cents(x: Float32Array, near: number, step = 10) {
  let best = 0, top = -1;
  for (let c = -150; c <= 150; c += step) {
    const k = 2 * Math.cos((2 * Math.PI * near * 2 ** (c / 1200)) / SR);
    let a = 0, b = 0;
    for (let i = 0; i < x.length; i++) { const y = x[i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length)) + k * a - b; b = a; a = y; }
    const p = a * a + b * b - k * a * b;
    if (p > top) { top = p; best = c; }
  }
  return best;
}
export { v };
