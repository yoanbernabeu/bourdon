import { LANES, STARTER, type DrumLines } from '../engine/patterns.ts';
import type { Meters } from '../engine/settings.ts';
import { MOVES, STABS, VOICES } from '../engine/settings.ts';
import { Autopilot } from './autopilot.ts';
import { Audio } from './audio.ts';
import { Drums } from './drums.ts';
import { Editor } from './editor.ts';
import { Needle, deflect, fall, heights } from './ladder.ts';
import { handoff } from './handoff.ts';
import { Library, clock, give } from './library.ts';
import { Midi } from './midi.ts';
import { overdub } from './overdub.ts';
import { BEATS, EDITION, Store, b, params, k, upgrade, v } from './params.ts';
import { Coach, Hand, pad } from './pad.ts';
import { porthole } from './porthole.ts';
import { FACTORY, Morph, Scenes, atTempo, blank, capture, type Scene } from './scenes.ts';
import { alone, type Log, type Part, type Take } from './reel.ts';
import { decode, encode } from './share.ts';
import { Shelf, drawer, type Info, type List } from './shelf.ts';
import { Tape } from './tape.ts';
import { DUB, KIT, MOVE, PATTERN, SKANK, Surface, buttonTarget, faderTarget, knobTarget, soloTarget } from './surface.ts';

const SAVED = 'bourdon.settings', SCENES = 'bourdon.scenes', DRUMS = 'bourdon.drums';
const PAGE_HINTS = [
  'Brightness, wandering and reverb of each voice.',
  'Interval above the root, beating, octave.',
  'Source of each voice, its body, its echo.',
  'What moves in each voice, how fast, how much.',
  'Sound of the sub, the drums and the pulse.',
  'When drums strike, and where drones go.',
  '',   // the chord stands there
  'What sways in each skank. Echo and Spring are theirs alone.',
];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];

const read = (key: string) => { try { return JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>; } catch { return {}; } };
const keep = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };   // storage can be full or blocked
const saved = read(SAVED);
const { live } = handoff; handoff.live = null;   // the sound of the home page, still playing
const own = new Store(upgrade(saved, saved.edition)), store = live?.store ?? own, scenes = new Scenes(read(SCENES)), morph = live?.morph ?? new Morph(store);
if (!live) store.drums = new Drums(read(DRUMS), saved.groove);
const autopilot = new Autopilot(store, () => FACTORY.map((_, i) => scenes.get(i)));
const audio = live?.audio ?? new Audio();
const hand = live?.hand ?? new Hand();
let settings = store.settings();
const tape = new Tape(store, hand);
function send() {
  if (!tape.playing) return audio.set(hand.lean(settings), tape.note());
  const mine = tape.touched(); if (mine) audio.hold(mine);   // the take goes on with the rest
  if (tape.released) giveBack(['hand']);
}
let meters: Meters = { voices: Array(VOICES).fill(0), moves: Array(VOICES).fill(0), echo: 0, space: 0, peak: 0, beats: [0, 0, 0, 0, 0], skanks: STABS.map(() => 0), dub: 0, spring: 0, pulse: 0, beat: 0.5, position: 0, note: -1 };
let power = false, problem = '';
let started = false;   // a rhythm has been heard, or the player has set the tempo, since Power: from then on only the knob and Tap change it

function silence() {
  stopReplay(); morph.cancel(); autopilot.drop();
  audio.panic(tape.note(true));
  for (let i = 0; i < VOICES; i++) store.set(v(i, 'mute'), 1);
  for (let i = 0; i < 5; i++) store.set(b(i, 'mute'), 1);
  STABS.forEach((_, i) => store.set(k(i, 'mute'), 1));
  store.set('echo.hold', 0); store.set('dub.hold', 0); store.set('space.freeze', 0);
}
const surface = new Surface(store, silence, () => refresh(), (i) => pickScene(i));
surface.scene = scenes.current;
const editor = new Editor(store, () => refresh());
surface.grid = editor;
const midi = new Midi({
  console: (data) => surface.message(data),
  note: (n) => store.set('root', (n % 12) / 11),
  lamps: () => surface.lamps(),
  connection(state) {
    if (state !== 'connected') surface.forget();
    const text = {
      connected: 'MIDImix connected',
      absent: 'Plug in a MIDImix, or play with the mouse',
      refused: 'MIDI is blocked: allow it in the site settings.',
      unsupported: 'This browser has no MIDI. Open Bourdon in Chrome or Edge to use the MIDImix.',
    }[state];
    for (const el of all('[data-midi]')) el.textContent = text;
  },
});

// ---- From the values to the sound, the storage and the screen --------------------------------------------------

let incoming: DrumLines | null = null;   // the grid of the scene that is coming in
let sending = false, saving = 0;
store.subscribe((id) => {
  if (id === 'drums') incoming = null;   // the player writes: theirs from now on
  if (!sending) {
    sending = true;   // one message for all the changes of one event; works in a hidden tab too
    queueMicrotask(() => { sending = false; started ||= power && store.inTime(); midi.refresh(); settings = store.settings(); send(); });
  }
  const save = () => { saving = 0; keep(SAVED, { edition: EDITION, ...store.saved() }); keep(DRUMS, { lines: store.drums.own }); };
  if (autopilot.busy) saving ||= window.setTimeout(save, 5000);   // it never rests: now and then is enough
  else { clearTimeout(saving); saving = window.setTimeout(save, 400); }
  requestDraw();
});

