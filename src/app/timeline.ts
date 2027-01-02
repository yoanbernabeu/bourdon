// The editor of a take: its tracks along the time, what is selected, and what can be done with it. `montage.ts` does the edits.
import { STABS, VOICES } from '../engine/settings.ts';
import { clock } from './library.ts';
import { Count, align, copy, draw, erase, kind, lanes, move, pace, paste, raise, rank, shorten, smooth, stretch, valueAt, type Clip, type Event, type Lanes } from './montage.ts';
import { BEATS, params } from './params.ts';
import type { Gesture, Take } from './reel.ts';
import type { Info } from './shelf.ts';

export interface Studio {
  /** Seconds into the take, when it is this one that plays. */
  time(id: string): number | null;
  play(info: Info, at: number, take: Take): void; stop(): void;
  save(info: Info, take: Take): Promise<boolean>; copy(name: string, take: Take): void;
  closed(): void;
}
interface Row { ids: string[]; name: string; track: string; folds: boolean; el: HTMLElement; canvas: HTMLCanvasElement }
const TRACKS = ['Scenes', ...Array.from({ length: VOICES }, (_, i) => `Voice ${i + 1}`), 'Kit', 'Skank', 'Echo / Space', 'Porthole', 'Whole'];
const COLORS = ['#ffb347', '#8fe3f5', '#f2643b', '#b9d98a', '#e6c9ff', '#efe6d2'];
const trackOf = (id: string) => (id === 'scene' || id === 'panic' ? 'Scenes' : id === 'hand' ? 'Porthole' : id === 'drums' || /^b\d/.test(id) ? 'Kit' : /^v\d/.test(id) ? `Voice ${id[1]}` : /^(k\d|dub|spring|chord)/.test(id) ? 'Skank' : /^(echo|space)\./.test(id) ? 'Echo / Space' : 'Whole');
function labelOf(id: string) {
  const label = params.get(id)?.label; if (!label) return { scene: 'Scenes', panic: 'Silence', hand: 'Porthole', drums: 'Pattern' }[id] ?? id;
  const of = /^b\d/.test(id) ? BEATS[Number(id[1]) - 1] : /^k\d/.test(id) ? STABS[Number(id[1]) - 1] : id.startsWith('dub') ? 'Echo' : id.startsWith('spring') ? 'Spring' : id.startsWith('echo') ? 'Echo' : id.startsWith('space') ? 'Space' : id.startsWith('chord.') ? 'Chord' : /^c\d/.test(id) ? `Note ${id[1]}` : '';
  return of && of !== label ? `${of} ${label.toLowerCase()}` : label;
}
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const SIDE = 176, MOST = 200;   // pixels of the names; steps that can be undone

export class Timeline {
  open = false;
  private studio: Studio; private info!: Info; private take!: Take; private saved!: Take; private lanes: Lanes = new Map(); private count!: Count;
  private past: Take[] = []; private future: Take[] = [];
  private rows: Row[] = []; private unfolded = new Set<string>();
  private from = 0; private to = 1;   // what is on the screen, in seconds
  private chosen = new Set<string>(); private a = 0; private b = 0; private cursor = 0;
  private clip: Clip | null = null; private drawing = false; private sure = false; private ghost = 0; private line: Event[] = [];

