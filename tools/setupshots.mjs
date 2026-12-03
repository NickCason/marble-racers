import { chromium, devices } from 'playwright';
const [out = 'shots/setup'] = process.argv.slice(2);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 100000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const [name, opts] of [['desk', { viewport: { width: 1280, height: 800 } }], ['phone', { ...devices['iPhone 13'] }]]) {
  const page = await (await browser.newContext(opts)).newPage();
  await page.goto('http://localhost:5270/?shot');
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://localhost:5270/?shot');
  await page.waitForTimeout(1500);
  await page.evaluate(async () => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    game.store.addMarble(p, makeMarble('ink', { name: 'Rainbow Rocket' }, 5));
    game.store.addTrack(p, { id: 't1', seed: 'g1', name: 'Volcano Cyclone', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.setup();
  });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}-${name}.png` });
  if (name === 'phone') {
    await page.evaluate(() => { const el = document.querySelector('.setup'); if (el) el.scrollTop = 9999; const panels = document.querySelectorAll('.setup .panel'); panels[0] && panels[0].scrollIntoView({ block: 'end' }); });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}-${name}2.png` });
  }
  console.log('saved', name);
}
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
