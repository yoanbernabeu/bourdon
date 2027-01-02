// Eight scenes, ready to play, that the player can overwrite; and the slow crossing from one to the next.
import { BARS, LANES, STARTER, STEPS, type DrumLines } from '../engine/patterns.ts';
import { MOVES, SOURCES, VOICES } from '../engine/settings.ts';
import { valid } from './drums.ts';
import { EVERY, upgrade, INTERVALS, ROOTS, Store, b, params, v } from './params.ts';

export interface Scene { name: string; about: string; values: Record<string, number>; drums?: DrumLines }   // drums: without it, the grid stays as it is

// What the player's hands keep from one scene to the next. A frozen reverb can bridge two scenes.
const KEPT = new Set(['master', 'morph', 'echo.hold', 'space.freeze', 'dub.hold']);
export const ids = [...params.values()].filter((p) => !p.momentary && !KEPT.has(p.id)).map((p) => p.id);

/** The notes that follow each other: a scene that knows nothing of them leaves them as they are. */
const NOTES = /^(c\d|prog)\./;
export const capture = (store: Store) => Object.fromEntries(ids.map((id) => [id, store.get(id)]));
/** The instrument as it came, with nothing to hear: every level at zero. */
export const blank = () => Object.fromEntries(ids.map((id) => [id, id.endsWith('.level') ? 0 : params.get(id)!.def]));

// ---- The factory scenes -----------------------------------------------------------------------------------------

type Source = (typeof SOURCES)[number];
/** source, octave, interval, level, then what differs from the defaults (in plain units) */
type VoiceLine = [Source, number, string, number, Record<string, number>?];
type Strips = Partial<Record<'sub' | 'kick' | 'tom' | 'metal' | 'noise' | 'pulse', [number, Record<string, number | string>?]>>;
interface Recipe {
  name: string; about: string; root: string;
  voices: VoiceLine[];
  /** Brings the scenes to the same loudness: multiplies every fader. */
  trim?: number;
  /** Strips of the Kit page: level, then the rest. EVERY in sixteenths. */
  beats?: Strips;
  /** What it writes on the grid, one to four bars a line. Sounds left out are silent. */
  grid?: Partial<DrumLines>;
  more?: Record<string, number>;
}
const STRIP = { sub: 0, kick: 1, tom: 2, metal: 3, noise: 4, pulse: 5 };

/** Strips of the Kit page, as positions. */
function strips(beats: Strips) {
  const values: Record<string, number> = {};
  for (const [name, [level, rest = {}]] of Object.entries(beats)) {
    const strip = STRIP[name as keyof typeof STRIP];
    values[b(strip, 'level')] = level;
    for (const [k, x] of Object.entries(rest)) {
      const p = params.get(b(strip, k));
      if (!p) throw new Error(`unknown setting ${name} ${k}`);
      if (k !== 'every') { values[p.id] = p.position(x as number); continue; }
      const at = EVERY.findIndex((e) => (typeof x === 'string' ? e[1] === x : e[0] === x && !e[2]));   // the sub has "Held" (0) before the others
      if (at < 0 && !(strip === 0 && x === 0)) throw new Error(`no such pace, ${x}`);
      values[p.id] = p.position(strip === 0 ? at + 1 : at);
    }
  }
  return values;
}

/** The same values for someone already playing at `bpm`: their tempo stays, and the echo keeps its place in the beat.
 *  `near` picks the closest echo an octave of time away, so that a scene keeps its size. */
export function atTempo(values: Record<string, number>, bpm: number, near = false): Record<string, number> {
  const tempo = params.get('tempo')!, time = params.get('echo.time')!, out: Record<string, number> = { ...values, tempo: tempo.position(bpm) };
  if (!('echo.time' in values)) return out;
  let seconds = (time.plain(values['echo.time']!) * tempo.plain(values.tempo ?? tempo.def)) / bpm;
  const was = time.plain(values['echo.time']!);
  if (near) { while (seconds > was * 1.42) seconds /= 2; while (seconds < was / 1.42) seconds *= 2; }
  while (seconds > time.plain(1)) seconds /= 2;
  while (seconds < time.plain(0)) seconds *= 2;
  out['echo.time'] = time.position(seconds);
  return out;
}

