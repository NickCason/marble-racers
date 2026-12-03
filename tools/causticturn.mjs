// A marble's caustic as it turns: a race paused with the marble on open
// track in the sun, the camera on its shadow, and the marble turned a step
// at a time (as if rolling) - a strip of pictures, the same view, to see
// the light change.
//   node tools/causticturn.mjs out-prefix skin [seed] [steps] [deg]   (env SCENE, THEME, W, H)
import { chromium } from 'playwright';
const [out = 'shots/turn', skin = 'ink', seed = 'g6', steps = '4', deg = '25'] = process.argv.slice(2);
const W = +(process.env.W || 1280), H = +(process.env.H || 800);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 170000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a).catch((e) => console.log('eval fail', e.message));
try {
  await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
  await page.waitForFunction(() => window.mr?.game, null, { timeout: 60000 });
  await ev(async ([seed, skin, scene, theme]) => {
    const { game } = window.mr;
    const { fromSkin } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const picks = [fromSkin(skin, { name: 'me' }, 2), fromSkin('bright', { name: 'b' }, 3)];
    for (const d of picks) game.store.addMarble(p, d);
    game.store.setSetting('camera', 'tv');
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: picks, count: 2, length: 'medium', scene: scene || undefined, theme: theme || undefined });
  }, [seed, skin, process.env.SCENE || '', process.env.THEME || '']);
  await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 120000 });
  // wait for the marble on open, sunny, gentle track, alone
  let found = null;
  for (let k = 0; k < 150 && !found; k++) {
    await page.waitForTimeout(120);
    found = await ev(() => {
      const s = window.mr.game.raceStage;
      const v = s.views.find((v) => v.racer.name === 'me');
      const b = v.racer.ball, p = s.track.route[v.racer.piece];
      if (s.race.t < 4 || !p || p.type !== 'channel' || p.material === 'glass' || !b.inContact || v.light < 0.9 || b.gny < 0.75) return null;
      const L = s.env.sunDir;
      const dn = L.x * b.gnx + L.y * b.gny + L.z * b.gnz;
      if (dn > 0.9 || dn < 0.35) return null; // sun overhead: the light hides under the marble
      const o = s.views.find((o) => o !== v);
      if (Math.hypot(o.racer.ball.px - b.px, o.racer.ball.py - b.py, o.racer.ball.pz - b.pz) < 2) return null;
      return p.type + '/' + p.material + ' dn ' + dn.toFixed(2);
    });
  }
  if (!found) throw new Error('no spot');
  console.log('spot', found);
  const turns = +steps, step = (+deg * Math.PI) / 180;
  await ev(() => {
    const s = window.mr.game.raceStage;
    s.speed = 0;
    s.director.update = () => {};
    s.cutCheck = 1e9;
    s.blocked = false;
    s.cutAmt = 0;
    document.getElementById('ui').style.visibility = 'hidden';
    const v = s.views.find((v) => v.racer.name === 'me');
    const b = v.racer.ball;
    const L = s.env.sunDir;
    const dn = L.x * b.gnx + L.y * b.gny + L.z * b.gnz;
    const t = b.r / Math.max(0.2, dn);
    const spot = { x: b.px - L.x * t, y: b.py - L.y * t, z: b.pz - L.z * t };
    const h = Math.hypot(L.x, L.z) || 1;
    // from beyond the light, high: looking down onto it, the marble behind
    const D = b.r * 7;
    s.camera.position.set(spot.x - (L.x / h) * D * 0.5, spot.y + D * 0.9, spot.z - (L.z / h) * D * 0.5);
    s.camera.lookAt(spot.x * 0.8 + b.px * 0.2, spot.y * 0.8 + b.py * 0.2, spot.z * 0.8 + b.pz * 0.2);
    s.camera.fov = 45;
    s.camera.updateProjectionMatrix();
    window.__b = b;
  });
  for (let k = 0; k < turns; k++) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}-${k}.png` });
    // roll it on: turn the marble about the axis across the track
    await ev((step) => {
      const s = window.mr.game.raceStage;
      const v = s.views.find((v) => v.racer.name === 'me');
      const b = v.racer.ball;
      // (the view draws the ball between its last two orientations: set both)
      const ax = [-b.gnz, 0, b.gnx];
      const al = Math.hypot(...ax) || 1;
      const sh = Math.sin(step / 2), ch = Math.cos(step / 2);
      const r = [(ax[0] / al) * sh, (ax[1] / al) * sh, (ax[2] / al) * sh, ch];
      const a = [b.qx, b.qy, b.qz, b.qw];
      const m = [r[3] * a[0] + r[0] * a[3] + r[1] * a[2] - r[2] * a[1], r[3] * a[1] - r[0] * a[2] + r[1] * a[3] + r[2] * a[0], r[3] * a[2] + r[0] * a[1] - r[1] * a[0] + r[2] * a[3], r[3] * a[3] - r[0] * a[0] - r[1] * a[1] - r[2] * a[2]];
      [b.qx, b.qy, b.qz, b.qw] = m;
      [b.oqx, b.oqy, b.oqz, b.oqw] = m;
    }, step);
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 6)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
