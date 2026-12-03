// One picture per scene, from the race intro's flyover.
//   node tools/scenes.mjs out-prefix [seed] [scenes,comma,separated] [W] [H]
import { chromium } from 'playwright';

const [out = 'shots/scene', seed = 'g1', list = 'meadow,beach,snow,space,candy,desert', W = '1280', H = '800'] = process.argv.slice(2);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 178000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 200)); });
try {
  await page.goto('http://localhost:5270/?shot');
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://localhost:5270/?shot');
  await page.waitForTimeout(1200);
  await page.evaluate(async () => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    game.store.addMarble(p, makeMarble('ink', { name: 'Rainbow Rocket' }, 5));
  });
  for (const sc of list.split(',')) {
    await page.evaluate(([seed, sc]) => {
      const { game } = window.mr;
      const p = game.store.profile();
      const t = game.store.addTrack(p, { id: 't' + sc, seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
      game.startRace({ profile: p, track: t, picked: [p.marbles[0]], count: 12, length: 'medium', scene: sc.split('+')[0], theme: sc.split('+')[1] || null });
    }, [seed, sc]);
    await page.waitForFunction((sc) => window.mr.game.raceStage?.ready && window.mr.game.raceStage.sceneKind === sc.split('+')[0], sc, { timeout: 40000 });
    await page.waitForTimeout(+(process.env.AT || 2600));
    await page.screenshot({ path: `${out}-${sc}.png` });
    console.log('saved', sc);
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 6)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
