// The lap change-over on screen: a two-lap race, watching "mine" from when
// it crosses the line: into the cup, swirling down the drain, onto the lift
// and up. Pictures every PERIOD s, and the camera's speed every frame (a cut
// or a lurch shows as a spike).
//   node tools/lapcam.mjs out-prefix [seed] [tv|follow] [n]   (env W, H, PERIOD, SKIN)
import { chromium } from 'playwright';
const [out = 'shots/lap', seed = 'lap1', cam = 'follow', nShots = '8'] = process.argv.slice(2);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 175000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 800) } })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a).catch((e) => console.log('eval fail', e.message));
try {
  await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
  await page.waitForFunction(() => window.mr?.game, null, { timeout: 60000 });
  await ev(async ([seed, cam, skin]) => {
    const { game } = window.mr;
    const { fromSkin } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = fromSkin(skin, { name: 'Mine' }, 2);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', cam);
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: [a], count: 8, length: 'medium', laps: 2 });
  }, [seed, cam, process.env.SKIN || 'catseye']);
  await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 120000 });
  // speed the race up until mine nears the end of its first lap
  await ev(() => { window.mr.game.raceStage.speed = 3; });
  await page.waitForFunction(() => {
    const s = window.mr.game.raceStage;
    const r = s.race.racers.find((r) => r.name === 'Mine');
    return r.lap >= 1 || (r.s > s.race.track.finishS - 18 && r.lap === 0);
  }, null, { timeout: 150000, polling: 100 });
  await ev(() => {
    const s = window.mr.game.raceStage;
    s.speed = 1;
    document.getElementById('ui').style.visibility = 'hidden';
    window.__cam = [];
    const f = () => {
      const r = s.race.racers.find((r) => r.name === 'Mine');
      const p = s.camera.position;
      window.__cam.push([s.race.t, p.x, p.y, p.z, r.lapping ? (r.lapping.guide ? 'swirl' : r.lapping.sink ? 'drop' : 'cup') : r.ride ? 'lift' : 'track']);
      if (window.__cam.length < 2400) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const period = +(process.env.PERIOD || 0.6);
  for (let k = 0; k < +nShots; k++) {
    await page.waitForTimeout(period * 1000);
    await page.screenshot({ path: `${out}-${k}.png` });
    console.log('shot', k, await ev(() => { const s = window.mr.game.raceStage; const r = s.race.racers.find((r) => r.name === 'Mine'); return `t ${s.race.t.toFixed(1)} ${r.lapping ? (r.lapping.guide ? 'swirl' : r.lapping.sink ? 'drop' : 'cup') : r.ride ? 'lift d ' + r.ride.d.toFixed(1) + ' v ' + r.ride.v.toFixed(1) : 'track'} lap ${r.lap}`; }));
  }
  const tr = await ev(() => window.__cam);
  let worst = 0, at = '';
  for (let i = 1; i < tr.length; i++) {
    const dtt = Math.max(1e-3, tr[i][0] - tr[i - 1][0]);
    const v = Math.hypot(tr[i][1] - tr[i - 1][1], tr[i][2] - tr[i - 1][2], tr[i][3] - tr[i - 1][3]) / dtt;
    if (v > worst) { worst = v; at = `t ${tr[i][0].toFixed(2)} (${tr[i][4]})`; }
  }
  console.log(`frames ${tr.length}; fastest camera ${worst.toFixed(1)} u/s at ${at}`);
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 6)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