const controls = all('[data-control]').map((el) => ({
  el, knob: el.dataset.control === 'knob',
  slider: el.matches('[role=slider]') ? el : el.querySelector<HTMLElement>('[role=slider]')!,
  label: el.querySelector('[data-label]'), value: el.querySelector('[data-value]'),
  strip: el.dataset.strip === undefined ? -1 : Number(el.dataset.strip), row: Number(el.dataset.row ?? 0),
}));
type Control = (typeof controls)[number];
const target = (c: Control) => c.el.dataset.id ?? (c.row === 3 ? faderTarget(surface.page, c.strip) : knobTarget(surface.page, c.strip, c.row));
/** What a rocker drives; null when the page gives it nothing to do. */
const rocker = (el: HTMLElement) => {
  const strip = Number(el.dataset.strip), { button } = el.dataset;
  return el.dataset.toggle ?? el.dataset.hold ?? (button === 'solo' ? soloTarget(surface.page, strip) : buttonTarget(surface.page, strip, button === 'rec'));
};
const voiceName = (s: number) => (surface.page >= SKANK ? STABS[s]! : surface.page >= KIT ? BEATS[s]! : `Voice ${s + 1}`);
const effectName = (s: number) => (surface.page >= SKANK ? ['Dub echo', 'Spring'] : ['Echo', 'Space'])[s - 6]!;
const stripName = (s: number) => (s < 0 || s > 7 ? '' : s >= 6 ? `${effectName(s)} ` : `${voiceName(s)} `);

/** Autopilot is turning something on this page of the console. */
const busyOn = (page: number) => page !== PATTERN && [0, 1, 2, 3, 4, 5].some((s) => [0, 1, 2].some((r) => autopilot.moves(knobTarget(page, s, r))));

