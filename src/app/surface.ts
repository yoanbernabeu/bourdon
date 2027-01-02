// The Akai MIDImix, factory mapping: what its messages do, and which of its lamps are lit. No browser API here.
import { VOICES } from '../engine/settings.ts';
import { Store, b, k, v } from './params.ts';

export const PAGES = ['Play', 'Tune', 'Sound', 'Move', 'Kit', 'Pattern', 'Skank', 'Dub'] as const;
export const MOVE = 3, KIT = 4, PATTERN = 5, SKANK = 6, DUB = 7;
const STRIPS = 8, ECHO = 6;
const STRIP_CC = [16, 20, 24, 28, 46, 50, 54, 58];   // first knob of each strip; its fader is +3
const MASTER_CC = 62, BANK_LEFT = 25, BANK_RIGHT = 26, SOLO = 27;
const CATCH = 0.04;   // how close a knob must come to take over

const VOICE_KNOBS = [['color', 'motion', 'space'], ['interval', 'beat', 'octave'], ['source', 'body', 'echo'], ['moves', 'rate', 'depth']];
const KIT_KNOBS = [['divide', 'tone', 'decay'], ...Array.from({ length: 4 }, () => ['tune', 'tone', 'decay']), ['every', 'shape', 'duck']];
const SKANK_KNOBS = ['rhythm', 'tone', 'echo'], DUB_KNOBS = ['mod', 'rate', 'depth'];
/** Strips 7 and 8: the effects of the whole instrument; on the pages of the skanks, those of the skanks. */
const EFFECTS = { all: [['echo.time', 'echo.feedback', 'echo.tone', 'echo.level', 'echo.hold', 'echo.double'], ['space.decay', 'space.shimmer', 'space.tone', 'space.level', 'space.freeze', 'space.bloom']], skanks: [['dub.time', 'dub.repeats', 'dub.tone', 'dub.level', 'dub.hold', 'dub.double'], ['spring.decay', 'spring.drip', 'spring.tone', 'spring.level', 'spring.mute', 'spring.crash']] };
const effect = (page: number, strip: number, which: number) => (page >= SKANK ? EFFECTS.skanks : EFFECTS.all)[strip - ECHO]![which]!;

/** Whose strips a page drives: voices, drums or skanks. Pattern keeps the knobs and faders of Kit. */
const who = (page: number) => (page >= SKANK ? k : page >= KIT ? b : v);

export const knobTarget = (page: number, strip: number, row: number) =>
  strip < VOICES ? who(page)(strip, (page === DUB ? DUB_KNOBS : page === SKANK ? SKANK_KNOBS : page >= KIT ? KIT_KNOBS[strip]! : VOICE_KNOBS[page]!)[row]!) : effect(page, strip, row);
export const faderTarget = (page: number, strip: number) => (strip < VOICES ? who(page)(strip, 'level') : effect(page, strip, 3));
/** The two buttons of a strip: MUTE toggles, REC ARM acts while held. */
export const buttonTarget = (page: number, strip: number, rec: boolean) =>
  strip < VOICES ? who(page)(strip, !rec ? 'mute' : page >= KIT ? 'hit' : 'swell') : effect(page, strip, rec ? 5 : 4);

/** SOLO held + MUTE. The pulse has no solo. */
export const soloTarget = (page: number, strip: number) =>
  strip >= VOICES || page === PATTERN || (page === KIT && strip === 5) ? null : who(page)(strip, 'solo');

/** A control without a motor: where it physically stands, and whether it holds the value. */
interface Physical { at: number | null; holds: boolean; overruled?: boolean }   // overruled: the screen or a scene spoke first
const unknown = (): Physical => ({ at: null, holds: false });

/** What the sixteen buttons do on the Pattern page: MUTE for steps 1 to 8, REC ARM for 9 to 16. SOLO held + MUTE picks a row. */
export interface Grid { lit(step: number): boolean; press(step: number): void; choose(row: number): void }

export class Surface {
  grid: Grid | null = null;
  page = 0;
  /** Scene shown by the REC ARM lamps while SOLO is held. */
  scene = -1;
  /** Turned over by the clock of the screen. */
  blink = true;
  private onScene: (scene: number) => void;
  private store: Store;
  private onPanic: () => void;
  private onChange: () => void;
  private knobs = Array.from({ length: STRIPS }, () => [unknown(), unknown(), unknown()]);
  private faders = Array.from({ length: STRIPS }, unknown);
  private master = unknown();
  private held = new Set<number>();

  /** `onChange`: the page, a lamp or a waiting knob changed. */
  constructor(store: Store, onPanic: () => void, onChange: () => void, onScene: (scene: number) => void = () => {}) {
    this.store = store; this.onPanic = onPanic; this.onChange = onChange; this.onScene = onScene;
    store.subscribe((id, from) => {
      if (from === this) return;
      // Changed on the screen: the control that drives it must catch up.
      if (id === 'master') this.release(this.master, id);
      for (let s = 0; s < STRIPS; s++) {
        if (faderTarget(this.page, s) === id) this.release(this.faders[s]!, id);
        for (let r = 0; r < 3; r++) if (knobTarget(this.page, s, r) === id) this.release(this.knobs[s]![r]!, id);
      }
    });
  }

  setPage(page: number) {
    const old = this.page;
    this.page = (page + PAGES.length) % PAGES.length;
    for (let s = 0; s < STRIPS; s++) if (faderTarget(old, s) !== faderTarget(this.page, s)) { this.release(this.faders[s]!, faderTarget(this.page, s)); this.faders[s]!.overruled = false; }
    for (let s = 0; s < STRIPS; s++) for (let r = 0; r < 3; r++) this.release(this.knobs[s]![r]!, knobTarget(this.page, s, r));
    this.onChange();
  }

