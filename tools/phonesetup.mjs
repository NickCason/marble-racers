// Can you reach and press Race! on race setup, on phones, both ways round?
//   node tools/phonesetup.mjs [out-prefix]
import { chromium, devices } from 'playwright';
const out = process.argv[2] || 'shots/ps';
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 170000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const list = (process.env.DEVICES || 'iPhone 13,iPhone 13 landscape,iPhone SE,iPhone SE landscape,Pixel 5,Pixel 5 landscape,iPad Mini landscape').split(',');
for (const name of list) {
  const d = devices[name];
  if (!d) { console.log('no device', name); continue; }
  const ctx = await browser.newContext({ ...d });
  const page = await ctx.newPage();
  await page.goto((process.env.URL0 || 'http://localhost:5270/') + '?shot');
  await page.evaluate(() => localStorage.clear());
  await page.goto((process.env.URL0 || 'http://localhost:5270/') + '?shot');
  await page.waitForTimeout(1200);
  await page.evaluate(async () => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    game.store.addMarble(p, makeMarble('ink', { name: 'Rainbow Rocket' }, 5));
    for (let i = 0; i < 6; i++) game.store.addTrack(p, { id: 't' + i, seed: 'g' + i, name: 'Track ' + i, owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.setup();
  });
  await page.waitForTimeout(1200);
  const vis = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button')].filter((b) => /Race!/.test(b.textContent));
    return btns.map((b) => { const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); return { shown: cs.display !== 'none' && r.width > 0, inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
  });
  await page.screenshot({ path: `${out}-${name.replace(/ /g, '_')}.png` });
  // try to reach it like a kid: swipe up a few times, then tap
  let reached = vis.some((v) => v.shown && v.inView);
  if (!reached) {
    for (let k = 0; k < 6 && !reached; k++) {
      await page.mouse.move(d.viewport.width / 2, d.viewport.height * 0.7);
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(250);
      reached = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /Race!/.test(b.textContent)).some((b) => { const r = b.getBoundingClientRect(); return getComputedStyle(b).display !== 'none' && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; }));
    }
  }
  console.log(name.padEnd(22), `${d.viewport.width}x${d.viewport.height}`, 'buttons', JSON.stringify(vis), 'reachable', reached);
  await ctx.close();
}
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
