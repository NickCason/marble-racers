import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 960, height: 600 } })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
await page.goto('http://localhost:5270/?shot');
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
await page.evaluate(async () => {
  const { game } = window.mr;
  game.sound.unlock();
  const { makeMarble } = await import('/src/marbles/catalog.js');
  const p = game.store.addProfile('Leo', '#2ec4f1');
  const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
  game.store.addMarble(p, a);
  const t = game.store.addTrack(p, { id: 't1', seed: 'g16', name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
  game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium', theme: 'workshop', scene: 'volcano' });
  // count what plays
  const snd = game.sound;
  window.__plays = {};
  const orig = snd.play.bind(snd);
  snd.play = (name, ...rest) => { window.__plays[name] = (window.__plays[name] || 0) + 1; return orig(name, ...rest); };
  const op = snd.puff.bind(snd);
  snd.puff = (...a) => { window.__plays.puff = (window.__plays.puff || 0) + 1; return op(...a); };
  window.__max = { wind: 0, scrape: 0, wood: 0, glass: 0, metal: 0, plastic: 0 };
  setInterval(() => {
    const m = window.__max;
    m.wind = Math.max(m.wind, snd.windBed.g.gain.value);
    m.scrape = Math.max(m.scrape, snd.scrape.g.gain.value);
    for (const k of ['wood', 'glass', 'metal', 'plastic']) m[k] = Math.max(m[k], snd.beds[k].g.gain.value);
  }, 50);
});
await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 90000 });
await page.waitForTimeout(14000);
const res = await page.evaluate(() => ({ max: window.__max, plays: window.__plays, ctx: window.mr.game.sound.ctx.state }));
console.log(JSON.stringify(res));
for (const l of logs) console.log(l);
await browser.close();
