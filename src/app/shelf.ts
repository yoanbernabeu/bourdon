// The takes and the playlists kept in the browser. The list is always at hand; the gestures of a take are fetched when it is played.
import type { Part, Pass, Take } from './reel.ts';
import { tidy } from './share.ts';

export interface Info { id: string; name: string; date: number; length: number }
/** A take in a playlist, by its number: a take that changes, changes everywhere. */
export interface Item { key: string; take: string; pass: Pass; seconds: number }
/** `hold`: how long a take that waits for the player waits in a sound file, in seconds. */
export interface List { id: string; name: string; date: number; hold: number; items: Item[] }
/** Where takes are kept for good. */
export interface Drawer {
  all(): Promise<Info[]>; take(id: string): Promise<Take | undefined>;
  put(info: Info, take?: Take): Promise<void>; drop(id: string): Promise<void>;
  lists(): Promise<List[]>; putList(list: List): Promise<void>; dropList(id: string): Promise<void>;
}

export class Shelf {
  /** The latest first. */
  infos: Info[] = [];
  lists: List[] = [];
  private unsaved = new Set<string>(); private refused = new Set<string>();   // playlists on their way to the browser, and those it did not take
  private loose = new Map<string, Take>();   // not kept yet, or refused by the browser
  private drawer: Drawer;
  constructor(drawer: Drawer) { this.drawer = drawer; }
  /** Another tab may have added some. */
  async load() {
    try {
      const before = new Map(this.infos.map((x) => [x.id, x])), kept = await this.drawer.all(), ids = new Set(kept.map((x) => x.id));
      // The same objects, which the screen holds; and those that came while the list was being read.
      this.infos = [...kept.map((x) => { const old = this.infos.find((y) => y.id === x.id); return old ? Object.assign(old, x) : x; }), ...this.infos.filter((x) => !ids.has(x.id) && (this.loose.has(x.id) || !before.has(x.id)))];
      const lists = await this.drawer.lists(), old = new Map(this.lists.map((x) => [x.id, x])), have = new Set(lists.map((x) => x.id));
      this.lists = [...lists.map((x) => (this.unsaved.has(x.id) ? old.get(x.id)! : Object.assign(old.get(x.id) ?? x, x))), ...this.lists.filter((x) => !have.has(x.id) && this.unsaved.has(x.id))];
      this.sort();
    }
    catch (error) { console.warn('The takes could not be read', error); }
  }
  /** Lost if the page is closed. */
  fragile(id: string) { return this.loose.has(id); }
  async take(id: string): Promise<Take | undefined> { return this.loose.get(id) ?? this.drawer.take(id).catch(() => undefined); }
  /** In the list at once; the promise says whether the browser has kept it. */
  add(name: string, date: number, take: Take, id: string = crypto.randomUUID()): { info: Info; kept: Promise<boolean> } {
    const info = { id, name: this.free(name, this.infos), date, length: take.length };
    this.infos.push(info); this.sort(); this.loose.set(id, take);
    return { info, kept: this.drawer.put(info, take).then(() => { this.loose.delete(id); return true; }, () => false) };
  }
  rename(info: Info, name: string) { info.name = tidy(name); return this.loose.has(info.id) ? Promise.resolve() : this.drawer.put(info); }
  /** A take has been edited: its playlists play it as it is now. Says whether the browser has kept it. */
  async replace(info: Info, take: Take) {
    const was = info.length; info.length = take.length;
    try { await this.drawer.put(info, take); this.loose.delete(info.id); return true; } catch { if (this.loose.has(info.id)) this.loose.set(info.id, take); else info.length = was; return false; }
  }
  /** Gives back the take, for an undo. Null when it could not be read: then nothing is removed. */
  async remove(info: Info): Promise<Take | null> {
    const take = await this.take(info.id); if (!take) return null;
    await this.drawer.drop(info.id).catch((error) => { if (!this.loose.has(info.id)) throw error; });
    this.loose.delete(info.id); this.infos = this.infos.filter((x) => x.id !== info.id);
    return take;
  }
  // ---- Playlists --------------------------------------------------------------------------------------------------