function draw() {
  for (const c of controls) {
    const id = target(c), p = params.get(id)!, x = store.get(id), text = store.text(id);
    const shown = p.steps ? Math.round(x * (p.steps - 1)) / (p.steps - 1) : x;
    c.slider.style.setProperty('--v', String(shown));
    c.slider.setAttribute('aria-valuenow', String(Math.round(x * 100)));
    c.slider.setAttribute('aria-valuetext', text);
    c.slider.setAttribute('aria-label', stripName(c.strip) + p.label.toLowerCase());
    // An arc says how much: a list of choices has none, and a voice that does not move steps back.
    c.slider.toggleAttribute('data-choice', Boolean(p.steps));
    c.el.toggleAttribute('data-idle', surface.page === MOVE && c.row < 2 && c.strip >= 0 && c.strip < VOICES && store.plain(`v${c.strip + 1}.depth`) < 0.01 || surface.page === DUB && (c.row === 1 || c.row === 2) && c.strip >= 0 && c.strip < VOICES && store.plain(k(c.strip, 'mod')) === 0);
    c.slider.toggleAttribute('data-auto', power && autopilot.moves(id));
    c.el.toggleAttribute('data-mine', tape.holds(id));
    if (c.label) c.label.textContent = p.label;
    if (c.value) c.value.textContent = text;
    const waits = c.strip < 0 ? null : surface.waiting(c.strip, c.row);
    c.slider.toggleAttribute('data-waits', waits !== null);
    if (waits !== null) c.slider.style.setProperty('--w', String(waits));
  }
  for (const el of all('.rocker[data-toggle],.rocker[data-hold],.rocker[data-button]')) {
    const id = rocker(el);
    el.style.visibility = id ? '' : 'hidden';
    if (!id) continue;
    el.setAttribute('aria-pressed', String(store.on(id)));
    const effect = Number(el.dataset.strip) - 6;
    if (effect >= 0 && (el.dataset.button === 'rec' || el.dataset.button === 'mute')) {   // Echo and Space, or those of the skanks
      const [name, title] = (surface.page >= SKANK ? [['Hold', 'The echo goes round for ever'], ['Double', 'Hold: an octave up'], ['Mute', 'The spring is out'], ['Crash', 'Bangs on the spring']] : [['Hold', 'The echo goes round for ever'], ['Double', 'Hold: an octave up'], ['Freeze', 'The reverb stands still'], ['Bloom', 'Hold: every voice goes into the reverb']])[2 * effect + Number(el.dataset.button === 'rec')]!;
      el.querySelector('span')!.textContent = name!; el.title = title!;
      continue;
    }
    if (el.dataset.button !== 'rec') continue;
    const [name, title] = surface.page >= SKANK ? ['Throw', 'One stab, all of it into the echo, even muted'] : surface.page < KIT ? ['Swell', 'Hold: the voice slowly opens'] : el.dataset.strip === '5' ? ['Double', 'Hold: twice as fast'] : ['Hit', 'Strikes at once, even muted'];
    el.querySelector('span')!.textContent = name!; el.title = title!;
  }
  for (const n of all('[data-strip-name]')) n.textContent = Number(n.dataset.stripName) < 6 ? voiceName(Number(n.dataset.stripName)) : effectName(Number(n.dataset.stripName));
  for (const b of all('[data-root]')) b.toggleAttribute('data-auto', power && Number(b.dataset.root) === store.plain('root') && autopilot.moves('root'));
  for (const b of all('[data-root]')) b.setAttribute('aria-pressed', String(Number(b.dataset.root) === store.plain('root')));
  for (const b of all('[data-page]')) b.toggleAttribute('data-auto', power && busyOn(Number(b.dataset.page)));
  for (const b of all('[data-page]')) b.setAttribute('aria-pressed', String(Number(b.dataset.page) === surface.page));
  for (const n of all('[data-note]')) n.textContent = surface.page < KIT ? store.note(Number(n.dataset.note)) : surface.page < SKANK && n.dataset.note === '0' ? store.subNote() : '';
  $('page-hint').textContent = (offered && 'Someone sent you this scene. Save it to keep it.') || (pointed >= 0 && scenes.get(pointed).about) || replaySays() || (power && autopilot.says) || PAGE_HINTS[surface.page]!;
  const chords = surface.page === SKANK && pointed < 0 && !offered && !replaySays();
  $('chords').hidden = !chords; $('page-hint').hidden = chords; $<HTMLSelectElement>('chord').value = String(store.plain('chord'));
  for (const el of all('[data-scene]')) {
    const i = Number(el.dataset.scene), s = scenes.get(i);
    el.setAttribute('aria-pressed', String(i === scenes.current && !asking));
    el.setAttribute('aria-label', `Scene ${i + 1}, ${s.name}`);
    el.toggleAttribute('data-own', scenes.slots[i] !== null);
    el.style.setProperty('--p', String(morph.running ? progress : 1));
    el.parentElement!.classList.toggle('scenes-ask', asking);
  }
  const name = $<HTMLInputElement>('scene-name');
  name.hidden = asking; $('scene-ask').hidden = !asking;
  name.disabled = !scenes.now || Boolean(offered);
  if (document.activeElement !== name) {
    name.value = (pointed >= 0 ? scenes.get(pointed) : offered ?? scenes.now)?.name ?? 'Pick a scene';
  }
  $('scene-save').textContent = asking ? 'Cancel' : 'Save';
  $('scene-play').hidden = !offered; $('scene-save').hidden = Boolean(offered); $('scene-share').hidden = Boolean(offered) || asking;
  $('scene-share').textContent = shared || 'Share';
  const back = offered ? '' : undo ? 'Undo' : scenes.slots[scenes.current] ? 'Restore' : '';
  $('scene-back').hidden = !back || asking; $('scene-back').textContent = back;
  $('scene-back').title = undo ? 'Bring back the scene as it was' : 'Bring back the original scene of this number';
  $('reset').textContent = wiped ? 'Undo' : 'Reset';
  $('record').setAttribute('aria-pressed', String(recording || armed)); $('record').toggleAttribute('data-armed', armed); counter();
  $('replay').hidden = recording && !tape.playing || !shelf.infos.length; $('replay').setAttribute('aria-pressed', String(tape.playing));
  $('replay-text').textContent = tape.playing ? clock(tape.time) : 'Replay'; $('autopilot').setAttribute('aria-pressed', String(autopilot.on));
  const ahead = tape.playing && playing ? following() : null, asks = tape.state === 'wait' || tape.state === 'silent';
  document.body.toggleAttribute('data-replay', tape.playing); $('autopilot').hidden = tape.playing;
  $('return').hidden = !tape.playing; $('return').setAttribute('aria-pressed', String(tape.mine));
  $('overdub').hidden = !tape.playing || playing !== null; $('overdub').setAttribute('aria-pressed', String(tape.dubbing));
  $('next').hidden = !ahead; $('next').toggleAttribute('data-asks', asks); $('next').setAttribute('aria-pressed', String(tape.state === 'due' || tape.state === 'cross'));
  $('console').toggleAttribute('data-editing', surface.page === PATTERN);
  library.draw();
  if (surface.page === PATTERN) editor.draw();
  $('power').setAttribute('aria-pressed', String(power));
  document.body.toggleAttribute('data-on', power); document.body.toggleAttribute('data-new', !power && !scenes.now && !offered);
  $('hint').textContent = problem || (ahead && asks ? `Next brings ${ahead.info.name}` : '') || (offered ? `${touch.matches ? 'Tap' : 'Click'} to hear it` : '') || hint() || (power ? coach.text : '');
  for (const b of all('[data-view-key]')) b.setAttribute('aria-pressed', String(b.dataset.viewKey === document.body.dataset.view));
}
// On a small screen the front folds into three views. The porthole is a pad on every screen.
const small = matchMedia('(max-width: 1023px)');
const touch = matchMedia('(pointer: coarse)');
const FELT = 'bourdon.pad';
const coach = new Coach(touch, Math.max(live?.felt ?? 0, Number(read(FELT).felt) || 0), () => requestDraw());
function padChanged() { const { felt } = coach; coach.see(hand.held, power && !offered); if (coach.felt !== felt) keep(FELT, { felt: coach.felt }); }
/** What stops the sound from being heard, in words. */
function hint() {
  return power ? (morph.running ? '' : quiet()) : armed ? 'A scene or Power starts recording' : 'Pick a scene to begin';
}
function quiet() {
  const rhythm = [0, 1, 2, 3, 4].some((i) => store.beatHeard(i) && store.get(b(i, 'level')) > 0.02) || STABS.some((_, i) => store.skankHeard(i) && store.get(k(i, 'level')) > 0.02);
  const quiet = !rhythm && !Array.from({ length: VOICES }, (_, i) => store.heard(i) && (store.get(v(i, 'level')) > 0.02 || store.on(v(i, 'swell')))).some(Boolean);
  if (!quiet) return '';
  const muted = Array.from({ length: VOICES }, (_, i) => store.get(v(i, 'level')) > 0.02).some(Boolean);
  return muted ? 'Unmute a voice, or pick a scene' : 'Raise a fader, or pick a scene';
}
let drawing = false;
function refresh() { midi.refresh(); requestDraw(); }
function requestDraw() {
  if (drawing) return;
  drawing = true;
  requestAnimationFrame(() => { drawing = false; draw(); });
}

// ---- Mouse, touch and keyboard ----------------------------------------------------------------------------------

