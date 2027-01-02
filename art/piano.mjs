// The piano of the skanks: the first instants of thirteen notes of the Salamander Grand Piano V3, one behind the other.
// Recorded by Alexander Holm on a Yamaha C5, CC BY 3.0, https://archive.org/details/SalamanderGrandPianoV3
// Usage, with ffmpeg: npm pack @audio-samples/piano-velocity13, unpack it, then node art/piano.mjs package/audio
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const NAMES = ['A2', 'C3', 'D#3', 'F#3', 'A3', 'C4', 'D#4', 'F#4', 'A4', 'C5', 'D#5', 'F#5', 'A5'], SR = 48000, SLOT = 0.6 * SR;   // as in src/engine/keys.ts
const out = new Float32Array(2 * SLOT * NAMES.length);
NAMES.forEach((name, k) => {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', join(process.argv[2], `${name}v13.ogg`), '-t', '2', '-ar', SR, '-ac', 2, '-f', 'f32le', '-'], { maxBuffer: 1e8 });
  const x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), top = x.reduce((m, y) => Math.max(m, Math.abs(y)), 0);
  const from = Math.max(0, (x.findIndex((y) => Math.abs(y) > 0.06 * top) >> 1) - 48);   // a millisecond before the hammer lands
  let power = 0; for (let i = 0; i < 0.12 * SR; i++) power += (x[2 * (from + i)] ** 2 + x[2 * (from + i) + 1] ** 2) / 2;
  const gain = 0.16 / Math.sqrt(power / (0.12 * SR));
  for (let i = 0; i < SLOT; i++) { const edge = Math.min(1, i / 40, (SLOT - i) / 2400); for (let c = 0; c < 2; c++) out[2 * (k * SLOT + i) + c] = gain * edge * (x[2 * (from + i) + c] ?? 0); }
  console.log(name, `starts at ${((1000 * from) / SR).toFixed(1)} ms, gain ${gain.toFixed(2)}, peak ${(gain * top).toFixed(2)}`);
});
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', SR, '-ac', 2, '-i', '-', '-sample_fmt', 's16', '-compression_level', '12', '-map_metadata', '-1', 'src/assets/piano.flac'], { input: Buffer.from(out.buffer) });
