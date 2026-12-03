// one plain marble from above; brightness along the shadow line, with and without caustics
import { chromium } from 'playwright';
const [skin = 'plain', board = '#5b6cff', elev = '40'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 800, height: 800 } })).newPage();
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
await page.waitForTimeout(600);
const e = (+elev * Math.PI) / 180;
const sun = [0.789 * Math.cos(e), Math.sin(e), 0.614 * Math.cos(e)];
const run = async (off) => page.evaluate(async ([sun, board, skin, off]) => {
  const D = await import('/src/devLab.js');
  document.getElementById('ui').style.display = 'none';
  const g = window.mr.game;
  const st = g.studio;
  if (st._cOrig) st._caustics = st._cOrig;
  D.causticLab(g, { skins: [skin], board, sunDir: sun, view: 'top' });
  const L = st.env.sunDir;
  const v = st.views[0];
  const p = v.object.position;
  const h = Math.hypot(L.x, L.z);
  const s = (p.y - 0.3) / L.y;
  const sx = p.x - L.x * s, sz = p.z - L.z * s;
  st.camWantPos.set(sx, 3.2, sz + 0.001); st.camWantLook.set(sx, 0.3, sz);
  st.camPos.copy(st.camWantPos); st.camLook.copy(st.camWantLook);
  if (off) { st._cOrig = st._caustics; st._caustics = () => { D.LENS.uLensN.value = 0; D.LENS.uGlowN.value = 0; }; }
  await new Promise((r) => setTimeout(r, 900));
  st.camera.updateMatrixWorld();
  const V = p.constructor;
  const pts = [];
  for (let k = -12; k <= 12; k++) {
    const d = k * 0.025;
    const q = new V(sx - (L.x / h) * d, 0.3, sz - (L.z / h) * d).project(st.camera);
    pts.push([+(d / v.r).toFixed(2), Math.round((q.x * 0.5 + 0.5) * 800), Math.round((-q.y * 0.5 + 0.5) * 800)]);
  }
  return { pts, lens: D.LENS.uLensN.value, T: D.LENS.uLensT.value[0].toArray().map((x) => +x.toFixed(3)) };
}, [sun, board, skin, off]);
const on = await run(false);
await page.screenshot({ path: 'shots/prof-on.png' });
const off = await run(true);
await page.screenshot({ path: 'shots/prof-off.png' });
console.log(JSON.stringify({ lens: on.lens, T: on.T }));
console.log(JSON.stringify(on.pts));
await browser.close();
