import type { DrumLines } from './patterns.ts';

// What the sound engine needs to know, in plain units. Sent whole to the audio thread at every change.
export const VOICES = 6;
export const SOURCES = ['Saw', 'Organ', 'String', 'Air', 'Bowl', 'Reed', 'Choir', 'Hum'] as const;
/** What the movement of a voice acts upon. */
export const MOVES = ['Color', 'Level', 'Pan', 'Pitch', 'Body', 'Fold', 'Vowel'] as const;

export interface VoiceSettings {
  source: number;   // index in SOURCES
  semis: number;    // pitch above C2, fractional in just intonation
  beat: number;     // Hz between the two layers
  body: number; color: number; motion: number;   // 0..1
  space: number; echo: number;                   // sends, 0..1
  moves: number;    // index in MOVES
  rate: number;     // turns per second
  cycle: number;    // sixteenths per turn when it follows the tempo, else 0
  depth: number;    // 0..1
  level: number;    // fader position, 0..1
  open: boolean;    // neither muted nor silenced by a solo
  swell: boolean;
}

export interface HitSettings {
  every: number;    // sixteenths between two strikes; -1 plays the grid
  offset: number;   // sixteenths after the beat
  tune: number;     // semitones
  tone: number; decay: number; level: number;   // 0..1
  open: boolean;
  hit: boolean;     // struck by hand when it turns true
}
export interface BeatSettings {
  tempo: number;    // beats per minute
  chance: number;   // 0..1
  drums: DrumLines; // the grid
  root: number;     // semitones above C2
  sub: { divide: number; every: number; offset: number; tone: number; decay: number; level: number; open: boolean; hit: boolean };   // every 0 = held
  hits: HitSettings[];   // kick, tom, metal, noise
  pulse: { every: number; offset: number; shape: number; duck: number; depth: number; double: boolean };
}

/** The stabs of the Skank page. */
export const STABS = ['Piano', 'Organ', 'Razor', 'Square', 'Acid', 'Dub chord'] as const;
export interface SkankSettings {
  chord: number[];  // semitones above C2, in any octave
  length: number;   // times the length of each sound
  echo: EngineSettings['echo'];   // their own
  spring: { decay: number; drip: number; tone: number; level: number; crash: boolean };   // drip: 0..1
  stabs: { rhythm: number; tone: number; echo: number; mod: number; rate: number; depth: number; level: number; open: boolean; hit: boolean }[];   // rhythm: index in FIGURES; mod: index in MODS; rate: turns per second; hit: thrown by hand when it turns true
}

/** A note the drones move to. `shift`: semitones from the root; `length`: sixteenths; `slot`: its place on the screen. */
export interface NoteStep { slot: number; shift: number; length: number }

export interface EngineSettings {
  notes: NoteStep[];   // played in turn; none: the root stays
  voices: VoiceSettings[];
  beats: BeatSettings;
  skanks: SkankSettings;
  drive: number;    // 0..1
  cross: number;    // 0..1, how much each voice shakes the next one
  master: number;
  glide: number;    // seconds
  drift: number;    // seconds per cycle
  fade: number;     // seconds
  echo: { time: number; feedback: number; tone: number; level: number; hold: boolean; double: boolean };
  space: { decay: number; shimmer: number; tone: number; level: number; freeze: boolean; bloom: boolean };
}

/** Where the engine stands, apart from its settings: what a replay must find again. */
export interface Pose { position: number; turns: number[]; gate: number; open: number[] }   // position: sixteenths; turns: of each movement; open: fade of each voice

export interface Meters { voices: number[]; moves: number[]; echo: number; space: number; peak: number; beats: number[]; skanks: number[]; dub: number; spring: number; pulse: number; beat: number; position: number; note: number }   // moves: where each voice's movement stands, -1..1; pulse: how far the drones are pushed back; beat: 0..1 within the current beat; position: sixteenths since the start; note: slot being played, or -1
