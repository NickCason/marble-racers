// Screenshot a page of the dev server with a real GPU (Intel UHD on LotS).
//   node tools/shot.mjs [path?query] [out.png] [waitMs] [w] [h] [--js "expr"]...
// Every wait is capped; a watchdog prints what it has and exits.
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const js = [];
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--js') js.push(args[++i]);
  else pos.push(args[i]);
}
const [path = '/?shot', out = 'shots/shot.png', waitMs = '2500', W = '1280', H = '800'] = pos;
const PORT = process.env.PORT || 5270;
const gl = process.env.KIT_GL === 'swiftshader' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'];

const dog = setTimeout(() => {
  console.log('WATCHDOG: giving up');
  process.exit(2);
}, 90000);

const browser = await chromium.launch({ args: gl });
try {
  const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: +(process.env.DPR || 1) });
  const logs = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(`http://localhost:${PORT}${path}`, { timeout: 30000 });
  await page.waitForTimeout(+waitMs);
  for (const e of js) {
    const r = await page.evaluate(e).catch((err) => 'ERR ' + err.message);
    if (r !== undefined) console.log('js>', typeof r === 'string' ? r : JSON.stringify(r));
  }
  if (js.length) await page.waitForTimeout(+(process.env.AFTER || 400));
  await page.screenshot({ path: out, timeout: 30000 });
  console.log('saved', out);
  const errs = logs.filter((l) => /Shader Error|ERROR:|pageerror/.test(l));
  for (const l of (errs.length ? errs.slice(0, 6) : logs.slice(-15))) console.log(l.slice(0, process.env.LONG ? 20000 : 3000));
} catch (e) {
  console.log('ERR', e.message);
} finally {
  clearTimeout(dog);
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
  process.exit(0);
}
