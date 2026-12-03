// Caustic test bench (src/devLab.js): glass marbles resting on a flat board
// of track plastic, seen from their shadow side (where the light lands) and
// from above.
//   node tools/causticlab.mjs out-prefix [skins,...] [board colour]
//   env: SKY=day|sunset|night|space|... (the sun), LIFT=0.4 (marbles in the
//   air), TURN=1 (turn each marble differently), VIEWS=shade,top, DPR=2
import { chromium } from 'playwright';
const [out = 'shots/lab', skins = 'clearie,ink,catseye,swirl,frosted,galaxy', board = '#f4f1ea'] = process.argv.slice(2);
const URL0 = process.env.URL || `http://localhost:${process.env.PORT || 5270}/`;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 120000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
await page.goto(URL0 + '?shot');
await page.evaluate(() => localStorage.clear());
await page.goto(URL0 + '?shot');
await page.waitForFunction(() => window.mr?.game);
await page.waitForTimeout(800);
for (const view of (process.env.VIEWS || 'shade,top').split(',')) {
  const info = await page.evaluate(async (o) => {
    const { causticLab } = await import('/src/devLab.js');
    document.getElementById('ui').style.display = 'none';
    return causticLab(window.mr.game, o);
  }, { skins: skins.split(','), board, sky: process.env.SKY || '', lift: +(process.env.LIFT || 0), view, turn: process.env.TURN ? [0.6, 0.3, 0.2] : null, dist: +(process.env.DIST || 0) || undefined, sunDir: process.env.SUN ? process.env.SUN.split(',').map(Number) : undefined });
  console.log(view, JSON.stringify(info));
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}-${view}.png` });
}
for (const l of logs) console.log(l);
clearTimeout(dog);
await browser.close();
