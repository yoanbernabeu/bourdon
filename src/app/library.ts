// The Tape view: the takes kept in the browser, what can be done with each one, and the one that is playing.
import { header } from '../engine/wav.ts';
import { decodePiano } from './audio.ts';
import { read, write } from './file.ts';
import type { Take } from './reel.ts';
import { frames } from './render.ts';
import type { Rendered } from './render.worker.ts';
import type { Info, Shelf } from './shelf.ts';

export const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** Saves a file on the computer of the player. */
export function give(file: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name.replace(/[\\/:*?"<>|]/g, '-'); a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export interface Deck {
  /** Which take is playing, and how far. */
  now(): { id: string; time: number } | null;
  play(info: Info, at?: number): void; stop(): void;
  /** The list has changed. */
  changed(): void;
}
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Library {
  open = false;
  private shelf: Shelf; private deck: Deck;
  private rows = new Map<string, { el: HTMLElement; play: HTMLButtonElement; wav: HTMLButtonElement }>();
  private job: { id: string; worker: Worker | null; done: number } | null = null;
  private undo: { info: Info; take: Take } | null = null; private timer = 0; private sliding = false;

  constructor(shelf: Shelf, deck: Deck) {
    this.shelf = shelf; this.deck = deck;
    for (const el of document.querySelectorAll('[data-tape]')) el.addEventListener('click', () => this.show(true));
    $('tape-back').addEventListener('click', () => this.show(false));
    $('tape-undo').addEventListener('click', () => this.bringBack());
    const file = $<HTMLInputElement>('tape-file');
    $('tape-import').addEventListener('click', () => file.click());
    file.addEventListener('change', () => { const files = [...file.files ?? []]; file.value = ''; void this.take(files); });
    const slide = $<HTMLInputElement>('tape-at');
    slide.addEventListener('input', () => { this.sliding = true; $('tape-time').textContent = clock(Number(slide.value)); });
    slide.addEventListener('change', () => { this.sliding = false; const now = deck.now(), info = now && shelf.infos.find((x) => x.id === now.id); if (info) deck.play(info, Number(slide.value)); });
    $('tape-stop').addEventListener('click', () => deck.stop());
    addEventListener('beforeunload', (e) => { if (this.job || shelf.infos.some((x) => shelf.fragile(x.id))) e.preventDefault(); });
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
    const { shelf } = this; this.rows.clear();
    $('tape-empty').hidden = shelf.infos.length > 0;
    $('tape-list').replaceChildren(...shelf.infos.map((info) => this.row(info)));
    this.draw();
  }
  private row(info: Info) {
    const el = document.createElement('li'), name = document.createElement('input'), about = document.createElement('span'), acts = document.createElement('div');
    const button = (text: string, title: string, run: () => unknown) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'page-key'; b.textContent = text; b.title = title; b.addEventListener('click', () => void run()); return b;
    };
    el.className = 'take'; name.className = 'scene-name'; about.className = 'take-about'; acts.className = 'take-acts';
    name.value = info.name; name.maxLength = 24; name.spellcheck = false; name.autocomplete = 'off'; name.setAttribute('aria-label', 'Name of the take');
    name.addEventListener('change', () => { void this.shelf.rename(info, name.value).catch(() => this.say('The browser refuses to keep this name')); name.value = info.name; this.deck.changed(); });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.stopPropagation(); name.blur(); } });
    about.textContent = `${clock(info.length)}${info.date ? ` · ${new Date(info.date).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}${this.shelf.fragile(info.id) ? ' · not kept by the browser, export it' : ''}`;
    const play = button('Play', 'Plays it on the instrument', () => (this.deck.now()?.id === info.id ? this.deck.stop() : this.deck.play(info)));
    const wav = button('WAV', 'Makes a sound file, without playing it', () => (this.job?.id === info.id ? this.cancel() : this.wav(info)));
    acts.append(wav, button('Export', 'Saves a .bourdon file: whoever opens it can play it on the instrument', () => this.export(info)),
      button('Copy', 'Makes a second one', () => this.copy(info)), button('Delete', 'Removes it. Can be undone for a while', () => this.remove(info)));
    el.append(play, name, about, acts); this.rows.set(info.id, { el, play, wav });
    return el;
  }
  draw() {
    if (!this.open) return;
    const now = this.deck.now(), { job } = this;
    for (const [id, { el, play, wav }] of this.rows) {
      const on = now?.id === id, doing = job?.id === id;
      el.toggleAttribute('data-now', on); play.textContent = on ? 'Stop' : 'Play'; play.setAttribute('aria-pressed', String(on));
      wav.textContent = doing ? `${Math.floor(100 * job!.done)} %` : 'WAV'; wav.setAttribute('aria-pressed', String(doing)); wav.disabled = Boolean(job) && !doing;
      wav.title = doing ? 'Click to give up' : job ? 'Another sound file is being made' : 'Makes a sound file, without playing it';
    }
    $('tape-deck').hidden = !now;
    const info = now && this.shelf.infos.find((x) => x.id === now.id);
    if (!info) return;
    const slide = $<HTMLInputElement>('tape-at');
    $('tape-name').textContent = info.name; $('tape-length').textContent = clock(info.length); slide.max = String(info.length);
    if (!this.sliding) { slide.value = String(now!.time); $('tape-time').textContent = clock(now!.time); }
    slide.setAttribute('aria-valuetext', `${clock(Number(slide.value))} of ${clock(info.length)}`);
  }

  /** A line under the list, for a while. */
  say(text: string, undo = false) {
    if (!undo) this.undo = null;
    $('tape-says').textContent = text; $('tape-undo').hidden = !undo; clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { this.undo = null; $('tape-says').textContent = ''; $('tape-undo').hidden = true; }, 12000);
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
    if (this.deck.now()?.id === info.id) this.deck.stop();
    if (this.job?.id === info.id) this.cancel();
    const take = await this.shelf.remove(info).catch(() => null);
    if (!take) return this.say('This take could not be removed');
    this.undo = { info, take }; this.list(); this.say(`${info.name} is deleted`, true);
  }
  private bringBack() { const { undo } = this; if (!undo) return; this.add(undo.info.name, undo.info.date, undo.take, undo.info.id); this.list(); this.say(`${undo.info.name} is back`); }

  private async export(info: Info) { const take = await this.fetch(info); if (take) give(await write([{ name: info.name, date: info.date, take }]), `${info.name}.bourdon`); }
  private async take(files: File[]) {
    let n = 0, last = '', problem = '';
    for (const file of files) {
      try { for (const e of await read(file)) { last = this.add(e.name, e.date || Date.now(), e.take).name; n++; } }
      catch (error) { problem = `${file.name}: ${(error as Error).message}`; }
    }
    this.list(); this.say(problem || (n > 1 ? `${n} takes added` : `${last} is added`));
  }

  private cancel() { this.job?.worker?.terminate(); this.job = null; this.draw(); }
  private async wav(info: Info) {
    if (this.job) return;
    const job = this.job = { id: info.id, worker: null as Worker | null, done: 0 }, over = (text: string) => { if (this.job === job) { this.cancel(); if (text) this.say(text); } };
    this.draw();
    const take = await this.fetch(info);
    if (!take) return over('This take could not be read');
    if (frames(take) * 6 > 4e9) return over('This take is too long for a WAV file');
    const piano = await decodePiano(take.rate).catch((error) => { console.warn('The recorded piano could not be loaded', error); return null; });
    if (this.job !== job) return;
    const parts: Blob[] = []; let loose: Uint8Array<ArrayBuffer>[] = [], bytes = 0;
    job.worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });
    job.worker.onerror = (e) => { console.error(e.message); over('The sound file could not be made'); };
    job.worker.onmessage = ({ data }: MessageEvent<Rendered>) => {
      loose.push(data.pcm); bytes += data.pcm.length; job.done = data.done;
      if (loose.length >= 60 || data.done >= 1) { parts.push(new Blob(loose)); loose = []; }   // blobs can leave the memory for the disk
      if (data.done >= 1) { over(''); give(new Blob([header(take.rate, bytes), ...parts], { type: 'audio/wav' }), `${info.name}.wav`); this.say(piano ? `${info.name}.wav is ready` : `${info.name}.wav is ready, with the computed piano: the recorded one could not be loaded`); }
      else this.draw();
    };
    job.worker.postMessage({ take, piano });
  }
}
