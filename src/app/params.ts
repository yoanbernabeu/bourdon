// Every control of the instrument: its range, its text, its default. Values are stored as 0..1 positions.
import { Drums } from './drums.ts';
import { MODS } from '../engine/dub.ts';
import { FIGURES } from '../engine/patterns.ts';
import { MOVES, SOURCES, STABS, VOICES, type EngineSettings, type HitSettings } from '../engine/settings.ts';

export interface Param {
  id: string;
  label: string;
  def: number;                       // position
  plain: (position: number) => number;
  position: (plain: number) => number;   // the other way round
  text: (plain: number) => string;
  steps?: number;                    // number of detents
  momentary?: boolean;               // never saved
}

export const ROOTS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const INTERVALS = [
  { name: 'Unison', ratio: 1, equal: 0 },
  { name: 'Major 2nd', ratio: 9 / 8, equal: 2 },
  { name: 'Minor 3rd', ratio: 6 / 5, equal: 3 },
  { name: 'Major 3rd', ratio: 5 / 4, equal: 4 },
  { name: 'Fourth', ratio: 4 / 3, equal: 5 },
  { name: 'Fifth', ratio: 3 / 2, equal: 7 },
  { name: 'Major 6th', ratio: 5 / 3, equal: 9 },
  { name: 'Harm. 7th', ratio: 7 / 4, equal: 10 },
];

// How often a sound of the Kit page strikes, in sixteenths, and how late after the beat.
export const EVERY: readonly (readonly [number, string, number?])[] = [
  [32, '8 beats'], [28, '7 beats'], [24, '6 beats'], [20, '5 beats'], [16, '4 beats'], [12, '3 beats'], [8, '2 beats'], [8, 'Backbeat', 4], [7, '7/16'],
  [6, '3/8'], [5, '5/16'], [4, '1 beat'], [4, 'Offbeat', 2], [3, '3/16'], [2, '1/8'], [1, '1/16'], [-1, 'Grid'],
];
/** Written with every save. Raise it when the detents of a choice move, and teach `upgrade` the former ones. */
export const EDITION = 5;
/** Older saves: there were four sources, then eight. */
export function upgrade(values: Record<string, unknown>, edition: unknown) {
  if (edition === EDITION) return values;
  const out = edition === 4 || edition === 3 ? { ...values } : paces(values, edition);
  for (let i = 0; i < VOICES; i++) { const id = `v${i + 1}.source`, x = out[id]; if (typeof x === 'number') out[id] = Math.round(3 * x) / (SOURCES.length - 1); }
  return out;
}
/** Older still: the detents of EVERY have moved twice, when Backbeat and Offbeat came, then Grid. */
function paces(values: Record<string, unknown>, edition: unknown) {
  const out = edition === 2 ? { ...values } : first(values);
  for (let strip = 1; strip <= 5; strip++) {
    const id = `b${strip}.every`, x = out[id], held = strip === 1 ? 1 : 0;
    if (typeof x === 'number') out[id] = Math.round(x * (15 + held)) / (16 + held);
  }
  return out;
}
function first(values: Record<string, unknown>) {
  const out = { ...values };
  for (let strip = 1; strip <= 6; strip++) {
    const id = `b${strip}.every`, x = out[id], held = strip === 1 ? 1 : 0;
    if (typeof x !== 'number') continue;
    const old = Math.round(x * (13 + held)) - held;   // index in the former list of 14
    out[id] = old < 0 ? 0 : (old + (old >= 7 ? 1 : 0) + (old >= 11 ? 1 : 0) + held) / (15 + held);
  }
  return out;
}
/** Strips 1 to 6 of the Kit page. */
export const BEATS = ['Sub', 'Kick', 'Tom', 'Metal', 'Noise', 'Pulse'] as const;
export const b = (strip: number, name: string) => `b${strip + 1}.${name}`;

