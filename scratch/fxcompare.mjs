// The same race moments with and without the post: node scratch/fxcompare.mjs out seed
import { chromium } from 'playwright';
const [out = 'shots/fx', seed = 'g6'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const fx of ['off', 'high']) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 200)); });
  await page.goto(`http://localhost:5270/?shot&fx=${fx}`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`http://localhost:5270/?shot&fx=${fx}`);
  await page.waitForFunction(() => window.mr?.game);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}-${fx}-title.png` });
  await page.evaluate(async (seed) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', 'tv');
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium', scene: 'meadow' });
  }, seed);
  await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 40000 });
  await page.waitForTimeout(7000);
  // freeze a moment and a fixed camera so both shots match
  await page.evaluate(() => {
    const s = window.mr.game.raceStage;
    s.speed = 0;
    s.director._upd = s.director.update;
    s.director.update = () => {};
    document.getElementById('ui').style.visibility = 'hidden';
    const b = s.race.order[2].ball;
    const t = s.track.pointAt(s.race.order[2].s);
    s.camera.position.set(b.px - t.dx * 4 + 2.2, b.py + 2.4, b.pz - t.dz * 4 + 2.2);
    s.camera.lookAt(b.px + t.dx * 2, b.py - 0.3, b.pz + t.dz * 2);
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}-${fx}-race.png` });
  const ms = await page.evaluate(() => new Promise((res) => { const s = window.mr.game.raceStage, r = window.mr.app.renderer, gl = r.getContext(); s.render(r); gl.finish(); const t0 = performance.now(); for (let k = 0; k < 20; k++) s.render(r); gl.finish(); res(+((performance.now() - t0) / 20).toFixed(1)); }));
  console.log(fx, 'ms/frame', ms, logs.slice(0, 3).join(' | '));
  await page.close();
}
await browser.close();
