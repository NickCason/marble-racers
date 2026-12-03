// frame time in a 12-glass-marble race, caustics on vs off
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
await page.goto('http://localhost:5270/?shot');
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
await page.evaluate(async () => {
  const { game } = window.mr;
  const { fromSkin } = await import('/src/marbles/catalog.js');
  const p = game.store.addProfile('Leo', '#2ec4f1');
  const skins = ['clearie', 'ink', 'catseye', 'swirl', 'frosted', 'glitterglobe', 'galaxy', 'snowglobe', 'opal', 'shells', 'lava', 'aurora'];
  const picks = skins.map((s, i) => fromSkin(s, { name: s }, i + 2));
  for (const d of picks) game.store.addMarble(p, d);
  game.store.setSetting('camera', 'tv');
  const t = game.store.addTrack(p, { id: 't1', seed: 'g6', name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
  game.startRace({ profile: p, track: t, picked: picks, count: 12, length: 'medium', scene: 'meadow' });
});
await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 40000 });
await page.waitForTimeout(3000);
const bench = (on) => page.evaluate(async (on) => {
  const D = await import('/src/devLab.js');
  const s = window.mr.game.raceStage;
  const r = window.mr.game.app.renderer;
  const gl = r.getContext();
  s.speed = 0;
  const keep = { n: D.LENS.uLensN.value, g: D.LENS.uGlowN.value };
  if (!s._cOn) s._cOn = s._caustics;
  s._caustics = () => {};
  if (on) { D.LENS.uLensN.value = 10; D.LENS.uGlowN.value = 6; } else { D.LENS.uLensN.value = 0; D.LENS.uGlowN.value = 0; }
  // park every lens on the focus marble so all of them are in view
  const f = s.focus.ball;
  for (let i = 0; i < 10; i++) { D.LENS.uLensP.value[i].set(f.px, f.py, f.pz, 0.5); D.LENS.uLensT.value[i].set(1, 1, 1, 3); D.LENS.uLensA.value[i].w = 3; }
  for (let i = 0; i < 6; i++) { D.LENS.uGlowP.value[i].set(f.px, f.py, f.pz, 0.5); D.LENS.uGlowC.value[i].set(1, 0.5, 0.2, 0); }
  s.render(r); gl.finish();
  const t0 = performance.now();
  for (let k = 0; k < 40; k++) s.render(r);
  gl.finish();
  const ms = (performance.now() - t0) / 40;
  return { on, msPerFrame: +ms.toFixed(2), keep };
}, on);
for (let k = 0; k < 3; k++) console.log(JSON.stringify(await bench(false)), JSON.stringify(await bench(true)));
await browser.close();
