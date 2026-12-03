// One of the knockout and the order-shakers in a race (track/obstacles.js):
// wait for the pack to reach it, then pictures from beside it every SHOT_MS.
//   node tools/obstacleshots.mjs <kickback|cannon|whirlpool|seesaw|trampoline|paddles> [out-prefix] [seed] [theme] [scene]
//   (env N, SHOT_MS, DPR, W, H, DIST, UP, AZ: camera distance, height, turn)
import { chromium } from 'playwright';
const [type = 'kickback', out = 'shots/obs', seed = 'ob1', theme = '', scene = ''] = process.argv.slice(2);
const URL0 = `http://localhost:${process.env.PORT || 5270}/?shot`;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, +(process.env.DOG || 175) * 1000);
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
  await ev(async ([seed, theme, scene]) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', 'tv');
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium', theme: theme || null, scene: scene || null });
  }, [seed, theme, scene]);
  await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 150000 });
  await ev(() => { document.getElementById('ui').style.visibility = 'hidden'; });
  const found = await ev((type) => !!window.mr.game.raceStage.track.all.find((p) => p.type === type), type);
  if (!found) throw new Error(`no ${type} on ${seed}`);
  // run fast until the leader is nearly there (LEAD: units before it; < 0 past)
  await ev((lead) => { window.mr.game.raceStage.speed = 3; window.__lead = lead; }, +(process.env.LEAD || 4));
  await page.waitForFunction((type) => {
    const s = window.mr.game.raceStage;
    const tr = s.track;
    // the route piece at it: the obstacle itself, or the piece it sits over
    const ob = tr.all.find((p) => p.type === type);
    let s0 = ob.s0;
    if (!tr.route.includes(ob)) {
      const near = tr.route.filter((p) => p.kind === type);
      s0 = near.length ? Math.min(...near.map((p) => p.s0)) : 0;
    }
    return s.race.racers.some((r) => r.progress > s0 - +(window.__lead || 4));
  }, type, { timeout: 140000, polling: 100 });
  await ev(([type, dist, up, az]) => {
    const s = window.mr.game.raceStage;
    s.speed = 1;
    const ob = s.track.all.find((p) => p.type === type);
    s.director.update = () => {};
    const cam = s.camera;
    const look = (c, side, ahead, h) => {
      const ca = Math.cos(az), sa = Math.sin(az);
      const sx = side[0] * ca + ahead[0] * sa, sz = side[2] * ca + ahead[2] * sa;
      cam.position.set(c[0] + sx * dist, c[1] + up, c[2] + sz * dist);
      cam.lookAt(c[0], c[1] + (h ?? 0), c[2]);
    };
    if (type === 'kickback') look(ob.pos, ob.N, ob.T, -0.6);
    else if (type === 'whirlpool') look([ob.cx, ob.cy, ob.cz], [Math.cos(ob.gapA), 0, Math.sin(ob.gapA)], [-Math.sin(ob.gapA), 0, Math.cos(ob.gapA)], 0);
    else if (type === 'seesaw') look(ob.P, ob.N0, ob.T0, 0);
    else if (type === 'cannon') {
      const m = [ob.axis[0] + ob.D[0] * 5, ob.axis[1] + ob.D[1] * 2 - 2, ob.axis[2] + ob.D[2] * 5];
      const N = [ob.D[1] * ob.Bn[2] - ob.D[2] * ob.Bn[1], ob.D[2] * ob.Bn[0] - ob.D[0] * ob.Bn[2], ob.D[0] * ob.Bn[1] - ob.D[1] * ob.Bn[0]];
      look(m, N, [ob.D[0], 0, ob.D[2]], 0);
    } else if (type === 'trampoline') look(ob._world(ob.L / 2, 0, 2.5), ob.N, ob.T, 0);
    else if (type === 'paddles') look(ob.hub, ob.N, ob.T, -0.8);
  }, [type, +(process.env.DIST || 10), +(process.env.UP || 3), +(process.env.AZ || 0)]);
  // the cannon: wait for it to fire someone, then shoot fast
  if (type === 'cannon' && process.env.BANG) await page.waitForFunction(() => { const s = window.mr.game.raceStage; const ob = s.track.all.find((p) => p.type === 'cannon'); return s.world.t - ob.shotAt < 0.05; }, null, { timeout: 60000, polling: 16 });
  const n = +(process.env.N || 6);
  for (let k = 0; k < n; k++) {
    await page.waitForTimeout(+(process.env.SHOT_MS || 500));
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
