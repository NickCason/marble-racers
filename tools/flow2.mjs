// Screens past onboarding: home, bag, workshop tabs, setup, a fast race,
// results, the winner's pick.  node tools/flow2.mjs [outprefix] [W] [H]
import { chromium, devices } from 'playwright';

const out = process.argv[2] || 'shots/flow2';
const W = +(process.argv[3] || 1280), H = +(process.argv[4] || 800);
const PORT = process.env.PORT || 5270;
const phone = process.env.PHONE;
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 175000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext(phone ? { ...devices[phone] } : { viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push(`[error] ${m.text().slice(0, 300)}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
const want = (n) => !only || only.some((o) => n.startsWith(o));
const shot = async (name) => { if (!want(name)) return; await page.screenshot({ path: `${out}-${name}.png` }).catch((e) => console.log('shot fail', e.message)); console.log('shot', name); };
const ev = (f) => page.evaluate(f).catch((e) => console.log('eval fail', e.message));
try {
  await page.goto((process.env.URL || `http://${process.env.HOST || 'localhost'}:${PORT}/`) + '?shot', { timeout: 30000 });
  await page.evaluate(() => localStorage.clear());
  await page.goto((process.env.URL || `http://${process.env.HOST || 'localhost'}:${PORT}/`) + '?shot', { timeout: 30000 });
  await page.waitForTimeout(1500);
  // a racer with three marbles and a track
  await ev(async () => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('voxel', { name: 'Bricky McBrick' }, 4);
    const b = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    const c = makeMarble('galaxy', { name: 'Space Pickle' }, 6);
    game.store.addMarble(p, a); game.store.addMarble(p, b); game.store.addMarble(p, c);
    p.favorite = b.id;
    game.store.addTrack(p, { id: 't1', seed: 'g12', name: 'Starlight Gauntlet', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.store.addProfile('Emma', '#ff4f9a');
    const q = game.store.profile();
    game.store.addMarble(q, makeMarble('planet', { name: 'Earthy' }, 9));
    game.store.setCurrent(p.id);
    game.title();
  });
  await page.waitForTimeout(2200);
  await shot('0-title');
  await ev(() => window.mr.game.home());
  await page.waitForTimeout(1800);
  await shot('1-home');
  await ev(() => window.mr.game.bag());
  await page.waitForTimeout(1500);
  await shot('2-bag');
  await ev(() => window.mr.game.workshop(null));
  await page.waitForTimeout(1500);
  await shot('3-workshop-style');
  for (const [i, n] of [[1, 'colors'], [2, 'details'], [3, 'size']]) {
    await ev(`document.querySelectorAll('.tabs button')[${i}].click()`);
    await page.waitForTimeout(700);
    await shot('3-workshop-' + n);
  }
  await ev(() => window.mr.game.setup());
  await page.waitForTimeout(1800);
  await shot('4-setup');
  if (!only || want('5') || want('6') || want('7')) {
    // race on the saved track, fast
    await ev(() => document.querySelectorAll('.track-row')[1].click());
    await ev(() => document.querySelector('.btn.big.yellow').click());
    await page.waitForSelector('.hud', { timeout: 30000 }).catch(() => console.log('no hud'));
    await page.waitForTimeout(9000);
    await shot('5-start');
    await ev(() => { const s = window.mr.game.raceStage; s.speed = 8; });
    await page.waitForSelector('.results-panel', { timeout: 120000 }).catch(() => console.log('no results'));
    await page.waitForTimeout(2500);
    await shot('6-results');
    const won = await ev(() => !!document.querySelector('.results-panel .btn.pink'));
    if (won) {
      await ev(() => document.querySelector('.results-panel .btn.pink').click());
      await page.waitForTimeout(1500);
      await shot('7-keepsies');
    }
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 12)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
