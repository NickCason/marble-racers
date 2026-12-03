// The track building itself before a race: pictures every SHOT_MS.
//   node tools/buildshots.mjs [out-prefix] [mode] [seed]
//   mode: print (a known track) | search (a brand-new one, test-raced as it builds)
//   env N (pictures), SHOT_MS, DPR, W, H, PORT, THEME
import { chromium } from 'playwright';
const [out = 'shots/build', mode = 'print', seed = 'g6'] = process.argv.slice(2);
const URL0 = `http://localhost:${process.env.PORT || 5270}/?shot`;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 175000);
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
  await ev(async ([seed, mode, theme, jobSeed]) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', 'tv');
    if (mode === 'print') {
      const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
      game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium', theme: theme || null });
    } else {
      // JOBSEED: start from this design (ff2 fails its test: see the retry)
      const job = jobSeed ? game.buildTrack(jobSeed, { racers: 12, length: 'medium' }) : undefined;
      game.startRace({ profile: p, picked: [a], count: 10, length: 'medium', theme: theme || null, job });
    }
  }, [seed, mode, process.env.THEME || '', process.env.JOBSEED || '']);
  await page.waitForFunction(() => window.mr.game.raceStage?.ready, null, { timeout: 60000 });
  const n = +(process.env.N || 12);
  for (let k = 0; k < n; k++) {
    await page.waitForTimeout(+(process.env.SHOT_MS || 700));
    const st = await ev(() => {
      const s = window.mr.game.raceStage;
      const b = s.build;
      return { phase: s.phase, state: b?.state, i: b?.i, of: b?.order.length, seed: s.cfg.seed, status: document.querySelector('.build-status')?.textContent };
    });
    await page.screenshot({ path: `${out}-${String(k).padStart(2, '0')}.png` });
    console.log('shot', k, JSON.stringify(st));
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 12)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
