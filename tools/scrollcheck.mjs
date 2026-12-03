// Touch-scroll every scrollable thing on every screen, like a finger would
// (Chrome's synthesized touch scroll gesture, which honours touch-action),
// starting the swipe on a button inside it when there is one - that's where
// a kid's finger lands. Reports what didn't move, and buttons nobody can
// reach (off screen with nothing to scroll them into view).
//   DEVICE='iPhone 13' node tools/scrollcheck.mjs
import { chromium, devices } from 'playwright';

const dev = process.env.DEVICE || 'iPhone 13';
const base = process.env.URL0 || 'http://localhost:5270/';
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 175000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ ...devices[dev] });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await page.goto(base + '?shot');
await page.evaluate(() => localStorage.clear());
await page.goto(base + '?shot');
await page.waitForFunction(() => window.mr?.game, null, { timeout: 30000 });
await page.waitForTimeout(800);
await page.evaluate(async () => {
  const { game } = window.mr;
  const { randomMarble } = await import('/src/marbles/catalog.js');
  for (const nm of ['Leo', 'Mia', 'Sam', 'Ava', 'Max']) {
    const p = game.store.addProfile(nm, '#2ec4f1');
    for (let i = 0; i < 18; i++) game.store.addMarble(p, randomMarble(nm + i));
    for (let i = 0; i < 8; i++) game.store.addTrack(p, { id: nm + 't' + i, seed: 'g' + i, name: 'Track ' + i, owner: nm, length: 'medium', created: Date.now(), best: null });
  }
});

const screens = {
  title: (g) => g.title(),
  home: (g) => g.home(),
  bag: (g) => g.bag(),
  setup: (g) => g.setup(),
  'workshop-look': (g) => g.workshop(g.store.profile().marbles[0]),
  'workshop-colours': async (g) => { g.workshop(g.store.profile().marbles[0]); await new Promise((r) => setTimeout(r, 300)); [...document.querySelectorAll('.ws .tabs:not(.cats) button')].find((b) => b.textContent.trim() === 'Colours')?.click(); },
  'workshop-pattern': async (g) => { g.workshop(g.store.profile().marbles[0]); await new Promise((r) => setTimeout(r, 300)); [...document.querySelectorAll('.ws .tabs:not(.cats) button')].find((b) => /Pattern|Inside/.test(b.textContent))?.click(); },
  'workshop-finish': async (g) => { g.workshop(g.store.profile().marbles[0]); await new Promise((r) => setTimeout(r, 300)); [...document.querySelectorAll('.ws .tabs:not(.cats) button')].find((b) => b.textContent.trim() === 'Finish')?.click(); },
  'new-racer': (g) => g.newRacer(),
};

// a finger swipe: touch start, a few moves, touch end (raw touch events go
// through the browser's real gesture handling; the synthetic scroll
// gesture doesn't scroll anything headless)
async function swipe(x, y, dx, dy) {
  const steps = 12;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }] });
    await new Promise((r) => setTimeout(r, 16));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

