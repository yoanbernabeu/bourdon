// The front of the instrument as it stands in each scene, for the photographs. usage: fronts.mjs <address of /play/> <folder>
import puppeteer from 'puppeteer-core'; import { mkdirSync, writeFileSync } from 'node:fs';
const [url, out] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--mute-audio'] });
const one = async (i) => { const c = await b.createBrowserContext(), p = await c.newPage(), dir = `${out}/s${i}/`; mkdirSync(dir, { recursive: true });
  await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2.5 }); await p.evaluateOnNewDocument(() => { navigator.requestMIDIAccess = async () => ({ inputs: new Map(), outputs: new Map(), onstatechange: null }); localStorage.setItem('bourdon.pad', '{"felt":2}'); });
  await p.goto(url, { waitUntil: 'networkidle0' }); await p.click(`[data-scene="${i}"]`); await wait(8000); await p.mouse.move(720, 2);
  await p.evaluate(() => { for (const e of document.querySelectorAll('[data-midi]')) e.textContent = 'MIDImix connected'; });
  const rects = await p.evaluate(() => { const g = (q, f = () => ({})) => [...document.querySelectorAll(q)].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, ...f(e) }; }).filter((r) => r.w > 0);
    return { knobs: g('.knob', (e) => ({ v: Number(e.style.getPropertyValue('--v')) })), faders: g('.fader-cap'), rockers: g('.rocker > i', (e) => ({ on: e.parentElement.getAttribute('aria-pressed') === 'true', tint: [...e.parentElement.classList].find((c) => c.startsWith('rocker-')).slice(7) })), plates: g('.plate'), keys: g('.page-key,.scene-key'), white: g('.key-white'), black: g('.key-black'), bezel: g('.bezel')[0], vu: g('.vu')[0], bar: g('.walnut-bar')[0], cheeks: g('.walnut') }; });
  writeFileSync(dir + 'rects.json', JSON.stringify(rects));
  await p.addStyleTag({ content: '.knob-skirt,.fader-cap,.rocker>i,.bezel,.room,.shine{visibility:hidden!important}' }); await wait(300); await p.screenshot({ path: dir + 'front.png' }); await c.close(); };
for (let i = 0; i < 8; i += 4) await Promise.all([0, 1, 2, 3].map((k) => one(i + k)));
process.exit(0);
