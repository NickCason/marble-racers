// the loading splash at a phone's and a tablet's size
import { chromium } from 'playwright';
const out = process.argv[2] || '/tmp/look';
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ONLY = process.env.ONLY;
const STATUS = process.env.STATUS || '';
for (const [name, vp, dpr, title] of [['phone', { width: 390, height: 844 }, 2, 'Rainbow Loop Lagoon Speedway'], ['tablet', { width: 1180, height: 820 }, 2, process.env.TITLE || "Leo's very own track"]]) {
  if (ONLY && ONLY !== name) continue;
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: dpr })).newPage();
  await page.goto('http://localhost:5270/?shot');
  await page.waitForFunction(() => window.mr?.game);
  await page.evaluate((st) => { window.__status = st; }, STATUS);
  await page.evaluate(async (title) => {
    const { showLoader } = await import('/src/ui/loader.js');
    const L = showLoader({ title, lines: ['Laying the track', 'Testing the jumps'] });
    await L.ready;
    if (window.__status) L.status(window.__status);
  }, title);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}-${name}.png` });
}
await browser.close();
