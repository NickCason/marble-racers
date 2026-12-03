// The material matrix lab (src/devMatrix.js) in one picture.
//   node tools/matrixshot.mjs [out.png]   (env W, H, DPR, Q=sky=..&theme=..)
import { chromium } from 'playwright';
const [out = 'shots/matrix.png'] = process.argv.slice(2);
const URL0 = `http://localhost:${process.env.PORT || 5270}/?matrix&${process.env.Q || ''}`;
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: +(process.env.W || 1600), height: +(process.env.H || 1100) }, deviceScaleFactor: +(process.env.DPR || 1) })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text().slice(0, 300)); });
await page.goto(URL0);
await page.waitForFunction(() => window.__matrix, null, { timeout: 60000 });
await page.waitForTimeout(+(process.env.WAIT || 6000));
await page.screenshot({ path: out });
console.log('saved', out);
for (const l of logs.slice(0, 10)) console.log(l);
await browser.close();
