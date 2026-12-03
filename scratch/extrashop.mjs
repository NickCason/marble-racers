// The workshop with faces and trails: each skin with a face and a trail,
// a picture after the trail has built up.
//   node scratch/extrashop.mjs out-prefix skin:face:trail,...   (env W, H)
import { chromium } from 'playwright';
const [out = 'shots/extras', list = 'bright:googly:sparkles,ink:happy:rainbow,chrome:cool:fire,jelly:silly:bubbles,urchin:fierce:hearts'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 430), height: +(process.env.H || 900) }, deviceScaleFactor: +(process.env.DPR || 1), hasTouch: true })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
await page.waitForFunction(() => window.mr?.game, null, { timeout: 60000 });
let k = 0;
for (const spec of list.split(',')) {
  const [skin, face, trail] = spec.split(':');
  await page.evaluate(async ([skin, face, trail]) => {
    const { game } = window.mr;
    const { fromSkin } = await import('/src/marbles/catalog.js');
    const { openWorkshop } = await import('/src/ui/workshop.js');
    openWorkshop(game, fromSkin(skin, { name: skin, face, trail }, 4), { onSave() {}, onBack() {}, profileColor: '#2ec4f1' });
  }, [skin, face, trail]);
  // the Extras tab
  const tabs = page.locator('.ws .tabs:not(.cats) > button');
  const n = await tabs.count();
  for (let i = 0; i < n; i++) if ((await tabs.nth(i).textContent()) === 'Extras') await tabs.nth(i).click();
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}-${k++}.png` });
  console.log(spec, 'live particles', await page.evaluate(() => window.mr.game.studio.trails?.live ?? -1));
}
for (const l of logs.slice(0, 10)) console.log(l);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(0);
