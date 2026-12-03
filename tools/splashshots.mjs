// The splash on first start: pictures at fixed times after load.
//   node tools/splashshots.mjs [out-prefix]   (env W, H, DPR, PORT, TIMES=ms,ms,..)
import { chromium } from 'playwright';
const [out = 'shots/splash'] = process.argv.slice(2);
const URL0 = `http://localhost:${process.env.PORT || 5270}/`;
const times = (process.env.TIMES || '250,700,1150,1600,2100,2800').split(',').map(Number);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 120000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 800) }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
await page.goto(URL0);
await page.evaluate(() => localStorage.clear());
await page.goto(URL0);
await page.waitForFunction(() => window.mr?.game?.screen);
const t0 = Date.now();
for (const [k, t] of times.entries()) {
  const wait = t - (Date.now() - t0);
  if (wait > 0) await page.waitForTimeout(wait);
  await page.screenshot({ path: `${out}-${k}.png` });
  console.log('shot', k, Date.now() - t0, 'ms');
}
for (const l of logs) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
