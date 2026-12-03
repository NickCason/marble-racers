// The loading splash (ui/loader.js) as a race starts: how long until the
// race is on screen, the main thread's long tasks meanwhile, and pictures of
// the splash and of the track printing itself as it fades.
//   node tools/loadershots.mjs [out-prefix] [new|saved|cold]   (env DPR, W, H, WAIT: s on the home screen first; FACE, TRAIL: the racer's)
//   new    a brand-new track, after WAIT s on the home screen (made ahead)
//   cold   a brand-new track straight away (nothing made ahead)
//   saved  a track raced before
import { chromium } from 'playwright';
const [out = 'shots/loader', kind = 'new'] = process.argv.slice(2);
const URL0 = `http://localhost:${process.env.PORT || 5270}/?shot`;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 175000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 800) }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ` + m.text().slice(0, 200)); });
const ev = (f, a) => page.evaluate(f, a).catch((e) => console.log('eval fail', e.message));
try {
  await page.goto(URL0);
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL0);
  await page.waitForFunction(() => window.mr?.game);
  await ev(async ([face, trail]) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket', face: face || undefined, trail: trail || undefined }, 5);
    game.store.addMarble(p, a);
    game.store.setCurrent(p.id);
    game.store.setSetting('camera', 'tv');
    window.__p = p;
    window.__a = a;
    game.home();
  }, [process.env.FACE || '', process.env.TRAIL || '']);
  const wait = kind === 'cold' ? 0.3 : +(process.env.WAIT || 9);
  await page.waitForTimeout(wait * 1000);
  console.log('made ahead:', await ev(() => [...window.mr.game.readyTracks.keys()].join(' ') || 'none'));
  // long tasks and frame gaps from here on
  await ev((kind) => {
    const { game } = window.mr;
    window.__long = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: false });
    window.__t0 = performance.now();
    window.__marks = {};
    const mark = (k) => { if (!window.__marks[k]) window.__marks[k] = Math.round(performance.now() - window.__t0); };
    const poll = () => {
      const L = document.querySelector('.loader');
      if (L && L.classList.contains('on')) mark('splash on');
      if (L && L.classList.contains('off')) mark('splash fading');
      if (window.__marks['splash on'] && !L) mark('splash gone');
      const s = game.raceStage;
      if (s && s.build && s.build.state === 'cycle') mark('hologram build');
      if (s && s.build && s.build.state === 'sweep') mark('turning solid');
      if (s && s.phase === 'intro') mark('intro');
      if (!window.__marks.intro) requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
    const p = window.__p, a = window.__a;
    if (kind === 'saved') {
      const t = game.store.addTrack(p, { id: 't1', seed: 'ob1', name: 'Rainbow Run', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
      game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium' });
    } else game.startRace({ profile: p, track: null, picked: [a], count: 10, length: 'medium' });
  }, kind);
  const shots = [0.15, 0.9];
  let k = 0;
  for (const at of shots) {
    await page.waitForTimeout(at * 1000 - (k ? shots[k - 1] * 1000 : 0));
    await page.screenshot({ path: `${out}-${k++}.png` });
  }
  await page.waitForFunction(() => window.__marks['splash fading'], null, { timeout: 90000, polling: 50 });
  for (const at of [0.25, 1.4, 3.0, 5.0, 7.0]) {
    await page.waitForTimeout({ 0.25: 250, 1.4: 1150, 3.0: 1600, 5.0: 2000, 7.0: 2000 }[at]);
    await page.screenshot({ path: `${out}-${k++}.png` });
  }
  await page.waitForFunction(() => window.__marks.intro, null, { timeout: 60000, polling: 100 });
  await page.waitForTimeout(2500);
  const r = await ev(() => ({ marks: window.__marks, long: window.__long, timings: window.mr.game.raceStage.timings }));
  console.log('race build timings (ms into the stage):', JSON.stringify(r.timings));
  console.log('marks (ms after Race):', JSON.stringify(r.marks));
  const total = r.long.reduce((s, x) => s + x[1], 0);
  // and once the splash is gone (the build animation playing): any long
  // tasks then are visible hitches
  const gone = (r.marks['splash gone'] ?? 1e9) + (await ev(() => window.__t0));
  const after = r.long.filter((x) => x[0] > gone);
  const t0 = await ev(() => window.__t0);
  console.log(`long tasks after the splash: ${after.length} (${after.map((x) => `${x[1]} ms at +${Math.round(x[0] - t0)}`).join(', ') || 'none'})`);
  console.log(`long tasks: ${r.long.length}, ${total} ms in all, longest ${Math.max(0, ...r.long.map((x) => x[1]))} ms`);
  console.log('  ', r.long.map((x) => `${x[0] - Math.round(0)}+${x[1]}`).join(' '));
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 12)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
