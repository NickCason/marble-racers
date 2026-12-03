// Close looks at links where the outline changes (a meld), on a track.
//   node scratch/meldshot.mjs [prefix] [seed]
import { chromium } from 'playwright';
const [out = 'shots/meld', seed = 'g6'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 640, height: 420 } })).newPage();
await page.goto('http://localhost:5270/?shot');
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
await page.evaluate(async (seed) => {
  const { game } = window.mr;
  const { makeMarble } = await import('/src/marbles/catalog.js');
  const p = game.store.addProfile('Leo', '#2ec4f1');
  const a = makeMarble('ink', { name: 'R' }, 5);
  game.store.addMarble(p, a);
  const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
  game.startRace({ profile: p, track: t, picked: [a], count: 6, length: 'medium' });
}, seed);
await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 90000 });
const n = await page.evaluate(() => {
  const s = window.mr.game.raceStage;
  document.getElementById('ui').style.visibility = 'hidden';
  s.speed = 0.0001;
  s.director.update = () => {};
  window.__melds = s.track.route.map((p, i) => (p.type === 'channel' && p.meld ? i : -1)).filter((i) => i >= 0);
  return window.__melds.length;
});
console.log('melds', n);
for (let k = 0; k < Math.min(4, n); k++) {
  const what = await page.evaluate((k) => {
    const s = window.mr.game.raceStage;
    const p = s.track.route[window.__melds[k]];
    const f = p.frameAtS(Math.min(p.len * 0.5, 1.2));
    const back = 3.2;
    s.camera.position.set(f.px - f.tx * back + f.nx * 2.2 + f.bx * 2.4, f.py - f.ty * back + f.ny * 2.2 + f.by * 2.4, f.pz - f.tz * back + f.nz * 2.2 + f.bz * 2.4);
    s.camera.lookAt(f.px, f.py, f.pz);
    const prev = s.track.route[window.__melds[k] - 1];
    return `${prev.profile.kind}->${p.profile.kind} meld ${p.meld.kind} w${p.meld.w.toFixed(2)}`;
  }, k);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}-${k}.png` });
  console.log(k, what);
}
await browser.close();
