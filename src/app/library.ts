// The Tape view: the takes and the playlists kept in the browser, what can be done with each one, and what is playing.
import { header } from '../engine/wav.ts';
import { decodePiano } from './audio.ts';
import { read, write } from './file.ts';
import { Playlists, button, showJob } from './playlists.ts';
import { alone, type Part, type Take } from './reel.ts';
import { lasts } from './render.ts';
import type { Rendered } from './render.worker.ts';
import type { Info, List, Shelf } from './shelf.ts';
import { Timeline } from './timeline.ts';

export const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** Saves a file on the computer of the player. */
export function give(file: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name.replace(/[\\/:*?"<>|]/g, '-'); a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export interface Deck {
  /** Which take is heard, and how far; in which playlist, and at which place. */
  now(): { id: string; time: number; list?: string; key?: string } | null;
  /** `draft`: the take as it is being edited. */
  play(info: Info, at?: number, draft?: Take): void; stop(): void;
  /** `key`: the place where it begins. */
  playList(list: List, key?: string): void;
  /** Brings in the next take of the playlist, or the one at this place. */
  next(key?: string): void;
  /** A playlist was edited: it may be the one that is playing. */
  relay(list: List): void;
  /** A take of this playlist has been edited. */
  renew(list: List, take: string): void;
  /** The list has changed. */
  changed(): void;
}
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Library {
  open = false;
  private shelf: Shelf; private deck: Deck;
  private rows = new Map<string, { el: HTMLElement; play: HTMLButtonElement; wav: HTMLButtonElement }>();
  private job: { id: string; worker: Worker | null; done: number } | null = null;
  private undo: (() => string) | null = null; private timer = 0; private sliding = false; private sure = '';
  private timeline: Timeline;
  private side: 'takes' | 'lists' = 'takes'; private playlists: Playlists;

  constructor(shelf: Shelf, deck: Deck) {
    this.shelf = shelf; this.deck = deck;
    this.playlists = new Playlists(shelf, deck, {
      say: (text) => this.say(text), offer: (text, undo) => this.say(text, undo), list: () => this.list(), gone: (list) => { if (this.job?.id === list.id) this.cancel(); },
      sound: (list) => { if (this.job?.id === list.id) this.cancel(); else void this.wav(list.id, list.name, () => shelf.parts(list), list.hold); },
      export: (list) => void this.exportList(list),
    });
    this.timeline = new Timeline({
      time: (id) => { const now = this.alone(); return now?.id === id ? now.time : null; }, play: (info, at, take) => deck.play(info, at, take), stop: () => { if (this.alone()) deck.stop(); },
      save: async (info, take) => { const ok = await shelf.replace(info, take); for (const x of shelf.using(info)) deck.renew(x, info.id); return ok; },
      copy: (name, take) => { const info = this.add(name, Date.now(), take); this.say(`${info.name} is added`); }, closed: () => this.list(),
    });
    for (const el of document.querySelectorAll<HTMLElement>('[data-side]')) el.addEventListener('click', () => { this.side = el.dataset.side as 'takes' | 'lists'; this.list(); });
    $('tape-new').addEventListener('click', () => this.playlists.create());
    $('tape-next').addEventListener('click', () => deck.next());
    for (const el of document.querySelectorAll('[data-tape]')) el.addEventListener('click', () => this.show(true));
    $('tape-back').addEventListener('click', () => this.show(false));
    $('tape-undo').addEventListener('click', () => { const { undo } = this; if (undo) this.say(undo()); });
    const file = $<HTMLInputElement>('tape-file');
    $('tape-import').addEventListener('click', () => file.click());
    file.addEventListener('change', () => { const files = [...file.files ?? []]; file.value = ''; void this.take(files); });
    const slide = $<HTMLInputElement>('tape-at');
    slide.addEventListener('input', () => { this.sliding = true; $('tape-time').textContent = clock(Number(slide.value)); });
    slide.addEventListener('change', () => { this.sliding = false; const now = deck.now(), info = now && !now.list && shelf.infos.find((x) => x.id === now.id); if (info) deck.play(info, Number(slide.value)); });
    $('tape-stop').addEventListener('click', () => deck.stop());
    addEventListener('beforeunload', (e) => { if (this.job || shelf.infos.some((x) => shelf.fragile(x.id)) || shelf.lists.some((x) => shelf.adrift(x))) e.preventDefault(); });
  }

  show(on: boolean) {
    if (on === this.open) return;
    this.open = on; $('tape').hidden = !on; document.querySelector('main')!.inert = on;
    if (on) { this.list(); $('tape-back').focus(); void this.shelf.load().then(() => { if (!$('tape-list').contains(document.activeElement)) this.list(); }); }
    else document.querySelectorAll<HTMLElement>('[data-tape]').forEach((el) => { if (el.offsetParent) el.focus({ preventScroll: true }); });
  }

  /** Rebuilds the list; `draw` only moves what moves. */
  list() {
    this.deck.changed();
    if (!this.open) return;
    const { shelf } = this, lists = this.side === 'lists'; this.rows.clear();
    for (const el of document.querySelectorAll<HTMLElement>('[data-side]')) el.setAttribute('aria-pressed', String(el.dataset.side === this.side));
    $('tape-new').hidden = !lists; $('tape-empty').hidden = lists || shelf.infos.length > 0; $('tape-none').hidden = !lists || shelf.lists.length > 0;
    $('tape-list').replaceChildren(...(lists ? this.playlists.rows() : shelf.infos.map((info) => this.row(info))));
    this.draw();
  }
  /** The take that plays by itself, in no playlist. */
  private alone() { const now = this.deck.now(); return now?.list ? null : now; }
  private row(info: Info) {
    const { shelf } = this;
    const el = document.createElement('li'), name = document.createElement('input'), about = document.createElement('span'), acts = document.createElement('div');
    el.className = 'take'; name.className = 'scene-name'; about.className = 'take-about'; acts.className = 'take-acts';
    name.value = info.name; name.maxLength = 24; name.spellcheck = false; name.autocomplete = 'off'; name.setAttribute('aria-label', 'Name of the take');
    name.addEventListener('change', () => { void this.shelf.rename(info, name.value).catch(() => this.say('The browser refuses to keep this name')); name.value = info.name; this.deck.changed(); });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.stopPropagation(); name.blur(); } });
    about.textContent = `${clock(info.length)}${info.date ? ` · ${new Date(info.date).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}${this.shelf.fragile(info.id) ? ' · not kept by the browser, export it' : ''}`;
    const play = button('Play', 'Plays it on the instrument', () => (this.alone()?.id === info.id ? this.deck.stop() : this.deck.play(info)));
    const wav = button('WAV', 'Makes a sound file, without playing it', () => (this.job?.id === info.id ? this.cancel() : this.wav(info.id, info.name, async () => { const take = await shelf.take(info.id); return take ? alone(take) : []; })));
    const edit = button('Edit', 'Shows its gestures along the time: move, erase, copy, smooth, change the tempo', async () => { const take = await this.fetch(info); if (!take) return; if (this.alone()?.id === info.id) this.deck.stop(); this.timeline.show(info, take); }); edit.classList.add('wide-only');
    acts.append(edit, wav, button('Export', 'Saves a .bourdon file: whoever opens it can play it on the instrument', () => this.export(info)),
      button('Copy', 'Makes a second one', () => this.copy(info)), button('Delete', 'Removes it. Can be undone for a while', () => this.remove(info)));
    el.append(play, name, about, acts); this.rows.set(info.id, { el, play, wav });
    return el;
  }
  draw() {
    if (!this.open) return;
    const now = this.deck.now(), { job } = this; this.timeline.draw();
    if (this.side === 'lists') this.playlists.draw(job);
    for (const [id, { el, play, wav }] of this.rows) {
      const on = this.alone()?.id === id;
      el.toggleAttribute('data-now', on); play.textContent = on ? 'Stop' : 'Play'; play.setAttribute('aria-pressed', String(on));
      showJob(wav, job, id);
    }
    $('tape-deck').hidden = !now;
    const info = now && this.shelf.infos.find((x) => x.id === now.id);
    if (!info) return;
    const slide = $<HTMLInputElement>('tape-at');
    slide.disabled = Boolean(now!.list); $('tape-next').hidden = !now!.list;
    $('tape-name').textContent = info.name; $('tape-length').textContent = clock(info.length); slide.max = String(info.length);
    if (!this.sliding) { slide.value = String(now!.time); $('tape-time').textContent = clock(now!.time); }
    slide.setAttribute('aria-valuetext', `${clock(Number(slide.value))} of ${clock(info.length)}`);
  }

  /** A line under the list, for a while. */
  say(text: string, undo: (() => string) | null = null) {
    this.undo = undo; this.sure = '';
    $('tape-says').textContent = text; $('tape-undo').hidden = !undo; clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { this.undo = null; this.sure = ''; $('tape-says').textContent = ''; $('tape-undo').hidden = true; }, 12000);
  }
  private async fetch(info: Info) { const take = await this.shelf.take(info.id); if (!take) this.say('This take could not be read'); return take; }

  /** Adds a take; says so when the browser cannot keep it. */
  add(name: string, date: number, take: Take, id?: string) {
    const { info, kept } = this.shelf.add(name, date, take, id);
    void kept.then((ok) => { if (!ok) this.say(`The browser could not keep ${info.name}. Export it before you leave`); this.list(); });
    return info;
  }
  private async copy(info: Info) { const take = await this.fetch(info); if (take) { this.add(info.name, Date.now(), structuredClone(take)); this.list(); } }
  private async remove(info: Info) {
    const used = this.shelf.using(info);
    if (used.length && this.sure !== info.id) { this.say(`${info.name} is in ${used.map((x) => x.name).join(', ')}. Press Delete again to remove it there too`); this.sure = info.id; return; }
    if (this.alone()?.id === info.id) this.deck.stop();
    if (this.job?.id === info.id) this.cancel();
    const take = await this.shelf.remove(info).catch(() => null);
    if (!take) return this.say('This take could not be removed');
    const relay = () => { for (const x of used) this.deck.relay(x); };
    relay(); this.list(); this.say(`${info.name} is deleted`, () => { const back = this.add(info.name, info.date, take, info.id); relay(); this.list(); return `${back.name} is back`; });
  }

  private async export(info: Info) { const take = await this.fetch(info); if (take) give(await write([{ name: info.name, date: info.date, take }]), `${info.name}.bourdon`); }
  private async exportList(list: List) {
    const items = this.shelf.items(list), infos = [...new Set(items.map((x) => x.info))], takes = await Promise.all(infos.map((x) => this.shelf.take(x.id)));
    if (takes.some((x) => !x)) return this.say('A take of this playlist could not be read');
    give(await write(infos.map((x, i) => ({ name: x.name, date: x.date, take: takes[i]! })), [{ name: list.name, hold: list.hold, items: items.map(({ item, info }) => ({ take: infos.indexOf(info), pass: item.pass, seconds: item.seconds })) }]), `${list.name}.bourdon`);
  }
  private async take(files: File[]) {
    let n = 0, lists = 0, last = '', problem = '';
    for (const file of files) {
      try {
        const found = await read(file), ids = found.takes.map((e) => { const info = this.add(e.name, e.date || Date.now(), e.take); last = info.name; n++; return info.id; });
        for (const l of found.lists) { void this.shelf.addList({ name: l.name, date: Date.now(), hold: l.hold, items: l.items.map((x) => ({ ...x, key: crypto.randomUUID(), take: ids[x.take]! })) }).kept.then((ok) => { if (!ok) this.say('The browser could not keep this playlist. Export it before you leave'); }); lists++; }
      }
      catch (error) { problem = `${file.name}: ${(error as Error).message}`; }
    }
    if (lists) this.side = 'lists'; else if (n) this.side = 'takes';
    this.list(); this.say(problem || (lists ? `${lists > 1 ? `${lists} playlists` : 'A playlist'} and ${n > 1 ? `${n} takes` : 'its take'} added` : n > 1 ? `${n} takes added` : `${last} is added`));
  }

  private cancel() { this.job?.worker?.terminate(); this.job = null; this.draw(); }
  private async wav(id: string, name: string, fetch: () => Promise<Part[]>, hold = 0) {
    if (this.job) return;
    const job = this.job = { id, worker: null as Worker | null, done: 0 }, over = (text: string) => { if (this.job === job) { this.cancel(); if (text) this.say(text); } };
    this.draw();
    const parts = await fetch().catch(() => []);
    if (!parts.length) return over('This take could not be read');
    const { rate } = parts[0]!.take;
    if (lasts(parts.map((p) => ({ ...p, length: p.take.length })), hold) * rate * 6 > 3.9e9) return over(`${name} is too long for a WAV file`);
    const piano = await decodePiano(rate).catch((error) => { console.warn('The recorded piano could not be loaded', error); return null; });
    if (this.job !== job) return;
    const blobs: Blob[] = []; let loose: Uint8Array<ArrayBuffer>[] = [], bytes = 0;
    job.worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });
    job.worker.onerror = (e) => { console.error(e.message); over('The sound file could not be made'); };
    job.worker.onmessage = ({ data }: MessageEvent<Rendered>) => {
      loose.push(data.pcm); bytes += data.pcm.length; job.done = data.done;
      if (loose.length >= 60 || data.done >= 1) { blobs.push(new Blob(loose)); loose = []; }   // blobs can leave the memory for the disk
      if (data.done >= 1) { over(''); give(new Blob([header(rate, bytes), ...blobs], { type: 'audio/wav' }), `${name}.wav`); this.say(piano ? `${name}.wav is ready` : `${name}.wav is ready, with the computed piano: the recorded one could not be loaded`); }
      else this.draw();
    };
    job.worker.postMessage({ parts, piano, hold });
  }
}
