// Odd marbles (and a few others to measure against) raced headless on many
// tracks: finishes, rescues and average place per kind.   SKINS=a,b node scratch/oddrace.mjs N
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { fromSkin } from '../src/marbles/catalog.js';
const n = +(process.argv[2] || 12);
const skins = (process.env.SKINS || "mirrorball,jelly,urchin,pompom,hamster,bandball,d20,clearie,chrome,wood,bricks,football").split(",");
const stats = Object.fromEntries(skins.map((k) => [k, { fin: 0, runs: 0, resc: 0, place: 0 }]));
for (let i = 0; i < n; i++) {
  const seed = 'b' + i;
  const world = new World();
  let track;
  try { track = generateTrack(world, seed, { length: 'medium', racers: 12 }); } catch { continue; }
  const defs = skins.map((s, k) => fromSkin(s, { name: s }, k + 1));
  const order = defs.map((_, k) => k);
  new RNG('draw:' + seed).shuffle(order);
  const rr = new RNG('race:' + seed);
  const race = new Race(world, track, defs, { gridOrder: order, maxTime: 240, afterWinner: 60, rand: () => rr.float(0, 1) });
  for (let k = 0; k < 120; k++) world.step();
  race.go();
  const dt = world.dt;
  let f = 0;
  while (race.state === 'running') { world.step(); race.afterStep(dt); if (++f % 4 === 0) race.update(dt * 4); }
  for (const r of race.racers) {
    const st = stats[r.name];
    st.runs++;
    if (r.finished) st.fin++;
    st.resc += r.rescues;
    st.place += r.place;
  }
}
for (const [k, s] of Object.entries(stats)) console.log(k.padEnd(11), `finished ${s.fin}/${s.runs}`, `rescues ${s.resc}`, `avg place ${(s.place / s.runs).toFixed(1)}`);
