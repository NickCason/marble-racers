// The workshop with odd marbles: open each, go through every tab, press
// every chip on the odd tab; errors, and a picture of the odd tab.
//   node scratch/oddshop.mjs out-prefix [skins]   (env W, H)
import { chromium } from 'playwright';
const [out = 'shots/oddshop', skins = 'mirrorball,jelly,urchin,hamster,bandball,d20'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 430), height: +(process.env.H || 900) }, deviceScaleFactor: 1, hasTouch: true })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
await page.waitForFunction(() => window.mr?.game, null, { timeout: 60000 });
const all = (sel) => page.locator(sel);
let k = 0;
for (const skin of skins.split(',')) {
  await page.evaluate(async (skin) => {
    const { game } = window.mr;
    const { fromSkin } = await import('/src/marbles/catalog.js');
    const { openWorkshop } = await import('/src/ui/workshop.js');
    openWorkshop(game, fromSkin(skin, { name: skin }, 4), { onSave() {}, onBack() {}, profileColor: '#2ec4f1' });
  }, skin);
  await page.waitForTimeout(700);
  const tabSel = '.ws .tabs:not(.cats) > button';
  const tabs = await all(tabSel).allTextContents();
  // every tab
  for (let i = 0; i < tabs.length; i++) {
    await all(tabSel).nth(i).click();
    await page.waitForTimeout(150);
  }
  // the odd tab: every chip, every slider moved
  const oddTab = tabs.findIndex((t) => !['Look', 'Colours', 'Finish', 'Size & stuff', 'Name'].includes(t));
  if (oddTab >= 0) {
    await all(tabSel).nth(oddTab).click();
    await page.waitForTimeout(200);
    const n = await all('.ws-body .seg button').count();
    for (let i = 0; i < n; i++) {
      const b = all('.ws-body .seg button').nth(i);
      if (await b.count()) await b.click();
      await page.waitForTimeout(120);
    }
    const sliders = all('.ws-body input[type=range]');
    const m = await sliders.count();
    for (let i = 0; i < m; i++) {
      await sliders.nth(i).evaluate((el) => {
        el.value = String((+el.min + +el.max) / 2);
        el.dispatchEvent(new Event('input'));
        el.dispatchEvent(new Event('change'));
      });
    }
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: `${out}-${k++}.png` });
  console.log(skin, 'tabs:', tabs.join(' | '));
}
for (const l of logs.slice(0, 10)) console.log(l);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(0);
