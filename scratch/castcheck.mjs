// Does the loading splash keep moving while the main thread is blocked?
// Screencast frames (sent as the compositor makes them) during a 2 s
// busy loop; the marbles' positions in each.
import { chromium } from 'playwright';
const out = process.argv[2] || '/tmp/cast';
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 800, height: 500 } });
const page = await ctx.newPage();
await page.goto('http://localhost:5270/?shot');
await page.waitForFunction(() => window.mr?.game);
const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async (f) => {
  frames.push({ t: f.metadata.timestamp, data: f.data });
  await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
await page.evaluate(async () => {
  const { showLoader } = await import('/src/ui/loader.js');
  const L = showLoader({ title: 'Testing', lines: ['busy'] });
  await L.ready;
  await new Promise((r) => setTimeout(r, 400));
  window.__busyAt = Date.now() / 1000;
});
const busyAt = await page.evaluate(() => window.__busyAt);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, everyNthFrame: 1 });
await page.waitForTimeout(300);
// block the main thread for 2 s
const b0 = Date.now() / 1000;
await page.evaluate(() => { const t = performance.now(); while (performance.now() - t < 2000) {} });
const b1 = Date.now() / 1000;
await page.waitForTimeout(400);
await cdp.send('Page.stopScreencast');
const fs = await import('fs');
let during = 0;
frames.forEach((f, i) => {
  const inBusy = f.t > b0 + 0.05 && f.t < b1 - 0.05;
  if (inBusy) during++;
  fs.writeFileSync(`${out}/f${String(i).padStart(3, '0')}${inBusy ? '-busy' : ''}.jpg`, Buffer.from(f.data, 'base64'));
});
console.log(`frames ${frames.length}, during the 2 s block: ${during} (busy ${b0.toFixed(2)}-${b1.toFixed(2)}, first frame ${frames[0]?.t.toFixed(2)}, last ${frames.at(-1)?.t.toFixed(2)})`);
void busyAt;
await browser.close();
