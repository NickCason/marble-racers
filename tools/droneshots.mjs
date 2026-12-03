// A rescue drone at work: start a race, force a rescue of the player's
// marble, and take a picture every SHOT_MS while the drone flies it back.
//   node tools/droneshots.mjs out-prefix [seed]   (env DPR, NOHUD, CAM=follow|tv)
import { chromium } from 'playwright';
const [out = 'shots/drone', seed = 'g6'] = process.argv.slice(2);
const URL0 = process.env.URL || `http://localhost:${process.env.PORT || 5270}/`;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 150000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 800) }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a).catch((e) => console.log('eval fail', e.message));
try {
  await page.goto(URL0 + '?shot');
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL0 + '?shot');
  await page.waitForFunction(() => window.mr?.game);
  await ev(async ([seed, cam]) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', cam);
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: [a], count: 8, length: 'medium' });
  }, [seed, process.env.CAM || 'follow']);
  await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 40000 });
  await page.waitForTimeout(+(process.env.WAIT || 9000));
  await ev((nohud) => {
    const s = window.mr.game.raceStage;
    if (nohud) document.getElementById('ui').style.visibility = 'hidden';
    const r = s.race.racers.find((x) => x.name === 'Rainbow Rocket');
    s.race._startRescue(r, 'stuck');
    s.speed = +(window.__SLOW || 0.15); // slow motion, to see it
  }, !!process.env.NOHUD);
  await ev((v) => { window.__SLOW = v; }, process.env.SLOW || '0.15');
  const n = +(process.env.N || 8);
  for (let k = 0; k < n; k++) {
    await page.waitForTimeout(+(process.env.SHOT_MS || 450));
    const st = await ev(() => { const s = window.mr.game.raceStage; const r = s.race.racers.find((x) => x.name === 'Rainbow Rocket'); return r.rescue ? +(r.rescue.t / r.rescue.dur).toFixed(2) : 'done'; });
    await page.screenshot({ path: `${out}-${k}.png` });
    console.log('shot', k, 'rescue', st);
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 10)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