for (const c of controls) {
  const { slider } = c;
  const nudge = (d: number) => {
    const id = target(c), steps = params.get(id)!.steps;
    if (steps) store.set(id, (store.plain(id) + Math.sign(d)) / (steps - 1));
    else store.set(id, store.get(id) + d);
  };
  let from = 0, start = 0, id = '', tapped = 0;
  slider.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    slider.setPointerCapture(e.pointerId);
    id = target(c); from = e.clientY;
    if (e.pointerType === 'touch') { if (e.timeStamp - tapped < 300) store.reset(id); tapped = e.timeStamp; }   // two taps, as a double click
    start = store.get(id);
  });
  slider.addEventListener('pointermove', (e) => {
    if (!slider.hasPointerCapture(e.pointerId)) return;
    const travel = c.knob ? 170 : slider.getBoundingClientRect().height * (1 - 34 / slider.clientHeight);
    if (Math.abs(from - e.clientY) > 6) tapped = 0;
    store.set(id, start + (from - e.clientY) / (travel * (e.shiftKey ? 5 : 1)));
  });
  slider.addEventListener('dblclick', () => store.reset(target(c)));
  let turned = 0;
  slider.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!params.get(target(c))!.steps) return nudge(-e.deltaY / 1500);
    turned += e.deltaY;
    if (Math.abs(turned) > 40) { nudge(-turned); turned = 0; }
  }, { passive: false });
  slider.addEventListener('keydown', (e) => {
    const d = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02, PageUp: 0.1, PageDown: -0.1 }[e.key];
    if (d) nudge(d);
    else if (e.key === 'Home') store.set(target(c), 0);
    else if (e.key === 'End') store.set(target(c), 1);
    else return;
    e.preventDefault();
  });
}
for (const b of all('[data-toggle]')) b.addEventListener('click', () => store.toggle(b.dataset.toggle!));
for (const el of all('[data-button=mute],[data-button=solo]')) el.addEventListener('click', () => { const id = rocker(el); if (id) store.toggle(id); });
for (const el of all('[data-hold],[data-button=rec]')) {
  let id: string | null = null;   // released where it was pressed, even if the page has changed
  const press = (down: boolean) => { if (down) id = rocker(el); if (id) store.set(id, down ? 1 : 0); };
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); press(true); });
  for (const end of ['pointerup', 'pointercancel', 'blur']) el.addEventListener(end, () => press(false));
  el.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); press(true); } });
  el.addEventListener('keyup', () => press(false));
}
for (const b of all('[data-root]')) b.addEventListener('click', () => store.set('root', Number(b.dataset.root) / 11));
for (const b of all('[data-page]')) b.addEventListener('click', () => surface.setPage(Number(b.dataset.page)));
$('panic').addEventListener('click', silence);

/** A phone would go to sleep in the middle of a drone. */
let awake: WakeLockSentinel | null = null;
async function stayAwake() {
  if (!power) { void awake?.release(); awake = null; return; }
  if (document.hidden || !matchMedia('(pointer: coarse)').matches || (awake && !awake.released)) return;
  try { awake = await navigator.wakeLock.request('screen'); if (!power) void stayAwake(); } catch { /* refused, or low battery */ }
}
document.addEventListener('visibilitychange', () => { if (power && !document.hidden) { audio.wake(); void stayAwake(); } });
async function setPower(on: boolean) {
  power = on; problem = ''; started = on && store.inTime();
  refresh(); void stayAwake();
  if (!power) {
    autopilot.drop(); stopReplay();
    if (tape.capturing) { tape.end(true); audio.capture(false); }
    if (recording) setTimeout(endRecording, 650);   // with the fade
    return audio.stop();
  }
  void midi.open();
  try { await audio.start(store.settings()); void audio.loadPiano(); }
  catch (error) { console.error(error); power = armed = false; problem = isSecureContext ? 'The sound could not start. Reload the page.' : 'Sound needs an https address'; refresh(); }
  if (power && armed) beginRecording();
}
$('power').addEventListener('click', () => { if (offered && !power) playOffer(); else void setPower(!power); });

// ---- Scenes -----------------------------------------------------------------------------------------------------

let pointed = -1;   // the scene under the mouse, or focused: its name and description show before it is launched
let asking = false, progress = 1, crossing = 0, undoTimer = 0;
let undo: { slot: number; scene: Scene | null } | null = null;
const keepScenes = () => { if (!keep(SCENES, { edition: EDITION, slots: scenes.slots, current: scenes.current, guest: scenes.guest })) problem = 'The browser refuses to store scenes'; };

let offered: Scene | null = null;   // came by a link, waits to be played
let shared = '', sharedTimer = 0;     // what the Share button answers

/** Goes to a scene over MORPH seconds, or in 3 when there is only silence to leave. */
function launch(slot: number, scene = scenes.get(slot)) {
  stopReplay(); wiped = null;
  const silent = !power || hint() !== '', steady = power && started, seconds = silent ? 3 : store.plain('morph');
  if (!power) void setPower(true);
  scenes.current = surface.scene = slot; scenes.guest = slot < 0 ? scene : null;
  bringIn(scene.name, steady ? atTempo(scene.values, store.plain('tempo'), true) : scene.values, scene.drums, seconds, silent);
  if (autopilot.on) autopilot.home(performance.now() / 1000, slot, scene.values);
  refresh();
}
function bringIn(name: string, values: Record<string, number>, drums: DrumLines | undefined, seconds: number, silent: boolean) {
  progress = 0;
  /** The grid follows at once. A sound that fades out keeps its line until it is gone. */
  const bring = (done: boolean) => {
    if (!incoming) return;
    const next = incoming, now = store.drums.lines, fades = (i: number) => !done && !values[b(i, 'level')] && store.get(b(i, 'level')) > 0;
    store.drums.use(Object.fromEntries(LANES.map((lane, i) => [lane, fades(i) ? now[lane] : next[lane]])) as DrumLines, done);
    store.touch(morph);
    incoming = done ? null : next;
  };
  incoming = drums ?? null;
  tape.announce(name, seconds);
  bring(silent);
  morph.start(values, seconds, performance.now() / 1000, silent);
  cross(bring);
}

