// Is the start fair? For many races: does a marble's pocket (front/back
// row, middle/edge) predict the order it leaves the start funnel in?
//   node scratch/startfair.mjs N
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { randomMarble } from '../src/marbles/catalog.js';
const n = +(process.argv[2] || 20);
const rank = (a) => { const idx = a.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]); const r = new Array(a.length); idx.forEach(([, i], k) => (r[i] = k)); return r; };
const spearman = (a, b) => { const ra = rank(a), rb = rank(b); const m = ra.reduce((s, x) => s + x, 0) / ra.length; let num = 0, da = 0, db = 0; for (let i = 0; i < ra.length; i++) { num += (ra[i] - m) * (rb[i] - m); da += (ra[i] - m) ** 2; db += (rb[i] - m) ** 2; } return num / Math.sqrt(da * db); };
const rhoRow = [], rhoEdge = [], times = [];
for (let i = 0; i < n; i++) {
  const seed = 'f' + i;
  const world = new World();
  let track;
  try { track = generateTrack(world, seed, { length: 'medium', racers: 12 }); } catch { continue; }
  const defs = Array.from({ length: 12 }, (_, k) => randomMarble(seed + ':' + k));
  const rr = new RNG('race:' + seed);
  const order = defs.map((_, k) => k);
  new RNG('draw:' + seed).shuffle(order);
  const race = new Race(world, track, defs, { gridOrder: order, maxTime: 60, rand: () => rr.float(0, 1) });
  for (let k = 0; k < 120; k++) world.step();
  race.go();
  const dt = world.dt;
  const out = new Map();
  for (let f = 0; f < 240 * 25 && out.size < 12; f++) {
    world.step();
    race.afterStep(dt);
    if (f % 4 === 3) {
      race.update(dt * 4);
      for (const r of race.racers) if (r.piece >= 2 && !out.has(r)) out.set(r, race.t);
    }
  }
  const pl = track.gate;
  const rs = race.racers.filter((r) => out.has(r));
  if (rs.length < 8) continue;
  const v = rs.map((r) => pl.pockets[r.slot % pl.pockets.length].v);
  const e = rs.map((r) => Math.abs(pl.pockets[r.slot % pl.pockets.length].u));
  const t = rs.map((r) => out.get(r));
  rhoRow.push(spearman(v, t));
  rhoEdge.push(spearman(e, t));
  times.push(Math.max(...t));
  console.log(`${seed} out ${rs.length}/12, first ${Math.min(...t).toFixed(1)}s last ${Math.max(...t).toFixed(1)}s, rho(row->order) ${rhoRow.at(-1).toFixed(2)} rho(edge->order) ${rhoEdge.at(-1).toFixed(2)}`);
}
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
console.log(`mean rho row ${mean(rhoRow).toFixed(2)}, edge ${mean(rhoEdge).toFixed(2)}; last out mean ${mean(times).toFixed(1)}s over ${rhoRow.length} races`);
