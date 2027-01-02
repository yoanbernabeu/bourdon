// The porthole under a finger: up opens the sound, down closes it; right sends it far into the room, left brings it near.
// Nothing is written in the settings: once the finger is gone, the sound comes back to where it was, unless a double tap holds it there.
import type { EngineSettings } from '../engine/settings.ts';

const clamp = (x: number) => Math.min(1, Math.max(0, x));

export class Hand {
  x = 0; y = 0;
  /** The sound stays where it was taken, with no finger on it. */
  held = false;
  private toX = 0; private toY = 0; private down = false;
  /** A finger, or a double tap, is on it. */
  get busy() { return this.down || this.held; }
  /** Where the finger is, -1 to 1 from the centre. */
  hold(x: number, y: number) { this.down = true; this.toX = Math.min(1, Math.max(-1, x)); this.toY = Math.min(1, Math.max(-1, y)); }
  /** The finger is gone: the sound goes back, unless it is held. */
  leave() { this.down = false; if (!this.held) this.toX = this.toY = 0; }
  /** Follows a finger closely and lets go slowly. False once it has nothing left to do. */
  tick(dt: number) {
    const k = 1 - Math.exp(-dt / (this.down || this.held ? 0.06 : 0.7));
    this.x += (this.toX - this.x) * k; this.y += (this.toY - this.y) * k;
    if (!this.down && Math.hypot(this.toX - this.x, this.toY - this.y) < 0.004) { this.x = this.toX; this.y = this.toY; return false; }
    return true;
  }
  lean(s: EngineSettings): EngineSettings {
    if (!this.x && !this.y) return s;
    return { ...s, voices: s.voices.map((v) => ({ ...v, color: clamp(v.color + 0.45 * this.y), space: clamp(v.space + 0.6 * this.x), echo: clamp(v.echo + 0.35 * this.x) })), skanks: { ...s.skanks, stabs: s.skanks.stabs.map((k) => ({ ...k, tone: clamp(k.tone + 0.45 * this.y), echo: clamp(k.echo + 0.6 * this.x) })) } };
  }
}

/** Tells a double tap from two touches: both short, still, and close together. */
export class Taps {
  private at = -1e9; private x = 0; private y = 0; private moved = false; private ended = -1e9;
  /** True when this touch is the second of a double tap. */
  down(t: number, x: number, y: number) {
    const twice = !this.moved && this.ended - this.at < 250 && t - this.at < 400 && Math.hypot(x - this.x, y - this.y) < 36;
    this.at = twice ? -1e9 : t; this.x = x; this.y = y; this.moved = false; this.ended = 1e9;
    return twice;
  }
  /** True once the touch has become a drag. */
  move(x: number, y: number) { return this.moved ||= Math.hypot(x - this.x, y - this.y) > 8; }
  up(t: number) { this.ended = t; }
}

/** Says in the porthole how it is played, until the player has done it: 0 nothing yet, 1 a touch, 2 a sound held. */
export class Coach {
  private told = ''; private timer = 0; private held = false;
  private touch: MediaQueryList; private changed: () => void;
  felt: number;
  constructor(touch: MediaQueryList, felt: number, changed: () => void) { this.touch = touch; this.felt = felt; this.changed = changed; }
  get text() { return this.told || (this.felt ? '' : this.touch.matches ? 'Slide a finger here' : 'Hold and drag here'); }
  private tell(text: string) { this.told = text; clearTimeout(this.timer); this.timer = window.setTimeout(() => { this.told = ''; this.changed(); }, 5000); this.changed(); }
  /** After a touch, or after the sound was held or let go. `heard`: there is a sound to move. */
  see(held: boolean, heard: boolean) {
    const twice = this.touch.matches ? 'Double-tap' : 'Double-click';
    if (held !== this.held) { this.held = held; if (held) this.felt = 2; this.tell(held ? `Held. ${twice} to let go` : ''); }
    else if (heard && this.felt < 2 && !held) { this.felt = 1; this.tell(`${twice} to hold it there`); }
  }
}

/** Listens to the first finger on `el`. `send` moves the sound; `change` tells of a touch, or of a sound held or let go. A double tap holds the sound there, another lets it go. */
export function pad(el: HTMLElement, finger: HTMLElement, hand: Hand, send: () => void, change: () => void) {
  let id = -1, last = 0, running = false, x = hand.x, y = hand.y, taking = false, releasing = false;
  const taps = new Taps();
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    if (dt < 0.024) { requestAnimationFrame(loop); return; }   // forty times a second is plenty
    last = now; running = hand.tick(dt); send();
    if (running) requestAnimationFrame(loop);
  };
  const run = () => { if (!running) { running = true; last = performance.now() - 30; requestAnimationFrame(loop); } };
  const place = () => { const r = el.getBoundingClientRect(), zoom = r.width / el.offsetWidth || 1, reach = 0.42 * Math.min(r.width, r.height); finger.style.translate = `${(r.width / 2 + x * reach) / zoom}px ${(r.height / 2 - y * reach) / zoom}px`; };
  const at = (e: PointerEvent) => {
    const r = el.getBoundingClientRect(), reach = 0.42 * Math.min(r.width, r.height);
    x = (e.clientX - r.left - r.width / 2) / reach; y = (r.top + r.height / 2 - e.clientY) / reach;
    hand.hold(x, y); place(); run();
  };
  const show = () => { finger.toggleAttribute('data-down', id >= 0 && !releasing); finger.toggleAttribute('data-held', hand.held); };
  const free = () => { hand.held = false; hand.leave(); run(); show(); change(); };
  el.addEventListener('pointerdown', (e) => {
    if (e.button || id >= 0) return;
    id = e.pointerId; el.setPointerCapture(id);
    const twice = taps.down(e.timeStamp, e.clientX, e.clientY);
    releasing = twice && hand.held; taking = twice && !hand.held;
    if (releasing) { free(); return; }
    if (!hand.held) at(e);   // a held sound waits for a drag, so that the taps that let it go do not move it
    show(); change();
  });
  el.addEventListener('pointermove', (e) => { if (e.pointerId !== id || releasing) return; if (taps.move(e.clientX, e.clientY) || !hand.held) at(e); });
  for (const kind of ['pointerup', 'pointercancel'] as const) el.addEventListener(kind, (e) => {
    if (e.pointerId !== id) return;
    id = -1; taps.up(kind === 'pointerup' ? e.timeStamp : 1e9);
    if (taking && kind === 'pointerup') hand.held = true;
    taking = releasing = false; hand.leave(); show(); change();
  });
  if (x || y) { show(); run(); }   // a hand that comes from the home page
  new ResizeObserver(place).observe(el);   // a held mark stays on its spot when the window changes
  return { free };
}