function cook(r: Recipe): Scene {
  const values: Record<string, number> = Object.fromEntries(ids.map((id) => [id, params.get(id)!.def]));
  const put = (id: string, plain: number) => {
    const p = params.get(id);
    if (!p || !(id in values)) throw new Error(`${r.name}: unknown setting ${id}`);
    values[id] = p.position(plain);
  };
  put('root', ROOTS.indexOf(r.root));
  r.voices.forEach(([source, octave, interval, level, rest = {}], i) => {
    put(v(i, 'source'), SOURCES.indexOf(source)); put(v(i, 'octave'), octave + 2);
    put(v(i, 'interval'), INTERVALS.findIndex((x) => x.name === interval)); put(v(i, 'level'), level);
    for (const [k, x] of Object.entries(rest)) put(v(i, k), x);
  });
  for (let i = 1; i <= 4; i++) values[b(i, 'every')] = 1;   // the drums follow the grid
  Object.assign(values, strips(r.beats ?? {}));
  for (const [id, x] of Object.entries(r.more ?? {})) put(id, x);
  if (r.trim) for (const id of ids) if (/^[vb][1-6]\.level$/.test(id) && id !== 'b6.level') values[id] = Math.min(1, values[id]! * r.trim);
  for (const id of ids) if (NOTES.test(id)) delete values[id];   // the player's notes wait, switched off
  const drums = Object.fromEntries(LANES.map((lane) => { const x = r.grid?.[lane] ?? ['.'.repeat(STEPS)]; return [lane, Array.from({ length: BARS }, (_, i) => x[i % x.length]!)]; })) as DrumLines;
  return { name: r.name, about: r.about, values, drums };
}

/** What a voice moves, how many seconds a turn takes, and how much. */
const move = (what: (typeof MOVES)[number], seconds: number, depth: number) => ({ moves: MOVES.indexOf(what), rate: 1 / seconds, depth });

