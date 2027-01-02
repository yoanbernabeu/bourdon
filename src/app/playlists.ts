// The Playlists side of the Tape view: takes in a row, and how each one gives way to the next.
import { MOST_SECONDS } from './file.ts';
import { clock, type Deck } from './library.ts';
import type { Pass } from './reel.ts';
import { lasts } from './render.ts';
import type { Item, List, Shelf } from './shelf.ts';

export interface Desk {
  say(text: string): void; offer(text: string, undo: () => string): void; list(): void;
  sound(list: List): void; export(list: List): void; gone(list: List): void;
}
const WAYS: [Pass, string, string][] = [['morph', 'Morph', 'It melts into the next one, over these seconds'], ['wait', 'Wait', 'Its last sound holds until you press Next; then they cross over these seconds'], ['stop', 'Stop', 'It fades out over these seconds; the next one waits for you too']];
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => { const el = document.createElement(tag); el.className = className; el.textContent = text; return el; };
export const button = (text: string, title: string, run: () => unknown, className = 'page-key') => { const b = make('button', className, text); b.type = 'button'; b.title = title; b.addEventListener('click', () => void run()); return b; };

export class Playlists {
  private shelf: Shelf; private deck: Deck; private desk: Desk;
  private open: string | null = null;
  private marks: { list: string; key: string | null; el: HTMLElement; play: HTMLButtonElement }[] = [];
  private sounds = new Map<string, HTMLButtonElement>();
  constructor(shelf: Shelf, deck: Deck, desk: Desk) { this.shelf = shelf; this.deck = deck; this.desk = desk; }

  /** Puts it away, tells the one that is playing, and shows it. */
  private async changed(list: List, focus?: [key: string, what: string]) {
    this.deck.relay(list); const kept = this.shelf.keep(list); this.desk.list();
    if (focus) document.querySelector<HTMLElement>(`[data-key="${focus[0]}"] [data-act="${focus[1]}"]:not(:disabled)`)?.focus();
    if (!await kept) { this.desk.list(); this.desk.say(`The browser could not keep ${list.name}. Export it before you leave`); }
  }
  create() { const { list } = this.shelf.addList({ name: 'Playlist', date: Date.now(), hold: 10, items: [] }); this.open = list.id; void this.changed(list); document.querySelector<HTMLElement>('.playlist select[data-add]')?.focus(); }

