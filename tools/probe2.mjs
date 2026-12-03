// Load the first screen and watch: programs compiled, frame time, context.
import { chromium } from 'playwright';
const [path = '/?shot', secs = '30'] = process.argv.slice(2);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, (+secs + 30) * 1000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })).newPage();
const t0 = Date.now();
const T = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
page.on('console', (m) => { const t = m.text(); if (/CONTEXT_LOST|Context Lost|Shader Error|GPU stall|feedback/i.test(t)) console.log(T(), m.type(), t.split('\n')[0].slice(0, 100)); });
page.on('pageerror', (e) => console.log(T(), 'pageerror', e.message));
await page.goto('http://localhost:5270' + path, { waitUntil: 'commit' });
console.log(T(), 'committed');
for (let i = 0; i < +secs * 2; i++) {
  await page.waitForTimeout(500);
  const s = await page.evaluate(() => { const a = window.mr?.game?.app || window.mr?.app; if (!a) return 'no app'; const i = a.renderer.info; return `lost=${!!a.lost} frameMs=${a.frameMs.toFixed(0)} programs=${i.programs?.length} calls=${i.render.calls} stage=${a.stage?.constructor?.name}`; }).catch((e) => 'eval fail ' + e.message.slice(0, 60));
  console.log(T(), s);
  if (s.includes('lost=true')) break;
}
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