const RECIPES: Recipe[] = [
  {
    name: 'Cathedral', about: 'Organ pipes and a far choir in a vast stone room', root: 'D', trim: 1.2,
    voices: [
      ['Organ', -1, 'Unison', 0.72, { color: 0.45, space: 0.6, beat: 0.12 }], ['Organ', 0, 'Unison', 0.66, { color: 0.45, space: 0.7, beat: 0.2 }],
      ['Organ', 0, 'Fifth', 0.62, { color: 0.5, space: 0.7, beat: 0.27 }], ['Organ', 1, 'Major 3rd', 0.45, { color: 0.5, space: 0.8, beat: 0.35, motion: 0.6, ...move('Level', 21, 0.5) }],
      ['Choir', 1, 'Fifth', 0.48, { color: 0.6, space: 0.95, body: 0.3, motion: 0.6, ...move('Body', 33, 0.45) }], ['Choir', 2, 'Unison', 0.34, { color: 0.55, space: 1, body: 0.1, beat: 0.5, motion: 0.7 }],
    ],
    more: { 'space.decay': 22, 'space.level': 0.8, 'space.shimmer': 0.25, 'echo.level': 0.3, drift: 60 },
  },
  {
    name: 'Tanpura', about: 'Bowed strings over a shruti box, for a long raga', root: 'C♯', trim: 1.1,
    voices: [
      ['String', -1, 'Unison', 0.7, { color: 0.5, body: 0.6, beat: 0.3, ...move('Color', 28, 0.45) }], ['String', 0, 'Unison', 0.72, { color: 0.6, body: 0.75, beat: 0.45, echo: 0.3 }],
      ['String', 0, 'Fifth', 0.68, { color: 0.6, body: 0.75, beat: 0.6, echo: 0.3, ...move('Level', 17, 0.55) }], ['String', 1, 'Unison', 0.6, { color: 0.65, body: 0.85, beat: 0.8, motion: 0.6, ...move('Body', 9, 0.5) }],
      ['Reed', 0, 'Fifth', 0.42, { color: 0.42, body: 0.25, beat: 0.2, motion: 0.4 }], ['Air', 2, 'Unison', 0.35, { color: 0.7, space: 0.8, motion: 0.7, ...move('Pan', 14, 0.8) }],
    ],
    beats: { tom: [0.42, { tone: 0.45, decay: 0.55 }] },
    grid: { tom: ['9...............', '............8...', '........9.......', '................'] },
    more: { tempo: 66, 'space.decay': 7, 'echo.time': 0.68, 'echo.feedback': 0.5, chance: 0.25 },
  },
  {
    name: 'Ritual', about: 'A slow heart, low chanting and gongs in the dark', root: 'C',
    voices: [
      ['Saw', -1, 'Unison', 0.68, { color: 0.38, motion: 0.7, beat: 0.2, ...move('Fold', 26, 0.5) }], ['Choir', -1, 'Unison', 0.66, { color: 0.52, body: 0.3, space: 0.6, beat: 0.3, motion: 0.5, ...move('Body', 23, 0.5) }],
      ['Bowl', 0, 'Unison', 0.55, { color: 0.55, body: 0.6, motion: 0.7, space: 0.75, beat: 0.3 }], ['Air', 0, 'Fifth', 0.55, { color: 0.5, motion: 0.8, space: 0.8, ...move('Vowel', 18, 0.8) }],
      ['Saw', 0, 'Fifth', 0.42, { color: 0.36, motion: 0.8 }], ['Bowl', 1, 'Fifth', 0.32, { color: 0.6, body: 0.2, motion: 0.9, space: 1 }],
    ],
    beats: {
      sub: [0.55, { tone: 0.5 }], kick: [0.78, { tone: 0.1, decay: 0.4 }], tom: [0.66, { tone: 0.25, decay: 0.65 }],
      metal: [0.55, { tone: 0.1, decay: 0.85 }], pulse: [0, { duck: 0.45 }],
    },
    grid: {
      kick: ['9...............'], tom: ['9...........8...', '........9.......', '....8...........', '9...............'],
      metal: ['9...............', '............8...', '................', '........8.......'],
    },
    more: { cross: 0.35, tempo: 54, 'space.decay': 12, 'space.level': 0.7, chance: 0.2, drive: 0.15 },
  },
  {
    name: 'Deep sea', about: 'Pressure below, and something that sings far off', root: 'F', trim: 0.96,
    voices: [
      ['Organ', -1, 'Unison', 0.7, { color: 0.36, motion: 0.6, beat: 0.08 }], ['Saw', -1, 'Fifth', 0.5, { color: 0.3, motion: 0.9, beat: 0.1, ...move('Color', 37, 0.6) }],
      ['Air', 0, 'Unison', 0.6, { color: 0.4, motion: 0.9, space: 0.8, body: 0.6 }], ['Air', 1, 'Major 2nd', 0.45, { color: 0.55, motion: 0.9, space: 1, body: 0.8, ...move('Pan', 19, 0.9) }],
      ['Choir', 1, 'Fifth', 0.36, { color: 0.45, body: 0.05, motion: 0.9, space: 1, echo: 0.5, beat: 0.15, ...move('Pitch', 31, 0.6) }], ['Bowl', 1, 'Unison', 0.3, { color: 0.55, body: 0.05, motion: 1, space: 1, echo: 0.5 }],
    ],
    beats: { sub: [0.54, { tone: 0.35 }], noise: [0.42, { tone: 0.35, decay: 1 }] },
    grid: { noise: ['9...............', '................'] },
    more: { tempo: 40, cross: 0.35, drift: 90, 'space.decay': 30, 'space.level': 0.85, 'space.shimmer': 0.4, 'space.tone': 5000, chance: 0.3 },
  },
  {
    name: 'Machine room', about: 'Drone techno: a steady kick beside a transformer', root: 'A', trim: 0.8,
    voices: [
      ['Hum', -1, 'Unison', 0.72, { color: 0.6, motion: 0.5, beat: 0.5, space: 0.3, body: 0.6, ...move('Body', 7.6, 0.6) }], ['Saw', 0, 'Unison', 0.62, { color: 0.55, motion: 0.7, beat: 0.9, space: 0.4, body: 0.7, ...move('Color', 3.8, 0.45) }],
      ['Saw', 0, 'Fifth', 0.5, { color: 0.5, motion: 0.8, beat: 1.3, space: 0.5, body: 0.7, ...move('Pan', 7.6, 0.8) }], ['Bowl', 1, 'Unison', 0.42, { color: 0.6, body: 0.9, echo: 0.45, space: 0.6 }],
      ['Air', 1, 'Harm. 7th', 0.45, { motion: 0.8, space: 0.7, ...move('Vowel', 15, 0.8) }], ['Saw', 1, 'Unison', 0, {}],
    ],
    beats: {
      sub: [0.5, { every: 0, tone: 0.55 }], kick: [0.82, { tone: 0.65, decay: 0.42 }], tom: [0.42, { tone: 0.88, decay: 0.2 }],
      metal: [0.42, { tone: 0.55, decay: 0.45 }], noise: [0.6, { tone: 0.9, decay: 0.12 }], pulse: [0.25, { every: 4, shape: 0.1, duck: 0.8 }],
    },
    grid: { ...STARTER, sub: ['................'] },
    more: { sync: 1, tempo: 126, cross: 0.4, drive: 0.35, 'space.decay': 4, 'space.level': 0.5, 'echo.time': 0.369, 'echo.feedback': 0.6, chance: 0.12, drift: 25, fade: 2 },
  },
  {
    name: 'Solar wind', about: 'Breath, far voices and shimmer, no floor', root: 'E', trim: 1.2,
    voices: [
      ['Air', 0, 'Unison', 0.68, { color: 0.55, body: 0.75, motion: 0.8, space: 0.8, ...move('Vowel', 24, 0.8) }], ['Air', 0, 'Fifth', 0.62, { color: 0.6, body: 0.8, motion: 0.9, space: 0.8 }],
      ['Air', 1, 'Unison', 0.6, { color: 0.65, body: 0.85, motion: 0.9, space: 0.9, ...move('Vowel', 37, 0.9) }], ['Choir', 1, 'Major 3rd', 0.42, { color: 0.65, body: 0.45, motion: 1, space: 1, ...move('Body', 29, 0.6) }],
      ['Air', 2, 'Major 2nd', 0.45, { color: 0.8, body: 0.9, motion: 1, space: 1, echo: 0.5 }], ['Bowl', 2, 'Unison', 0.28, { color: 0.6, body: 0, motion: 1, space: 1, echo: 0.5 }],
    ],
    more: { cross: 0.3, drift: 30, 'space.decay': 26, 'space.level': 0.85, 'space.shimmer': 0.55, 'space.tone': 8000, 'echo.time': 1.4 },
  },
  {
    name: 'Iron rain', about: 'Bells and sheet metal that never fall twice the same way', root: 'G', trim: 1.24,
    voices: [
      ['String', -1, 'Unison', 0.62, { color: 0.4, beat: 0.2 }], ['Bowl', 0, 'Unison', 0.58, { color: 0.6, body: 0.5, beat: 0.35, space: 0.6 }],
      ['Bowl', 0, 'Fourth', 0.46, { color: 0.6, body: 0.85, beat: 0.4, space: 0.6, motion: 0.7 }], ['Air', 1, 'Unison', 0.45, { motion: 0.8, space: 0.8, ...move('Vowel', 11, 0.7) }],
      ['Bowl', 1, 'Fifth', 0.38, { color: 0.65, body: 0.15, motion: 0.7, echo: 0.4, ...move('Pan', 6, 0.9) }], ['Air', 2, 'Fifth', 0.25, { motion: 1, space: 1 }],
    ],
    beats: {
      tom: [0.54, { tone: 0.5, decay: 0.45 }], metal: [0.72, { tone: 0.75, decay: 0.55 }], noise: [0.48, { tone: 0.8, decay: 0.3 }],
    },
    grid: {   // threes, fives and sevens; soft enough for Chance to leave some out
      tom: ['6...........5...', '........6.......', '....5...........', '6...........5...'],
      metal: ['6....5....6....5', '....6....5....6.', '...5....6....5..', '..6....5....6...'],
      noise: ['6......5......6.', '.....5......6...', '...5......6.....', '.5......6......5'],
    },
    more: { tempo: 72, cross: 0.45, chance: 0.6, 'echo.time': 0.625, 'echo.feedback': 0.7, 'echo.level': 0.75, 'space.decay': 10 },
  },
  {
    name: 'Night train', about: 'Drones chopped into wheels, and a far harmonica', root: 'A♯', trim: 1.12,
    voices: [
      ['Hum', -1, 'Unison', 0.74, { color: 0.55, body: 0.55, beat: 0.3 }], ['Saw', 0, 'Unison', 0.64, { color: 0.48, beat: 0.5, echo: 0.3 }],
      ['Saw', 0, 'Minor 3rd', 0.5, { color: 0.45, beat: 0.6, echo: 0.3, ...move('Color', 2.5, 0.5) }], ['Saw', 0, 'Fifth', 0.52, { color: 0.5, beat: 0.7, echo: 0.35 }],
      ['Reed', 1, 'Unison', 0.4, { color: 0.55, body: 0.65, echo: 0.4, space: 0.6 }], ['Reed', 1, 'Harm. 7th', 0.34, { color: 0.55, body: 0.7, motion: 0.7, space: 0.8, echo: 0.4, ...move('Level', 10, 0.8) }],
    ],
    beats: {
      sub: [0.55, { every: 'Grid', tone: 0.5 }], kick: [0.68, { tone: 0.35, decay: 0.35 }], noise: [0.42, { tone: 0.75, decay: 0.2 }],
      metal: [0.3, { tone: 0.3, decay: 0.7 }], pulse: [0.75, { every: 4, shape: 0.7, duck: 0.4 }],
    },
    grid: {
      sub: ['9.....8.....8...'], kick: ['9.......9.......'], noise: ['9..7..7.9..7..7.'],
      metal: ['9...............', '................'],
    },
    more: { sync: 1, tempo: 96, drive: 0.2, 'echo.time': 0.469, 'echo.feedback': 0.55, 'space.decay': 6, chance: 0.1 },
  },
];
export const FACTORY = RECIPES.map(cook);