  rows(): HTMLElement[] { this.marks = []; this.sounds.clear(); return this.shelf.lists.map((list) => this.row(list)); }
  private row(list: List) {
    const el = make('li', 'playlist'), head = make('div', 'take'), name = make('input', 'scene-name'), about = make('span', 'take-about'), acts = make('div', 'take-acts'), items = this.shelf.items(list), open = this.open === list.id;
    name.value = list.name; name.maxLength = 24; name.spellcheck = false; name.autocomplete = 'off'; name.setAttribute('aria-label', 'Name of the playlist');
    name.addEventListener('change', () => { list.name = name.value; void this.changed(list); });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.stopPropagation(); name.blur(); } });
    const long = lasts(items.map(({ item, info }) => ({ ...item, length: info.length })));
    about.textContent = items.length ? `${items.length} take${items.length > 1 ? 's' : ''} · about ${clock(long)}${this.shelf.adrift(list) ? ' · not kept by the browser, export it' : ''}` : 'Empty';
    const play = button('Play', 'Plays it on the instrument', () => (this.deck.now()?.list === list.id ? this.deck.stop() : this.deck.playList(list))); play.disabled = !items.length;
    const show = button(open ? 'Close' : 'Edit', 'Its takes, their order, and how they follow each other', () => { this.open = open ? null : list.id; this.desk.list(); }); show.setAttribute('aria-expanded', String(open));
    const wav = button('WAV', '', () => this.desk.sound(list)); wav.dataset.empty = String(!items.length); this.sounds.set(list.id, wav);
    const out = button('Export', 'Saves a .bourdon file, with all its takes', () => this.desk.export(list)); out.disabled = !items.length;
    acts.append(show, wav, out, button('Copy', 'Makes a second one, with the same takes', () => { const { list: twin } = this.shelf.addList({ ...structuredClone(list), date: Date.now() }); for (const x of twin.items) x.key = crypto.randomUUID(); void this.changed(twin); }), button('Delete', 'Removes the playlist, not its takes. Can be undone for a while', () => this.remove(list)));
    head.append(play, name, about, acts); el.append(head); this.marks.push({ list: list.id, key: null, el: head, play });
    if (open) el.append(this.inside(list, items.map((x) => x.item), items.map((x) => x.info)));
    return el;
  }
  private inside(list: List, items: Item[], infos: { name: string; length: number }[]) {
    const box = make('div', 'inside'), rows = make('ol');
    rows.append(...items.map((item, i) => {
      const li = make('li', 'item'), end = i === items.length - 1; li.dataset.key = item.key;
      const play = button('Play', 'Starts here; while the playlist plays, brings this one in', () => { if (this.deck.now()?.list === list.id) this.deck.next(item.key); else this.deck.playList(list, item.key); });
      const pass = make('select', 'pick'); pass.dataset.act = 'pass'; pass.setAttribute('aria-label', `What happens after ${infos[i]!.name}`);
      for (const [value, text] of end ? [['wait', 'Hold'], ['stop', 'Stop']] : WAYS) pass.append(new Option(text, value));
      pass.value = end && item.pass !== 'stop' ? 'wait' : item.pass;
      pass.title = end ? 'Hold: the last sound goes on. Stop: it fades out, and Power goes off' : WAYS.find((x) => x[0] === item.pass)![2];
      pass.addEventListener('change', () => { const was = item.pass; item.pass = pass.value as Pass; if ((was === 'stop') !== (item.pass === 'stop')) item.seconds = item.pass === 'stop' ? 5 : 20; void this.changed(list, [item.key, 'pass']); });
      const time = this.seconds(item.seconds, 1, item.pass === 'stop' ? 'Length of the fade, in seconds' : 'Length of the crossing, in seconds', (x) => { item.seconds = x; void this.changed(list); });
      if (end && item.pass !== 'stop') time.style.visibility = 'hidden';
      const move = (by: number, text: string, title: string, act: string) => {
        const b = button(text, title, () => { const to = list.items.indexOf(items[i + by]!), from = list.items.indexOf(item); list.items.splice(from, 1); list.items.splice(to, 0, item); void this.changed(list, [item.key, act]); });
        b.disabled = !items[i + by]; b.dataset.act = act; b.setAttribute('aria-label', `${title}: ${infos[i]!.name}`); return b;
      };
      const out = button('✕', 'Takes it out of the playlist', () => { const at = list.items.indexOf(item); list.items.splice(at, 1); void this.changed(list); this.desk.offer(`${infos[i]!.name} is out of ${list.name}`, () => { list.items.splice(at, 0, item); void this.changed(list); return `${infos[i]!.name} is back`; }); });
      out.setAttribute('aria-label', `Take out ${infos[i]!.name}`);
      const moves = make('div', 'item-moves'); moves.append(move(-1, '↑', 'Earlier', 'up'), move(1, '↓', 'Later', 'down'), out);
      const after = make('div', 'item-pass'); after.append(pass, time);
      li.append(play, make('span', 'item-name', `${i + 1}. ${infos[i]!.name}`), make('span', 'take-about', clock(infos[i]!.length)), after, moves);
      this.marks.push({ list: list.id, key: item.key, el: li, play });
      return li;
    }));
    const foot = make('div', 'item-foot'), add = make('select', 'pick'); add.dataset.add = ''; add.setAttribute('aria-label', 'Add a take');
    add.append(new Option('Add a take…', ''), ...this.shelf.infos.map((x) => new Option(`${x.name}, ${clock(x.length)}`, x.id))); add.disabled = !this.shelf.infos.length;
    add.addEventListener('change', () => { if (!add.value) return; list.items.push({ key: crypto.randomUUID(), take: add.value, pass: 'morph', seconds: 20 }); void this.changed(list).then(() => {}); document.querySelector<HTMLElement>('.playlist select[data-add]')?.focus(); });
    foot.append(add);
    if (items.slice(0, -1).some((x) => x.pass === 'wait')) { const label = make('label', 'take-about', 'Wait lasts, in a WAV file '); label.append(this.seconds(list.hold, 0, 'Seconds that a Wait lasts in a WAV file', (x) => { list.hold = x; void this.changed(list); })); foot.append(label); }
    if (!this.shelf.infos.length) foot.append(make('span', 'take-about', 'Record a take first'));
    box.append(rows, foot); return box;
  }
  private seconds(value: number, least: number, title: string, set: (x: number) => void) {
    const el = make('span', 'item-time'), input = make('input'); input.type = 'number'; input.min = String(least); input.max = String(MOST_SECONDS); input.value = String(value); input.title = title; input.setAttribute('aria-label', title);
    input.addEventListener('change', () => { const x = Math.round(Number(input.value)); set(input.value && Number.isFinite(x) ? Math.min(MOST_SECONDS, Math.max(least, x)) : value); });
    el.append(input, ' s'); return el;
  }
  private async remove(list: List) {
    if (this.deck.now()?.list === list.id) this.deck.stop();
    this.desk.gone(list);
    try { await this.shelf.removeList(list); } catch { return this.desk.say('This playlist could not be removed'); }
    this.desk.list(); this.desk.offer(`${list.name} is deleted. Its takes are still there`, () => { const { id, ...rest } = list, back = this.shelf.addList(rest, id); void this.changed(back.list); return `${back.list.name} is back`; });
  }
  /** Moves what moves. `job`: the sound file that is being made. */
  draw(job: { id: string; done: number } | null) {
    const now = this.deck.now();
    for (const { list, key, el, play } of this.marks) {
      const on = now?.list === list && (key === null || now.key === key);
      el.toggleAttribute('data-now', on);
      if (key === null) { play.textContent = on ? 'Stop' : 'Play'; play.setAttribute('aria-pressed', String(on)); } else play.disabled = on;
    }
    for (const [id, wav] of this.sounds) showJob(wav, job, id, wav.dataset.empty === 'true');
  }
}
/** The button that makes a sound file, and then says how far it is. */
export function showJob(wav: HTMLButtonElement, job: { id: string; done: number } | null, id: string, empty = false) {
  const doing = job?.id === id;
  wav.textContent = doing ? `${Math.floor(100 * job.done)} %` : 'WAV'; wav.setAttribute('aria-pressed', String(doing)); wav.disabled = empty || (Boolean(job) && !doing);
  wav.title = doing ? 'Click to give up' : job ? 'Another sound file is being made' : 'Makes a sound file, without playing it';
}
