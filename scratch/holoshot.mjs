// Force the cutaway on during a race and take pictures of the hologram.
import { chromium } from 'playwright';
const [out = 'shots/holo', seed = 'g6'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
await page.goto('http://localhost:5270/?shot');
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
await page.evaluate(async (seed) => {
  const { game } = window.mr;
  const { makeMarble } = await import('/src/marbles/catalog.js');
  const p = game.store.addProfile('Leo', '#2ec4f1');
  const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
  game.store.addMarble(p, a);
  game.store.setSetting('camera', 'tv');
  const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
  game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium' });
}, seed);
await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 40000 });
await page.waitForTimeout(6000);
for (let k = 0; k < 4; k++) {
  await page.evaluate(() => {
    const s = window.mr.game.raceStage;
    s.speed = 0;
    if (!s.director._upd) s.director._upd = s.director.update;
    s.director.update = () => {};
    // look at the focus marble through the track: from below and behind
    const b = s.focus.ball, cam = s.camera;
    const t = s.track.pointAt(s.focus.s);
    // beside the channel, a little low, looking through its wall
    const sx = -t.dz, sz = t.dx, h = Math.hypot(sx, sz) || 1;
    cam.position.set(b.px + (sx / h) * 3.2 - t.dx * 1.5, b.py + 0.1, b.pz + (sz / h) * 3.2 - t.dz * 1.5);
    cam.lookAt(b.px, b.py, b.pz);
    s.cutCheck = 1e9;
    s.blocked = true;
  });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}-${k}.png` });
  console.log('shot', k);
  await page.evaluate(() => { const s = window.mr.game.raceStage; s.director.update = s.director._upd; s.speed = 1; s.blocked = false; s.cutCheck = 0; });
  await page.waitForTimeout(1500);
}
for (const l of logs.slice(0, 6)) console.log(l);
await browser.close();