// ---- The player's scenes ----------------------------------------------------------------------------------------

/** Slots hold the player's scene, or null for the factory one. */
export class Scenes {
  /** A scene that came by a link and is being played, in no slot yet. */
  guest: Scene | null = null;
  slots: (Scene | null)[] = FACTORY.map(() => null);
  current = -1;
  constructor(saved?: unknown) {
    const s = saved as { edition?: unknown; slots?: unknown; current?: unknown; guest?: unknown } | null | undefined;
    const sound = (saved: unknown): Scene | null => {
      const x = saved as Partial<Scene> | null | undefined;
      return x && typeof x.name === 'string' && x.values && typeof x.values === 'object' ? { name: x.name.slice(0, 24), about: '', values: upgrade(x.values, s?.edition) as Record<string, number>, ...(valid(x.drums) && { drums: valid(x.drums)! }) } : null;
    };
    if (Array.isArray(s?.slots)) this.slots = this.slots.map((_, i) => sound((s.slots as unknown[])[i]));
    if (Number.isInteger(s?.current) && (s!.current as number) >= 0 && (s!.current as number) < FACTORY.length) this.current = s!.current as number;
    else this.guest = sound(s?.guest);
  }
  /** The scene being played, if there is one. */
  get now() { return this.current >= 0 ? this.get(this.current) : this.guest; }
  get(i: number): Scene { return this.slots[i] ?? FACTORY[i]!; }
}