/** Strips 1 to 6 of the Skank page, and the chords they strike: pure ratios, then tempered semitones. */
export const k = (strip: number, name: string) => `k${strip + 1}.${name}`;
export const CHORDS: readonly (readonly [name: string, pure: number[], equal: number[]])[] = [
  ['Fifth', [1, 3 / 2], [0, 7]], ['Minor', [1, 6 / 5, 3 / 2], [0, 3, 7]], ['Minor 7', [1, 6 / 5, 3 / 2, 9 / 5], [0, 3, 7, 10]],
  ['Minor 9', [6 / 5, 3 / 2, 9 / 5, 9 / 4], [3, 7, 10, 14]], ['Sus 4', [1, 4 / 3, 3 / 2], [0, 5, 7]], ['Major', [1, 5 / 4, 3 / 2], [0, 4, 7]],
];

/** Times of the echo of the skanks, in sixteenths. */
export const DUB_TIMES: readonly (readonly [number, string])[] = [[1, '1/4 beat'], [2, '1/2 beat'], [3, '3/4 beat'], [4, '1 beat'], [6, '1½ beats'], [8, '2 beats']];

/** The notes the drones move to, in turn: semitones above the root, and length in beats. */
export const SLOTS = 8;
export const BEATS_LONG = [0, 1, 2, 3, 4, 6, 8, 12, 16, 32];
export const c = (slot: number, name: string) => `c${slot + 1}.${name}`;

const pct = (v: number) => String(Math.round(v * 100));
const secs = (v: number) => (v < 10 ? `${v.toFixed(1)} s` : `${Math.round(v)} s`);
const hz = (v: number) => (v < 1000 ? `${Math.round(v)} Hz` : `${(v / 1000).toFixed(1)} kHz`);

export const params = new Map<string, Param>();
const add = (p: Param) => { params.set(p.id, p); };
const amount = (id: string, label: string, def: number) => add({ id, label, def, plain: (x) => x, position: (x) => x, text: pct });
const curve = (id: string, label: string, max: number, power: number, def: number, text: Param['text']) =>
  add({ id, label, def: (def / max) ** (1 / power), position: (x) => (x / max) ** (1 / power), plain: (x) => max * x ** power, text });
const log = (id: string, label: string, min: number, max: number, def: number, text: Param['text']) =>
  add({ id, label, def: Math.log(def / min) / Math.log(max / min), position: (x) => Math.log(x / min) / Math.log(max / min), plain: (x) => min * (max / min) ** x, text });
const choice = (id: string, label: string, names: readonly string[], def: number) =>
  add({ id, label, def: def / (names.length - 1), steps: names.length, position: (x) => x / (names.length - 1), plain: (x) => Math.round(x * (names.length - 1)), text: (v) => names[v]! });
const flag = (id: string, label: string, momentary = false) =>
  add({ id, label, def: 0, steps: 2, momentary, position: (x) => x, plain: (x) => (x >= 0.5 ? 1 : 0), text: (v) => (v ? 'On' : 'Off') });

// Root, fifth and octaves: any fader sounds right with any other.
const START = [
  { octave: -1, interval: 0, source: 2, color: 0.42 },
  { octave: 0, interval: 0, source: 0, color: 0.4 },
  { octave: 0, interval: 5, source: 1, color: 0.5 },
  { octave: 1, interval: 0, source: 0, color: 0.45 },
  { octave: 1, interval: 5, source: 2, color: 0.55 },
  { octave: 2, interval: 0, source: 3, color: 0.7 },
];
export const v = (voice: number, name: string) => `v${voice + 1}.${name}`;

