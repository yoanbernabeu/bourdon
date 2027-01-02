import pianoUrl from '../assets/piano.flac?url';
import { cutPiano } from '../engine/keys.ts';
import type { EngineSettings, Meters } from '../engine/settings.ts';
import type { FromEngine } from '../engine/processor.ts';
import type { Answer, Change, Mirror, Part, ToEngine } from './reel.ts';
import processorUrl from '../engine/processor.ts?worker&url';
import { FRAME, header } from '../engine/wav.ts';

/** On a phone: heard even when the ring switch is on silent (Safari), and room enough not to crackle. */
const PHONE = matchMedia('(pointer: coarse)').matches;
/** The recorded piano of the skanks, for an engine at this rate. */
export async function decodePiano(rate: number) {
  const file = await fetch(pianoUrl); if (!file.ok) throw new Error(String(file.status));
  const x = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await file.arrayBuffer());
  return cutPiano(x.getChannelData(0), x.getChannelData(1));
}
const MAX_BYTES = 4e9;   // a WAV file cannot be larger: about four hours

/** The engine on the audio thread. Needs a click before it can start (browser rule). */
export class Audio {
  onMeters: (m: Meters) => void = () => {};
  /** The recording reached the largest size a file can have. */
  onTapeEnd: () => void = () => {};
  /** When a gesture was heard, for the take being recorded. */
  onAnswer: (a: Answer) => void = () => {};
  /** Where a replay is, and where its controls are. */
  onReplay: (m: Mirror) => void = () => {};
  /** It is over; `off`: in silence. */
  onReplayEnd: (run: number, off: boolean) => void = () => {};
  private context: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private stopping = 0;
  private tape: { parts: Blob[]; loose: Uint8Array<ArrayBuffer>[]; bytes: number; done: (file: Blob) => void; file: Promise<Blob> } | null = null;

  async start(settings: EngineSettings) {
    clearTimeout(this.stopping);
    if (!this.node) {
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
      const context = new AudioContext({ latencyHint: PHONE ? 'balanced' : 'interactive' });
      void context.resume();   // Safari wants it asked within the tap, before any wait
      try {
        await context.audioWorklet.addModule(processorUrl);
      } catch (error) { void context.close(); throw error; }
      this.context = context;
      this.node = new AudioWorkletNode(context, 'bourdon', { numberOfInputs: 0, outputChannelCount: [2] });
      this.node.port.onmessage = ({ data }: MessageEvent<FromEngine>) => {
        if ('pcm' in data) this.collect(data.pcm, data.last);
        else if ('mark' in data || 'captured' in data || 'dubbed' in data) this.onAnswer(data);
        else if ('tape' in data) this.onReplay(data);
        else if ('ended' in data) this.onReplayEnd(data.ended, data.off);
        else this.onMeters(data);
      };
      this.node.connect(context.destination);
    }
    await this.context!.resume();
    this.send({ settings });
    this.send({ play: true });
  }
  stop() {
    this.send({ play: false });
    this.stopping = window.setTimeout(async () => { await this.tape?.file; void this.context?.suspend(); }, 800);   // after the fade
  }
  /** After a call or a locked screen, a phone leaves the sound suspended. */
  wake() { if (this.context && this.context.state !== 'running') void this.context.resume(); }
  set(settings: EngineSettings, mark?: number) { this.send({ settings, mark }); }
  panic(mark?: number) { this.send({ panic: true, mark }); }
  get rate() { return this.context!.sampleRate; }
  capture(on: boolean) { this.send({ capture: on }); }
  /** Plays takes again, in place of the sound. Null: gives the sound back to the page. */
  replay(parts: Part[] | null, run = 0, at = 0, part = '', master = 0) { this.send(parts ? { replay: parts, run, at, part, master } : { replay: null }); }
  /** The playlist has changed while it plays. Only the new takes go along. */
  parts(parts: Extract<ToEngine, { parts: unknown }>['parts']) { this.send({ parts }); }
  /** The next take of the playlist, or this one. */
  next(part: string | null = null) { this.send({ next: part }); }
  hold(change: Change) { this.send({ hold: change }); }
  /** Gives controls back to the take. Null: all of them. */
  back(ids: string[] | null = null) { this.send({ back: ids }); }
  /** Writes what the player does over the take, until told otherwise; then it comes as an answer. */
  dub(on: boolean) { this.send({ dub: on }); }

  private piano = false;
  /** Brings the recorded piano of the skanks. Without a network the computed one goes on playing. */
  async loadPiano() {
    if (this.piano || !this.context) return;
    this.piano = true;
    try {
      this.send({ piano: await decodePiano(this.context.sampleRate) });
    } catch (error) { this.piano = false; console.warn('The recorded piano could not be loaded', error); }
  }

  /** Seconds recorded so far, null when not recording. */
  get recorded() { return this.tape && this.tape.bytes / FRAME / this.context!.sampleRate; }
  record() {
    if (this.tape || !this.node) return;
    let done!: (file: Blob) => void;
    const file = new Promise<Blob>((resolve) => { done = resolve; });
    this.tape = { parts: [], loose: [], bytes: 0, done, file };
    this.send({ record: true });
  }
  /** Ends the recording and gives the WAV file. */
  finish(): Promise<Blob> | null { if (this.tape) this.send({ record: false }); return this.tape?.file ?? null; }

  private collect(pcm: Uint8Array<ArrayBuffer>, last: boolean) {
    const t = this.tape;
    if (!t) return;
    t.loose.push(pcm); t.bytes += pcm.length;
    if (last || t.loose.length >= 60) { t.parts.push(new Blob(t.loose)); t.loose = []; }   // blobs can leave the memory for the disk
    if (last) {
      this.tape = null;
      t.done(new Blob([header(this.context!.sampleRate, t.bytes), ...t.parts], { type: 'audio/wav' }));
    } else if (t.bytes > MAX_BYTES) this.onTapeEnd();
  }
  private send(message: ToEngine) { this.node?.port.postMessage(message); }
}
