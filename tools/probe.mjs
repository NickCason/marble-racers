// When is the GL context lost, and how slow are frames before it?
import { chromium } from 'playwright';
const [seed = 'g6', cam = 'tv', extra = ''] = process.argv.slice(2);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 100000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })).newPage();
const t0 = Date.now();
page.on('console', (m) => { const t = m.text(); if (/CONTEXT_LOST|Context Lost|GL_INVALID|Shader Error/.test(t)) console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', m.type(), t.split('\n')[0].slice(0, 120)); });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto('http://localhost:5270/?shot' + extra);
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot' + extra);
await page.waitForTimeout(1500);
const gpu = await page.evaluate(() => { const gl = document.querySelector('canvas').getContext('webgl2'); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; });
console.log('gpu', gpu);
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
for (let i = 0; i < 24; i++) {
  await page.waitForTimeout(1000);
  const s = await page.evaluate(() => { const a = window.mr.game.app; const st = a.stage; return `lost=${!!a.lost} frameMs=${a.frameMs.toFixed(0)} stage=${st?.constructor?.name} ${st?.director ? st.director.mode + '/' + (st.director.shot?.kind || '-') + ' t=' + st.race.t.toFixed(1) : ''}`; }).catch((e) => 'eval fail ' + e.message);
  console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', s);
  if (s.includes('lost=true')) break;
}
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
