// Pictures of a lap race: the cup at the end of lap 1, riding the lift,
// back into the start tray.
//   node tools/lapshots.mjs out-prefix [seed] [camera] [laps] [W] [H]
import { chromium } from 'playwright';

const [out = 'shots/lap', seed = 'g1', cam = 'tv', laps = '2', W = '1280', H = '800'] = process.argv.slice(2);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 178000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext(process.env.PHONE ? { ...(await import('playwright')).devices[process.env.PHONE] } : { viewport: { width: +W, height: +H }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 200)); });
const shot = async (name) => {
  await page.screenshot({ path: `${out}-${name}.png` }).catch((e) => console.log('shot fail', e.message));
  const info = await page.evaluate(() => { const s = window.mr.game.raceStage; const f = s.focus; return `t=${s.race.t.toFixed(1)} ${s.director.mode} focus=${f.name} lap=${f.lap} ride=${!!f.ride} lapping=${!!f.lapping}`; }).catch(() => '');
  console.log('shot', name, info);
};
const evt = (type, ms) => page.waitForFunction((ty) => window.mr.game.raceStage.race.events.some((e) => e.type === ty), type, { timeout: ms, polling: 100 });
try {
  await page.goto('http://localhost:5270/?shot');
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://localhost:5270/?shot');
  await page.waitForTimeout(1200);
  await page.evaluate(async ([seed, cam, laps]) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', cam);
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: [a], count: 12, length: 'medium', laps: +laps });
  }, [seed, cam, laps]);
  await page.waitForFunction(() => window.mr.game.raceStage?.ready, null, { timeout: 30000 });
  await page.waitForTimeout(2000);
  await shot('0-start');
  await page.evaluate(() => { window.mr.game.raceStage.speed = 2; });
  await evt('lap', 150000);
  // watch the leader from here
  await page.evaluate(() => { const s = window.mr.game.raceStage; s.speed = 1; s.focusOn(s.race.leader, true); });
  await page.waitForTimeout(900);
  await shot('1-cup');
  await evt('lift', 20000);
  await page.waitForTimeout(2600);
  await shot('2-lift');
  await page.waitForTimeout(2400);
  await shot('3-lift-top');
  await evt('relaunch', 30000);
  await page.waitForTimeout(500);
  await shot('4-relaunch');
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 6)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
