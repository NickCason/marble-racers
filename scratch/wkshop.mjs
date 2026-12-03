// The workshop in WebKit as an iPhone (Safari's engine): a marble with a
// face and a trail, a picture after the trail builds up, and the page's
// errors. For "the rainbow trail turns the editor black".
//   node scratch/wkshop.mjs out-prefix [skin:face:trail,...] [device]
import { webkit, chromium, devices } from 'playwright';
const [out = 'shots/wk', list = 'ink:happy:rainbow,bright:googly:sparkles', dev = 'iPhone 13'] = process.argv.slice(2);
const engine = process.env.ENGINE === 'chromium' ? chromium : webkit;
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 170000);
const browser = await engine.launch(engine === chromium ? { args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] } : {});
const ctx = await browser.newContext({ ...devices[dev], deviceScaleFactor: 2 });
await ctx.addInitScript(() => { try { localStorage.clear(); } catch {} });
const page = await ctx.newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ` + m.text().slice(0, 300)); });
try {
  await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
  await page.waitForFunction(() => window.mr?.game, null, { timeout: 90000, polling: 400 });
  let k = 0;
  for (const spec of list.split(',')) {
    const [skin, face, trail] = spec.split(':');
    await page.evaluate(async ([skin, face, trail]) => {
      const { game } = window.mr;
      const { fromSkin } = await import('/src/marbles/catalog.js');
      const { openWorkshop } = await import('/src/ui/workshop.js');
      openWorkshop(game, fromSkin(skin, { name: skin, face: face || undefined, trail: trail || undefined }, 4), { onSave() {}, onBack() {}, profileColor: '#2ec4f1' });
    }, [skin, face, trail]);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}-${k++}.png` });
    // how much of the picture is black
    const black = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      const g = document.createElement('canvas');
      g.width = 64; g.height = 64;
      const x = g.getContext('2d');
      x.drawImage(c, 0, 0, 64, 64);
      const d = x.getImageData(0, 0, 64, 64).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 12) n++;
      return n / 4096;
    }).catch((e) => 'n/a ' + e.message);
    console.log(spec, 'black share of canvas', black);
  }
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 10)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
