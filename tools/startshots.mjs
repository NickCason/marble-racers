// The start of a race - plate, banner, funnel - from a few angles, during the
// countdown. node tools/startshots.mjs [prefix] [seeds,comma] (env AZ=deg list)
import { chromium } from 'playwright';
const [out = 'shots/start', seedArg = 'g6,g8,g16,k3'] = process.argv.slice(2);
const URL0 = `http://localhost:${process.env.PORT || 5270}/?shot`;
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 175000);
for (const seed of seedArg.split(',')) {
  const page = await (await browser.newContext({ viewport: { width: 800, height: 520 } })).newPage();
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  try {
    await page.goto(URL0);
    await page.evaluate(() => localStorage.clear());
    await page.goto(URL0);
    await page.waitForFunction(() => window.mr?.game);
    await page.evaluate(async (seed) => {
      const { game } = window.mr;
      const { makeMarble } = await import('/src/marbles/catalog.js');
      const p = game.store.addProfile('Leo', '#2ec4f1');
      const a = makeMarble('ink', { name: 'R' }, 5);
      game.store.addMarble(p, a);
      const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
      game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium' });
    }, seed);
    await page.waitForFunction(() => ['grid', 'race'].includes(window.mr.game.raceStage?.phase), null, { timeout: 90000 });
    if (process.env.GO) {
      // after the drop: from above the funnel, a few frames apart
      await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 30000 });
      for (const [k, ms] of [[0, 1200], [1, 700], [2, 700], [3, 900]]) {
        await page.waitForTimeout(ms);
        await page.evaluate(() => {
          const s = window.mr.game.raceStage;
          document.getElementById('ui').style.visibility = 'hidden';
          s.director._upd = s.director._upd || s.director.update;
          s.director.update = () => {};
          const fun = s.track.route[1];
          s.camera.position.set(fun.cx + 0.01, fun.cy + fun.R * 2.4, fun.cz + fun.R * 0.9);
          s.camera.lookAt(fun.cx, fun.cy, fun.cz);
        });
        await page.screenshot({ path: `${out}-${seed}-go${k}.png` });
      }
      console.log('ok', seed);
      await page.close();
      continue;
    }
    const azs = (process.env.AZ || '35,160').split(',').map(Number);
    for (const az of azs) {
      await page.evaluate((az) => {
        const s = window.mr.game.raceStage;
        document.getElementById('ui').style.visibility = 'hidden';
        s.speed = 0.0001;
        s.director._upd = s.director._upd || s.director.update;
        s.director.update = () => {};
        const g = s.track.gate, f = g.f;
        const a = (az * Math.PI) / 180;
        // round the hinge: az 0 = behind the plate looking forward
        const bx = -f.tx, bz = -f.tz;
        const dx = bx * Math.cos(a) - f.nx * Math.sin(a), dz = bz * Math.cos(a) - f.nz * Math.sin(a);
        s.camera.position.set(f.px + dx * 9, f.py + 4.5, f.pz + dz * 9);
        s.camera.lookAt(f.px - bx * 1.5, f.py + 1.2, f.pz - bz * 1.5);
      }, az);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${out}-${seed}-${az}.png` });
    }
    console.log('ok', seed);
  } catch (e) {
    console.log('ERR', seed, e.message);
  }
  for (const l of logs.slice(0, 4)) console.log(l);
  await page.close();
}
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
