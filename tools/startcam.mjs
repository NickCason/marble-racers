// The start in a camera mode: pictures through the countdown, GO, the drop
// and the hand-off, and how far the camera moves each frame from just
// before GO to 6 s after (a cut shows as one big jump).
//   node tools/startcam.mjs [out-prefix] [seed] [tv|follow|pov] [scene]   (env DPR, W, H, INTRO, DOG)
import { chromium } from 'playwright';
const [out = 'shots/startcam', seed = 'ob1', cam = 'tv', scene = ''] = process.argv.slice(2);
const URL0 = `http://localhost:${process.env.PORT || 5270}/?shot`;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, +(process.env.DOG || 175) * 1000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 800) }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a).catch((e) => console.log('eval fail', e.message));
try {
  await page.goto(URL0);
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL0);
  await page.waitForFunction(() => window.mr?.game);
  await ev(async ([seed, cam, scene]) => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const a = makeMarble('ink', { name: 'Rainbow Rocket' }, 5);
    game.store.addMarble(p, a);
    game.store.setSetting('camera', cam);
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: [a], count: 10, length: 'medium', scene: scene || null });
  }, [seed, cam, scene]);
  // (INTRO=1: the end of the fly-over first: two pictures of its swoop to
  // the start, and the camera's speed through it)
  if (process.env.INTRO) {
    await page.waitForFunction(() => { const d = window.mr.game.raceStage?.director; return d && d.intro && d.intro.t / d.intro.dur > 0.6; }, null, { timeout: 150000, polling: 50 });
    await ev(() => { document.getElementById('ui').style.visibility = 'hidden'; });
    const sw = await ev(async () => {
      const s = window.mr.game.raceStage, d = s.director;
      const out = [];
      let last = null;
      await new Promise((res) => {
        const f = () => {
          const p = s.camera.position.clone();
          const t = d.intro ? d.intro.t : 1e9; // the fly-over's own clock
          if (last && t > last.t) out.push([d.intro ? d.intro.t / d.intro.dur : 1, p.distanceTo(last.p) / (t - last.t)]);
          last = { p, t };
          if (d.intro && out.length < 2000) requestAnimationFrame(f); else res();
        };
        requestAnimationFrame(f);
      });
      return out;
    });
    let w = 0, at = 0;
    for (let i = 1; i < sw.length - 1; i++) if (sw[i][1] > w) { w = sw[i][1]; at = sw[i][0]; }
    console.log('  swoop speeds (fraction:u/s):', sw.filter((x, i) => i % 3 === 0 || x[1] > 40).map((x) => `${(x[0] * 100).toFixed(0)}:${x[1].toFixed(0)}`).join(' '));
    console.log(`intro swoop: ${sw.length} frames, fastest ${w.toFixed(1)} u/s at ${(at * 100).toFixed(0)}% of the fly-over`);
  }
  // the countdown
  await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'countdown', null, { timeout: 150000, polling: 100 });
  await ev(() => { document.getElementById('ui').style.visibility = 'hidden'; });
  // camera track, every frame, from here to 6 s after GO
  await ev(() => {
    const s = window.mr.game.raceStage;
    window.__cam = [];
    const f = () => {
      const p = s.camera.position;
      const w = s.director.wantPos, b = s.focus.ball, v = s.director.vel;
      window.__cam.push([s.director.goT ?? -1, p.x, p.y, p.z, performance.now(), (s.director.hold ? 'hold:' : '') + (s.director.shot ? s.director.shot.kind : '-') + ':piece' + (s.focus ? s.focus.piece : '') + ` want(${w.x.toFixed(1)},${w.y.toFixed(1)},${w.z.toFixed(1)}) ball(${b.px.toFixed(1)},${b.py.toFixed(1)},${b.pz.toFixed(1)}) vel(${v.x.toFixed(2)},${v.z.toFixed(2)}) cam(${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)})`]);
      if ((s.director.goT ?? -1) < 6 && window.__cam.length < 3000) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  await page.waitForTimeout(1200);
  let k = 0;
  await page.screenshot({ path: `${out}-${k++}.png` });
  for (const at of [0.3, 1.1, 1.9, 2.7, 3.6, 5.0]) {
    await page.waitForFunction((at) => (window.mr.game.raceStage.director.goT ?? -1) >= at, at, { timeout: 30000, polling: 16 });
    await page.screenshot({ path: `${out}-${k++}.png` });
  }
  await page.waitForFunction(() => (window.mr.game.raceStage.director.goT ?? -1) >= 6 || window.__cam.length >= 3000, null, { timeout: 30000 });
  const track = await ev(() => window.__cam);
  // camera speed per frame (units/s of race time, frame-rate independent);
  // a cut is one frame far faster than the ones either side of it
  let worst = 0, at = 0;
  const sp = [];
  for (let i = 1; i < track.length; i++) {
    const d = Math.hypot(track[i][1] - track[i - 1][1], track[i][2] - track[i - 1][2], track[i][3] - track[i - 1][3]);
    const dt = Math.max(1e-3, track[i][0] - track[i - 1][0]);
    sp.push([track[i][0], d / dt, d, track[i][5]]);
  }
  let spikes = 0;
  for (let i = 1; i < sp.length - 1; i++) {
    const nb = Math.max(sp[i - 1][1], sp[i + 1][1], 2);
    if (sp[i][0] >= 0 && sp[i][1] > 25 && sp[i][1] > 3 * nb) { spikes++; console.log('  spike', sp[i][1].toFixed(1), 'u/s at goT', sp[i][0].toFixed(2), sp[i][3]); }
    if (sp[i][1] > worst && sp[i][0] > -0.5) { worst = sp[i][1]; at = sp[i][0]; }
  }
  console.log(`frames ${track.length}; fastest camera ${worst.toFixed(1)} u/s at goT ${at.toFixed(2)}; cuts (one-frame spikes) ${spikes}`);
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 10)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
