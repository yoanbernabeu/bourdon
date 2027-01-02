// Runs the engine on the browser's audio thread, and hands the sound over while a recording runs.
import { Engine } from './engine.ts';
import type { Key } from './keys.ts';
import type { EngineSettings, Meters } from './settings.ts';
import { FRAME, pack } from './wav.ts';

declare const sampleRate: number;
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, processor: unknown): void;

export type ToEngine = { settings: EngineSettings } | { play: boolean } | { panic: true } | { record: boolean } | { piano: Key[] };
export type FromEngine = Meters | { pcm: Uint8Array<ArrayBuffer>; last: boolean };

registerProcessor('bourdon', class extends AudioWorkletProcessor {
  engine = new Engine(sampleRate);
  frames = 0;
  tape: Uint8Array<ArrayBuffer> | null = null;
  written = 0;
  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<ToEngine>) => {
      if ('settings' in data) this.engine.set(data.settings);
      else if ('play' in data) this.engine.play(data.play);
      else if ('panic' in data) this.engine.panic();
      else if ('piano' in data) this.engine.load(data.piano);
      else if (data.record) { this.tape = this.blank(); this.written = 0; }
      else { this.hand(true); this.tape = null; }
    };
  }
  blank() { return new Uint8Array(FRAME * 128 * 200); }   // about half a second
  hand(last: boolean) {
    const pcm = this.tape ? this.tape.slice(0, this.written) : new Uint8Array(0);
    this.port.postMessage({ pcm, last } satisfies FromEngine, [pcm.buffer]);
    this.written = 0;
  }
  process(_: Float32Array[][], outputs: Float32Array[][]) {
    const [l, r] = outputs[0]!;
    this.engine.process(l!, r!, l!.length);
    if (this.tape) {
      if (this.written + l!.length * FRAME > this.tape.length) this.hand(false);
      pack(l!, r!, l!.length, this.tape, this.written);
      this.written += l!.length * FRAME;
    }
    if ((this.frames += l!.length) > sampleRate / 30) { this.frames = 0; this.port.postMessage(this.engine.meters() satisfies FromEngine); }
    return true;
  }
});