/** What Reset has wiped, for as long as it can be brought back. */
let wiped: { values: Record<string, number>; holds: [string, number][]; drums: DrumLines; current: number; guest: Scene | null; at: number } | null = null;
let wipedTimer = 0;
/** The whole instrument as it came, with every level at zero. The volume, the Morph time and the saved scenes stay. Pressed again, it brings everything back. */
function reset() {
  const now = performance.now(), back = wiped;
  if (back && now - back.at < 500) return;   // a double click
  stopReplay(); autopilot.drop(); dismiss(); problem = ''; asking = false; undo = null; clearTimeout(wipedTimer);
  if (back) {
    wiped = null; scenes.current = surface.scene = back.current; scenes.guest = back.guest;
    for (const [id, x] of back.holds) store.set(id, x);
    bringIn('Undo', back.values, back.drums, 1.5, !power);
  } else {
    const holds = ['echo.hold', 'dub.hold', 'space.freeze'];
    wiped = { values: capture(store), holds: holds.map((id) => [id, store.get(id)]), drums: structuredClone(store.drums.lines), current: scenes.current, guest: scenes.guest, at: now };
    wipedTimer = window.setTimeout(() => { wiped = null; requestDraw(); }, 12000);
    scenes.current = surface.scene = -1; scenes.guest = null;
    for (const id of holds) store.set(id, 0);
    bringIn('Reset', blank(), STARTER, 1.5, !power);
  }
  keepScenes(); refresh();
}
$('reset').addEventListener('click', reset);
function cross(bring?: (done: boolean) => void) {
  clearInterval(crossing);
  crossing = window.setInterval(() => {
    if (morph.running) progress = morph.tick(performance.now() / 1000);
    if (!morph.running) { clearInterval(crossing); if (progress >= 1) bring?.(true); incoming = null; }
    requestDraw();
  }, 50);
}
/** Takes over what the home page was playing. The player's own volume and Morph time come back; their scenes are not touched. */
function takeOver(slot: number) {
  if (scenes.slots[slot]) { scenes.current = surface.scene = -1; scenes.guest = FACTORY[slot]!; }
  else { scenes.current = surface.scene = slot; scenes.guest = null; }
  for (const id of ['master', 'morph']) store.set(id, own.get(id));
  power = true; started = store.inTime();
  store.touch(morph); keepScenes(); void audio.loadPiano(); void midi.open(); void stayAwake();
  if (morph.running) { progress = 0; cross(); }
}
function pickScene(slot: number) {
  problem = ''; pointed = -1; dismiss();
  if (asking) { asking = false; replace(slot, { name: scenes.guest?.name ?? scenes.slots[slot]?.name ?? `Scene ${slot + 1}`, about: '', values: capture(store), drums: structuredClone(store.drums.lines) }); scenes.current = surface.scene = slot; scenes.guest = null; }
  else { undo = null; launch(slot); }
  keepScenes(); refresh();
}
/** Changes a slot; the former content can be brought back for a while. */
function replace(slot: number, scene: Scene | null) {
  undo = { slot, scene: scenes.slots[slot]! };
  scenes.slots[slot] = scene;
  clearTimeout(undoTimer);
  undoTimer = window.setTimeout(() => { undo = null; requestDraw(); }, 12000);
}
for (const el of all('[data-scene]')) {
  el.addEventListener('click', () => pickScene(Number(el.dataset.scene)));
  for (const kind of ['pointerenter', 'focus']) el.addEventListener(kind, () => { pointed = Number(el.dataset.scene); requestDraw(); });
  for (const kind of ['pointerleave', 'blur']) el.addEventListener(kind, () => { pointed = -1; requestDraw(); });
}
$('scene-save').addEventListener('click', () => { asking = !asking; morph.cancel(); requestDraw(); });
$('scene-back').addEventListener('click', () => {
  if (undo) { scenes.slots[undo.slot] = undo.scene; undo = null; }
  else { replace(scenes.current, null); launch(scenes.current); }
  keepScenes(); requestDraw();
});
$('scene-name').addEventListener('change', () => {
  const name = $<HTMLInputElement>('scene-name').value.trim(), i = scenes.current;
  if (name && scenes.guest && i < 0) { scenes.guest = { ...scenes.guest, name }; keepScenes(); }
  if (name && i >= 0 && name !== scenes.get(i).name) { scenes.slots[i] = { ...scenes.get(i), about: '', name }; keepScenes(); }
  requestDraw();
});
$('scene-name').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') $('scene-name').blur(); });

// ---- Scenes by link ---------------------------------------------------------------------------------------------

