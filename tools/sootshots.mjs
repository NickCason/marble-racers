// The volcano's soot: follow the leader through the ash, pictures every SHOT_MS.
//   node tools/sootshots.mjs [out-prefix] [seed]   (env N, SHOT_MS, WAIT, DPR, CAM=follow|tv)
import { chromium } from 'playwright';
const [out = 'shots/soot', seed = 'g8'] = process.argv.slice(2);
const URL0 = `http://localhost:${process.env.PORT || 5270}/?shot`;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 170000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 800) }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a).catch((e) => console.log('eval fail', e.message));
try {
  await page.goto(URL0);
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL0);
  await page.waitForFunction(() => window.mr?.game);
  await ev(async ([seed, cam]) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', cam);
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium', scene: 'volcano' });
  }, [seed, process.env.CAM || 'follow']);
  await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 60000 });
  await ev(() => { document.getElementById('ui').style.visibility = 'hidden'; });
  await page.waitForTimeout(+(process.env.WAIT || 6000));
  const n = +(process.env.N || 4);
  for (let k = 0; k < n; k++) {
    await page.waitForTimeout(+(process.env.SHOT_MS || 500));
    const st = await ev(() => { const s = window.mr.game.raceStage; return { flying: s.soot ? s.soot.active.length : -1, grains: s.soot ? s.soot.n : -1 }; });
    await page.screenshot({ path: `${out}-${k}.png` });
    console.log('shot', k, JSON.stringify(st));
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 10)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
