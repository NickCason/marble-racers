import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 800, height: 500 } })).newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.stack?.split('\n').slice(0, 8).join('\n')));
await page.goto('http://localhost:5270/?shot');
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
await page.evaluate(async () => {
  const { game } = window.mr;
  const { makeMarble } = await import('/src/marbles/catalog.js');
  const p = game.store.addProfile('Leo', '#2ec4f1');
  const a = makeMarble('ink', { name: 'R' }, 5);
  game.store.addMarble(p, a);
  const t = game.store.addTrack(p, { id: 't1', seed: 'hn3', name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null, honey: true });
  game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium', scene: 'meadow' });
});
await page.waitForTimeout(8000);
await browser.close();
