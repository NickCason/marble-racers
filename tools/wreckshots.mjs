// Pictures of a race's regroup pen: during red, at amber, just after green.
//   node tools/regroupshots.mjs out-prefix [seed] [camera] [W] [H]
import { chromium } from 'playwright';

const [out = 'shots/rg', seed = 'g1', cam = 'tv', W = '1280', H = '800'] = process.argv.slice(2);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 175000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext(process.env.PHONE ? { ...(await import('playwright')).devices[process.env.PHONE] } : { viewport: { width: +W, height: +H }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 200)); });
const shot = async (name) => {
  await page.screenshot({ path: `${out}-${name}.png` }).catch((e) => console.log('shot fail', e.message));
  const info = await page.evaluate(() => { const s = window.mr.game.raceStage; return `t=${s.race.t.toFixed(1)} ${s.director.mode}/${s.director.pen ? 'pen' : s.director.shot?.kind}`; }).catch(() => '');
  console.log('shot', name, info);
};
try {
  await page.goto('http://localhost:5270/?shot');
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://localhost:5270/?shot');
  await page.waitForTimeout(1200);
  const holds = await page.evaluate(async ([seed, cam]) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', cam);
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: [a], count: 12, length: 'medium' });
    await new Promise((r) => setTimeout(r, 500));
    return game.raceStage.track.holds.length;
  }, [seed, cam]);
  console.log('pens', holds);
  // speed the race up until the pen goes red
  await page.evaluate(() => { window.mr.game.raceStage.speed = 2; });
  const wait = async (phase, ms) => page.waitForFunction((ph) => window.mr.game.raceStage.race.events.some((e) => e.type === 'hold' && e.phase === ph), phase, { timeout: ms, polling: 100 });
  await page.waitForFunction(() => window.mr.game.raceStage.race.racers.some((r) => r.feature === 'WRECKING BALLS'), null, { timeout: 120000, polling: 100 }); await page.evaluate(() => { const s = window.mr.game.raceStage; const r = s.race.racers.find((x) => x.feature === 'WRECKING BALLS'); s.focusOn(r, true); s.setCamera('follow'); });
  await page.evaluate(() => { window.mr.game.raceStage.speed = 1; });
  await page.waitForTimeout(500);
  await shot('1');
  await page.waitForTimeout(700);
  await shot('2');
  await page.evaluate(() => { const s = window.mr.game.raceStage; s.setCamera('tv'); });
  await page.waitForTimeout(900);
  await shot('3');
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 6)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
