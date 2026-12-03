// How often is the camera below the watched marble, and on what? Samples a
// TV race every 100 ms.
import { chromium } from 'playwright';
const seed = process.argv[2] || 'g6';
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 170000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 960, height: 600 } })).newPage();
await page.goto('http://localhost:5270/?shot');
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
await page.evaluate(async (seed) => {
  const { game } = window.mr;
  const { makeMarble } = await import('/src/marbles/catalog.js');
  const p = game.store.addProfile('Leo', '#2ec4f1');
  const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
  game.store.addMarble(p, a);
  game.store.setSetting('camera', 'tv');
  const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
  game.startRace({ profile: p, track: t, picked: [a], count: 12, length: 'medium' });
}, seed);
await page.waitForFunction(() => window.mr.game.raceStage?.ready, null, { timeout: 30000 });
await page.evaluate(() => { window.mr.game.raceStage.speed = 2; });
const stats = await page.evaluate(async () => {
  const s = window.mr.game.raceStage;
  const out = { n: 0, below: 0, belowClear: 0, where: {} };
  for (let i = 0; i < 500; i++) {
    await new Promise((r) => setTimeout(r, 100));
    if (s.race.state !== 'running' || s.director.intro) continue;
    const f = s.focus, b = f.ball, c = s.camera.position;
    out.n++;
    if (c.y < b.py - 0.05) {
      const p = s.track.route[f.piece];
      const clear = s.director._clearPiece(f);
      if (clear) out.belowClear++; else out.below++;
      const k = `${p.type}/${p.kind}${clear ? ' (clear)' : ''} ${s.director.shot?.kind || s.director.mode}`;
      out.where[k] = (out.where[k] || 0) + 1;
    }
    if (s.race.state === 'done') break;
  }
  return out;
});
console.log(JSON.stringify(stats));
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