  constructor(studio: Studio) {
    this.studio = studio;
    const on = (id: string, run: () => void) => $(id).addEventListener('click', run);
    on('cut-play', () => this.toggle()); on('cut-undo', () => this.undo()); on('cut-redo', () => this.redo());
    on('cut-copy', () => this.keep()); on('cut-paste', () => this.lay()); on('cut-erase', () => this.erase()); on('cut-smooth', () => this.change((t) => smooth(t, this.ids, this.a, this.b)));
    on('cut-align', () => this.change((t) => align(t, this.ids, this.a, this.b, this.grid || 1))); on('cut-out', () => this.shorten());
    on('cut-draw', () => { this.drawing = !this.drawing; this.paint(); });
    on('cut-less', () => this.zoom(2)); on('cut-more', () => this.zoom(0.5)); on('cut-all', () => { this.from = 0; this.to = this.take.length; this.paint(); });
    on('cut-save', () => void this.save()); on('cut-copy-save', () => { this.studio.copy(this.info.name, this.take); this.saved = this.take; this.close(); }); on('cut-close', () => this.leave());
    $('cut-stretch').addEventListener('change', () => { const input = $<HTMLInputElement>('cut-stretch'), by = Number(input.value) / 100; input.value = '100'; if (by >= 0.1 && by <= 10 && by !== 1) { const { a, b } = this; this.change((t) => stretch(t, this.ids, a, b, by)); this.b = Math.min(this.take.length, a + (b - a) * by); this.paint(); } });
    $('cut-tempo').addEventListener('change', () => { const was = this.tempo, now = Math.min(180, Math.max(30, Number($<HTMLInputElement>('cut-tempo').value) || was)); if (Math.abs(now - was) > 0.01) { this.unselect(); this.cursor = 0; this.change((t) => pace(t, now / was)); } this.paint(); });
    $('cut-grid').addEventListener('change', () => this.paint());
    const box = $('cut-rows');
    box.addEventListener('wheel', (e) => {
      const width = this.width;
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.zoom(Math.exp(e.deltaY / 150), this.at(e)); }
      else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) { e.preventDefault(); const d = ((e.deltaX || e.deltaY) / width) * (this.to - this.from); this.view(this.from + d, this.to + d); }
    }, { passive: false });
    box.addEventListener('pointerdown', (e) => this.press(e));
    $('cut-ruler').addEventListener('pointerdown', (e) => { this.cursor = this.snap(this.at(e)); if (this.studio.time(this.info.id) !== null) this.studio.play(this.info, this.cursor, this.take); this.paint(); });
    new ResizeObserver(() => { if (this.open) this.paint(); }).observe(box);
    addEventListener('keydown', (e) => this.key(e), true);
    addEventListener('beforeunload', (e) => { if (this.open && this.dirty) e.preventDefault(); });
  }

  show(info: Info, take: Take) {
    this.info = info; this.saved = take; this.past = []; this.future = []; this.unfolded.clear(); this.chosen.clear(); this.a = this.b = this.cursor = 0; this.take = take; this.from = 0; this.to = take.length; this.drawing = false;
    this.open = true; $('tape').toggleAttribute('data-cutting', true); $('cut').hidden = false; $('cut-name').textContent = info.name;
    this.set(take); this.say('Drag over the tracks to select. Drag the selection to move it, with Alt to copy it'); $('cut-play').focus();
  }
  private close() { this.studio.stop(); this.open = false; $('cut').hidden = true; $('tape').toggleAttribute('data-cutting', false); this.studio.closed(); }
  private leave() {
    if (this.dirty && !this.sure) { this.sure = true; return this.say('Your changes are not saved. Save them, or press Close again to lose them', true); }
    this.close();
  }
  private async save() { const { take } = this; if (!await this.studio.save(this.info, take)) return this.say('The browser could not keep this take. Save a copy and export it'); this.saved = take; this.say('Saved'); this.paint(); }
  private get dirty() { return this.take !== this.saved; }
  private say(text: string, sure = false) { this.sure = sure; $('cut-says').textContent = text; }

  // ---- The edits --------------------------------------------------------------------------------------------------

  private set(take: Take) {
    const whole = this.from === 0 && this.to >= (this.take ?? take).length; if (whole) this.to = take.length;   // all of it was on the screen: it still is
    this.take = take; this.lanes = lanes(take); this.count = Count.of(take);
    this.to = Math.min(this.to, take.length); if (this.to - this.from < 0.1) this.from = Math.max(0, this.to - 1); this.cursor = Math.min(this.cursor, take.length);
    this.b = Math.min(this.b, take.length); this.a = Math.min(this.a, this.b);
    this.build();
  }
  private change(edit: (t: Take) => Take) {
    const next = edit(this.take); if (next === this.take) return;
    this.past.push(this.take); if (this.past.length > MOST) this.past.shift(); this.future = []; this.set(next); this.say('');
  }
  private undo() { const t = this.past.pop(); if (t) { this.future.push(this.take); this.set(t); this.say(''); } }
  private redo() { const t = this.future.pop(); if (t) { this.past.push(this.take); this.set(t); this.say(''); } }
  /** Nothing selected: nothing happens, and the line says why. */
  private get some() { if (this.chosen.size && this.b > this.a) return true; this.say('Select something first: drag over the tracks'); return false; }
  private get ids() { return [...this.chosen]; }
  private erase() { if (this.some) this.change((t) => erase(t, this.ids, this.a, this.b)); }
  private keep() { if (this.some) { this.clip = copy(this.take, this.ids, this.a, this.b); this.say(`${(this.b - this.a).toFixed(1)} s copied. Click where it goes, then Paste`); this.paint(); } }
  private lay() { const { clip, cursor } = this; if (!clip) return; this.change((t) => paste(t, clip, cursor)); this.chosen = new Set(clip.lanes.keys()); this.a = cursor; this.b = cursor + clip.length; this.paint(); }
  private shorten() { if (!this.some) return; const { a, b } = this; this.change((t) => shorten(t, a, b)); this.unselect(); this.cursor = a; this.paint(); }
  private shift(by: number, twin = false) {
    if (!this.some) return; const { a, b } = this, d = Math.max(by, -a); if (!d) return;
    this.change((t) => (twin ? paste(t, copy(t, this.ids, a, b), a + d) : move(t, this.ids, a, b, d))); this.a = a + d; this.b = b + d; this.paint();
  }
  private unselect() { this.chosen.clear(); this.a = this.b = 0; }
  private toggle() { if (this.studio.time(this.info.id) !== null) this.studio.stop(); else this.studio.play(this.info, this.cursor < this.take.length - 0.05 ? this.cursor : 0, this.take); }
  private get tempo() { return params.get('tempo')!.plain(this.take.values.tempo!); }

  private key(e: KeyboardEvent) {
    if (!this.open) return;
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement, done = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (typing) { if (e.key === 'Escape') (e.target as HTMLElement).blur(); if (e.key === 'Escape' || e.key.length === 1) e.stopImmediatePropagation(); return; }
    const letter = e.key.toLowerCase();
    if (e.metaKey || e.ctrlKey) {
      if (letter === 'z') { done(); if (e.shiftKey) this.redo(); else this.undo(); } else if (letter === 'y') { done(); this.redo(); }
      else if (letter === 'c') { done(); this.keep(); } else if (letter === 'x') { done(); this.keep(); if (this.chosen.size) this.erase(); } else if (letter === 'v') { done(); this.lay(); }
      else if (letter === 'a') { done(); this.chosen = new Set(this.rows.flatMap((r) => r.ids)); this.a = 0; this.b = this.take.length; this.paint(); }
      return;
    }
    if (e.key === ' ') { if (!e.repeat) this.toggle(); return done(); }
    if (e.key === 'Delete' || e.key === 'Backspace') { this.erase(); return done(); }
    if (e.key === 'Escape') { if (this.chosen.size) { this.unselect(); this.paint(); } else this.leave(); return done(); }
    if (this.chosen.size && e.key.startsWith('Arrow')) {
      const d = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 1;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') this.shift(this.grid ? this.count.at(this.count.beat(this.a) + d * this.grid) - this.a : d * 0.05); else this.change((t) => raise(t, this.ids, this.a, this.b, d * (e.shiftKey ? 0.1 : 0.02)));
      return done();
    }
    if (e.key.length === 1 && !e.altKey) e.stopImmediatePropagation();   // the keys of the instrument rest here
  }

  // ---- The mouse --------------------------------------------------------------------------------------------------

  private get width() { return Math.max(1, $('cut-ruler').clientWidth - SIDE); }
  private at(e: MouseEvent) { const r = $('cut-ruler').getBoundingClientRect(); return Math.min(this.take.length, Math.max(0, this.from + ((e.clientX - r.left - SIDE) / this.width) * (this.to - this.from))); }
  private px(at: number) { return ((at - this.from) / (this.to - this.from)) * this.width; }
  private get grid() { return Number($<HTMLSelectElement>('cut-grid').value); }
  private snap(at: number) { return Math.min(this.take.length, Math.max(0, this.count.snap(at, this.grid))); }
  private view(from: number, to: number) { const long = Math.min(this.take.length, Math.max(0.5, to - from)); this.from = Math.min(Math.max(0, from), this.take.length - long); this.to = this.from + long; this.paint(); }
  private zoom(by: number, around = this.chosen.size ? (this.a + this.b) / 2 : this.cursor >= this.from && this.cursor <= this.to ? this.cursor : (this.from + this.to) / 2) { this.view(around - (around - this.from) * by, around + (this.to - around) * by); }

  private press(e: PointerEvent) {
    const canvas = e.target instanceof HTMLCanvasElement ? e.target : null, here = this.rows.findIndex((r) => r.canvas === canvas); if (e.button || !canvas || here < 0) return;
    e.preventDefault(); if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    canvas.setPointerCapture(e.pointerId);
    const row = this.rows[here]!, start = this.at(e), x0 = e.clientX; let moved = false, to = here;
    const held = row.ids.some((id) => this.chosen.has(id)) && start >= this.a && start < this.b, curve = this.drawing && row.ids.length === 1 && ['curve', 'step'].includes(kind(row.ids[0]!));
    const tip = (m: PointerEvent): Event => { const r = canvas.getBoundingClientRect(), { steps } = params.get(row.ids[0]!)!, x = Math.min(1, Math.max(0, 1 - (m.clientY - r.top - 4) / (r.height - 8))); return { at: this.at(m), x: steps ? Math.round(x * (steps - 1)) / (steps - 1) : x }; };
    if (this.drawing && !curve) this.say('Unfold a track to draw on one of its curves');
    if (curve) this.line = [tip(e)];
    const { a, b } = this;
    const go = (m: PointerEvent) => {
      moved ||= Math.abs(m.clientX - x0) > 3; if (!moved) return;
      const now = this.at(m);
      if (curve) { const p = tip(m), last = this.line.at(-1)!, on = this.line[1] ? Math.sign(this.line[1].at - this.line[0]!.at) : 0; if (p.at !== last.at && (!on || Math.sign(p.at - last.at) === on)) this.line.push(p); }
      else if (held) this.ghost = Math.max(-a, this.snap(a + now - start) - a);
      else {
        for (let i = 0; i < this.rows.length; i++) { const r = this.rows[i]!.el.getBoundingClientRect(); if (m.clientY >= r.top && m.clientY < r.bottom) to = i; }
        this.a = this.snap(Math.min(start, now)); this.b = this.snap(Math.max(start, now)); this.chosen = new Set(this.rows.slice(Math.min(here, to), Math.max(here, to) + 1).flatMap((r) => r.ids));
      }
      this.paint();
    };
    const end = (m: PointerEvent) => {
      for (const [k, f] of [['pointermove', go], ['pointerup', end], ['pointercancel', end]] as const) canvas.removeEventListener(k, f);
      const { ghost, line } = this, lost = m.type === 'pointercancel'; this.ghost = 0; this.line = [];
      if (lost) { this.a = a; this.b = b; }
      else if (curve) { if (line.length > 1) this.change((t) => draw(t, row.ids[0]!, line)); }
      else if (held && moved) this.shift(ghost, m.altKey);
      else if (!moved) this.click(row, start);
      else if (this.b > this.a) this.say(`${(this.b - this.a).toFixed(1)} s selected`); else this.unselect();
      this.paint();
    };
    canvas.addEventListener('pointermove', go); canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  }
  /** On a scene: all that came in with it. Elsewhere: where to play and paste. */
  private click(row: Row, at: number) {
    const scene = row.track === 'Scenes' ? this.lanes.get('scene')?.findLast((s) => { const long = (s.x as NonNullable<Gesture['scene']>).seconds; return at >= s.at && at <= Math.max(s.at + long, s.at + (40 / this.width) * (this.to - this.from)); }) : undefined;
    if (!scene) { this.unselect(); this.cursor = this.snap(at); return; }
    const { name, seconds } = scene.x as NonNullable<Gesture['scene']>; this.chosen = new Set(this.lanes.keys()); this.a = this.cursor = scene.at; this.b = Math.min(this.take.length, scene.at + seconds + 0.1); this.say(`${name}, and everything that moved while it came in`);
  }

  // ---- The screen -------------------------------------------------------------------------------------------------

  /** One row for each track that has something in it, and one for each control of those that are unfolded. */
  private build() {
    const box = $('cut-rows'), focus = (document.activeElement as HTMLElement | null)?.dataset?.row, high = box.scrollTop; this.rows = [];
    const order = [...params.keys()], all = [...this.lanes.keys()].filter((id) => this.lanes.get(id)!.length).sort((x, y) => order.indexOf(x) - order.indexOf(y));
    for (const track of TRACKS) {
      const ids = all.filter((id) => trackOf(id) === track); if (!ids.length) continue;
      const folds = track !== 'Scenes' && track !== 'Porthole', open = folds && this.unfolded.has(track); this.rows.push(this.row(track, track, ids, folds, open));
      if (open) for (const id of ids) this.rows.push(this.row(labelOf(id), track, [id], false, false));
    }
    box.replaceChildren(...this.rows.map((r) => r.el)); box.scrollTop = high; if (focus) box.querySelector<HTMLElement>(`[data-row="${CSS.escape(focus)}"]`)?.focus();
    for (const id of this.chosen) if (!this.lanes.get(id)?.length) this.chosen.delete(id);
    $('cut-none').hidden = this.rows.length > 0; this.paint();
  }
  private row(name: string, track: string, ids: string[], folds: boolean, open: boolean): Row {
    const el = document.createElement('div'), head = document.createElement('button'), canvas = document.createElement('canvas'), lane = !folds && name !== track;
    el.className = `cut-row${lane ? ' cut-lane' : ''}`; head.type = 'button'; head.dataset.row = `${track}/${name}`; head.textContent = name; canvas.setAttribute('aria-hidden', 'true');
    if (folds) { head.setAttribute('aria-expanded', String(open)); head.title = 'Shows each of its controls'; head.addEventListener('click', () => { if (open) this.unfolded.delete(track); else this.unfolded.add(track); this.build(); }); }
    else { head.title = 'Selects all of it'; head.addEventListener('click', () => { this.chosen = new Set(ids); this.a = 0; this.b = this.take.length; this.paint(); }); }
    el.append(head, canvas); return { ids, name, track, folds, el, canvas };
  }
  private surface(canvas: HTMLCanvasElement, width: number, height: number) {
    const d = devicePixelRatio || 1, w = Math.round(width * d), h = Math.round(height * d); if (canvas.width !== w) canvas.width = w; if (canvas.height !== h) canvas.height = h;
    const g = canvas.getContext('2d')!; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, width, height); return g;
  }
  private painting = false;
  private paint() { if (this.painting || !this.open) return; this.painting = true; requestAnimationFrame(() => { this.painting = false; if (this.open) this.render(); }); }
  private render() {
    const { width } = this, long = this.to - this.from, ruler = $<HTMLCanvasElement>('cut-time'), g = this.surface(ruler, width, 30);
    // Bars when the grid is on and there is room for them; else seconds.
    const lines: number[] = [], big: number[] = [], { grid } = this;
    if (grid) { const b0 = this.count.beat(this.from), b1 = this.count.beat(this.to); let step = grid; while (((b1 - b0) / step) * 9 > width) step *= 2; for (let n = Math.ceil(b0 / step); n * step <= b1 && lines.length < 2000; n++) lines.push(this.px(this.count.at(n * step))); }
    const every = [0.1, 0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600, 1800, 3600].find((x) => (x / long) * width > 62) ?? 7200;
    g.fillStyle = '#b8ad98'; g.strokeStyle = '#b8ad9866'; g.font = '13px "Jost Variable", sans-serif';
    for (let n = Math.ceil(this.from / every); n * every <= this.to; n++) { const x = this.px(n * every); big.push(x); g.fillRect(x, 20, 1, 10); g.fillText(every < 1 ? (n * every).toFixed(1) : clock(n * every), x + 4, 17); }
    for (const row of this.rows) this.lane(row, width, grid ? lines : big);
    this.cues(); this.buttons();
  }
  private lane(row: Row, width: number, marks: number[]) {
    const height = row.canvas.clientHeight, g = this.surface(row.canvas, width, height), y = (x: number) => 4 + (1 - x) * (height - 8), chosen = row.ids.some((id) => this.chosen.has(id)) && this.b > this.a;
    g.fillStyle = '#ffffff0d'; for (const x of marks) g.fillRect(x, 0, 1, height);
    row.ids.forEach((id, n) => {
      const events = this.lanes.get(id) ?? [], k = kind(id), lane = row.ids.length === 1, color = COLORS[n % COLORS.length]!; g.globalAlpha = lane ? 1 : 0.75; g.strokeStyle = g.fillStyle = color; g.lineWidth = lane ? 1.6 : 1.1;
      const i0 = Math.max(0, rank(events, this.from) - 1), i1 = Math.min(events.length, rank(events, this.to) + 1);
      if (k === 'mark') {
        for (let i = i0; i < i1; i++) {
          const e = events[i]!, x = this.px(e.at); if (id === 'panic') { g.fillStyle = '#f2643b'; g.fillRect(x, 3, 3, height - 6); continue; }
          const { name, seconds } = e.x as NonNullable<Gesture['scene']>, w = Math.max(40, this.px(e.at + seconds) - x); g.fillStyle = '#f2a93b55'; g.fillRect(x, 3, w, height - 6); g.fillStyle = '#ffb347'; g.fillRect(x, 3, 2, height - 6);
          g.save(); g.beginPath(); g.rect(x, 0, w - 4, height); g.clip(); g.fillStyle = '#efe6d2'; g.font = '14px "Jost Variable", sans-serif'; g.fillText(name, x + 8, height / 2 + 5); g.restore();
        }
      } else if (k === 'pulse' || k === 'drums') { let last = -9; for (let i = i0; i < i1; i++) { const e = events[i]!, x = this.px(e.at); if (!e.x || x - last < 1) continue; last = x; g.fillRect(x, lane ? 4 : height / 2 - 5, 2.5, lane ? height - 8 : 10); } }
      else {
        for (const axis of k === 'hand' ? [0, 1] : [-1]) {
          const at = (x: unknown) => y(axis < 0 ? (x as number) : 0.5 + (x as number[])[axis]! / 2); if (axis === 1) g.strokeStyle = COLORS[1]!;
          g.beginPath(); let now = at(valueAt(this.take, this.lanes, id, this.from)), px = 0; g.moveTo(0, now);
          for (let i = i0; i < i1; i++) { const e = events[i]!; if (e.at < this.from) continue; const x = this.px(e.at), to = at(e.x); if (x - px < 0.4 && i < i1 - 1 && Math.abs(to - now) < 1) continue; if (x - px > 6 || k === 'step') g.lineTo(x, now); g.lineTo(x, to); now = to; px = x; }
          g.lineTo(this.px(this.to), now); g.stroke();
        }
      }
    });
    g.globalAlpha = 1;
    if (chosen) { const x = this.px(this.a), w = this.px(this.b) - x; g.fillStyle = '#8fe3f526'; g.strokeStyle = '#8fe3f5aa'; g.lineWidth = 1; g.fillRect(x, 0, w, height); if (this.ghost) { g.setLineDash([4, 3]); g.strokeRect(this.px(this.a + this.ghost) + 0.5, 1, w, height - 2); g.setLineDash([]); } }
    if (this.line.length > 1 && row.ids.length === 1 && row.canvas.matches(':active')) { g.strokeStyle = '#fff3d6'; g.lineWidth = 2; g.beginPath(); for (const p of this.line) g.lineTo(this.px(p.at), y(p.x as number)); g.stroke(); }
    row.el.toggleAttribute('data-chosen', chosen);
  }
  /** The two lines across the tracks: where it plays, and where the next piece goes. */
  private cues() {
    const time = this.studio.time(this.info.id), put = (id: string, at: number | null) => { const el = $(id), x = at === null ? -1 : this.px(at); el.hidden = x < 0 || x > this.width; if (!el.hidden) el.style.translate = `${SIDE + x}px 0`; };
    put('cut-head', time); put('cut-cursor', this.cursor); $('cut-clock').textContent = clock(time ?? this.cursor); $('cut-play').textContent = time === null ? 'Play' : 'Stop'; $('cut-play').setAttribute('aria-pressed', String(time !== null));
  }
  private buttons() {
    const off = (id: string, x: boolean) => { $<HTMLButtonElement>(id).disabled = x; }, none = !this.chosen.size || this.b <= this.a;
    for (const id of ['cut-copy', 'cut-erase', 'cut-smooth', 'cut-align', 'cut-out', 'cut-stretch']) off(id, none);
    off('cut-paste', !this.clip); off('cut-undo', !this.past.length); off('cut-redo', !this.future.length); off('cut-save', !this.dirty);
    $('cut-draw').setAttribute('aria-pressed', String(this.drawing)); $('cut-rows').toggleAttribute('data-drawing', this.drawing);
    const tempo = $<HTMLInputElement>('cut-tempo'); if (document.activeElement !== tempo) tempo.value = String(Math.round(this.tempo * 10) / 10);
  }
  /** Follows the sound. */
  draw() {
    if (!this.open) return;
    const time = this.studio.time(this.info.id); if (time !== null && this.to - this.from < this.take.length && (time > this.to || time < this.from)) this.view(time, time + this.to - this.from);
    this.cues();
  }
}
