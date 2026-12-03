// Does the page load? Time to 'load' and window.mr, and any errors.
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 800, height: 500 } })).newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type() + ': ' + m.text().slice(0, 300)); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
const t0 = Date.now();
await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit' });
const r = await page.waitForFunction(() => window.mr?.game, null, { timeout: 60000 }).then(() => 'mr after ' + (Date.now() - t0) + ' ms').catch(() => 'no mr after 60 s');
console.log(r);
for (const l of logs.slice(0, 10)) console.log(l);
await Promise.race([browser.close(), new Promise((res) => setTimeout(res, 3000))]);
process.exit(0);
