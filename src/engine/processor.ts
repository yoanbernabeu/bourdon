// Runs the engine on the browser's audio thread, and hands the sound over while a recording runs.
import { Reel, type Answer, type Mirror, type ToEngine } from '../app/reel.ts';
import type { Meters } from './settings.ts';
import { FRAME, pack } from './wav.ts';

declare const sampleRate: number;
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, processor: unknown): void;

export type FromEngine = Meters | Answer | Mirror | { ended: number; off: boolean } | { pcm: Uint8Array<ArrayBuffer>; last: boolean };

registerProcessor('bourdon', class extends AudioWorkletProcessor {
  reel = new Reel(sampleRate);
  frames = 0;
  tape: Uint8Array<ArrayBuffer> | null = null;
  written = 0;
  constructor() {
    super();
    this.reel.onEnd = (ended, off) => { this.show(); this.port.postMessage({ ended, off } satisfies FromEngine); };
    this.port.onmessage = ({ data }: MessageEvent<ToEngine>) => {
      if (!('record' in data)) { const answer = this.reel.receive(data); if (answer) this.port.postMessage(answer satisfies FromEngine); }
      else if (data.record) { this.tape = this.blank(); this.written = 0; }
      else { this.hand(true); this.tape = null; }
    };
  }
  show() { const m = this.reel.mirror(); if (m) this.port.postMessage(m satisfies FromEngine); }
  blank() { return new Uint8Array(FRAME * 128 * 200); }   // about half a second
  hand(last: boolean) {
    const pcm = this.tape ? this.tape.slice(0, this.written) : new Uint8Array(0);
    this.port.postMessage({ pcm, last } satisfies FromEngine, [pcm.buffer]);
    this.written = 0;
  }
  process(_: Float32Array[][], outputs: Float32Array[][]) {
    const [l, r] = outputs[0]!;
    this.reel.process(l!, r!, l!.length);
    if (this.tape) {
      if (this.written + l!.length * FRAME > this.tape.length) this.hand(false);
      pack(l!, r!, l!.length, this.tape, this.written);
      this.written += l!.length * FRAME;
    }
    if ((this.frames += l!.length) > sampleRate / 30) { this.frames = 0; this.port.postMessage(this.reel.engine.meters() satisfies FromEngine); this.show(); }
    return true;
  }
});
