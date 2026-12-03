// Shader compile errors in a race (full text of the first few).
//   node scratch/shaderr.mjs [seed] [skins]
import { chromium } from 'playwright';
const [seed = 'g8', skins = 'ink,clearie,catseye', scene = '', theme = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 800), height: +(process.env.H || 500) } })).newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
await page.waitForFunction(() => window.mr?.game);
await page.waitForTimeout(+(process.env.HOLD || 0));
await page.evaluate((c) => { window.__CAM = c; }, process.env.CAM || '');
await page.evaluate(async ([seed, skins, scene, theme]) => {
  const { game } = window.mr;
  const { fromSkin } = await import('/src/marbles/catalog.js');
  const p = game.store.addProfile('Leo', '#2ec4f1');
  const picks = skins.split(',').map((s, i) => fromSkin(s, { name: s }, i + 2));
  for (const d of picks) game.store.addMarble(p, d);
  if (window.__CAM) game.store.setSetting('camera', window.__CAM);
  const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
  game.startRace({ profile: p, track: t, picked: picks, count: picks.length, length: 'medium', scene: scene || undefined, theme: theme || undefined });
}, [seed, skins, scene, theme]);
await page.waitForFunction(() => window.mr.game.raceStage?.race?.state === 'running', null, { timeout: 120000 }).catch(() => console.log('no race'));
console.log(logs.length + " errors", await page.evaluate(() => { const g = window.mr.game.app.renderer.getContext(); return "lost=" + g.isContextLost(); }).catch(e => e.message)); for (const l of logs.slice(0, 2)) { console.log(l.split("\n").slice(0, 14).join("\n")); }
for (const l of logs.slice(0, 4)) {
  const t = l.split('\n');
  const errs = t.filter((x) => /ERROR/.test(x));
  console.log(t[0].slice(0, 200));
  console.log(errs.slice(0, 8).join('\n'));
  for (const e of errs.slice(0, 3)) { const m = e.match(/0:(\d+)/); if (m) { const n = +m[1]; console.log(t.filter((x) => new RegExp('^\\s*' + n + ':').test(x) || new RegExp('^\\s*' + (n - 1) + ':').test(x)).join('\n')); } }
  console.log('---');
}
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(0);
