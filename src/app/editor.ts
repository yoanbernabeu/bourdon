// The Pattern page on the screen: the grid of the drums and the notes the drones move to.
import { BARS } from '../engine/patterns.ts';
import type { Meters } from '../engine/settings.ts';
import { ALL, ROWS } from './drums.ts';
import { ROOTS, b, c, params, type Store } from './params.ts';

const all = <T extends HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)];

export class Editor {
  row = 0; bar = ALL;
  /** Step and bar being played, -1 when nothing plays. */
  private step = -1; private playing = -1; private note = -1;
  private store: Store; private onMove: () => void;
  private cells = all('[data-cell]'); private rows = all('[data-row-name]'); private bars = all('[data-bar]'); private slots = all('[data-slot]');

  /** `onMove`: the step being played has moved, or another row was chosen. */
  constructor(store: Store, onMove: () => void) {
    this.store = store; this.onMove = onMove;
    this.cells.forEach((el, i) => this.listen(el, Math.floor(i / 16), i % 16));
    this.rows.forEach((el, i) => el.addEventListener('click', () => this.choose(i)));
    for (const el of this.bars) el.addEventListener('click', () => { this.bar = Number(el.dataset.bar); this.onMove(); });
    document.getElementById('drums-clear')!.addEventListener('click', () => { store.drums.clear(this.bar); store.touch(); });
    document.getElementById('drums-back')!.addEventListener('click', () => { if (store.drums.undoes) store.drums.undo(); else store.drums.use(null); store.touch(); });
    for (const el of all<HTMLSelectElement>('[data-choice]')) el.addEventListener('change', () => { const p = params.get(el.dataset.choice!)!; store.set(p.id, p.position(Number(el.value))); });
  }

  choose(row: number) { if (row < ROWS.length) { this.row = row; this.onMove(); } }
  /** The sixteen buttons of the MIDImix: a lamp per step of the chosen row, turned over by the one being played. */
  lit(step: number) { return this.store.drums.at(this.row, this.bar, step).force > 0 !== (step === this.step); }
  press(step: number) { this.store.drums.toggle(this.row, this.bar, step); this.sound(this.row); }

  /** A sound that is being written must be heard: it follows the grid, and its fader is up. */
  private sound(row: number) {
    const { strip } = ROWS[row]!, { store } = this;
    store.set(b(strip, 'every'), 1);
    if (store.get(b(strip, 'level')) === 0) store.set(b(strip, 'level'), 0.7);
    store.touch();
  }

  private listen(el: HTMLElement, row: number, step: number) {
    const { store } = this, now = () => store.drums.at(row, this.bar, step);
    let from = 0, force = 0, was = false, moved = false;
    const put = (f: number) => { store.drums.put(row, this.bar, step, f); this.sound(row); };
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      el.setPointerCapture(e.pointerId);
      const x = now(); was = x.whole; from = e.clientY; moved = false; this.row = row;
      if (!was) store.drums.toggle(row, this.bar, step);
      force = now().force; this.sound(row);
    });
    el.addEventListener('pointermove', (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      const d = Math.round((from - e.clientY) / 7);
      if (d || moved) { moved = true; const f = Math.min(9, Math.max(1, force + d)); if (f !== now().force) put(f); }
    });
    el.addEventListener('pointerup', () => { if (was && !moved) put(0); });
    el.addEventListener('keydown', (e) => {
      const { force: f } = now(), side = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (e.key === ' ' || e.key === 'Enter') { this.row = row; this.store.drums.toggle(row, this.bar, step); this.sound(row); }
      else if (e.key === 'ArrowUp' && f) put(f + 1);
      else if (e.key === 'ArrowDown' && f > 1) put(f - 1);
      else if (side) this.cells[row * 16 + ((step + side + 16) % 16)]!.focus();
      else return;
      e.preventDefault();
    });
  }

  draw() {
    const { store, bar } = this, { drums } = store;
    this.cells.forEach((el, i) => {
      const row = Math.floor(i / 16), { force, whole } = drums.at(row, bar, i % 16);
      el.style.setProperty('--f', String(force / 9));
      el.toggleAttribute('data-waits', store.text(b(ROWS[row]!.strip, 'every')) !== 'Grid');
      el.setAttribute('aria-pressed', String(whole)); el.toggleAttribute('data-some', force > 0 && !whole);
      el.setAttribute('aria-label', `${ROWS[row]!.name}, step ${(i % 16) + 1}${force ? `, force ${force}` : ''}`);
    });
    this.rows.forEach((el, i) => {
      const { strip } = ROWS[i]!, heard = store.beatHeard(strip) && store.get(b(strip, 'level')) > 0 && store.text(b(strip, 'every')) === 'Grid';
      el.setAttribute('aria-pressed', String(i === this.row)); el.toggleAttribute('data-quiet', !heard);
      el.title = heard ? 'The buttons of the MIDImix write this row' : 'Not heard now: muted on the Kit page, or not set to Grid';
    });
    for (const el of this.bars) el.setAttribute('aria-pressed', String(Number(el.dataset.bar) === bar));
    const back = document.getElementById('drums-back')!, undo = drums.undoes;
    back.hidden = !undo && !drums.own; back.textContent = undo ? 'Undo' : 'Original';
    for (const s of all<HTMLSelectElement>('#editor select')) s.value = String(store.plain(s.dataset.choice!));
    const root = store.plain('root');
    let beats = 0;
    this.slots.forEach((el, i) => {
      const length = Number(store.text(c(i, 'beats')).split(' ')[0]) || 0; beats += length;
      el.toggleAttribute('data-off', !length);
      for (const s of el.querySelectorAll('select')) {
        if (s.dataset.choice === c(i, 'note')) [...s.options].forEach((o, n) => { o.text = ROOTS[(root + n) % 12]!; });
      }
    });
    document.getElementById('notes-total')!.textContent = beats ? `${beats} beats, then again` : 'Give a note a length';
  }

  /** Moves the lights of what is being played. */
  tick(m: Meters, on: boolean) {
    const at = on ? Math.floor(m.position) : -1, step = on ? at % 16 : -1, playing = on ? Math.floor(at / 16) % BARS : -1, note = on ? m.note : -1;
    if (step !== this.step) {
      this.cells.forEach((el, i) => { if (i % 16 === step || i % 16 === this.step) el.toggleAttribute('data-now', i % 16 === step); });
      this.step = step; this.onStep();
    }
    if (playing !== this.playing) { this.playing = playing; for (const el of this.bars) el.toggleAttribute('data-now', Number(el.dataset.bar) === playing); }
    if (note !== this.note) { this.note = note; this.slots.forEach((el, i) => el.toggleAttribute('data-now', i === note)); }
  }
  /** Set by main: refreshes the lamps of the console. */
  onStep = () => {};
}
