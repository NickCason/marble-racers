// Which voices play in a race, how often (headless audio runs silently).
import { chromium } from 'playwright';
const seed = process.argv[2] || 'g6';
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 170000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 960, height: 600 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 150)); });
await page.goto('http://localhost:5270/?shot');
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
await page.evaluate(async (seed) => {
  const { game } = window.mr;
  game.sound.unlock();
  const counts = (window.__voices = {});
  const play = game.sound.play.bind(game.sound);
  game.sound.play = (name, ...rest) => { counts[name] = (counts[name] || 0) + 1; return play(name, ...rest); };
  const { makeMarble } = await import('/src/marbles/catalog.js');
  const p = game.store.addProfile('Leo', '#2ec4f1');
  const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
  game.store.addMarble(p, a);
  const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
  game.startRace({ profile: p, track: t, picked: [a], count: 12, length: 'medium', laps: 2 });
}, seed);
await page.waitForFunction(() => window.mr.game.raceStage?.ready, null, { timeout: 30000 });
await page.evaluate(() => { window.mr.game.raceStage.speed = 2; });
await page.waitForTimeout(45000);
const out = await page.evaluate(() => {
  const s = window.mr.game.sound;
  const beds = s.beds ? Object.fromEntries(Object.entries(s.beds).map(([k, b]) => [k, +b.g.gain.value.toFixed(3)])) : null;
  return { voices: window.__voices, beds, ctx: s.ctx && s.ctx.state, voicesBuilt: s.voices ? Object.keys(s.voices).length : 0, t: window.mr.game.raceStage.race.t.toFixed(1) };
});
console.log(JSON.stringify(out));
for (const e of errs.slice(0, 5)) console.log('ERR', e);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
