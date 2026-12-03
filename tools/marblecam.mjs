// A marble in a race, close up: a race with the picked skins (the first is
// "mine" and the camera follows it), pictures at set times after GO, and
// (CLOSE=1) a paused close-up of it from beside the track at each one.
//   node tools/marblecam.mjs out-prefix skins [seed] [times]   (env CAM, SCENE, THEME, W, H, DPR, CLOSE, K)
//   e.g. node tools/marblecam.mjs shots/odd hamster,jelly:googly:sparkles,d20::fire g6 4,7,10
//   (each skin[:face[:trail]])
import { chromium } from 'playwright';
const [out = 'shots/mcam', skins = 'hamster', seed = 'g6', times = '4,7,10'] = process.argv.slice(2);
const W = +(process.env.W || 1280), H = +(process.env.H || 800);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 175000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a).catch((e) => console.log('eval fail', e.message));
try {
  await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
  await page.waitForFunction(() => window.mr?.game, null, { timeout: 60000 });
  await ev(async ([seed, skins, cam, scene, theme]) => {
    const { game } = window.mr;
    const { fromSkin } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    // skin[:face[:trail]]
    const picks = skins.split(',').map((s, i) => {
      const [skin, face, trail] = s.split(':');
      return fromSkin(skin, { name: i ? skin : 'Mine', face: face || undefined, trail: trail || undefined }, i + 2);
    });
    for (const d of picks) game.store.addMarble(p, d);
    game.store.setSetting('camera', cam);
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: picks, count: Math.max(6, picks.length), length: 'medium', scene: scene || undefined, theme: theme || undefined });
  }, [seed, skins, process.env.CAM || 'follow', process.env.SCENE || '', process.env.THEME || '']);
  await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 120000 });
  await ev(() => { document.getElementById('ui').style.visibility = 'hidden'; });
  let k = 0;
  for (const at of times.split(',').map(Number)) {
    await page.waitForFunction((at) => (window.mr.game.raceStage.race?.t ?? 0) >= at, at, { timeout: 60000, polling: 50 });
    if (process.env.CLOSE) {
      // paused, the camera beside the track looking at "mine"
      await ev((K) => {
        const s = window.mr.game.raceStage;
        s.speed = 0;
        if (!s.director._upd) s.director._upd = s.director.update;
        s.director.update = () => {};
        s.cutCheck = 1e9;
        s.blocked = false;
        s.cutAmt = 0;
        const v = s.views.find((v) => v.racer.name === 'Mine');
        const b = v.racer.ball;
        const sp = Math.hypot(b.vx, b.vz) || 1;
        const tx = b.vx / sp, tz = b.vz / sp;
        const D = b.r * K;
        // beside it and a little ahead and above, looking back at it
        s.camera.position.set(b.px - tz * D + tx * D * 0.5, b.py + D * 0.45, b.pz + tx * D + tz * D * 0.5);
        s.camera.lookAt(b.px, b.py, b.pz);
        s.camera.fov = 40;
        s.camera.updateProjectionMatrix();
      }, +(process.env.K || 6));
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${out}-${k++}.png` });
      await ev(() => { const s = window.mr.game.raceStage; s.speed = 1; s.director.update = s.director._upd; });
    } else await page.screenshot({ path: `${out}-${k++}.png` });
    const info = await ev(() => {
      const s = window.mr.game.raceStage;
      const v = s.views.find((v) => v.racer.name === 'Mine');
      const b = v.racer.ball;
      return `t ${s.race.t.toFixed(1)} place ${v.racer.place} speed ${Math.hypot(b.vx, b.vy, b.vz).toFixed(1)} contact ${b.inContact}`;
    });
    console.log('shot', k - 1, info);
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 8)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
