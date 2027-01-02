// The takes kept in the browser. The list is always at hand; the gestures of a take are fetched when it is played.
import type { Take } from './reel.ts';
import { tidy } from './share.ts';

export interface Info { id: string; name: string; date: number; length: number }
/** Where takes are kept for good. */
export interface Drawer {
  all(): Promise<Info[]>; take(id: string): Promise<Take | undefined>;
  put(info: Info, take?: Take): Promise<void>; drop(id: string): Promise<void>;
}

export class Shelf {
  /** The latest first. */
  infos: Info[] = [];
  private loose = new Map<string, Take>();   // not kept yet, or refused by the browser
  private drawer: Drawer;
  constructor(drawer: Drawer) { this.drawer = drawer; }
  /** Another tab may have added some. */
  async load() {
    try {
      const before = new Map(this.infos.map((x) => [x.id, x])), kept = await this.drawer.all(), ids = new Set(kept.map((x) => x.id));
      // The same objects, which the screen holds; and those that came while the list was being read.
      this.infos = [...kept.map((x) => { const old = this.infos.find((y) => y.id === x.id); return old ? Object.assign(old, x) : x; }), ...this.infos.filter((x) => !ids.has(x.id) && (this.loose.has(x.id) || !before.has(x.id)))];
      this.sort();
    }
    catch (error) { console.warn('The takes could not be read', error); }
  }
  /** Lost if the page is closed. */
  fragile(id: string) { return this.loose.has(id); }
  async take(id: string): Promise<Take | undefined> { return this.loose.get(id) ?? this.drawer.take(id).catch(() => undefined); }
  /** In the list at once; the promise says whether the browser has kept it. */
  add(name: string, date: number, take: Take, id: string = crypto.randomUUID()): { info: Info; kept: Promise<boolean> } {
    const info = { id, name: this.free(name), date, length: take.length };
    this.infos.push(info); this.sort(); this.loose.set(id, take);
    return { info, kept: this.drawer.put(info, take).then(() => { this.loose.delete(id); return true; }, () => false) };
  }
  rename(info: Info, name: string) { info.name = tidy(name); return this.loose.has(info.id) ? Promise.resolve() : this.drawer.put(info); }
  /** Gives back the take, for an undo. Null when it could not be read: then nothing is removed. */
  async remove(info: Info): Promise<Take | null> {
    const take = await this.take(info.id); if (!take) return null;
    await this.drawer.drop(info.id).catch((error) => { if (!this.loose.has(info.id)) throw error; });
    this.loose.delete(info.id); this.infos = this.infos.filter((x) => x.id !== info.id);
    return take;
  }
  /** The name itself, or followed by the first number that is free. */
  private free(name: string) {
    const taken = new Set(this.infos.map((x) => x.name)), clean = tidy(name), base = clean.replace(/ \d+$/, '').slice(0, 20).trim() || 'Take';
    if (!taken.has(clean)) return clean;
    let n = 2; while (taken.has(`${base} ${n}`)) n++;
    return `${base} ${n}`;
  }
  private sort() { this.infos.sort((a, b) => b.date - a.date || a.name.localeCompare(b.name)); }
}

const done = <T>(r: IDBRequest<T>) => new Promise<T>((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
/** IndexedDB, in two parts: reading the list must not read every gesture. */
export function drawer(): Drawer {
  let opened: Promise<IDBDatabase> | null = null;
  const open = () => opened ??= new Promise<IDBDatabase>((yes, no) => {
    const r = indexedDB.open('bourdon', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('infos', { keyPath: 'id' }); r.result.createObjectStore('takes'); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opened = null; }; yes(r.result); }; r.onerror = () => no(r.error);
  }).catch((error) => { opened = null; throw error; });
  const change = async (run: (t: IDBTransaction) => void) => {
    const t = (await open()).transaction(['infos', 'takes'], 'readwrite');
    await new Promise<void>((yes, no) => { t.oncomplete = () => yes(); t.onabort = t.onerror = () => no(t.error); run(t); });
  };
  return {
    all: async () => done((await open()).transaction('infos').objectStore('infos').getAll() as IDBRequest<Info[]>),
    take: async (id) => done((await open()).transaction('takes').objectStore('takes').get(id) as IDBRequest<Take | undefined>),
    put: (info, take) => change((t) => { t.objectStore('infos').put(info); if (take) t.objectStore('takes').put(take, info.id); }),
    drop: (id) => change((t) => { t.objectStore('infos').delete(id); t.objectStore('takes').delete(id); }),
  };
}
