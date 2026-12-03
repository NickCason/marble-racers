// The new start: the plate and pockets before GO, the swing, the funnel.
//   node scratch/startshots.mjs out-prefix [seed] [skins] (env DPR, THEME, SCENE)
import { chromium } from 'playwright';
const [out = 'shots/start', seed = 'g6', skins = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
await page.goto('http://localhost:5270/?shot');
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
await page.evaluate(async ([seed, skins, theme, scene]) => {
  const { game } = window.mr;
  const { makeMarble, fromSkin } = await import('/src/marbles/catalog.js');
  const p = game.store.addProfile('Leo', '#2ec4f1');
  const picks = skins ? skins.split(',').map((s, i) => fromSkin(s, { name: s }, i + 2)) : [makeMarble('ink', { name: 'Rainbow Rocket' }, 5)];
  for (const d of picks) game.store.addMarble(p, d);
  game.store.setSetting('camera', 'tv');
  const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
  game.startRace({ profile: p, track: t, picked: picks, count: 12, length: 'medium', theme: theme || undefined, scene: scene || undefined });
}, [seed, skins, process.env.THEME || '', process.env.SCENE || '']);
await page.waitForFunction(() => window.mr.game.raceStage?.ready, null, { timeout: 40000 });
const park = async (k) => page.evaluate((k) => {
  const s = window.mr.game.raceStage;
  if (!s.director._upd) s.director._upd = s.director.update;
  s.director.update = () => {};
  document.getElementById('ui').style.visibility = 'hidden';
  const pl = s.track.gate;
  const fun = s.track.route[1];
  const cam = s.camera;
  const O = pl.O, U = pl.U, V = pl.V;
  const views = [
    // behind the plate, high, looking over it into the funnel
    () => { cam.position.set(O[0] + V[0] * (pl.D + 4.5) + U[0] * 2.5, O[1] + 5.5, O[2] + V[2] * (pl.D + 4.5) + U[2] * 2.5); cam.lookAt(O[0] - V[0] * 2, O[1] - 1.5, O[2] - V[2] * 2); },
    // from the side, plate and funnel together
    () => { cam.position.set(O[0] + U[0] * (pl.W + 6) + V[0] * 1.5, O[1] + 3.5, O[2] + U[2] * (pl.W + 6) + V[2] * 1.5); cam.lookAt(O[0] - V[0] * 2, O[1] - 1.2, O[2] - V[2] * 2); },
    // over the funnel looking down at the iris
    () => { cam.position.set(fun.cx + V[0] * -2, fun.cy + fun.top + 7.5, fun.cz + V[2] * -2); cam.lookAt(fun.cx, fun.cy + 0.5, fun.cz); },
  ];
  views[k % views.length]();
}, k);
// before GO: the pockets
await page.evaluate(() => { const s = window.mr.game.raceStage; s.phaseT = 0; });
await park(0);
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}-0-seated.png` });
await park(1);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}-1-side.png` });
// after GO: the swing, the pour, the iris (let the intro and countdown run)
await page.evaluate(() => { const s = window.mr.game.raceStage; s.director.update = s.director._upd; });
await page.waitForFunction(() => window.mr.game.raceStage.race.state === 'running', null, { timeout: 40000 });
await page.evaluate(() => { window.mr.game.raceStage.speed = 0.35; });
const marks = [[0.7, 1, 'swing'], [1.4, 0, 'pour'], [3.0, 2, 'iris-shut'], [4.6, 2, 'iris-open']];
for (const [at, view, name] of marks) {
  await page.waitForFunction((at) => window.mr.game.raceStage.race.t >= at, at, { timeout: 30000 });
  await page.evaluate(() => { window.mr.game.raceStage.speed = 0; });
  await park(view);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}-${name}.png` });
  console.log('shot', name, await page.evaluate(() => { const s = window.mr.game.raceStage; return { t: +s.race.t.toFixed(2), theta: +(s.track.gate.theta * 57.3).toFixed(1), iris: +s.track.route[1].iris.toFixed(2) }; }));
  await page.evaluate(() => { window.mr.game.raceStage.speed = 0.35; });
}
for (const l of logs.slice(0, 6)) console.log(l);
await browser.close();
