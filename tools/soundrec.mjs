// Record what a race sounds like: the game's own audio, taken off its master
// bus while a race runs (follow camera, close to the marbles), saved as
// <out>.webm, plus a .wav and a spectrogram picture (ffmpeg) to look at.
// Wind shows as a smeared haze, ringing as long horizontal lines, clicks as
// short vertical strokes, rolling as dense low texture.
//   node tools/soundrec.mjs out-prefix [seed] [seconds] [startAt]   (env CAM, SKINS)
import { chromium } from 'playwright';
import fs from 'fs';
import { execFileSync } from 'child_process';
const [out = 'shots/sound', seed = 'g6', secs = '8', startAt = '6'] = process.argv.slice(2);
const dog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2); }, 175000);
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 960, height: 600 } })).newPage();
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
try {
  await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://localhost:5270/?shot', { waitUntil: 'commit', timeout: 60000 });
  await page.waitForFunction(() => window.mr?.game, null, { timeout: 60000 });
  await page.evaluate(async ([seed, cam, skins]) => {
    const { game } = window.mr;
    game.sound.unlock();
    const { fromSkin } = await import('/src/marbles/catalog.js');
    const p = game.store.addProfile('Leo', '#2ec4f1');
    const picks = skins.split(',').map((s, i) => fromSkin(s, { name: i ? s : 'Mine' }, i + 2));
    for (const d of picks) game.store.addMarble(p, d);
    game.store.setSetting('camera', cam);
    game.store.setSetting('sound', true);
    const t = game.store.addTrack(p, { id: 't1', seed, name: 'Test', owner: 'Leo', length: 'medium', created: Date.now(), best: null });
    game.startRace({ profile: p, track: t, picked: picks, count: 12, length: 'medium' });
  }, [seed, process.env.CAM || 'follow', process.env.SKINS || 'catseye']);
  await page.waitForFunction((at) => window.mr.game.raceStage?.race?.state === 'running' && window.mr.game.raceStage.race.t >= at, +startAt, { timeout: 150000, polling: 100 });
  const b64 = await page.evaluate(async (secs) => {
    const s = window.mr.game.sound;
    if (s.ctx.state !== 'running') await s.ctx.resume();
    s.setOn(true);
    // (the announcer's voice is the browser's speech: not on the bus)
    const dest = s.ctx.createMediaStreamDestination();
    s.master.connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 160000 });
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.start(250);
    await new Promise((r) => setTimeout(r, secs * 1000));
    await new Promise((r) => { rec.onstop = r; rec.stop(); });
    s.master.disconnect(dest);
    const buf = await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer();
    let bin = '';
    const u = new Uint8Array(buf);
    for (let i = 0; i < u.length; i += 8192) bin += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    return btoa(bin);
  }, +secs);
  fs.writeFileSync(out + '.webm', Buffer.from(b64, 'base64'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', out + '.webm', '-ac', '1', '-ar', '44100', out + '.wav']);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', out + '.wav', '-lavfi', 'showspectrumpic=s=1200x500:legend=1:fscale=log:color=intensity:scale=log', out + '-spec.png']);
  console.log('recorded', out + '.webm', fs.statSync(out + '.webm').size, 'bytes');
} catch (e) {
  console.log('ERR', e.message);
}
for (const l of logs.slice(0, 6)) console.log(l);
clearTimeout(dog);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]);
process.exit(0);