for (let i = 0; i < VOICES; i++) {
  const s = START[i]!;
  amount(v(i, 'level'), 'Level', 0);
  amount(v(i, 'color'), 'Color', s.color);
  amount(v(i, 'motion'), 'Motion', 0.35);
  amount(v(i, 'space'), 'Space', 0.4);
  choice(v(i, 'interval'), 'Interval', INTERVALS.map((x) => x.name), s.interval);
  curve(v(i, 'beat'), 'Beat', 8, 2.5, 0.25 + 0.07 * i, (x) => `${x.toFixed(2)} Hz`);
  choice(v(i, 'octave'), 'Octave', ['−2', '−1', '0', '+1', '+2'], s.octave + 2);
  choice(v(i, 'source'), 'Source', SOURCES, s.source);
  amount(v(i, 'body'), 'Body', 0.5);
  amount(v(i, 'echo'), 'Echo', 0.15);
  choice(v(i, 'moves'), 'Moves', MOVES, 0);
  log(v(i, 'rate'), 'Rate', 0.01, 12, 0.06 * 1.3 ** i, (x) => (x < 1 ? secs(1 / x) : `${x.toFixed(1)} Hz`));
  amount(v(i, 'depth'), 'Depth', 0);
  flag(v(i, 'mute'), 'Mute'); flag(v(i, 'solo'), 'Solo'); flag(v(i, 'swell'), 'Swell', true);
}
// Ritual by default: a slow heart, skins and gongs that rarely fall together. Silent until a fader goes up.
const every = (strip: number, sixteenths: number) =>
  choice(b(strip, 'every'), 'Every', EVERY.slice(0, strip === 5 ? -1 : undefined).map((x) => x[1]), EVERY.findIndex((x) => x[0] === sixteenths));
