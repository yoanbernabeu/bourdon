// The cards shown when a page is shared: 1200 x 630. usage: cards.mjs <photo for the home page> <photo for /play/> <public folder> <node_modules>
import puppeteer from 'puppeteer-core'; import { readFileSync } from 'node:fs';
const [home, play, out, mods] = process.argv.slice(2), b64 = (f) => readFileSync(f).toString('base64');
const font = (n, f) => `@font-face{font-family:${n};src:url(data:font/woff2;base64,${b64(`${mods}/${f}`)});font-weight:100 900}`;
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true }), p = await b.newPage();
await p.setViewport({ width: 1200, height: 630 });
const card = async (file, photo, style, words, name) => {
  await p.setContent(`<style>${font('J', '@fontsource-variable/jost/files/jost-latin-wght-normal.woff2')}${font('M', '@fontsource/michroma/files/michroma-latin-400-normal.woff2')}
    *{margin:0;box-sizing:border-box}body{width:1200px;height:630px;overflow:hidden;position:relative;font-family:J;color:#efe6d2;background:#0c0705}
    img{position:absolute;${style}}.w{position:absolute;left:52px;bottom:48px;text-shadow:0 2px 18px #000c,0 0 4px #0008}h1{font-weight:500;font-size:60px;line-height:1.02;letter-spacing:-.015em}p{margin-top:18px;font-size:27px;line-height:1.3}
    b{position:absolute;left:52px;top:46px;font:400 25px M;color:#f2a93b;text-shadow:0 1px 8px #000c}</style>
    <img src="data:image/${photo.endsWith('png') ? 'png' : 'jpeg'};base64,${b64(photo)}">${name ? '<b>Bourdon</b>' : ''}<div class="w">${words}</div>`);
  await p.evaluate(() => Promise.all([document.fonts.ready, document.querySelector('img').decode()])); await p.screenshot({ path: `${out}/${file}`, type: 'jpeg', quality: 86 });
};
await card('preview.jpg', home, 'left:120px;top:0;height:630px;mask:linear-gradient(90deg,#0000 0,#000 240px)', '<h1>Hold<br>one note.<br>Stay<br>a while.</h1><p>A drone instrument<br>in your browser</p>', true);
await card('preview-play.jpg', play, 'width:1400px;left:0;top:-205px', '<h1>Open it,<br>and play.</h1><p>Drone music, live<br>in your browser</p>', false);
process.exit(0);
