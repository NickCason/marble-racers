// The marblecrafter's desk in each studio mode, on a desktop, a phone held
// upright and a phone held sideways, UI hidden.
//   node tools/deskshots.mjs [out-prefix] [modes]   (env DPR, PORT, FX, VIEWS)
//   modes: comma list of ring,lineup,single,podium (default all)
import { chromium } from 'playwright';
const [out = 'shots/desk', modeArg = 'ring,lineup,single,podium'] = process.argv.slice(2);
const modes = modeArg.split(',');
const URL0 = `http://localhost:${process.env.PORT || 5270}/` + (process.env.FX ? `?fx=${process.env.FX}` : '');
const VIEWS = { desk: [1280, 800], phone: [390, 844], side: [844, 390] };
const views = (process.env.VIEWS || 'desk,phone,side').split(',');
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 170000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const vname of views) {
  const [w, h] = VIEWS[vname];
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ` + m.text().slice(0, 300)); });
  try {
    await page.goto(URL0);
    await page.evaluate(() => localStorage.clear());
    await page.goto(URL0);
    await page.waitForFunction(() => window.mr?.game?.studio, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    for (const mode of modes) {
      await page.evaluate(async (mode) => {
        const { makeMarble, SKIN_ORDER, fromSkin } = await import('/src/marbles/catalog.js');
        const st = window.mr.game.studio;
        document.getElementById('ui').style.visibility = 'hidden';
        const skins = ['ink', 'chrome', 'aurora', 'football', 'galaxy', 'lava', 'candy', 'ocean', 'gold', 'tiger', 'opal', 'mint', 'ruby', 'basketball'].filter((s) => SKIN_ORDER.includes(s));
        const defs = skins.map((s, i) => fromSkin(s, {}, i + 1));
        while (defs.length < 14) defs.push(makeMarble('random', {}, defs.length + 7));
        st.setCover(0, 0);
        if (mode === 'ring') st.ring(defs.slice(0, 12));
        if (mode === 'lineup') st.lineup(defs.slice(0, 6), 2);
        if (mode === 'single') st.single(defs[2], { color: 0x2fb8ff });
        if (mode === 'podium') st.podium(defs.slice(0, 3));
        // close-ups of the props on the desk
        const look = (px, py, pz, lx, ly, lz) => {
          st.lineup(defs.slice(0, 6), 2);
          st._frame = () => { st.camWantPos.set(px, py, pz); st.camWantLook.set(lx, ly, lz); };
          st._frame();
        };
        if (mode === 'jar') look(-5.5, 5.5, 3.5, -12.5, 2.0, -6.5);
        if (mode === 'canes') look(8.5, 5, 0.5, 13.5, 0.4, -7);
        if (mode === 'gauge') look(6.5, 3.5, 10.5, 10.5, 0.1, 5.2);
      }, mode);
      await page.waitForTimeout(+(process.env.WAIT || 3500));
      await page.screenshot({ path: `${out}-${mode}-${vname}.png` });
      console.log('shot', mode, vname);
    }
  } catch (e) {
    console.log('ERR', vname, e.message);
  }
  for (const l of logs.slice(0, 12)) console.log(l);
  await page.close();
}
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
