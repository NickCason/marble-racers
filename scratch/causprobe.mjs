import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 960, height: 600 } })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
await page.goto('http://localhost:5270/?shot');
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
await page.evaluate(async () => {
  const { game } = window.mr;
  const { fromSkin } = await import('/src/marbles/catalog.js');
  const p = game.store.addProfile('Leo', '#2ec4f1');
  const skins = ['clearie', 'ink', 'catseye', 'swirl', 'frosted', 'glitterglobe', 'galaxy', 'snowglobe', 'opal', 'shells', 'lava', 'aurora'];
  const picks = skins.map((s, i) => fromSkin(s, { name: s }, i + 2));
  for (const d of picks) game.store.addMarble(p, d);
  game.store.setSetting('camera', 'tv');
  const t = game.store.addTrack(p, { id: 't1', seed: 'g3', name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
  game.startRace({ profile: p, track: t, picked: picks, count: 12, length: 'medium' });
});
await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 40000 });
await page.evaluate(() => { window.mr.game.raceStage.speed = 3; });
const rows = [];
for (let k = 0; k < 40; k++) {
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => {
    const s = window.mr.game.raceStage;
    if (!s || !s.race) return null;
    const L = s.env.sunDir;
    const out = { inAir: 0, contact: 0, probeAgree: [], airBeams: [], shade: 0, rescue: 0 };
    for (const v of s.views) {
      const b = v.racer.ball;
      if (!v.lensItem) continue;
      if (v.racer.rescue) { out.rescue++; continue; }
      if (v.light < 0.5) out.shade++;
      if (v.gnT !== undefined && s.world.t - v.gnT < 0.12) {
        out.contact++;
        const dn = L.x * v.gnx + L.y * v.gny + L.z * v.gnz;
        const pr = s._beamProbe(b, L);
        if (dn > 0.15) out.probeAgree.push(+(pr - v.lensItem.beam).toFixed(2));
      } else { out.inAir++; out.airBeams.push(+(v.lensItem.beam || 0).toFixed(2)); }
    }
    return { t: +s.race.t.toFixed(1), state: s.race.state, ...out };
  });
  if (r) rows.push(r);
  if (r && r.state === 'done') break;
}
const agree = rows.flatMap((r) => r.probeAgree);
agree.sort((a, b) => a - b);
console.log('samples', rows.length, 'contact-vs-probe diff (probe - contact) median', agree[agree.length >> 1], 'p10', agree[Math.floor(agree.length * 0.1)], 'p90', agree[Math.floor(agree.length * 0.9)]);
console.log('air beams', rows.flatMap((r) => r.airBeams).slice(0, 40).join(' '));
console.log('shade counts', rows.map((r) => r.shade).join(','), 'rescues', rows.map((r) => r.rescue).join(','));
for (const l of logs.slice(0, 8)) console.log(l);
await browser.close();
