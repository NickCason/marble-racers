// Tracks with a playfield board: does the race get through, rescues/nudges
// on the board, tunnel use, time on the board.
//   node scratch/boardcheck.mjs N [length]
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
const n = +(process.argv[2] || 30);
const len = process.argv[3] || 'medium';
let withBoard = 0, clean = 0, tunnelIn = 0, tunnelOut = 0;
for (let i = 0; i < n; i++) {
  const seed = 'b' + i;
  const world = new World();
  let track;
  try { track = generateTrack(world, seed, { length: len, racers: 12 }); } catch (e) { console.log(seed, 'gen', e.message); continue; }
  const bi = track.route.findIndex((p) => p.type === 'board');
  if (bi < 0) continue;
  withBoard++;
  const bd = track.route[bi];
  const rr = new RNG('race:' + seed);
  const race = new Race(world, track, TEST_FIELD, { maxTime: 240, afterWinner: 60, rand: () => rr.float(0, 1) });
  for (let k = 0; k < 120; k++) world.step();
  race.go();
  const dt = world.dt;
  let frames = 0;
  const enter = new Map(), out = new Map();
  while (race.state === 'running') {
    world.step();
    race.afterStep(dt);
    if (++frames % 4 === 0) {
      race.update(dt * 4);
      for (const r of race.racers) {
        if (r.piece === bi && !enter.has(r.name)) enter.set(r.name, race.t);
        if (r.piece > bi && enter.has(r.name) && !out.has(r.name)) out.set(r.name, race.t);
      }
    }
  }
  const ins = bd.events.length; // last 16 only
  const evs = race.events.filter((e) => e.type === 'rescue' || e.type === 'nudge');
  const onBoard = evs.filter((e) => e.type === 'rescue' ? track.pieceIndexAt(e.at) === bi : e.racer && e.racer.piece === bi);
  const fin = race.racers.filter((r) => r.finished).length;
  const resc = race.racers.reduce((a, r) => a + r.rescues, 0);
  if (fin === race.racers.length && resc <= 1) clean++;
  const times = race.racers.map((r) => (out.has(r.name) && enter.has(r.name) ? out.get(r.name) - enter.get(r.name) : null));
  const tIn = bd.events.filter((e) => e.type === 'in').length, tOut = bd.events.filter((e) => e.type === 'out').length;
  tunnelIn += tIn; tunnelOut += tOut;
  console.log(`${seed.padEnd(4)} fin=${fin}/${race.racers.length} resc=${resc} board-trouble=${onBoard.map((e) => e.type[0] + ':' + e.racer.name).join(',') || 0} style=${bd.style.padEnd(6)} W=${bd.W.toFixed(1)} len=${bd.len.toFixed(1)} items=${bd.items.length} holes=${bd.holes.length / 2} ramps=${bd.ramps.length} wave=${bd.wave ? bd.wave.a.toFixed(2) : 0} tunnel in/out=${tIn}/${tOut} board s: ${times.map((x) => (x == null ? '-' : x.toFixed(1))).join(' ')} | ${track.name}`);
}
console.log(`${withBoard} of ${n} tracks have a board; ${clean} clean; tunnel trips ${tunnelIn} in, ${tunnelOut} out`);
