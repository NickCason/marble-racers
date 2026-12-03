// The playfield in a race: views over the board while marbles cross it.
//   node tools/boardshots.mjs out-prefix [seed] [theme]   (env DPR, NOHUD, SCENE, HERO)
import { chromium } from 'playwright';
const [out = 'shots/board', seed = 'b30', theme = ''] = process.argv.slice(2);
const URL0 = process.env.URL || `http://localhost:${process.env.PORT || 5270}/`;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 170000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 800) }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
const shot = async (n) => { await page.screenshot({ path: `${out}-${n}.png` }).catch((e) => console.log('fail', e.message)); console.log('shot', n); };
const ev = (f, a) => page.evaluate(f, a).catch((e) => console.log('eval fail', e.message));
try {
  await page.goto(URL0 + '?shot');
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL0 + '?shot');
  await page.waitForFunction(() => window.mr?.game);
  await ev(async ([seed, theme, scene]) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', 'tv');
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: [a], count: 12, length: 'medium', theme: theme || undefined, scene: scene || undefined });
  }, [seed, theme, process.env.SCENE || '']);
  await page.waitForFunction(() => window.mr.game.raceStage?.ready, null, { timeout: 40000 });
  const bi = await ev(() => window.mr.game.raceStage.track.route.findIndex((p) => p.type === 'board'));
  console.log('board piece', bi);
  if (bi < 0) throw new Error('no board on this track');
  await ev(() => { window.mr.game.raceStage.speed = 2; });
  await page.waitForFunction((bi) => window.mr.game.raceStage.race.racers.some((r) => r.piece >= bi), bi, { timeout: 120000 });
  await ev(() => { window.mr.game.raceStage.speed = 1; });
  if (process.env.HERO) await page.waitForFunction(([bi, n]) => window.mr.game.raceStage.race.racers.filter((r) => r.piece === bi).length >= n, [bi, +process.env.HERO], { timeout: 30000, polling: 50 }).catch(() => console.log('no hero moment'));
  for (let k = 0; k < +(process.env.SHOTS || 4); k++) {
    await page.waitForTimeout(k === 0 ? 400 : 700);
    const info = await ev(([bi, k, nohud]) => {
      const s = window.mr.game.raceStage;
      const bd = s.track.route[bi];
      s.speed = 0;
      if (!s.director._upd) s.director._upd = s.director.update;
      s.director.update = () => {};
      s.cutCheck = 1e9; s.blocked = false; s.cutAmt = 0;
      if (nohud) document.getElementById('ui').style.visibility = 'hidden';
      const cam = s.camera;
      // views: from beside the bottom looking up the board; high over it; from the top end
      const views = [[bd.len + 3.5, (k % 2 ? -1 : 1) * bd.W * 0.55, 5.5, bd.len * 0.45, 0], [bd.len * 0.5, bd.W * 0.9, 7.5, bd.len * 0.5, 0], [-3, 0, 5, bd.len * 0.55, 0], [bd.len * 0.7, -bd.W * 0.8, 4.2, bd.len * 0.4, 0]];
      const [cd, cl, cn, ld, ll] = views[k % views.length];
      const P = bd._world(cd, cl, cn), T = bd._world(ld, ll, 0);
      cam.position.set(P[0], P[1], P[2]);
      cam.lookAt(T[0], T[1], T[2]);
      return { onBoard: s.race.racers.filter((r) => r.piece === bi).length, style: bd.style, holes: bd.holes.length, items: bd.items.length, ramps: bd.ramps.length };
    }, [bi, k, !!process.env.NOHUD]);
    console.log('view', k, JSON.stringify(info));
    await page.waitForTimeout(300);
    await shot('v' + k);
    await ev(() => { const s = window.mr.game.raceStage; s.director.update = s.director._upd; s.speed = 1; document.getElementById('ui').style.visibility = ''; });
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 10)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