  /** Where a knob or fader waits, if it does not hold its value yet. Row 3 is the fader, strip 8 the master. */
  waiting(strip: number, row: number): number | null {
    const c = strip === STRIPS ? this.master : row === 3 ? this.faders[strip]! : this.knobs[strip]![row]!;
    return c.holds ? null : c.at;
  }

  /** A MIDI message from the MIDImix. */
  message(data: ArrayLike<number>) {
    const kind = data[0]! & 0xf0, number = data[1]!, value = data[2] ?? 0;
    if (kind === 0xb0) this.control(number, value / 127);
    else if (kind === 0x90 && value > 0) this.button(number, true);
    else if (kind === 0x80 || kind === 0x90) this.button(number, false);
  }

  /** Unplugged: nothing is held any more, and no position is known. */
  forget() {
    this.held.clear();
    for (let s = 0; s < STRIPS; s++) this.letGo(s);
    for (const c of [this.master, ...this.faders, ...this.knobs.flat()]) { c.at = null; c.holds = false; c.overruled = false; }
    this.onChange();
  }

  /** Note number of each lamp, and whether it is lit. */
  lamps(): Map<number, boolean> {
    const m = new Map<number, boolean>();
    for (let s = 0; s < STRIPS; s++) {
      const grid = this.page === PATTERN ? this.grid : null;
      m.set(1 + 3 * s, grid ? grid.lit(s) : s >= VOICES ? this.store.on(buttonTarget(this.page, s, false)) : this.page === KIT ? !this.store.beatHeard(s) : this.page >= SKANK ? !this.store.skankHeard(s) : !this.store.heard(s));
      m.set(3 + 3 * s, this.held.has(SOLO) ? s === this.scene : grid ? grid.lit(8 + s) : this.store.on(buttonTarget(this.page, s, true)));
    }
    m.set(BANK_LEFT, this.page === 0 || this.page === 2 || (this.page === PATTERN && this.blink) || ((this.page === MOVE || this.page === SKANK) && this.blink));   // Play: left. Tune: right. Sound: both. Move: one, then the other. Kit: none. Pattern: both, blinking. Skank: left, blinking. Dub: right, blinking.
    m.set(BANK_RIGHT, this.page === 1 || this.page === 2 || (this.page === PATTERN && this.blink) || (this.page === MOVE && !this.blink) || (this.page === DUB && this.blink));
    return m;
  }

  /** Ends the held gesture of a strip, whichever page it began on. */
  private letGo(strip: number) { for (const page of [0, KIT, SKANK]) this.store.set(buttonTarget(page, strip, true), 0, this); }

  private control(cc: number, x: number) {
    if (cc === MASTER_CC) return this.move(this.master, 'master', x, true);
    const s = STRIP_CC.findIndex((first) => cc >= first && cc <= first + 3);
    if (s < 0) return;
    const row = cc - STRIP_CC[s]!;
    if (row === 3) this.move(this.faders[s]!, faderTarget(this.page, s), x, s < VOICES);
    else this.move(this.knobs[s]![row]!, knobTarget(this.page, s, row), x, false);
  }

  private button(note: number, down: boolean) {
    if (down) this.held.add(note); else this.held.delete(note);
    if (note === BANK_LEFT || note === BANK_RIGHT) {
      if (!down) return;
      if (this.held.has(BANK_LEFT) && this.held.has(BANK_RIGHT)) this.onPanic();
      else this.setPage(note === BANK_LEFT ? 0 : this.page + 1);
      return;
    }
    if (note === SOLO) return this.onChange();
    if (note < 1 || note > 24) return;
    const strip = Math.floor((note - 1) / 3), kind = (note - 1) % 3;   // 0 MUTE, 1 MUTE with SOLO held, 2 REC ARM
    if (this.page === PATTERN && this.grid && !(kind === 2 && this.held.has(SOLO))) {
      if (!down) this.letGo(strip);
      else if (kind === 1 || (kind === 0 && this.held.has(SOLO))) this.grid.choose(strip);
      else this.grid.press(kind === 2 ? 8 + strip : strip);
    } else if (kind === 2) {
      if (down && this.held.has(SOLO)) this.onScene(strip);
      else if (down) this.store.set(buttonTarget(this.page, strip, true), 1, this);
      else this.letGo(strip);
    } else if (down) {
      const solo = soloTarget(this.page, strip);
      if (kind === 1 || this.held.has(SOLO)) { if (solo) this.store.toggle(solo, this); }
      else if (kind === 0) this.store.toggle(buttonTarget(this.page, strip, false), this);
    }
    this.onChange();
  }

  /** Acts once the control has reached or crossed the value. Voice faders and the master follow from the first
   *  touch (`adopt`): the console is right about them, and levels glide. */
  private move(c: Physical, id: string, x: number, adopt: boolean) {
    const now = this.store.get(id), last = c.at;
    c.at = x;
    if (!c.holds) c.holds = Math.abs(x - now) <= CATCH || (last === null ? adopt && !c.overruled : (last - now) * (x - now) <= 0);
    if (c.holds) this.store.set(id, x, this);
    else this.onChange();
  }
  private release(c: Physical, id: string) { c.overruled = true; c.holds = c.at !== null && Math.abs(c.at - this.store.get(id)) <= CATCH; }
}
