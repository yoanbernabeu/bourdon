import puppeteer from 'puppeteer-core'; import { writeFileSync } from 'node:fs';
// usage: front.mjs <folder>, with the site served on port 4455
const out = process.argv[2].replace(/\/?$/, '/');
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--mute-audio'] });
const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2.5 }); await p.goto('http://localhost:4455/play', { waitUntil: 'networkidle0' });
await p.evaluate(() => { navigator.requestMIDIAccess = async () => ({ inputs: new Map(), outputs: new Map(), onstatechange: null }); });
await p.click('[data-scene="0"]'); await new Promise((r) => setTimeout(r, 9000)); await p.mouse.move(720, 2);
await p.evaluate(() => { document.getElementById('midi').textContent = 'MIDImix connected'; });
await p.screenshot({ path: out + 'whole.png' });
const rects = await p.evaluate(() => { const g = (q, f = () => ({})) => [...document.querySelectorAll(q)].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, ...f(e) }; }).filter((r) => r.w > 0);
  return { knobs: g('.knob', (e) => ({ v: Number(e.style.getPropertyValue('--v')) })), faders: g('.fader-cap'), rockers: g('.rocker > i', (e) => ({ on: e.parentElement.getAttribute('aria-pressed') === 'true', tint: [...e.parentElement.classList].find((c) => c.startsWith('rocker-')).slice(7) })), plates: g('.plate'), keys: g('.page-key,.scene-key'), white: g('.key-white'), black: g('.key-black'), bezel: g('.bezel')[0], vu: g('.vu')[0], bar: g('.walnut-bar')[0], cheeks: g('.walnut') }; });
writeFileSync(out + 'rects.json', JSON.stringify(rects));
await p.addStyleTag({ content: '.knob-skirt,.fader-cap,.rocker>i,.bezel,.room,.shine{visibility:hidden!important}' });
await new Promise((r) => setTimeout(r, 300)); await p.screenshot({ path: out + 'front.png' }); await b.close();