const MARK = '#s=';
/** Takes the scene out of the address, so that a reload does not offer it again. */
function dismiss() { offered = null; if (location.hash.startsWith(MARK)) history.replaceState(null, '', location.pathname + location.search); }
function receive() {
  if (!location.hash.startsWith(MARK)) return;
  offered = decode(location.hash.slice(MARK.length)); asking = false; pointed = -1; problem = '';
  if (!offered) { dismiss(); problem = 'This link is damaged'; }
  else document.body.dataset.view = 'pad';
  requestDraw();
}
function playOffer() {
  if (!offered) return;
  const scene = offered;
  problem = ''; undo = null; dismiss();
  launch(-1, scene); keepScenes(); refresh();
}
function answer(text: string) { shared = text; clearTimeout(sharedTimer); sharedTimer = window.setTimeout(() => { shared = ''; requestDraw(); }, 2500); requestDraw(); }
/** The sound as it is now; during a crossing, the scene it goes to. */
async function share() {
  const { now } = scenes, going = morph.running && now ? now : null;
  const url = location.origin + location.pathname + MARK + encode({ name: now?.name ?? 'Untitled', about: '', values: { ...capture(store), ...going?.values }, drums: going?.drums ?? store.drums.lines });
  if (touch.matches && navigator.share) {
    try { return await navigator.share({ title: `${now?.name ?? 'A drone'}, on Bourdon`, url }); }
    catch (error) { if ((error as Error).name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); answer('Copied'); }
  catch { prompt('Copy this link', url); }
}
$('scene-share').addEventListener('click', () => void share());
$('scene-play').addEventListener('click', playOffer);
$('pad').addEventListener('click', playOffer);
addEventListener('hashchange', receive);

setInterval(() => { if (surface.page >= PATTERN || surface.page === MOVE) { surface.blink = !surface.blink; midi.refresh(); } else surface.blink = true; }, 400);

// ---- Autopilot --------------------------------------------------------------------------------------------------

let flying = 0;
function fly() {
  if (!morph.running) autopilot.tick(performance.now() / 1000);
  requestDraw();   // its lights go out a little after its last gesture
  if (!autopilot.on && !autopilot.busy) { clearInterval(flying); flying = 0; setTimeout(() => { autopilot.rest(); requestDraw(); }, 3000); }
}
/** Takes the sound as it is, or a scene when there is none. Switched off, it ends its last gesture and leaves the rest. */
function toggleAutopilot() {
  problem = '';
  if (autopilot.on) autopilot.stop();
  else {
    stopReplay();
    if (offered) playOffer();
    else if (quiet()) { const calm = FACTORY.flatMap((s, i) => (s.values[b(1, 'level')] ? [] : [i])); launch(scenes.current >= 0 ? scenes.current : calm[Math.floor(calm.length * Math.random())]!); keepScenes(); }
    else if (!power) void setPower(true);
    autopilot.start(performance.now() / 1000, scenes.current);
    if (morph.running) { const now = scenes.now; autopilot.home(performance.now() / 1000, scenes.current, now?.values); }
    flying ||= window.setInterval(fly, 125);
  }
  requestDraw();
}
$('autopilot').addEventListener('click', toggleAutopilot);

// ---- Recording --------------------------------------------------------------------------------------------------

let recording = false;
/** Record was pressed in silence: it begins with the sound. */
let armed = false;
const counter = () => { const t = audio.recorded; $('record-text').textContent = armed ? 'Ready' : recording && t !== null ? clock(t) : 'Record'; };
async function endRecording() {
  if (!recording) return;
  recording = false; requestDraw();
  if (tape.capturing) { tape.end(false); audio.capture(false); }
  const file = await audio.finish();
  if (!file) return;
  const d = new Date(), two = (n: number) => String(n).padStart(2, '0');
  give(file, `Bourdon ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}h${two(d.getMinutes())}m${two(d.getSeconds())}.wav`);
}
function toggleRecording() {
  if (recording) return void endRecording();
  if (armed || !power) { armed = !armed; problem = ''; return requestDraw(); }
  beginRecording();
}
function beginRecording() {
  armed = false; audio.record(); recording = true;
  if (!tape.playing) { began = { name: scenes.now?.name ?? 'Take', date: Date.now() }; tape.begin(audio.rate); audio.capture(true); if (morph.running) tape.announce(began.name, morph.left(performance.now() / 1000)); }   // over a replay, the sound alone
  requestDraw();
}
$('record').addEventListener('click', toggleRecording);
audio.onTapeEnd = () => void endRecording();

// ---- Replay -----------------------------------------------------------------------------------------------------

const shelf = new Shelf(drawer());
let began = { name: 'Take', date: 0 };
/** What Replay plays: the last take or playlist recorded or played. */
let current: string | null = null;
/** The playlist that is playing, and the places the audio thread knows. */
let playing: { list: List; known: Set<string> } | null = null;
/** The take that is heard. */
let heard: Info | null = null;
/** The take under an overdub, and the name of the copy to come. */
let under: { take: Take; name: string } | null = null;
const library = new Library(shelf, {
  now: () => (tape.playing && heard ? { id: heard.id, time: tape.time, ...(playing && { list: playing.list.id, key: tape.part }) } : null),
  play: (info, at, draft) => void play(info, at, draft), stop: endReplay, changed: () => requestDraw(),
  playList: (list, key) => void playList(list, key), next: (key) => audio.next(key), relay: (list) => void relay(list),
  renew: (list, take) => { if (playing?.list.id === list.id) { for (const x of list.items) if (x.take === take && x.key !== tape.part) playing.known.delete(x.key); void relay(list); } },
});
void shelf.load().then(() => requestDraw());
audio.onAnswer = (a) => {
  if ('dubbed' in a) return keepDub(a.dubbed);
  if (tape.answer(a)) { current = library.add(began.name, began.date, tape.take!).id; library.list(); }
};
audio.onReplay = (m) => {
  if (!tape.playing || m.tape[0] !== tape.run) return;
  const other = m.part !== tape.part; tape.follow(m);
  if (other && playing) { const at = shelf.items(playing.list).find((x) => x.item.key === m.part); if (at) { heard = at.info; scenes.guest = { ...scenes.guest!, name: heard.name }; } }
  requestDraw();
};
audio.onReplayEnd = (run, off) => { if (!tape.playing || run !== tape.run) return; stopReplay(); if (off) void setPower(false); requestDraw(); };
async function toggleReplay() {
  if (tape.playing) return endReplay();
  if (recording) return;
  const list = shelf.lists.find((x) => x.id === current && shelf.items(x).length); if (list) return playList(list);
  const info = shelf.infos.find((x) => x.id === current) ?? shelf.infos[0]; if (info) await play(info);
}
let asked = 0;
/** Plays a take again: the same gestures, at the same moments. What the player touches meanwhile is theirs. `at`: where to begin, in seconds. */
const play = (info: Info, at = 0, draft?: Take) => roll(info.id, async () => { const take = draft ?? await shelf.take(info.id); return take ? alone(take) : []; }, null, at);
/** Plays takes one after the other. `key`: the place where it begins. */
const playList = (list: List, key = '') => roll(list.id, () => shelf.parts(list), list, 0, key);
async function roll(id: string, fetch: () => Promise<Part[]>, list: List | null, at: number, key = '') {
  if (tape.capturing) return library.say('Stop the recording first');
  const mine = ++asked;
  problem = ''; armed = false; wiped = null; dismiss();
  if (!power) await setPower(true);
  if (!power) return library.say(problem);
  const parts = await fetch().catch(() => []), first = parts.find((p) => p.key === key) ?? parts[0];
  if (mine !== asked || !power || tape.capturing) return;
  const info = shelf.infos.find((x) => x.id === (list ? list.items.find((i) => i.key === first?.key)?.take : id));
  if (!first || !info) { problem = `This ${list ? 'playlist' : 'take'} could not be read`; library.say(problem); return requestDraw(); }
  if (tape.playing) { endDub(); tape.stop(); }   // another one, or another place
  morph.cancel(); clearInterval(crossing); incoming = null; autopilot.drop();
  if (hand.held) porthold.free();
  const { take } = first;
  asking = false; scenes.current = surface.scene = -1; scenes.guest = { name: info.name, about: '', values: take.values, drums: take.drums };
  current = id; heard = info; playing = list && { list, known: new Set(parts.map((p) => p.key)) };
  tape.start(take, at, first.key); audio.replay(parts, tape.run, at, first.key, store.get('master'));
  refresh();
}
/** The sound stays where the take has brought it, and is the player's again. */
function stopReplay() {
  asked++;
  if (!tape.playing) return;
  endDub(); tape.stop(); audio.replay(null); playing = heard = null;
  settings = store.settings(); send(); if (!hand.busy && (hand.x || hand.y)) porthold.free();   // the lean of the take fades away
  requestDraw();
}
/** Asked by the player. In the silence between two takes, nothing must come back. */
function endReplay() { const silent = tape.playing && tape.state === 'silent'; stopReplay(); if (silent) void setPower(false); }
$('replay').addEventListener('click', () => void toggleReplay());

/** The take after the one that is heard. */
function following() { const items = playing ? shelf.items(playing.list) : []; return items[items.findIndex((x) => x.item.key === tape.part) + 1] ?? null; }
function replaySays() {
  if (!tape.playing) return '';
  if (!playing) return tape.dubbing ? 'What you touch replaces what the take did, in a copy' : '';
  const items = shelf.items(playing.list), i = items.findIndex((x) => x.item.key === tape.part), next = following()?.info.name, name = heard?.name ?? '';
  if (tape.state === 'due') return 'It comes in with the bar';
  if (tape.state === 'cross') return `${name} comes in`;
  if (tape.state === 'wait') return `The last sound of ${name} holds. Next brings ${next}`;
  if (tape.state === 'silent') return `Silence. Next brings ${next}`;
  return `${playing.list.name}, ${i + 1} of ${items.length}.${next ? ` Then ${next}` : ''}`;
}
/** A playlist edited while it plays: the audio thread gets the new order, and the takes it does not have. */
let relays = 0;
async function relay(list: List) {
  if (playing?.list.id !== list.id) return;
  const mine = ++relays, { run } = tape, parts = await shelf.parts(list);
  if (mine !== relays || !tape.playing || tape.run !== run || !playing) return;
  const { known } = playing; playing.list = list;
  audio.parts(parts.map(({ take, ...p }) => (known.has(p.key) ? p : { ...p, take }))); playing.known = new Set(parts.map((p) => p.key));
  requestDraw();
}
function next() { if (tape.playing && following()) audio.next(); }
$('next').addEventListener('click', next);

/** What has left the take goes back to it, softly. */
function giveBack(ids?: string[]) { if (!tape.playing) return; tape.back(ids); audio.back(ids); requestDraw(); }
$('return').addEventListener('click', () => giveBack());

function toggleOverdub() {
  if (!tape.playing || playing) return;
  if (tape.dubbing) return endDub();
  under = { take: tape.take!, name: heard!.name }; tape.dubbing = true; audio.dub(true); requestDraw();
}
function endDub() { if (tape.dubbing) { tape.dubbing = false; audio.dub(false); requestDraw(); } }
/** The take itself is never changed: what was done over it goes into a copy, which Replay plays next. */
function keepDub(log: Log) {
  if (!under) return;
  const { take, name } = under; under = null;
  if (!log.notes.some((n) => n.set?.length || n.drums || n.hand)) return library.say('Nothing was touched: no copy was made');
  const info = library.add(name, Date.now(), overdub(take, log)); current = info.id; library.list(); library.say(`${info.name} holds what you have just played`);
}
$('overdub').addEventListener('click', toggleOverdub);
addEventListener('beforeunload', (e) => { if (recording) e.preventDefault(); });

// ---- Full screen ------------------------------------------------------------------------------------------------

const full = $('full');
full.hidden = !document.fullscreenEnabled;   // some phones refuse it: there, Bourdon can be added to the home screen
function toggleFull() {
  if (!document.fullscreenEnabled) return;
  (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => { /* refused: nothing changes */ });
}
full.addEventListener('click', toggleFull);
/** In full screen the whole front grows with the screen, so that every knob is easier to read and to catch. */
function fit() {
  const on = Boolean(document.fullscreenElement), zoom = on && !small.matches ? Math.max(0.8, Math.min(innerWidth / 1280, innerHeight / 810)) : 1;
  full.setAttribute('aria-pressed', String(on));
  document.body.toggleAttribute('data-full', on && !small.matches);
  document.body.style.setProperty('--zoom', zoom.toFixed(3));
}
document.addEventListener('fullscreenchange', fit);
addEventListener('resize', fit);
fit();

let taps: number[] = [];
function tap() {
  const now = performance.now();
  if (now - (taps.at(-1) ?? 0) > 2200) taps = [];
  taps = [...taps, now].slice(-5);
  if (taps.length > 1) store.set('tempo', ((60000 * (taps.length - 1)) / (now - taps[0]!) - 30) / 150);
}
$('tap').addEventListener('pointerdown', tap);
$('tap').addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) tap(); });

