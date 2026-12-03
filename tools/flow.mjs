// Walk the new-racer flow like a kid would and take pictures of each screen.
//   node tools/flow.mjs [outdir] [W] [H]
import { chromium, devices } from 'playwright';

const out = process.argv[2] || 'shots/flow';
const W = +(process.argv[3] || 1280), H = +(process.argv[4] || 800);
const PORT = process.env.PORT || 5270;
const phone = process.env.PHONE;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 170000);
const gl = ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args: gl });
const ctxOpts = phone ? { ...devices[phone] } : { viewport: { width: W, height: H }, deviceScaleFactor: 1 };
const ctx = await browser.newContext(ctxOpts);
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text().slice(0, 400)}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
const shot = async (name) => { await page.screenshot({ path: `${out}-${name}.png` }).catch((e) => console.log('shot fail', e.message)); console.log('shot', name); };
const tap = async (sel, label) => {
  const el = await page.waitForSelector(sel, { timeout: 15000 }).catch(() => null);
  if (!el) { console.log('MISSING', label || sel); return false; }
  await el.click({ timeout: 5000, force: true }).catch((e) => console.log('click fail', label, e.message));
  return true;
};
try {
  await page.goto((process.env.URL || `http://${process.env.HOST || 'localhost'}:${PORT}/`) + '?shot', { timeout: 30000 });
  await page.evaluate(() => localStorage.clear());
  await page.goto((process.env.URL || `http://${process.env.HOST || 'localhost'}:${PORT}/`) + '?shot', { timeout: 30000 });
  await page.waitForTimeout(2500);
  await shot('1-title');
  await tap('.racer-card.new', 'new racer');
  await page.waitForTimeout(600);
  await page.keyboard.type('Leo');
  await shot('2-name');
  await tap('.name-entry .btn', 'next');
  await page.waitForTimeout(1800);
  await shot('3-pick');
  await tap('.pick-arrows button:last-child', 'next marble');
  await page.waitForTimeout(900);
  await shot('3b-pick-voxel');
  await tap('.btn.big.yellow', 'this one');
  await page.waitForTimeout(1200);
  await shot('4-name-marble');
  await tap('.name-entry .btn.big', 'done');
  await page.waitForTimeout(1500);
  await shot('5-building');
  // wait for the race HUD
  await page.waitForSelector('.hud', { timeout: 60000 }).catch(() => console.log('no hud'));
  await page.waitForTimeout(3000);
  await shot('6-intro');
  await page.waitForTimeout(6000);
  await shot('7-start');
  await page.waitForTimeout(9000);
  await shot('8-racing');
  await page.waitForTimeout(8000);
  await shot('9-racing');
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 12)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
