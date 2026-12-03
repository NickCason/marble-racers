// How long does the bag take to open with many different marbles (thumbnails
// compile a program per new design)?  node tools/bagtime.mjs [n]
import { chromium } from 'playwright';
const n = +(process.argv[2] || 14);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 100000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
page.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('new programs') || m.text().startsWith('thumb')) console.log(m.text().slice(0, 1500)); });
await page.goto('http://localhost:5270/?shot');
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot');
await page.waitForTimeout(1500);
const r = await page.evaluate(async (n) => {
  const { game } = window.mr;
  const { randomMarble } = await import('/src/marbles/catalog.js');
  window.__thumbsDebug = true;
  const p = game.store.addProfile('Leo', '#2ec4f1');
  for (let i = 0; i < n; i++) game.store.addMarble(p, randomMarble('bag' + i));
  const before = new Set(game.app.renderer.info.programs.map((x) => x.id));
  window.__before = before;
  const t0 = performance.now();
  game.bag();
  const t1 = performance.now();
  await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
  const t2 = performance.now();
  // frame times while the pictures fill in
  const ft = [];
  let last = performance.now();
  await new Promise((res) => {
    const f = (t) => { ft.push(t - last); last = t; if (ft.length < 90) requestAnimationFrame(f); else res(); };
    requestAnimationFrame(f);
  });
  const filled = document.querySelectorAll('.bag-grid .chip img').length + '/' + document.querySelectorAll('.bag-grid .chip').length;
  const big = ft.filter((x) => x > 50).length;
  const fresh = game.app.renderer.info.programs.filter((x) => !before.has(x.id)).map((x) => x.name + (x.cacheKey.includes('MR_') ? '' : '') + '|' + x.cacheKey.slice(0, 60));
  console.log('new programs during bag: ' + fresh.length + '\n  ' + fresh.join('\n  '));
  const fstats = `frames: max ${Math.max(...ft).toFixed(0)}ms, >50ms ${big}, pictures ${filled}`;
  // open the workshop on one, save it, back in the bag
  const m = p.marbles[3];
  const t3 = performance.now();
  game.workshop(m);
  await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
  const t4 = performance.now();
  return `bag() ${(t1 - t0).toFixed(0)}ms, first frames ${(t2 - t1).toFixed(0)}ms; ${fstats}; workshop open ${(t4 - t3).toFixed(0)}ms; programs ${game.app.renderer.info.programs.length}`;
}, n);
console.log(r);
const r2 = await page.evaluate(async () => {
  const { game } = window.mr;
  const btn = [...document.querySelectorAll('.ws-foot button')].pop();
  const before = new Set(game.app.renderer.info.programs.map((x) => x.id));
  const t0 = performance.now();
  btn.click();
  const tc = performance.now() - t0;
  const fts = [];
  let last = performance.now();
  await new Promise((res) => { const f = (t) => { fts.push((t - last).toFixed(0)); last = t; if (fts.length < 6) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  const dt = performance.now() - t0;
  console.log('new programs: save click ' + tc.toFixed(0) + 'ms then frames ' + fts.join(','));
  const fresh = game.app.renderer.info.programs.filter((x) => !before.has(x.id)).map((x) => x.name + '|' + x.cacheKey.slice(0, 60));
  return `save -> next screen ${dt.toFixed(0)}ms; new programs ${fresh.length}\n  ` + fresh.join('\n  ');
});
console.log(r2);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
