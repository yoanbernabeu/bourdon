// From the home page to the instrument without a cut. The address changes but the page is not loaded again: its content is
// replaced, and the instrument takes over the engine that is playing, with everything that moves in it.
import type { Audio } from './audio.ts';
import type { Hand } from './pad.ts';
import type { Store } from './params.ts';
import type { Morph } from './scenes.ts';

export interface Live { audio: Audio; store: Store; morph: Morph; hand: Hand; slot: number; felt: number }
/** What the home page leaves to the instrument, when it opens it with the sound on. */
export const handoff: { live: Live | null } = { live: null };

export const PLAY = '/play/';
let page: Promise<Document> | null = null;
const load = () => page ??= fetch(PLAY).then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return new DOMParser().parseFromString(await r.text(), 'text/html'); }).catch((error) => { page = null; throw error; });
const scripts = (from: Document) => [...from.querySelectorAll<HTMLScriptElement>('script[type=module]')];

/** Brings the instrument near, so that it opens at once. */
export async function prepare() {
  try {
    for (const { src } of scripts(await load())) if (src) document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href: src }));
  } catch { /* it will be asked for again */ }
}
/** Puts the instrument in place of this page. `leave` is called once nothing can fail any more but its script. */
export async function enter(leave: () => Live) {
  const next = await load(), here = new Set([...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].map((l) => l.href));
  await Promise.all([...next.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].filter((l) => !here.has(l.href)).map((l) => new Promise((done, fail) => {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: l.href, onload: done, onerror: fail }));
  })));
  for (const s of next.head.querySelectorAll('style')) document.head.append(document.importNode(s, true));
  const code = scripts(next);
  const swap = async () => {
    handoff.live = leave();
    history.pushState(null, '', PLAY);
    document.title = next.title;
    for (const e of code) e.remove();
    document.body.replaceWith(document.adoptNode(next.body));
    scrollTo({ top: 0, behavior: 'instant' });
    await Promise.all(code.map((old) => new Promise((done, fail) => {
      const s = Object.assign(document.createElement('script'), { type: 'module', onload: done, onerror: fail });
      if (old.src) s.src = old.src; else { s.textContent = old.textContent; done(null); }
      document.body.append(s);
    }))).catch(() => location.reload());
  };
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) await document.startViewTransition(swap).updateCallbackDone;
  else await swap();
}
