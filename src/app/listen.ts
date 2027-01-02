// The listening post of the home page: the eight scenes, played by the real engine. Nothing here is kept or saved.
import { STARTER } from '../engine/patterns.ts';
import { STABS, VOICES, type Meters } from '../engine/settings.ts';
import { Audio } from './audio.ts';
import { PLAY, enter, prepare } from './handoff.ts';
import { Needle, deflect } from './ladder.ts';
import { Store } from './params.ts';
import { Coach, Hand, pad } from './pad.ts';
import { porthole } from './porthole.ts';
import { FACTORY, Morph } from './scenes.ts';
import { encode } from './share.ts';

const CROSSING = 6;   // seconds from one scene to the next
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const keys = [...document.querySelectorAll<HTMLElement>('[data-listen]')], power = $('listen-power'), note = $('listen-note');
const touch = matchMedia('(pointer: coarse)'), hand = new Hand(), coach = new Coach(touch, 0, () => draw());
const store = new Store(), morph = new Morph(store), audio = new Audio(), needle = new Needle();
let settings = store.settings(), on = false, current = 0, chosen = false, sending = false, crossing = 0, gone = false;
let meters: Meters = { voices: Array(VOICES).fill(0), moves: Array(VOICES).fill(0), echo: 0, space: 0, peak: 0, beats: [0, 0, 0, 0, 0], skanks: STABS.map(() => 0), dub: 0, spring: 0, pulse: 0, beat: 0.5, position: 0, note: -1 };

store.subscribe(() => {
  if (sending || gone) return;
  sending = true;
  queueMicrotask(() => { sending = false; settings = store.settings(); send(); });
});
function send() { if (!gone) audio.set(hand.lean(settings)); }
audio.onMeters = (m) => { meters = m; };

function draw() {
  document.body.toggleAttribute('data-on', on);
  power.setAttribute('aria-pressed', String(on));
  keys.forEach((k, i) => k.setAttribute('aria-pressed', String(on && i === current)));
  for (const p of document.querySelectorAll<HTMLElement>('[data-place]')) p.toggleAttribute('data-shown', Number(p.dataset.place) === current);
  $('listen-about').textContent = FACTORY[current]!.about;
  $('listen-stays').textContent = on ? 'The sound keeps playing while you go.' : 'It starts silent, and waits for you.';
  $('hint').textContent = on ? coach.text : '';
  const scene = FACTORY[current]!, letters = encode({ ...scene, drums: scene.drums ?? STARTER });
  $('share-name').textContent = scene.name; $('share-letters').textContent = letters; $<HTMLAnchorElement>('share-open').href = `/play/#s=${letters}`;
  note.textContent = on ? FACTORY[current]!.name : chosen ? 'Off' : 'Pick a scene';
}
async function play(i: number) {
  void prepare();
  const silent = !on, { values, drums } = FACTORY[i]!;
  on = chosen = true; current = i; draw();
  store.drums.use(drums ?? null); store.touch();
  morph.start(values, silent ? 2 : CROSSING, performance.now() / 1000, silent);
  clearInterval(crossing);
  crossing = window.setInterval(() => { morph.tick(performance.now() / 1000); if (!morph.running) clearInterval(crossing); }, 50);
  if (!silent) return;
  try { await audio.start(store.settings()); requestAnimationFrame(swing); }
  catch (error) { console.error(error); on = false; draw(); note.textContent = isSecureContext ? 'The sound could not start. Reload the page.' : 'Sound needs an https address'; }
}
function stop() { on = false; if (hand.held) porthold.free(); draw(); audio.stop(); }
keys.forEach((k, i) => k.closest('li')!.addEventListener('click', () => (on && i === current ? stop() : void play(i))));
document.addEventListener('visibilitychange', () => { if (on && !document.hidden) audio.wake(); });
power.addEventListener('click', () => (on ? stop() : void play(current)));

let last = 0;
function swing(time: number) {
  $('needle').style.setProperty('--a', needle.to(deflect(on ? meters.peak : 0), Math.min(0.1, (time - last) / 1000)).toFixed(2)); last = time;
  if (on || needle.at > -45.8) requestAnimationFrame(swing);
}
const porthold = pad($('pad'), $('finger'), hand, send, () => coach.see(hand.held, on));
document.querySelector('.places')!.addEventListener('click', () => { if (!on) void play(current); });
$('pad').addEventListener('click', () => { if (!on) void play(current); });
let copied = 0;
$('share-send').addEventListener('click', async () => {
  const { href } = $<HTMLAnchorElement>('share-open'), answer = (text: string) => { $('share-send').textContent = text; clearTimeout(copied); copied = window.setTimeout(() => { $('share-send').textContent = 'Send it'; }, 2500); };
  if (touch.matches && navigator.share) {
    try { return await navigator.share({ title: `${FACTORY[current]!.name}, on Bourdon`, url: href }); }
    catch (error) { if ((error as Error).name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(href); answer('Link copied'); } catch { answer('Open it, and copy the address'); }
});
/** With the sound on, the instrument opens around it. Silent, its links are ordinary links. */
let opening = false;
async function open() {
  if (opening) return;
  opening = true;
  try {
    await enter(() => { gone = true; on = false; clearInterval(crossing); return { audio, store, morph, hand, slot: current, felt: coach.felt }; });
  } catch (error) { console.error(error); location.href = PLAY; }
}
for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href="/play"]')) a.addEventListener('click', (e) => {
  if (!on || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault(); void open();
});
addEventListener('popstate', () => { if ((location.pathname === PLAY) !== gone) location.reload(); });   // Back, then Forward
porthole($<HTMLCanvasElement>('view'), () => settings, () => meters, () => on);
draw();
