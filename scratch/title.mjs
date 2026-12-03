import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const [w, h, n] of [[1280, 800, 'desk'], [390, 844, 'phone'], [844, 390, 'side']]) {
  const page = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage();
  await page.goto('http://localhost:5270/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://localhost:5270/');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `/home/nick/marble-racers/shots/title-${n}.png` });
  console.log(n, await page.title());
}
await browser.close();