// The space bar starts and stops the sound, whatever was last touched with the mouse. A button reached with the keyboard keeps it for itself.
let walking = false, spaced = false;
addEventListener('pointerdown', () => { walking = false; }, true);
addEventListener('keydown', (e) => {
  if (e.key === 'Tab' || e.key.startsWith('Arrow')) walking = true;
  if (e.code !== 'Space' || e.metaKey || e.ctrlKey || e.altKey) return;
  const at = e.target instanceof Element ? e.target : null;
  if (at?.closest('input, select, textarea') || (walking && at?.closest('button, a, summary'))) return;
  e.preventDefault(); e.stopImmediatePropagation(); spaced = true;
  if (!e.repeat) $('power').click();
}, true);
addEventListener('keyup', (e) => { if (e.code === 'Space' && spaced) { spaced = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);

// By place on the keyboard, so that they work on AZERTY too.
const PIANO = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ'];
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if (e.target instanceof HTMLInputElement) return;
  const root = PIANO.indexOf(e.code), digit = /^Digit([1-8])$/.exec(e.code), n = digit ? Number(digit[1]) - 1 : -1;
  if (root >= 0) store.set('root', root / 11);
  else if (n >= 0 && e.shiftKey) pickScene(n);
  else if (n >= 0 && n < VOICES) store.toggle(buttonTarget(surface.page, n, false));
  else if (e.code === 'KeyB') tap();
  else if (e.code === 'KeyR') toggleRecording();
  else if (e.code === 'KeyL') void toggleReplay();
  else if (e.code === 'KeyN') next();
  else if (e.code === 'KeyO') toggleOverdub();
  else if (e.code === 'KeyC') giveBack();
  else if (e.code === 'KeyP') toggleAutopilot();
  else if (e.code === 'KeyX') toggleFull();
  else if (e.key === 'Escape' && library.open) library.show(false);
  else if (e.key === 'Escape' && asking) { asking = false; requestDraw(); }
  else if (e.key === 'Escape' && hand.held) porthold.free();
});