for (let i = 0; i < BEATS.length; i++) {
  amount(b(i, 'level'), BEATS[i] === 'Pulse' ? 'Depth' : 'Level', 0);
  flag(b(i, 'mute'), 'Mute'); flag(b(i, 'solo'), 'Solo'); flag(b(i, 'hit'), 'Hit', true);
}
for (let i = 1; i <= 4; i++) add({ id: b(i, 'tune'), label: 'Tune', def: 0.5, steps: 25, position: (x) => (x + 12) / 24, plain: (x) => Math.round(24 * x) - 12, text: (x) => (x > 0 ? `+${x}` : x < 0 ? `−${-x}` : '0') });
choice('b1.divide', 'Divide', ['÷1', '÷2', '÷3', '÷4', '÷5', '÷6'], 3);
choice('b1.every', 'Every', ['Held', ...EVERY.map((x) => x[1])], 0);
amount('b1.tone', 'Tone', 0.4); amount('b1.decay', 'Decay', 0.5);
every(1, 16); amount('b2.tone', 'Punch', 0.12); amount('b2.decay', 'Decay', 0.45);
every(2, 12); amount('b3.tone', 'Tone', 0.3); amount('b3.decay', 'Decay', 0.6);
every(3, 28); amount('b4.tone', 'Tone', 0.15); amount('b4.decay', 'Decay', 0.75);
every(4, 6); amount('b5.tone', 'Tone', 0.7); amount('b5.decay', 'Decay', 0.35);
every(5, 8); amount('b6.shape', 'Shape', 0.3); amount('b6.duck', 'Duck', 0.4);
// Each stab waits with a rhythm of its own, so that two faders up already answer each other.
STABS.forEach((_, i) => {
  amount(k(i, 'level'), 'Level', 0);
  choice(k(i, 'rhythm'), 'Rhythm', FIGURES.map((x) => x[0]), FIGURES.findIndex((x) => x[0] === ['Backbeat', 'Bubble', 'Offbeat', 'Double', 'Tumble', 'Lone'][i]));
  amount(k(i, 'tone'), 'Tone', [0.6, 0.6, 0.55, 0.45, 0.5, 0.4][i]!);
  amount(k(i, 'echo'), 'Echo', [0.3, 0.2, 0.25, 0.15, 0.4, 0.8][i]!);
  flag(k(i, 'mute'), 'Mute'); flag(k(i, 'solo'), 'Solo'); flag(k(i, 'hit'), 'Throw', true);
  choice(k(i, 'mod'), 'Mod', MODS, 0);
  log(k(i, 'rate'), 'Rate', 0.05, 12, 0.35 * 1.17 ** i, (x) => (x < 1 ? secs(1 / x) : `${x.toFixed(1)} Hz`));
  amount(k(i, 'depth'), 'Depth', 0.7);
});
// Their own echo, which keeps the beat, and their own spring.
choice('dub.time', 'Time', DUB_TIMES.map((x) => x[1]), 2);
curve('dub.repeats', 'Repeats', 1.05, 1, 0.55, pct); log('dub.tone', 'Tone', 400, 9000, 2400, hz); amount('dub.level', 'Level', 0.7);
flag('dub.hold', 'Hold'); flag('dub.double', 'Double', true);
log('spring.decay', 'Decay', 0.5, 8, 2.4, secs); amount('spring.drip', 'Drip', 0.6); log('spring.tone', 'Tone', 600, 9000, 4000, hz); amount('spring.level', 'Level', 0.4);
flag('spring.mute', 'Mute'); flag('spring.crash', 'Crash', true);
choice('chord', 'Chord', CHORDS.map((x) => x[0]), 1); amount('chord.length', 'Length', 0.5);
flag('prog', 'Play the notes');
// Down a third, up a fourth, and home again; the other slots wait.
[[0, 4], [8, 4], [3, 2], [10, 2], [0, 0], [5, 0], [7, 0], [10, 0]].forEach(([note, beats], i) => {
  choice(c(i, 'note'), 'Note', ROOTS, note!); choice(c(i, 'beats'), 'Length', BEATS_LONG.map((x) => (x ? `${x} beats` : 'Off')), BEATS_LONG.indexOf(beats!));
});
add({ id: 'tempo', label: 'Tempo', def: (56 - 30) / 150, position: (x) => (x - 30) / 150, plain: (x) => 30 + 150 * x, text: (x) => `${Math.round(x)} BPM` });
amount('chance', 'Chance', 0);
amount('drive', 'Drive', 0);
amount('cross', 'Cross', 0);
log('echo.time', 'Time', 0.05, 3, 0.9, (x) => (x < 1 ? `${Math.round(x * 1000)} ms` : `${x.toFixed(2)} s`));
curve('echo.feedback', 'Repeats', 1.05, 1, 0.55, pct);
log('echo.tone', 'Tone', 400, 9000, 2500, hz);
amount('echo.level', 'Level', 0.6);
flag('echo.hold', 'Hold'); flag('echo.double', 'Double', true);
log('space.decay', 'Decay', 0.5, 60, 9, secs);
amount('space.shimmer', 'Shimmer', 0.2);
log('space.tone', 'Tone', 500, 12000, 7000, hz);
amount('space.level', 'Level', 0.6);
flag('space.freeze', 'Freeze'); flag('space.bloom', 'Bloom', true);
amount('master', 'Master', 0.8);
choice('root', 'Root', ROOTS, 0);
flag('equal', 'Equal tuning'); flag('sync', 'Movements in time');
curve('glide', 'Glide', 60, 2.5, 4, secs);
log('drift', 'Drift', 4, 300, 40, secs);
log('fade', 'Fade', 0.1, 30, 4, secs);
log('morph', 'Morph', 1, 180, 20, (x) => `${Math.round(x)} s`);

type Listener = (id: string, from: unknown) => void;

