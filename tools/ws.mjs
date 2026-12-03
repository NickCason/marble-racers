// The workshop, tab by tab.  node tools/ws.mjs out-prefix [skin] [W] [H]
import { chromium, devices } from 'playwright';
const [out = 'shots/ws', skin = 'bright', W = '1280', H = '800'] = process.argv.slice(2);
const URL0 = process.env.URL || `http://localhost:${process.env.PORT || 5270}/`;
const phone = process.env.PHONE;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 120000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext(phone ? { ...devices[phone] } : { viewport: { width: +W, height: +H }, deviceScaleFactor: +(process.env.DPR || 1) });
const page = await ctx.newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
const shot = async (n) => { await page.screenshot({ path: `${out}-${n}.png` }).catch((e) => console.log('fail', e.message)); console.log('shot', n); };
const ev = (f, a) => page.evaluate(f, a).catch((e) => console.log('eval fail', e.message));
const tab = (label) => ev((l) => { const b = [...document.querySelectorAll('.ws .tabs:not(.cats) button')].find((x) => x.textContent.trim() === l); b && b.click(); return !!b; }, label);
try {
  await page.goto(URL0 + '?shot', { timeout: 30000 });
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL0 + '?shot', { timeout: 30000 });
  await page.waitForTimeout(1200);
  await ev(async (skin) => {
    const { game } = window.mr;
    const { fromSkin } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const d = fromSkin(skin, { name: 'Test Marble' }, 4);
    game.store.addMarble(p, d);
    game.workshop(d);
  }, skin);
  await page.waitForTimeout(1800);
  await shot('1-look');
  await tab('Colours');
  await page.waitForTimeout(500);
  await ev(() => document.querySelector('.colorslot .row')?.click());
  await page.waitForTimeout(700);
  await shot('2-colours');
  await tab('Fade');
  await page.waitForTimeout(400);
  await ev(() => [...document.querySelectorAll('.ws-body .seg button')].find((b) => b.textContent === 'Glow spot')?.click());
  await page.waitForTimeout(1200);
  await shot('3-fade');
  await tab('Pattern');
  await tab('Inside');
  await page.waitForTimeout(400);
  await ev(() => [...document.querySelectorAll('.ws-body .seg button')].find((b) => ['Stars', 'Galaxy'].includes(b.textContent))?.click());
  await page.waitForTimeout(900);
  await shot('4-pattern');
  await tab('Finish');
  await page.waitForTimeout(800);
  await shot('5-finish');
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 8)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