const ladders = all('[data-meter]').map((el) => ({ el, strip: Number(el.dataset.meter), drone: Boolean(el.closest('#levels')), lamps: Number(el.dataset.lamps), shown: 0, lit: 0 }));
const needle = new Needle();
let climbing = false, last = 0, glow = 0, glowing = 0;
/** A point of light on the rim of the knob that a voice is moving by itself; on the Move page, on Depth. */
const rims = controls.filter((x) => x.knob && x.strip >= 0 && x.strip < VOICES);
function showMoves() {
  for (const { slider, strip, row } of rims) {
    const { moves, depth, color, body } = settings.voices[strip]!, m = meters.moves[strip]!, { page } = surface;
    const at = !power || depth < 0.01 ? null : page === MOVE && row === 2 ? depth * (0.5 + 0.5 * m) : page === 0 && row === 0 && MOVES[moves] === 'Color' ? color + 0.45 * depth * m : page === 2 && row === 1 && MOVES[moves] === 'Body' ? body + 0.5 * depth * m : null;
    slider.toggleAttribute('data-moves', at !== null);
    if (at !== null) slider.style.setProperty('--m', Math.min(1, Math.max(0, at)).toFixed(3));
  }
}
function climb(time: number) {
  const now = heights(meters, surface.page), drones = heights(meters, 0), dt = Math.min(0.1, (time - last) / 1000);
  last = time;
  for (const x of ladders) {
    x.shown = fall(x.shown, power ? (x.drone ? drones : now)[x.strip]! : 0, dt);
    const lit = Math.round(x.shown * x.lamps);
    if (lit !== x.lit) { x.lit = lit; x.el.style.setProperty('--m', String(lit / x.lamps)); }
  }
  $('needle').style.setProperty('--a', needle.to(deflect(power ? meters.peak : 0), dt).toFixed(2));
  showMoves();
  const light = power ? Math.min(1, 1.6 * Math.max(0, ...meters.voices, meters.space) ** 0.6) : 0;
  glow += (light - glow) * Math.min(1, 3 * dt);
  if (Math.abs(glow - glowing) > 0.015) { glowing = glow; $('aura').style.opacity = glow.toFixed(2); }
  editor.tick(meters, power);
  climbing = power || glow > 0.015 || needle.at > -45.8 || ladders.some((x) => x.shown > 0);
  if (climbing) requestAnimationFrame(climb);
}

const porthold = pad($('pad'), $('finger'), hand, send, padChanged);
for (const k of all('[data-view-key]')) k.addEventListener('click', () => { document.body.dataset.view = k.dataset.viewKey; requestDraw(); });
small.addEventListener('change', requestDraw);

editor.onStep = () => { if (surface.page === PATTERN) midi.refresh(); };

let limit = 0;
audio.onMeters = (m) => {
  meters = m;
  if (!climbing && power) { climbing = true; last = performance.now(); requestAnimationFrame(climb); }
  if (m.peak > 0.885) limit = performance.now();
  counter();
  $('beat').toggleAttribute('data-lit', power && m.beat < 0.18);
  $('peak').toggleAttribute('data-lit', performance.now() - limit < 200);
};
porthole($<HTMLCanvasElement>('view'), () => settings, () => meters, () => power);
for (const el of all('[data-midi]')) el.textContent = 'Switch on to connect the MIDImix';
if (live) takeOver(live.slot);
receive();
draw();
