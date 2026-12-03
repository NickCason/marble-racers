// render the app icon marble with a transparent background
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
await page.goto('http://localhost:5270/?shot&showroom&icon=ink', { timeout: 30000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: 'shots/icon-marble.png', omitBackground: true });
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