  /** The items whose take is still there. One that was deleted comes back to its place with an undo. */
  items(list: List) { return list.items.flatMap((item) => { const info = this.infos.find((x) => x.id === item.take); return info ? [{ item, info }] : []; }); }
  /** The playlists that hold a take. */
  using(info: Info) { return this.lists.filter((l) => l.items.some((x) => x.take === info.id)); }
  /** What the reel plays, without the takes that cannot be read. */
  async parts(list: List): Promise<Part[]> {
    const takes = new Map<string, Take | undefined>();
    await Promise.all([...new Set(list.items.map((x) => x.take))].map(async (id) => takes.set(id, this.infos.some((x) => x.id === id) ? await this.take(id) : undefined)));
    return list.items.flatMap(({ key, take, pass, seconds }) => (takes.get(take) ? [{ key, take: takes.get(take)!, pass, seconds }] : []));
  }
  addList(x: Omit<List, 'id'>, id: string = crypto.randomUUID()) {
    const list: List = { ...x, id, name: this.free(x.name, this.lists) };
    this.lists.push(list); this.sort(); return { list, kept: this.keep(list) };
  }
  /** Puts a playlist away as it is now. Says whether the browser has kept it. */
  keep(list: List) { list.name = tidy(list.name); this.unsaved.add(list.id); return this.drawer.putList(structuredClone(list)).then(() => { this.unsaved.delete(list.id); this.refused.delete(list.id); return true; }, () => { this.refused.add(list.id); return false; }); }
  async removeList(list: List) {
    await this.drawer.dropList(list.id).catch((error) => { if (!this.unsaved.has(list.id)) throw error; });
    this.unsaved.delete(list.id); this.lists = this.lists.filter((x) => x.id !== list.id);
  }
  /** Not kept by the browser. */
  adrift(list: List) { return this.refused.has(list.id); }

  /** The name itself, or followed by the first number that is free. */
  private free(name: string, among: { name: string }[]) {
    const taken = new Set(among.map((x) => x.name)), clean = tidy(name), base = clean.replace(/ \d+$/, '').slice(0, 20).trim() || 'Take';
    if (!taken.has(clean)) return clean;
    let n = 2; while (taken.has(`${base} ${n}`)) n++;
    return `${base} ${n}`;
  }
  private sort() { for (const x of [this.infos, this.lists]) x.sort((a, b) => b.date - a.date || a.name.localeCompare(b.name)); }
}

const done = <T>(r: IDBRequest<T>) => new Promise<T>((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
/** IndexedDB, in two parts: reading the list must not read every gesture. */
export function drawer(): Drawer {
  let opened: Promise<IDBDatabase> | null = null;
  const open = () => opened ??= new Promise<IDBDatabase>((yes, no) => {
    const r = indexedDB.open('bourdon', 2);
    r.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion < 1) { r.result.createObjectStore('infos', { keyPath: 'id' }); r.result.createObjectStore('takes'); }
      r.result.createObjectStore('lists', { keyPath: 'id' });
    };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opened = null; }; yes(r.result); }; r.onerror = () => no(r.error);
  }).catch((error) => { opened = null; throw error; });
  const change = async (run: (t: IDBTransaction) => void) => {
    const t = (await open()).transaction(['infos', 'takes', 'lists'], 'readwrite');
    await new Promise<void>((yes, no) => { t.oncomplete = () => yes(); t.onabort = t.onerror = () => no(t.error); run(t); });
  };
  return {
    all: async () => done((await open()).transaction('infos').objectStore('infos').getAll() as IDBRequest<Info[]>),
    take: async (id) => done((await open()).transaction('takes').objectStore('takes').get(id) as IDBRequest<Take | undefined>),
    put: (info, take) => change((t) => { t.objectStore('infos').put(info); if (take) t.objectStore('takes').put(take, info.id); }),
    drop: (id) => change((t) => { t.objectStore('infos').delete(id); t.objectStore('takes').delete(id); }),
    lists: async () => done((await open()).transaction('lists').objectStore('lists').getAll() as IDBRequest<List[]>),
    putList: (list) => change((t) => { t.objectStore('lists').put(list); }), dropList: (id) => change((t) => { t.objectStore('lists').delete(id); }),
  };
}