/** Holds every value and tells who changed it. */
export class Store {
  private values = new Map<string, number>();
  private listeners: Listener[] = [];
  /** The player's own drum pattern. Call `touch` after changing them. */
  drums = new Drums();
  touch(from?: unknown) { for (const l of this.listeners) l('drums', from); }
  constructor(saved: Record<string, unknown> = {}) {
    for (const p of params.values()) {
      const s = saved[p.id];
      this.values.set(p.id, !p.momentary && typeof s === 'number' && s >= 0 && s <= 1 ? s : p.def);
    }
  }
  get(id: string) { return this.values.get(id)!; }
  plain(id: string) { return params.get(id)!.plain(this.get(id)); }
  on(id: string) { return this.get(id) >= 0.5; }
  text(id: string) {
    if (/^v\d\.rate$/.test(id) && this.on('sync')) { const n = this.cycle(this.plain(id)) / 4; return n < 1 ? `1/${1 / n} beat` : `${n} beat${n > 1 ? 's' : ''}`; }
    return params.get(id)!.text(this.plain(id));
  }
  /** Sixteenths in a turn of a movement that follows the tempo: the closest of 1/4 beat, 1/2 beat, 1, 2, 4... 64 beats. */
  private cycle(rate: number) { return 4 * 2 ** Math.min(6, Math.max(-2, Math.round(Math.log2(this.plain('tempo') / 60 / rate)))); }
  set(id: string, position: number, from?: unknown) {
    const x = Math.min(1, Math.max(0, position));
    if (x === this.get(id)) return;
    this.values.set(id, x);
    for (const l of this.listeners) l(id, from);
  }
  toggle(id: string, from?: unknown) { this.set(id, this.on(id) ? 0 : 1, from); }
  reset(id: string, from?: unknown) { this.set(id, params.get(id)!.def, from); }
  subscribe(l: Listener) { this.listeners.push(l); }
  saved() { return Object.fromEntries([...this.values].filter(([id]) => !params.get(id)!.momentary)); }

  semis(voice: number) {
    const i = INTERVALS[this.plain(v(voice, 'interval'))]!;
    return this.plain('root') + 12 * (this.plain(v(voice, 'octave')) - 2) + (this.on('equal') ? i.equal : 12 * Math.log2(i.ratio));
  }
  /** Name of the closest note, as in "G2". */
  note(voice: number) {
    const n = Math.round(this.semis(voice)) + 24;   // C2 = 24 semitones above C0
    return ROOTS[((n % 12) + 12) % 12]! + Math.floor(n / 12);
  }
  /** Name of the note closest to the sub. */
  subNote() {
    const n = Math.round(this.plain('root') + 12 - 12 * Math.log2(this.plain('b1.divide') + 1)) + 24;
    return ROOTS[((n % 12) + 12) % 12]! + Math.floor(n / 12);
  }
  /** Same rule as the voices, within the five sounds of the Kit page. */
  beatHeard(strip: number) {
    const solo = [0, 1, 2, 3, 4].some((i) => this.on(b(i, 'solo')));
    return !this.on(b(strip, 'mute')) && (!solo || strip === 5 || this.on(b(strip, 'solo')));
  }
  /** Same rule again, within the six stabs. */
  skankHeard(strip: number) { return !this.on(k(strip, 'mute')) && (!STABS.some((_, i) => this.on(k(i, 'solo'))) || this.on(k(strip, 'solo'))); }
  /** Something is being heard in time: a strike, the pulse or a skank. */
  inTime() {
    return [0, 1, 2, 3, 4, 5].some((i) => this.get(b(i, 'level')) > 0 && this.beatHeard(i) && (i > 0 || this.plain('b1.every') > 0))
      || STABS.some((_, i) => this.get(k(i, 'level')) > 0 && this.skankHeard(i));
  }
  heard(voice: number) {
    const solo = Array.from({ length: VOICES }, (_, i) => this.on(v(i, 'solo'))).some(Boolean);
    return !this.on(v(voice, 'mute')) && (!solo || this.on(v(voice, 'solo')));
  }

  private notes() {
    const slots = this.on('prog') ? Array.from({ length: SLOTS }, (_, i) => i) : [];
    return slots.map((slot) => { const note = this.plain(c(slot, 'note')); return { slot, shift: note > 6 ? note - 12 : note, length: 4 * BEATS_LONG[this.plain(c(slot, 'beats'))]! }; }).filter((x) => x.length > 0);   // the shortest way there
  }

