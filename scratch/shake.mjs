// How "decided early" are races? Runs real-size fields (12 varied marbles)
// and reports, per track:
//   rho25  - Spearman correlation of the order at 25% of the winner's time
//            with the finish order (1 = the race was settled at the start)
//   rho50  - same at 50%
//   leads  - leader changes after the first quarter
//   passes - total place swaps after the first quarter (sum of |rank moves|/2)
// node scratch/shake.mjs [nTracks] [length] [fieldsPerTrack]
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { randomMarble } from '../src/marbles/catalog.js';
import { marbleStats, ballProps } from '../src/marbles/physics.js';

const n = +(process.argv[2] || 8);
const len = process.argv[3] || 'medium';
const fields = +(process.argv[4] || 1);

function spearman(a, b) {
  // a, b: arrays of ranks for the same racers
  const k = a.length;
  let d2 = 0;
  for (let i = 0; i < k; i++) d2 += (a[i] - b[i]) ** 2;
  return 1 - (6 * d2) / (k * (k * k - 1));
}

function runOne(seed, fieldSeed) {
  const world = new World();
  const track = generateTrack(world, seed, { length: len, racers: 12, features: process.env.NOREG ? { regroup: false } : {} });
  const defs = [];
  for (let i = 0; i < 12; i++) defs.push(randomMarble(`${fieldSeed}:${i}`));
  const race = new Race(world, track, defs, { maxTime: 240, afterWinner: 60 });
  for (let i = 0; i < 120; i++) world.step();
  race.go();
  const dt = world.dt;
  let frames = 0;
  const snaps = []; // [t, ranks by racer index]
  let nextSnap = 0;
  while (race.state === 'running') {
    world.step();
    race.afterStep(dt);
    if (++frames % 4 === 0) {
      race.update(dt * 4);
      if (race.t >= nextSnap) {
        snaps.push([race.t, race.racers.map((r) => r.place), race.leader?.id]);
        nextSnap += 0.5;
      }
    }
  }
  const final = race.racers.map((r) => r.place);
  const W = race.winnerTime || race.t;
  const at = (f) => snaps.reduce((best, s) => (Math.abs(s[0] - W * f) < Math.abs(best[0] - W * f) ? s : best), snaps[0]);
  const s25 = at(0.25), s50 = at(0.5);
  let leads = 0, passes = 0;
  for (let i = 1; i < snaps.length; i++) {
    if (snaps[i][0] < W * 0.25 || snaps[i][0] > W) continue;
    if (snaps[i][2] !== snaps[i - 1][2]) leads++;
    let moved = 0;
    for (let j = 0; j < 12; j++) moved += Math.abs(snaps[i][1][j] - snaps[i - 1][1][j]);
    passes += moved / 2;
  }
  // how much does the marble itself decide it? rank racers by an intrinsic
  // pace estimate (rolling resistance, spin share, drag) vs the finish
  const pace = race.racers.map((r) => { const p = ballProps(r.def); return p.crr * 60 + p.k * 0.6 + (p.air - 1) * 0.8; });
  const paceRank = pace.map((x) => 1 + pace.filter((y) => y < x).length);
  const rhoPace = spearman(paceRank, final);
  const rescues = race.racers.reduce((a, r) => a + r.rescues, 0);
  const esc = track.holds.reduce((a, H) => a + (H.escaped || 0), 0);
  const where = race.events.filter((e) => e.type === 'rescue').map((e) => { const i = track.pieceIndexAt(e.at); const p = track.route[i]; return `${e.why}:${p.type}/${p.kind}#${i}`; });
  const fin = race.racers.filter((r) => r.finished).length;
  return { where, esc, rhoPace, rho25: spearman(s25[1], final), rho50: spearman(s50[1], final), leads, passes, win: W, fin, rescues, name: track.name, feats: track.log };
}

const tot = { rho25: 0, rho50: 0, leads: 0, passes: 0, k: 0, pace: 0, resc: 0 };
const sites = {};
const t0 = Date.now();
for (let i = 0; i < n; i++) {
  for (let f = 0; f < fields; f++) {
    const seed = 'g' + i;
    let r;
    try {
      r = runOne(seed, 'field' + f);
    } catch (e) {
      console.log(seed, 'ERR', e.message);
      continue;
    }
    tot.pace += r.rhoPace; tot.resc += r.rescues; for (const w of r.where) { const k = w.replace(/#\d+/, ''); sites[k] = (sites[k] || 0) + 1; } tot.rho25 += r.rho25; tot.rho50 += r.rho50; tot.leads += r.leads; tot.passes += r.passes; tot.k++;
    console.log(`${seed.padEnd(4)} f${f} rho25=${r.rho25.toFixed(2)} rho50=${r.rho50.toFixed(2)} leads=${String(r.leads).padStart(2)} passes=${String(Math.round(r.passes)).padStart(3)} win=${r.win.toFixed(0)}s fin=${r.fin}/12 resc=${r.rescues} esc=${r.esc}${process.env.F ? '  ' + (r.feats || []).join(' ') : ''}`);
  }
}
const k = tot.k || 1;
console.log('rescue sites', JSON.stringify(sites));
console.log(`mean resc=${(tot.resc / k).toFixed(2)} pace=${(tot.pace / k).toFixed(2)} rho25=${(tot.rho25 / k).toFixed(2)} rho50=${(tot.rho50 / k).toFixed(2)} leads=${(tot.leads / k).toFixed(1)} passes=${(tot.passes / k).toFixed(0)}  (${tot.k} races, ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
