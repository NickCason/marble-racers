// The first seconds of the app, frame by frame (a CDP screencast: what the
// compositor really showed), from a cold load. For "a pink square in the
// middle that disappears".
//   node scratch/bootframes.mjs out-prefix [seconds] [saved]   (env W, H, DPR)
//   saved: a profile already there (the usual start), else a first visit
import { chromium } from 'playwright';
import fs from 'fs';
const [out = 'shots/boot', secs = '4', mode = 'saved'] = process.argv.slice(2);
const W = +(process.env.W || 390), H = +(process.env.H || 844);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +(process.env.DPR || 1), hasTouch: true, isMobile: W < 800 });
if (mode === 'saved') {
  // a kid already set up (a profile with a marble), as on the family's devices
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
  });
}
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const frames = [];
let t0 = 0;
cdp.on('Page.screencastFrame', async (f) => {
  frames.push({ t: Date.now() - t0, data: f.data });
  await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
if (mode === 'saved') {
  // make the profile on a first load, then measure the second (cold) load
  await page.goto('http://localhost:5270/', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.mr?.game, null, { timeout: 60000 });
  await page.evaluate(async () => {
    const { game } = window.mr;
    const { makeMarble } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    game.store.addMarble(p, makeMarble('ink', { name: 'Rainbow Rocket' }, 5));
    game.store.setCurrent?.(p.id);
  });
  await page.waitForTimeout(500);
}
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, everyNthFrame: 1 });
t0 = Date.now();
await page.goto('http://localhost:5270/', { waitUntil: 'commit', timeout: 60000 });
await page.waitForTimeout(+secs * 1000);
await cdp.send('Page.stopScreencast');
fs.mkdirSync(out.replace(/\/[^/]*$/, '') || '.', { recursive: true });
let k = 0;
for (const f of frames) fs.writeFileSync(`${out}-${String(k++).padStart(3, '0')}-${f.t}ms.jpg`, Buffer.from(f.data, 'base64'));
console.log(frames.length, 'frames');
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(0);
