// Every screen at every size: how much of the marbles the interface covers.
// A race (some seconds in, on each camera), the workshop, the bag, and the
// results, at phone portrait, phone landscape, tablet and desktop sizes.
// Per picture, where the watched marble is on screen and whether a panel
// sits over it.
//   node tools/uishots.mjs out-prefix [race,workshop,bag,results] [sizes]   (env CAM, SEED)
//   sizes: phone,phoneL,tablet,desktop (default all)
import { chromium } from 'playwright';
const [out = 'shots/ui', what = 'race,workshop', sizesArg = 'phone,phoneL,tablet,desktop'] = process.argv.slice(2);
const SIZES = { phone: [390, 844], phoneL: [844, 390], tablet: [1024, 768], desktop: [1280, 800] };
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 178000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const logs = [];
// the watched marble's spot on screen, and the panels over it
const cover = async (page, get) => page.evaluate((get) => {
  const { game } = window.mr;
  let p = null, r = 0;
  if (get === 'race') {
    const s = game.raceStage;
    const b = s.focus.ball;
    const v = s.views.find((v) => v.racer === s.focus);
    p = v.object.position.clone();
    r = b.r;
    var cam = s.camera;
  } else {
    const st = game.studio;
    const v = st.views[0];
    p = v.object.position.clone();
    r = v.r;
    cam = st.camera;
  }
  cam.updateMatrixWorld();
  const c = p.clone().project(cam);
  const e = p.clone().add(cam.up.clone().multiplyScalar(r)).project(cam);
  const W = innerWidth, H = innerHeight;
  const x = (c.x * 0.5 + 0.5) * W, y = (-c.y * 0.5 + 0.5) * H;
  const rad = Math.abs((-e.y * 0.5 + 0.5) * H - y);
  // what's drawn over its middle (the top element there that isn't the canvas)
  const els = document.elementsFromPoint(Math.max(0, Math.min(W - 1, x)), Math.max(0, Math.min(H - 1, y)));
  const top = els.find((el) => el.tagName !== 'CANVAS' && el.id !== 'ui' && getComputedStyle(el).pointerEvents !== 'none' || (el.tagName !== 'CANVAS' && el.id !== 'ui' && getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'));
  return { x: Math.round(x), y: Math.round(y), rad: Math.round(rad), over: top && top.tagName !== 'CANVAS' && top.tagName !== 'BODY' && top.tagName !== 'HTML' ? (top.className || top.tagName).toString().slice(0, 40) : '' };
}, get);
for (const size of sizesArg.split(',')) {
  const [W, H] = SIZES[size];
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W < 900, isMobile: W < 900 })).newPage();
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
  await page.waitForFunction(() => window.mr?.game, null, { timeout: 60000 });
  // a kid set up: a profile with a few marbles (home, bag and setup need one)
  await page.evaluate(async () => {
    const { game } = window.mr;
    const { fromSkin } = await import('/src/marbles/catalog.js');
    if (!game.store.profiles?.length && !game.store.allMarbles().length) {
      const p = game.store.addProfile('Leo', '#2ec4f1');
      for (const [i, s] of ['catseye', 'hamster', 'jelly', 'd20'].entries()) game.store.addMarble(p, fromSkin(s, { name: s }, i + 2));
      game.store.setCurrent?.(p.id);
    }
  });
  for (const w of what.split(',')) {
    if (w === 'home' || w === 'bag' || w === 'setup') {
      await page.evaluate((w) => { const { game } = window.mr; game[w](); }, w);
      await page.waitForTimeout(1600);
      await page.screenshot({ path: `${out}-${size}-${w}.png` });
      console.log(size, w, JSON.stringify(await page.evaluate(() => {
        const st = window.mr.game.studio;
        const cam = st.camera;
        cam.updateMatrixWorld();
        return st.views.map((v) => {
          const c = v.object.position.clone().project(cam);
          const x = Math.round((c.x * 0.5 + 0.5) * innerWidth), y = Math.round((-c.y * 0.5 + 0.5) * innerHeight);
          const el = document.elementFromPoint(Math.max(0, Math.min(innerWidth - 1, x)), Math.max(0, Math.min(innerHeight - 1, y)));
          return [x, y, el && el.tagName !== 'CANVAS' ? 'COVERED' : ''];
        });
      })));
    }
    if (w === 'workshop') {
      await page.evaluate(async () => {
        const { game } = window.mr;
        const { fromSkin } = await import('/src/marbles/catalog.js');
        const { openWorkshop } = await import('/src/ui/workshop.js');
        openWorkshop(game, fromSkin('catseye', { name: 'Peep' }, 4), { onSave() {}, onBack() {}, profileColor: '#2ec4f1' });
      });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${out}-${size}-workshop.png` });
      console.log(size, 'workshop', JSON.stringify(await cover(page, 'studio')));
    }
    if (w === 'race') {
      await page.evaluate(async ([seed, cam]) => {
        const { game } = window.mr;
        const { fromSkin } = await import('/src/marbles/catalog.js');
        const p = game.store.addProfile('Leo', '#2ec4f1');
        const a = fromSkin('catseye', { name: 'Peep' }, 2);
        game.store.addMarble(p, a);
        game.store.setSetting('camera', cam);
        const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
        game.startRace({ profile: p, track: t, picked: [a], count: 12, length: 'medium' });
      }, [process.env.SEED || 'g6', process.env.CAM || 'tv']);
      await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 120000 });
      for (const at of [8, 14]) {
        await page.waitForFunction((at) => window.mr.game.raceStage.race.t >= at, at, { timeout: 60000, polling: 100 });
        await page.screenshot({ path: `${out}-${size}-race${at}.png` });
        console.log(size, 'race', at, JSON.stringify(await cover(page, 'race')));
      }
      await page.evaluate(() => window.mr.game.home());
      await page.waitForTimeout(800);
    }
  }
  await page.context().close();
}
for (const l of logs.slice(0, 6)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
