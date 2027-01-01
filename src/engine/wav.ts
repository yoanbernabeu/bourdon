// 24-bit stereo WAV, written as the sound comes.
export const FRAME = 6;   // bytes

export function pack(l: Float32Array, r: Float32Array, frames: number, out: Uint8Array, at: number) {
  for (let i = 0; i < frames; i++) {
    for (const x of [l[i]!, r[i]!]) {
      const v = Math.round(Math.max(-1, Math.min(1, x)) * 8388607);
      out[at++] = v; out[at++] = v >> 8; out[at++] = v >> 16;
    }
  }
}
export function header(rate: number, bytes: number) {
  const b = new Uint8Array(44), d = new DataView(b.buffer);
  const word = (at: number, s: string) => [...s].forEach((c, i) => { b[at + i] = c.charCodeAt(0); });
  word(0, 'RIFF'); d.setUint32(4, 36 + bytes, true); word(8, 'WAVEfmt ');
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true);
  d.setUint32(24, rate, true); d.setUint32(28, rate * FRAME, true); d.setUint16(32, FRAME, true); d.setUint16(34, 24, true);
  word(36, 'data'); d.setUint32(40, bytes, true);
  return b;
}
