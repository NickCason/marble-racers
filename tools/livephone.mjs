import { chromium, devices } from 'playwright';
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 150000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const name of ['Pixel 5 landscape', 'iPhone 13 landscape', 'iPhone 13']) {
  const ctx = await browser.newContext({ ...devices[name] });
  const page = await ctx.newPage();
  await page.goto('https://nickcason.github.io/marble-racers/?shot', { timeout: 40000 });
  await page.waitForFunction(() => window.mr?.game, null, { timeout: 40000 });
  await page.evaluate(() => {
    const { game } = window.mr;
    const p = game.store.addProfile('Leo', '#2ec4f1');
    game.store.addMarble(p, { id: 'm1', name: 'Rainbow Rocket', style: 'ink', colors: ['#ff4d5e', '#ffd23f', '#2fb8ff'], material: 'glass', size: 'std' });
    for (let i = 0; i < 6; i++) game.store.addTrack(p, { id: 't' + i, seed: 'g' + i, name: 'Track ' + i, owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.setup();
  });
  await page.waitForTimeout(1500);
  const btn = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].filter((x) => /Race!/.test(x.textContent)).find((x) => { const r = x.getBoundingClientRect(); return getComputedStyle(x).display !== 'none' && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; });
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  let started = false;
  if (btn) {
    await page.touchscreen.tap(btn.x, btn.y).catch(() => page.mouse.click(btn.x, btn.y));
    started = await page.waitForFunction(() => !!window.mr.game.raceStage, null, { timeout: 30000 }).then(() => true).catch(() => false);
  }
  console.log(name.padEnd(20), 'Race! in view:', !!btn, 'tap starts a race:', started);
  await ctx.close();
}
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
