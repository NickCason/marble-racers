// The slime tank in a race: side views of the tank while marbles sink
// through it, then what the TV director shows.
//   node tools/slimeshots.mjs out-prefix [seed] [theme]
//   env: DPR=2, W/H, NOHUD=1, SCENE=meadow
import { chromium } from 'playwright';
const [out = 'shots/slime', seed = 's16', theme = ''] = process.argv.slice(2);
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
  const ti = await ev(() => window.mr.game.raceStage.track.route.findIndex((p) => p.slime));
  console.log('tank piece', ti);
  if (ti < 0) throw new Error('no tank on this track');
  await ev(() => { window.mr.game.raceStage.speed = 2; });
  // wait for the leader to reach the tank
  await page.waitForFunction((ti) => window.mr.game.raceStage.race.racers.some((r) => r.piece >= ti), ti, { timeout: 120000 });
  await ev(() => { window.mr.game.raceStage.speed = 1; });
  // HERO=n: wait for the moment n marbles are in the goo at once
  if (process.env.HERO) await page.waitForFunction(([ti, n]) => window.mr.game.raceStage.race.racers.filter((r) => r.piece === ti && r.ball.py < window.mr.game.raceStage.track.route[ti].yTop).length >= n, [ti, +process.env.HERO], { timeout: 60000, polling: 50 }).catch(() => console.log('no hero moment'));
  for (let k = 0; k < +(process.env.SHOTS || 5); k++) {
    await page.waitForTimeout(process.env.HERO ? (k === 0 ? 50 : 500) : k === 0 ? 900 : 1100);
    const info = await ev(([ti, k, nohud]) => {
      const s = window.mr.game.raceStage;
      const tk = s.track.route[ti];
      s.speed = 0;
      if (!s.director._upd) s.director._upd = s.director.update;
      s.director.update = () => {};
      s.cutCheck = 1e9; s.blocked = false; s.cutAmt = 0;
      if (nohud) document.getElementById('ui').style.visibility = 'hidden';
      const cam = s.camera;
      // a side view: away from the chute, level with the slime
      const a = tk.openAng + Math.PI * (0.55 + 0.25 * (k % 2));
      const D = tk.R * 3.6;
      const yMid = (tk.cy + tk.yTop) / 2 + 0.6;
      cam.position.set(tk.cx + Math.cos(a) * D, yMid + 1.6 + (k % 3) * 0.8, tk.cz + Math.sin(a) * D);
      cam.lookAt(tk.cx, yMid, tk.cz);
      const inTank = s.race.racers.filter((r) => r.piece === ti).length;
      return { inTank, bubbles: tk.bubbles.length, t: +s.race.t.toFixed(1) };
    }, [ti, k, !!process.env.NOHUD]);
    console.log('side', k, JSON.stringify(info));
    await page.waitForTimeout(350);
    await shot('side' + k);
    await ev(() => { const s = window.mr.game.raceStage; s.director.update = s.director._upd; s.speed = 1; document.getElementById('ui').style.visibility = ''; });
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 10)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
