// Marble chips (marbles/thumbs.js) for a few designs, saved side by side:
// faces and odd marbles should show on them.
//   node scratch/thumbcheck.mjs out.png [skin:face,...]
import { chromium } from 'playwright';
import fs from 'fs';
const [out = 'shots/thumbs.png', list = 'bright:googly,ink:happy,chrome:cool,jelly:silly,urchin:fierce,hamster:,d20:googly,mirrorball:'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 800, height: 400 } })).newPage();
await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
await page.waitForFunction(() => window.mr?.game, null, { timeout: 60000 });
const urls = await page.evaluate(async (list) => {
  const { game } = window.mr;
  const { fromSkin } = await import('/src/marbles/catalog.js');
  const out = [];
  for (const s of list.split(',')) {
    const [skin, face] = s.split(':');
    const d = fromSkin(skin, { face: face || undefined }, 4);
    out.push(game.app.thumbs ? game.app.thumbs.get(d) : null);
  }
  return out;
}, list);
const html = `<body style="margin:0;background:#223">${urls.map((u) => `<img src="${u}" width=128 height=128>`).join('')}</body>`;
await page.setContent(html);
await page.waitForTimeout(300);
await page.screenshot({ path: out, clip: { x: 0, y: 0, width: 128 * Math.min(6, urls.length), height: 128 * Math.ceil(urls.length / 6) } });
console.log(urls.filter(Boolean).length, 'chips');
fs.writeFileSync(out + '.txt', urls.map((u) => (u ? u.length : 0)).join(' '));
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(0);
