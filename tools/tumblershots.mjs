// The tumbler in a race: wait for the pack to reach the drum, then pictures
// from beside it every SHOT_MS.
//   node tools/tumblershots.mjs [out-prefix] [seed] [theme]   (env N, SHOT_MS, DPR, SIDE=8, UP=3)
import { chromium } from 'playwright';
const [out = 'shots/tumbler', seed = 'g8', theme = ''] = process.argv.slice(2);
const URL0 = `http://localhost:${process.env.PORT || 5270}/?shot`;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 175000);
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
  await ev(async ([seed, theme]) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', 'tv');
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium', theme: theme || null });
  }, [seed, theme]);
  await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 60000 });
  await ev(() => { document.getElementById('ui').style.visibility = 'hidden'; });
  // run fast until the leader is at the drum
  await ev(() => { window.mr.game.raceStage.speed = 2; });
  await page.waitForFunction(() => {
    const s = window.mr.game.raceStage;
    const tb = s.track.route.find((p) => p.type === 'tumbler');
    return tb && s.race.racers.some((r) => r.progress > tb.s0 + 1);
  }, null, { timeout: 120000, polling: 200 });
  await ev(([side, up]) => {
    const s = window.mr.game.raceStage;
    s.speed = 1;
    const tb = s.track.route.find((p) => p.type === 'tumbler');
    s.director._upd = s.director.update;
    s.director.update = () => {};
    const c = tb._world(tb.len / 2, 0, 0);
    const cam = s.camera;
    cam.position.set(c[0] + tb.U[0] * side + tb.T[0] * 2, c[1] + up, c[2] + tb.U[2] * side + tb.T[2] * 2);
    cam.lookAt(c[0], c[1] - 0.5, c[2]);
  }, [+(process.env.SIDE || 8), +(process.env.UP || 3)]);
  const n = +(process.env.N || 6);
  for (let k = 0; k < n; k++) {
    await page.waitForTimeout(+(process.env.SHOT_MS || 600));
    await page.screenshot({ path: `${out}-${k}.png` });
    console.log('shot', k);
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 10)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
