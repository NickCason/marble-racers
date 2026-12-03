// A track theme in a race: a wide look at the whole course, then a few
// moments following the leader.
//   node tools/themeshots.mjs [out-prefix] [theme] [seed] [scene]   (env DPR, W, H, PORT)
import { chromium } from 'playwright';
const [out = 'shots/theme', theme = 'workshop', seed = 'g6', scene = ''] = process.argv.slice(2);
const URL0 = `http://localhost:${process.env.PORT || 5270}/?shot`;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 170000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 800) }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 400)); });
const ev = (f, a) => page.evaluate(f, a).catch((e) => console.log('eval fail', e.message));
try {
  await page.goto(URL0);
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL0);
  await page.waitForFunction(() => window.mr?.game);
  await ev(async ([seed, theme, scene, honey]) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', 'tv');
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null, ...(honey ? { honey: true } : {}) });
    game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium', theme: theme === 'auto' ? null : theme, scene: scene || null });
  }, [seed, theme, scene, !!process.env.HONEY]);
  await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 90000 });
  await ev(() => { document.getElementById('ui').style.visibility = 'hidden'; });
  // the whole course from up and away
  await ev(() => {
    const s = window.mr.game.raceStage;
    s.speed = 0;
    s.director._upd = s.director.update;
    s.director.update = () => {};
    const box = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 };
    for (const p of s.track.all) {
      const b = p.aabb || (p.bounds ? p.bounds() : null);
      if (!b) continue;
      box.x0 = Math.min(box.x0, b[0]); box.x1 = Math.max(box.x1, b[3]);
      box.y0 = Math.min(box.y0, b[1]); box.y1 = Math.max(box.y1, b[4]);
      box.z0 = Math.min(box.z0, b[2]); box.z1 = Math.max(box.z1, b[5]);
    }
    const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, cz = (box.z0 + box.z1) / 2;
    const r = Math.max(box.x1 - box.x0, box.z1 - box.z0, box.y1 - box.y0);
    const cam = s.camera;
    cam.position.set(cx + r * 0.55, cy + r * 0.45, cz + r * 0.75);
    cam.lookAt(cx, cy - r * 0.05, cz);
    window.__box = box;
  });
  if (process.env.JOINTS) await ev(() => { window.__joints = true; });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}-wide.png` });
  console.log('wide', JSON.stringify(await ev(() => window.__box)));
  // close looks at a few channels, from above and beside
  for (let k = 0; k < 3; k++) {
    const got = await ev((k) => {
      const s = window.mr.game.raceStage;
      let chans = s.track.route.filter((p) => p.type === 'channel' && p.path && p.path.n > 8 && s.trackView.styleOf(p) !== 'glass');
      // JOINTS: look at where pieces of different colours meet instead
      if (window.__joints) chans = s.track.route.filter((p, i) => i > 0 && p.type === 'channel' && s.track.route[i - 1].type === 'channel' && s.track.route[i - 1].color !== p.color && s.trackView.styleOf(p) !== 'glass');
      const p = chans[Math.min(chans.length - 1, 1 + k * 2)];
      if (!p) return null;
      const P = p.path;
      const i = window.__joints ? 0 : Math.floor(P.n / 2);
      const x = P.cx[i], y = P.cy[i], z = P.cz[i];
      const tx = P.tx[i], tz = P.tz[i];
      const h = Math.hypot(tx, tz) || 1;
      const cam = s.camera;
      const D = window.__joints ? 0.55 : 1;
      cam.position.set(x - (tz / h) * 5 * D - (tx / h) * 3 * D, y + 3.2 * D, z + (tx / h) * 5 * D - (tz / h) * 3 * D);
      cam.lookAt(x, y - 0.3, z);
      return [p.index, p.color, s.trackView.styleOf(p)];
    }, k);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}-near${k}.png` });
    console.log('near', k, JSON.stringify(got));
  }
  await ev(() => {
    const s = window.mr.game.raceStage;
    s.director.update = s.director._upd;
    s.speed = 1;
  });
  for (let k = 0; k < 3; k++) {
    await page.waitForTimeout(+(process.env.GAP || 5000));
    await page.screenshot({ path: `${out}-race${k}.png` });
    console.log('race', k);
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 12)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