let fails = 0;
for (const [name, open] of Object.entries(screens)) {
  await page.evaluate(`(${open.toString()})(window.mr.game)`).catch((e) => console.log(name, 'open failed', e.message));
  await page.waitForTimeout(900);
  // every element that overflows in a scrollable direction
  const boxes = await page.evaluate(() => {
    const out = [];
    let id = 0;
    for (const el of document.querySelectorAll('#ui *')) {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 20 || cs.display === 'none' || cs.visibility === 'hidden') continue;
      const canY = /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 4;
      const canX = /(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 4;
      if (!canX && !canY) continue;
      el.dataset.sc = String(++id);
      // start the swipe on a button inside it, in view, if there is one
      const vis = (q) => { const b = q.getBoundingClientRect(); return b.width > 0 && b.top >= Math.max(0, r.top) + 4 && b.bottom <= Math.min(innerHeight, r.bottom) - 4 && b.left >= Math.max(0, r.left) + 4 && b.right <= Math.min(innerWidth, r.right) - 4; };
      // (any button whose middle is in view will do - a finger lands on one)
      const mid = (q) => { const b = q.getBoundingClientRect(); const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2; return b.width > 0 && cx > Math.max(0, r.left) + 6 && cx < Math.min(innerWidth, r.right) - 6 && cy > Math.max(0, r.top) + 6 && cy < Math.min(innerHeight, r.bottom) - 6; };
      const btn = [...el.querySelectorAll('button, .tap, input')].find(vis) || [...el.querySelectorAll('button, .tap')].find(mid);
      const pick = btn ? btn.getBoundingClientRect() : { left: Math.max(0, r.left), top: Math.max(0, r.top), right: Math.min(innerWidth, r.right), bottom: Math.min(innerHeight, r.bottom) };
      out.push({ id, cls: el.className.toString().slice(0, 40), canX, canY, x: (pick.left + pick.right) / 2, y: (pick.top + pick.bottom) / 2, onButton: !!btn });
    }
    return out;
  });
  const results = [];
  for (const b0 of boxes) {
    // where to put the finger, measured now (an earlier swipe may have moved
    // things), on a button that isn't inside another scroller
    const b = await page.evaluate(([id, canX, canY]) => {
      const el = document.querySelector(`[data-sc="${id}"]`);
      for (const q of document.querySelectorAll('[data-sc]')) { q.scrollLeft = 0; q.scrollTop = 0; }
      const r = el.getBoundingClientRect();
      const inner = (q) => { let p = q.parentElement; while (p && p !== el) { const ps = getComputedStyle(p); if ((/(auto|scroll)/.test(ps.overflowY) && p.scrollHeight > p.clientHeight + 4) || (/(auto|scroll)/.test(ps.overflowX) && p.scrollWidth > p.clientWidth + 4)) return true; p = p.parentElement; } return false; };
      const mid = (q) => { const bb = q.getBoundingClientRect(); const cx = (bb.left + bb.right) / 2, cy = (bb.top + bb.bottom) / 2; return bb.width > 0 && cx > Math.max(0, r.left) + 6 && cx < Math.min(innerWidth, r.right) - 6 && cy > Math.max(0, r.top) + 6 && cy < Math.min(innerHeight, r.bottom) - 6 && document.elementFromPoint(cx, cy) && q.contains(document.elementFromPoint(cx, cy)); };
      const btn = [...el.querySelectorAll('button, .tap')].find((q) => !inner(q) && mid(q));
      const pick = btn ? btn.getBoundingClientRect() : { left: Math.max(0, r.left), top: Math.max(0, r.top), right: Math.min(innerWidth, r.right), bottom: Math.min(innerHeight, r.bottom) };
      return { id, canX, canY, cls: el.className.toString().slice(0, 40), x: (pick.left + pick.right) / 2, y: (pick.top + pick.bottom) / 2, onButton: !!btn };
    }, [b0.id, b0.canX, b0.canY]);
    const before = await page.evaluate((id) => { const el = document.querySelector(`[data-sc="${id}"]`); return [el.scrollLeft, el.scrollTop]; }, b.id);
    await swipe(Math.round(b.x), Math.round(b.y), b.canX && !b.canY ? -120 : 0, b.canY ? -120 : 0);
    await page.waitForTimeout(350);
    const after = await page.evaluate((id) => { const el = document.querySelector(`[data-sc="${id}"]`); return [el.scrollLeft, el.scrollTop]; }, b.id);
    const moved = Math.abs(after[0] - before[0]) + Math.abs(after[1] - before[1]) > 8;
    if (!moved) fails++;
    results.push(`${moved ? 'ok  ' : 'FAIL'} .${b.cls} ${b.canY ? 'y' : 'x'}${b.onButton ? ' (from a button)' : ''}`);
  }
  // buttons off screen with no scroller that could bring them in
  const unreachable = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('#ui button')) {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (cs.display === 'none' || r.width === 0) continue;
      if (r.bottom <= innerHeight + 1 && r.top >= -1 && r.right <= innerWidth + 1 && r.left >= -1) continue;
      let p = el.parentElement, ok = false;
      while (p && p.id !== 'ui') {
        const ps = getComputedStyle(p);
        if ((/(auto|scroll)/.test(ps.overflowY) && p.scrollHeight > p.clientHeight) || (/(auto|scroll)/.test(ps.overflowX) && p.scrollWidth > p.clientWidth)) { ok = true; break; }
        p = p.parentElement;
      }
      if (!ok) out.push((el.textContent || el.getAttribute('aria-label') || '?').trim().slice(0, 24));
    }
    return out;
  });
  if (unreachable.length) fails += unreachable.length;
  await page.screenshot({ path: `shots/sc-${dev.replace(/ /g, '_')}-${name}.png` });
  console.log(`${name}: ${results.length ? results.join(' | ') : 'nothing scrollable'}${unreachable.length ? '  UNREACHABLE: ' + unreachable.join(', ') : ''}`);
}
console.log(fails ? `${fails} problem(s)` : 'all good');
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
