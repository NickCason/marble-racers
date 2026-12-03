// a saved-track race through the loading splash: where does it get to?
import { chromium } from 'playwright';
const seed = process.argv[2] || 'ob0', theme = process.argv[3] || '';
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1000, height: 640 } })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ` + m.text().slice(0, 300)); });
await page.goto('http://localhost:5270/?shot');
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
await page.evaluate(async ([seed, theme]) => {
  const { game } = window.mr;
  const { makeMarble } = await import('/src/marbles/catalog.js');
  const p = game.store.addProfile('Leo', '#2ec4f1');
  const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
  game.store.addMarble(p, a);
  const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
  game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium', theme: theme || null });
}, [seed, theme]);
for (let i = 0; i < 14; i++) {
  await page.waitForTimeout(2500);
  const s = await page.evaluate(() => {
    const g = window.mr.game, st = g.raceStage;
    return { loader: !!document.querySelector('.loader'), stage: g.app.stage ? g.app.stage.constructor.name : null, rs: !!st, phase: st && st.phase, ready: st && st.ready, build: st && st.build ? st.build.state : null, race: st && st.race && st.race.state, timings: st && st.timings };
  }).catch((e) => ({ err: e.message }));
  console.log((i + 1) * 2.5 + 's', JSON.stringify(s));
  if (s.race === 'running') break;
}
for (const l of logs.slice(0, 12)) console.log(l);
await browser.close();
