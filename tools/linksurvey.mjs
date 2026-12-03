// Every link on a track, photographed: where each piece meets the next
// (channel to channel, chute to funnel, a funnel's pipe to its elbow, a
// drum's mouths, the obstacles' ways in and out), from up and to one side.
// Writes <out>-NN.png and <out>-index.json; scratch/linksheet.py makes a
// labelled contact sheet of them.
//   node tools/linksurvey.mjs [out-prefix] [seed] [theme] [scene]   (env W, H, DIST, ONLY=i,j,k)
import { chromium } from 'playwright';
import fs from 'fs';
const [out = 'shots/links', seed = 'g6', theme = '', scene = ''] = process.argv.slice(2);
const W = +(process.env.W || 520), H = +(process.env.H || 340);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, +(process.env.DOG || 240) * 1000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
await page.goto('http://localhost:5270/?shot');
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
await page.evaluate(async ([seed, theme, scene]) => {
  const { game } = window.mr;
  const { makeMarble } = await import('/src/marbles/catalog.js');
  const p = game.store.addProfile('Leo', '#2ec4f1');
  const a = makeMarble('ink', { name: 'R' }, 5);
  game.store.addMarble(p, a);
  const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
  game.startRace({ profile: p, track: t, picked: [a], count: 6, length: 'medium', theme: theme || null, scene: scene || null });
}, [seed, theme, scene]);
await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 150000 });
const links = await page.evaluate(async () => {
  const s = window.mr.game.raceStage;
  document.getElementById('ui').style.visibility = 'hidden';
  s.speed = 0.0001;
  s.director.update = () => {};
  // the marbles out of the way
  for (const v of s.views) v.object.visible = false;
  const { linksOf } = await import('/src/track/ports.js');
  const out = [];
  for (const L of linksOf(s.track)) {
    const a = L.a, b = L.b;
    // where they meet: the outlet's place if it says, else the inlet's, else
    // the end of a channel / the start of the next
    let p = L.out.p || L.in.p;
    let t = L.out.t || L.in.t;
    if (!p && a.frameAtS) {
      const f = a.frameAtS(a.len);
      p = [f.px, f.py, f.pz];
      t = [f.tx, f.ty, f.tz];
    }
    if (!p && b.frameAtS) {
      const f = b.frameAtS(0);
      p = [f.px, f.py, f.pz];
      t = [f.tx, f.ty, f.tz];
    }
    if (!p) continue;
    if (!t) t = [1, 0, 0];
    out.push({ i: L.i, a: `${a.type}${a.kind && a.kind !== a.type ? '/' + a.kind : ''}${a.profile ? '(' + a.profile.kind + ')' : ''}`, b: `${b.type}${b.kind && b.kind !== b.type ? '/' + b.kind : ''}${b.profile ? '(' + b.profile.kind + ')' : ''}`, how: L.how, ok: L.meld.ok, p, t });
  }
  window.__links = out;
  return out.map(({ p, t, ...r }) => r);
});
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',').map(Number)) : null;
let k = 0;
for (let j = 0; j < links.length; j++) {
  if (only && !only.has(links[j].i)) continue;
  await page.evaluate(([j, dist]) => {
    const s = window.mr.game.raceStage;
    const L = window.__links[j];
    const [px, py, pz] = L.p;
    let [tx, ty, tz] = L.t;
    const hl = Math.hypot(tx, tz) || 1;
    tx /= hl; tz /= hl;
    // from beside and above, a little back up the course
    const nx = -tz, nz = tx;
    s.camera.position.set(px + nx * dist - tx * dist * 0.45, py + dist * 0.75, pz + nz * dist - tz * dist * 0.45);
    s.camera.lookAt(px, py, pz);
    s.camera.fov = 50;
    s.camera.updateProjectionMatrix();
  }, [j, +(process.env.DIST || 4.2)]);
  await page.waitForTimeout(260);
  await page.screenshot({ path: `${out}-${String(k).padStart(2, '0')}.png` });
  links[j].shot = k++;
}
fs.writeFileSync(`${out}-index.json`, JSON.stringify(links.filter((l) => l.shot !== undefined)));
console.log(`${links.length} links, ${k} pictures`);
for (const l of logs.slice(0, 8)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
