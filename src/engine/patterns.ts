// What the grid of the Pattern page writes: one character per sixteenth, one string per bar, four bars.
// 1-9: how hard. On the noise, a-i is the same, left ringing.
export const LANES = ['sub', 'kick', 'tom', 'metal', 'noise'] as const;
export type DrumLines = Record<(typeof LANES)[number], string[]>;
export const BARS = 4, STEPS = 16;

/** Before the player writes anything: a slow engine. */
export const STARTER: DrumLines = {
  sub: ['9...............', '9...............', '9...............', '9.........6.....'],
  kick: ['9...9...9...9...', '9...9...9...9...', '9...9...9...9...', '9...9...9...9...'],
  tom: ['................', '............5...', '................', '......3.....6...'],
  metal: ['..........4.....', '................', '......3.........', '................'],
  noise: ['..6...6...6...6.', '..6...6...6...6.', '..6...6...6...6.', '..6...6...6...d.'],
};
/** The rhythms of the Skank page, from the rarest to the busiest, one to four bars each. a-i: thrown whole into the echo.
 *  `low`: an octave down, as the left hand does. */
export const FIGURES: readonly (readonly [name: string, bars: string[], low?: true])[] = [
  ['Lone', ['....i...........', '................', '................', '................']],
  ['Call', ['....9...........', '..........h.....']],
  ['Backbeat', ['....9.......9...']],
  ['Double', ['....9.7.....9.7.']],
  ['Tumble', ['....9.......9...', '....9.......9865']],
  ['3 3 2', ['9..8..7.9..8..7.']],
  ['Offbeat', ['..9...9...9...9.']],
  ['Bubble', ['..9...9...9...9.'], true],
  ['Ska', ['..97..97..97..97']],
  ['Gallop', ['..869.86..869.86']],
  ['Run', ['9.7.8.7.9.7.8.7.']],
];
/** 0 to 1; a-i strike as hard as 1-9. */
export const force = (c: string) => (c === '.' ? 0 : (c >= 'a' ? c.charCodeAt(0) - 96 : Number(c)) / 9);
/** The character of a line at a sixteenth counted from the start. */
export const written = (lines: string[], step: number) => lines[Math.floor(step / STEPS) % lines.length]![step % STEPS]!;
