// A real race in the game, pictures every few seconds.
//   node tools/raceshots.mjs out-prefix [seed] [camera] [n] [every-seconds] [W] [H]
import { chromium, devices } from 'playwright';

const [out = 'shots/rs', seed = 'g12', cam = 'tv', n = '6', every = '4', W = '1280', H = '800'] = process.argv.slice(2);
const URL0 = process.env.URL || `http://localhost:${process.env.PORT || 5270}/`;
const phone = process.env.PHONE;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 175000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext(phone ? { ...devices[phone] } : { viewport: { width: +W, height: +H }, deviceScaleFactor: +(process.env.DPR || 1) });
const page = await ctx.newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || /GL_INVALID|CONTEXT_LOST|context lost/i.test(t)) logs.push('[' + m.type() + '] ' + t.slice(0, 300)); });
try {
  await page.goto(URL0 + '?shot', { timeout: 30000 });
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL0 + '?shot', { timeout: 30000 });
  await page.waitForTimeout(1200);
  await page.evaluate(async ([seed, cam]) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', cam);
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: [a], count: 12, length: 'medium' });
  }, [seed, cam]);
  await page.waitForSelector('.hud', { timeout: 30000 }).catch(() => console.log('no hud'));
  await page.waitForTimeout(11000); // intro + countdown
  for (let i = 0; i < +n; i++) {
    await page.waitForTimeout(+every * 1000);
    await page.screenshot({ path: `${out}-${i}.png` }).catch((e) => console.log('shot fail', e.message));
    const info = await page.evaluate(() => {
      const s = window.mr.game.raceStage;
      return `${s.director.mode}/${s.director.shot?.kind || '-'} t=${s.race.t.toFixed(1)} focus=${s.focus.name} place=${s.focus.place}`;
    }).catch(() => '');
    console.log('shot', i, info);
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 8)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
