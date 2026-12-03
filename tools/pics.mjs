// Pictures of marbles in the real game studio (sky, felt, pedestals), UI hidden.
//   node tools/pics.mjs out-prefix "mode:skin,skin,...|mode:skin,..." [W] [H]
//   modes: lineup | ring | single
// DPR env sets the device scale (2 for pictures people will look at).
import { chromium } from 'playwright';

const [out = 'shots/pic', spec = 'lineup:ink,galaxy,heart', W = '1280', H = '800'] = process.argv.slice(2);
const URL0 = process.env.URL || `http://localhost:${process.env.PORT || 5270}/`;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 170000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: +(process.env.DPR || 1) });
const page = await ctx.newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || /CONTEXT_LOST/.test(t)) logs.push('[' + m.type() + '] ' + t.slice(0, 200)); });
try {
  await page.goto(URL0 + '?shot', { timeout: 30000 });
  await page.waitForTimeout(1500);
  const jobs = spec.split('|');
  for (let i = 0; i < jobs.length; i++) {
    const [mode, list] = jobs[i].split(':');
    await page.evaluate(async ([mode, list]) => {
      const { game } = window.mr;
      const { fromSkin } = await import('/src/marbles/catalog.js');
      document.getElementById('ui').style.display = 'none';
      const defs = list.split(',').map((k, j) => fromSkin(k, {}, 3 + j * 7));
      const st = game.studio;
      if (game.app.stage !== st) game.app.setStage(st);
      if (mode === 'ring') st.ring(defs);
      else if (mode === 'single') st.single(defs[0]);
      else st.lineup(defs, Math.floor(defs.length / 2));
    }, [mode, list]);
    await page.waitForTimeout(mode === 'ring' ? 4500 : 2600);
    const file = `${out}-${i + 1}.png`;
    await page.screenshot({ path: file }).catch((e) => console.log('shot fail', e.message));
    console.log('saved', file, mode);
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 8)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
