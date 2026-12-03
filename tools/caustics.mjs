// Caustic check: glass marbles on studio pedestals (a lineup, then close-ups
// one by one), and a race close-up.
//   node tools/caustics.mjs out-prefix [studio|race|close|pen|both] [seed]   (env SKINS, SK, CLOSE, SCENE, THEME, K, LOOSE, BOOST)
import { chromium } from 'playwright';
const [out = 'shots/caus', what = 'both', seed = 'g6'] = process.argv.slice(2);
const URL0 = process.env.URL || `http://localhost:${process.env.PORT || 5270}/`;
const W = +(process.env.W || 1280), H = +(process.env.H || 800);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 170000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ` + m.text().slice(0, 400)); });
const shot = async (n) => { await page.screenshot({ path: `${out}-${n}.png` }).catch((e) => console.log('fail', e.message)); console.log('shot', n); };
const ev = (f, a) => page.evaluate(f, a).catch((e) => console.log('eval fail', e.message));
const SKINS = (process.env.SKINS || 'clearie,ink,catseye,frosted,galaxy,glitterglobe,snowglobe,shells,opal,swirl,lava,neon').split(',');
try {
  await page.goto(URL0 + '?shot', { timeout: 30000 });
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL0 + '?shot', { timeout: 30000 });
  await page.waitForFunction(() => window.mr?.game);
  await page.waitForTimeout(800);
  await ev((a) => { window.__SCENE = a[0]; window.__THEME = a[1]; if (a[2]) window.__SK = a[2]; window.__K = a[3]; window.__LOOSE = a[4]; }, [process.env.SCENE || '', process.env.THEME || '', process.env.SK || '', process.env.K || '5', !!process.env.LOOSE]);
  if (what !== 'race' && what !== 'close' && what !== 'pen') {
    await ev(async (skins) => {
      const { game } = window.mr;
      const { fromSkin } = await import('/src/marbles/catalog.js');
      document.getElementById('ui').style.display = 'none';
      game.app.setStage(game.studio);
      game.studio.lineup(skins.slice(0, 6).map((s, i) => fromSkin(s, { name: s }, i + 1)), -1);
    }, SKINS);
    await page.waitForTimeout(2500);
    await shot('lineup1');
    const top = await ev(async () => {
      const { game } = window.mr;
      const C = await import('/src/render/caustics.js');
      const st = game.studio;
      st._frame = null;
      st.camWantPos.set(-1.2, 7.5, 2.2);
      st.camWantLook.set(-1.2, 0.6, -0.3);
      return { n: C.LENS.uLensN.value, g: C.LENS.uGlowN.value, p0: C.LENS.uLensP.value[0].toArray().map((x) => +x.toFixed(2)), t0: C.LENS.uLensT.value[0].toArray().map((x) => +x.toFixed(2)), sun: C.LENS.uLensSunCol.value.toArray().map((x) => +x.toFixed(2)), lut: !!C.LENS.uLensLUT.value };
    });
    console.log('lens', JSON.stringify(top));
    await page.waitForTimeout(2200);
    await shot('lineup1top');
    await ev(async (skins) => {
      const { game } = window.mr;
      const { fromSkin } = await import('/src/marbles/catalog.js');
      game.studio.lineup(skins.slice(6, 12).map((s, i) => fromSkin(s, { name: s }, i + 1)), -1);
    }, SKINS);
    await page.waitForTimeout(400);
    await ev(() => { const st = window.mr.game.studio; st._frame = null; st.camWantPos.set(-1.2, 7.5, 2.2); st.camWantLook.set(-1.2, 0.6, -0.3); });
    await page.waitForTimeout(2500);
    await shot('lineup2top');
    for (const s of SKINS.slice(0, +(process.env.SINGLES ?? 4))) {
      await ev(async (s) => {
        const { game } = window.mr;
        const { fromSkin } = await import('/src/marbles/catalog.js');
        game.studio.single(fromSkin(s, { name: s }, 3), { color: 0xffc928, cover: 0.05 });
      }, s);
      await page.waitForTimeout(1800);
      await shot('single-' + s);
    }
  }
  if (what === 'close') {
    // paused race, camera parked on the shadow side of a marble rolling on open track
    await ev(async (seed) => {
      const { game } = window.mr;
      const { fromSkin } = await import('/src/marbles/catalog.js');
      const p = game.store.addProfile('Leo', '#2ec4f1');
      const skins = (window.__skins = (window.__SK || 'clearie,ink,catseye,swirl,frosted,glitterglobe,galaxy,snowglobe').split(','));
      const picks = skins.map((s, i) => fromSkin(s, { name: s }, i + 2));
      for (const d of picks) game.store.addMarble(p, d);
      game.store.setSetting('camera', 'tv');
      const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
      game.startRace({ profile: p, track: t, picked: picks, count: picks.length, length: 'medium', scene: window.__SCENE || undefined, theme: window.__THEME || undefined });
    }, seed);
    await page.waitForFunction(() => window.mr.game.raceStage?.ready, null, { timeout: 30000 });
    await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 30000 });
    const wanted = (process.env.CLOSE || 'clearie,ink,catseye,frosted').split(',');
    for (const name of wanted) {
      await ev(() => { const s = window.mr.game.raceStage; s.speed = 1; if (s.director._upd) { s.director.update = s.director._upd; } });
      let found = null;
      for (let k = 0; k < 120 && !found; k++) {
        await page.waitForTimeout(150);
        found = await ev((name) => {
          const s = window.mr.game.raceStage;
          window.__done = window.__done || new Set();
          const vs = name === 'any' ? s.views.filter((v) => v.optics && (v.optics.lens || v.optics.glow) && !window.__done.has(v.racer.name)) : s.views.filter((v) => v.racer.name === name);
          if (!vs.length) return 'none';
          for (const v of vs) {
          const b = v.racer.ball;
          const p = s.track.route[v.racer.piece];
          const sp = Math.hypot(b.vx, b.vy, b.vz);
          const loose = !!window.__LOOSE; // (LOOSE=1: take a spot sooner)
          if (!p || p.type !== 'channel' || p.material === 'glass' || !b.inContact || v.light < (loose ? 0.8 : 0.95) || sp < (loose ? 0.8 : 1.5) || b.gny < (loose ? 0.6 : 0.8)) continue;
          if (s.race.t < 5) continue;
          let lonely = true;
          for (const o of s.views) if (o !== v && Math.hypot(o.racer.ball.px - b.px, o.racer.ball.py - b.py, o.racer.ball.pz - b.pz) < (loose ? 1.4 : 2.2)) lonely = false;
          if (!lonely) continue;
          window.__pick = v.racer.name;
          window.__done.add(v.racer.name);
          return p.type + '/' + p.material + '/' + v.racer.name;
          }
          return null;
        }, name);
        if (found === 'none') break;
      }
      if (!found || found === 'none') { console.log('no spot for', name); continue; }
      const info = await ev(async (name) => {
        const s = window.mr.game.raceStage;
        s.speed = 0;
        const v = s.views.find((v) => v.racer.name === window.__pick);
        const b = v.racer.ball;
        const L = s.env.sunDir;
        if (!s.director._upd) s.director._upd = s.director.update;
        s.director.update = () => {};
        s.cutCheck = 1e9;
        s.blocked = false;
        s.cutAmt = 0;
        const R = b.r;
        // the spot: where the light through the centre meets the floor
        const dn = L.x * b.gnx + L.y * b.gny + L.z * b.gnz;
        const t = R / Math.max(0.2, dn);
        const cam = s.camera;
        const V = cam.position.constructor;
        const spot = new V(b.px - L.x * t, b.py - L.y * t, b.pz - L.z * t);
        const ctr = new V(b.px, b.py, b.pz);
        const h = Math.hypot(L.x, L.z) || 1;
        const base = Math.atan2(-L.z / h, -L.x / h); // the way the light runs on
        const D = +(window.__K || 2.6);
        let best = null;
        for (const da of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, Math.PI]) {
          for (const el of [0.75, 0.5, 1.0]) {
            const a = base + da;
            const pos = new V(spot.x + Math.cos(a) * Math.cos(el) * D, spot.y + Math.sin(el) * D, spot.z + Math.sin(a) * Math.cos(el) * D);
            const up = spot.clone(); up.y += 0.05;
            // stricter than the director's check: from the lens itself
            const clear = (a, b) => {
              const probe = { px: 0, py: 0, pz: 0, r: 0.35, id: -77 };
              let hits = 0;
              const fake = { contact() { hits++; } };
              const d = b.clone().sub(a);
              const len = d.length();
              for (let t = 0; t < len - 0.45; t += 0.2) {
                probe.px = a.x + (d.x / len) * t; probe.py = a.y + (d.y / len) * t; probe.pz = a.z + (d.z / len) * t;
                for (const q of s.world.piecesNear(probe.px, probe.py, probe.pz)) {
                  if (q.type === 'gap') continue;
                  q.collide(probe, fake);
                  if (hits) return false;
                }
              }
              return true;
            };
            if (clear(pos, up) && clear(pos, ctr)) { best = pos; break; }
          }
          if (best) break;
        }
        if (!best) best = new V(spot.x - (L.x / h) * D, spot.y + D * 0.7, spot.z - (L.z / h) * D);
        cam.position.copy(best);
        cam.lookAt(spot.x * 0.6 + ctr.x * 0.4, spot.y * 0.6 + ctr.y * 0.4, spot.z * 0.6 + ctr.z * 0.4);
        cam.updateMatrixWorld();
        const sp = spot.clone().project(cam);
        const cp = ctr.clone().project(cam);
        const W = innerWidth, H = innerHeight;
        window.__spot = [Math.round((sp.x * 0.5 + 0.5) * W), Math.round((-sp.y * 0.5 + 0.5) * H), Math.round((cp.x * 0.5 + 0.5) * W), Math.round((-cp.y * 0.5 + 0.5) * H)];
        return { theme: s.theme?.id, beam: v.lensItem?.beam, light: v.light, dn: +dn.toFixed(2), spot: window.__spot, name: v.racer.name };
      }, name);
      console.log(name, found, JSON.stringify(info));
      await page.waitForTimeout(500);
      if (process.env.BOOST) {
        await ev(async (k) => {
          const D = await import('/src/devLab.js');
          const s = window.mr.game.raceStage;
          const orig = s._caustics;
          s._caustics = function () { orig.call(this); for (let i = 0; i < D.LENS.uLensN.value; i++) { const T = D.LENS.uLensT.value[i]; T.set(T.x * k, T.y * k, T.z * k, T.w); } };
          s._causticsBase = orig;
        }, +process.env.BOOST);
        await page.waitForTimeout(400);
        const st = await ev(async () => { const D = await import('/src/devLab.js'); return { n: D.LENS.uLensN.value, T: D.LENS.uLensT.value[0].toArray().map((x) => +x.toFixed(2)), P: D.LENS.uLensP.value[0].toArray().map((x) => +x.toFixed(2)), sun: D.LENS.uLensSun.value.toArray().map((x) => +x.toFixed(2)) }; });
        console.log('lens', JSON.stringify(st));
      }
      const picked = await ev((nohud) => { if (nohud) document.getElementById('ui').style.visibility = 'hidden'; return window.__pick; }, !!process.env.NOHUD);
      await shot('close-' + picked);
      // the same frame without caustics, to compare
      await ev(async () => {
        const D = await import('/src/devLab.js');
        const s = window.mr.game.raceStage;
        s._causticsOn = s._causticsBase || s._caustics;
        s._caustics = () => { D.LENS.uLensN.value = 0; D.LENS.uGlowN.value = 0; };
      });
      await page.waitForTimeout(400);
      await shot('close-' + picked + '-off');
      await ev(() => { const s = window.mr.game.raceStage; s._caustics = s._causticsOn; document.getElementById('ui').style.visibility = ''; });
    }
  }
  if (what === 'pen') {
    // the marbles waiting in the start pen, seen from their shadow side
    await ev(async (seed) => {
      const { game } = window.mr;
      const { fromSkin } = await import('/src/marbles/catalog.js');
      const p = game.store.addProfile('Leo', '#2ec4f1');
      const skins = (window.__SK || 'swirl,catseye,ink,glitterglobe,clearie,shells,opal,snowglobe').split(',');
      const picks = skins.map((s, i) => fromSkin(s, { name: s }, i + 2));
      for (const d of picks) game.store.addMarble(p, d);
      game.store.setSetting('camera', 'tv');
      const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
      game.startRace({ profile: p, track: t, picked: picks, count: picks.length, length: 'medium', scene: window.__SCENE || undefined, theme: window.__THEME || undefined });
    }, seed);
    await page.waitForFunction(() => window.mr.game.raceStage?.ready, null, { timeout: 30000 });
    await page.waitForTimeout(+(process.env.WAIT || 2500));
    for (const [k, az, el, dist] of [[0, 0, 0.62, 1], [1, 0.5, 0.55, 1], [2, -0.5, 0.55, 1], [3, 0, 0.8, 1.3]]) {
      const info = await ev(async (a) => {
        const [az, el, dm, nohud] = a;
        const s = window.mr.game.raceStage;
        s.speed = 0;
        if (!s.director._upd) s.director._upd = s.director.update;
        s.director.update = () => {};
        s.cutCheck = 1e9; s.blocked = false; s.cutAmt = 0;
        if (nohud) document.getElementById('ui').style.visibility = 'hidden';
        const L = s.env.sunDir;
        const bs = s.views.map((v) => v.racer.ball);
        const c = { x: 0, y: 0, z: 0 };
        for (const b of bs) { c.x += b.px / bs.length; c.y += b.py / bs.length; c.z += b.pz / bs.length; }
        let spread = 0;
        for (const b of bs) spread = Math.max(spread, Math.hypot(b.px - c.x, b.pz - c.z));
        const h = Math.hypot(L.x, L.z) || 1;
        const base = Math.atan2(-L.z / h, -L.x / h) + az;
        const D = (2.6 + spread * 1.3) * dm;
        const cam = s.camera;
        const R = bs[0].r;
        const lx = c.x - (L.x / h) * R * 1.1, lz = c.z - (L.z / h) * R * 1.1;
        cam.position.set(lx + Math.cos(base) * Math.cos(el) * D, c.y + Math.sin(el) * D, lz + Math.sin(base) * Math.cos(el) * D);
        cam.lookAt(lx, c.y - R * 0.6, lz);
        return { spread: +spread.toFixed(2), n: bs.length };
      }, [az, el, dist, !!process.env.NOHUD]);
      console.log('pen', k, JSON.stringify(info));
      await page.waitForTimeout(500);
      await shot('pen' + k);
    }
  }
  if (what !== 'studio' && what !== 'close' && what !== 'pen') {
    await ev(async (seed) => {
      const { game } = window.mr;
      document.getElementById('ui').style.display = '';
      const { fromSkin } = await import('/src/marbles/catalog.js');
      const p = game.store.addProfile('Leo', '#2ec4f1');
      const picks = ['clearie', 'ink', 'catseye', 'swirl', 'frosted', 'glitterglobe', 'galaxy', 'snowglobe'].map((s, i) => fromSkin(s, { name: s }, i + 2));
      for (const d of picks) game.store.addMarble(p, d);
      game.store.setSetting('camera', 'tv');
      const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
      game.startRace({ profile: p, track: t, picked: picks, count: 8, length: 'medium' });
    }, seed);
    await page.waitForFunction(() => window.mr.game.raceStage?.ready, null, { timeout: 30000 });
    for (let k = 0; k < 5; k++) {
      await page.waitForTimeout(k === 0 ? 7000 : 2600);
      const info = await ev(() => {
        const s = window.mr.game.raceStage;
        const { LENS } = window.__caus || {};
        return { n: s && s._lens ? s._lens.length : -1, beams: s && s._lens ? s._lens.map((i) => +i.beam.toFixed(2) + '/' + i.light.toFixed(2)).join(' ') : '' };
      });
      console.log('race', k, JSON.stringify(info));
      await shot('race' + k);
    }
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 12)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
