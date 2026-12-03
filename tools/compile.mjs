// Time the marble shader's compile on this GPU (scratch/compile.html).
import { chromium } from 'playwright';
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 150000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 500, height: 400 } })).newPage();
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || /CONTEXT_LOST|Context Lost/.test(t)) console.log(m.type(), t.split('\n')[0].slice(0, 160)); });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto('http://localhost:5270/scratch/compile.html');
await page.waitForFunction(() => window.run, null, { timeout: 30000 });
console.log(await page.evaluate((n) => window.run(n), (process.argv[2] || 'full').split(',')).catch((e) => 'ERR ' + e.message));
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