  settings(): EngineSettings {
    return {
      notes: this.notes(),
      voices: Array.from({ length: VOICES }, (_, i) => {
        const p = (name: string) => this.plain(v(i, name));
        return {
          source: p('source'), semis: this.semis(i), beat: p('beat'), body: p('body'), color: p('color'), motion: p('motion'),
          space: p('space'), echo: p('echo'), moves: p('moves'), rate: p('rate'), cycle: this.on('sync') ? this.cycle(p('rate')) : 0, depth: p('depth'), level: p('level'), open: this.heard(i), swell: this.on(v(i, 'swell')),
        };
      }),
      beats: {
        tempo: this.plain('tempo'), chance: this.plain('chance'), drums: this.drums.lines, root: this.plain('root'),
        sub: {
          divide: this.plain('b1.divide') + 1, every: this.plain('b1.every') ? EVERY[this.plain('b1.every') - 1]![0] : 0,
          offset: this.plain('b1.every') ? EVERY[this.plain('b1.every') - 1]![2] ?? 0 : 0, tone: this.plain('b1.tone'), decay: this.plain('b1.decay'), level: this.plain('b1.level'), open: this.beatHeard(0), hit: this.on('b1.hit'),
        },
        hits: [1, 2, 3, 4].map((i): HitSettings => ({
          every: EVERY[this.plain(b(i, 'every'))]![0], offset: EVERY[this.plain(b(i, 'every'))]![2] ?? 0, tune: this.plain(b(i, 'tune')), tone: this.plain(b(i, 'tone')), decay: this.plain(b(i, 'decay')),
          level: this.plain(b(i, 'level')), open: this.beatHeard(i), hit: this.on(b(i, 'hit')),
        })),
        pulse: { every: EVERY[this.plain('b6.every')]![0], offset: EVERY[this.plain('b6.every')]![2] ?? 0, shape: this.plain('b6.shape'), duck: this.plain('b6.duck'), depth: this.beatHeard(5) ? this.plain('b6.level') : 0, double: this.on('b6.hit') },
      },
      skanks: {
        chord: CHORDS[this.plain('chord')]![this.on('equal') ? 2 : 1].map((x) => this.plain('root') + (this.on('equal') ? x : 12 * Math.log2(x))), length: 0.3 * 11 ** this.plain('chord.length'),
        echo: { time: (15 * DUB_TIMES[this.plain('dub.time')]![0]) / this.plain('tempo'), feedback: this.plain('dub.repeats'), tone: this.plain('dub.tone'), level: this.plain('dub.level'), hold: this.on('dub.hold'), double: this.on('dub.double') },
        spring: { decay: this.plain('spring.decay'), drip: this.plain('spring.drip'), tone: this.plain('spring.tone'), level: this.on('spring.mute') ? 0 : this.plain('spring.level'), crash: this.on('spring.crash') },
        stabs: STABS.map((_, i) => ({ mod: this.plain(k(i, 'mod')), rate: this.plain(k(i, 'rate')), depth: this.plain(k(i, 'depth')), rhythm: this.plain(k(i, 'rhythm')), tone: this.plain(k(i, 'tone')), echo: this.plain(k(i, 'echo')), level: this.plain(k(i, 'level')), open: this.skankHeard(i), hit: this.on(k(i, 'hit')) })),
      },
      drive: this.plain('drive'), cross: this.plain('cross'),
      master: this.plain('master'), glide: this.plain('glide'), drift: this.plain('drift'), fade: this.plain('fade'),
      echo: { time: this.plain('echo.time'), feedback: this.plain('echo.feedback'), tone: this.plain('echo.tone'), level: this.plain('echo.level'), hold: this.on('echo.hold'), double: this.on('echo.double') },
      space: { decay: this.plain('space.decay'), shimmer: this.plain('space.shimmer'), tone: this.plain('space.tone'), level: this.plain('space.level'), freeze: this.on('space.freeze'), bloom: this.on('space.bloom') },
    };
  }
}