// ---- The crossing -----------------------------------------------------------------------------------------------

interface Track { from: number; to: number; start: number; length: number; kind: 'slide' | 'flip' | 'dip' }

/** Moves every value to a scene over some seconds. A voice that changes source or note closes, changes while it is
 *  silent and opens again; the voices take turns, so the sound never empties. What the player touches is theirs. */
export class Morph {
  private store: Store;
  private tracks = new Map<string, Track>();
  private began = 0; private seconds = 1;
  constructor(store: Store) {
    this.store = store;
    store.subscribe((id, from) => { if (from !== this) this.tracks.delete(id); });
  }
  get running() { return this.tracks.size > 0; }
  cancel() { this.tracks.clear(); }
  /** Seconds before it is there. */
  left(now: number) { return Math.max(0, this.began + this.seconds - now); }

  /** `now` in seconds. `silent`: nothing is heard, so everything but the faders can change at once. */
  start(values: Record<string, number>, seconds: number, now: number, silent: boolean) {
    this.tracks.clear(); this.began = now; this.seconds = seconds;
    const to = (id: string) => { const x = values[id]; return typeof x === 'number' && x >= 0 && x <= 1 ? x : NOTES.test(id) ? this.store.get(id) : params.get(id)!.def; };
    if (silent) {
      for (const id of ids) this.store.set(id, id.endsWith('.level') && /^[vbk]\d/.test(id) ? 0 : to(id), this);
    }
    const turns = new Map<number, number>();   // changing voice -> start of its turn, 0..0.5
    const changing = Array.from({ length: VOICES }, (_, i) => i).filter((i) => ['source', 'interval', 'octave'].some((k) => this.store.get(v(i, k)) !== to(v(i, k))));
    changing.forEach((i, n) => turns.set(i, changing.length > 1 ? (0.5 * n) / (changing.length - 1) : 0.25));
    for (const id of ids) {
      const from = this.store.get(id), voice = id[0] === 'v' ? Number(id[1]) - 1 : -1, turn = turns.get(voice);
      if (turn !== undefined && id.endsWith('.level')) this.tracks.set(id, { from, to: to(id), start: turn, length: 0.5, kind: 'dip' });
      else if (from === to(id)) continue;
      else if (/^(b[1-5]\.every|k\d\.rhythm)$/.test(id) && to(id.replace(/every|rhythm/, 'level')) > 0) this.store.set(id, to(id), this);   // with the grid of the scene, at once
      else if (turn !== undefined) this.tracks.set(id, { from, to: to(id), start: turn, length: 0.5, kind: 'flip' });
      else this.tracks.set(id, { from, to: to(id), start: 0, length: 1, kind: params.get(id)!.steps ? 'flip' : 'slide' });
    }
  }

  /** Returns how far the crossing is, 0..1. */
  tick(now: number) {
    const t = Math.min(1, (now - this.began) / this.seconds);
    for (const [id, k] of [...this.tracks]) {
      const x = Math.min(1, Math.max(0, (t - k.start) / k.length));
      const value = k.kind === 'flip' ? (x < 0.5 ? k.from : k.to)
        : k.kind === 'slide' ? k.from + (k.to - k.from) * x
        : x < 0.45 ? k.from * (1 - x / 0.45) : x < 0.55 ? 0 : (k.to * (x - 0.55)) / 0.45;
      this.store.set(id, x === 1 ? k.to : value, this);
      if (x === 1) this.tracks.delete(id);
    }
    return t;
  }
}
