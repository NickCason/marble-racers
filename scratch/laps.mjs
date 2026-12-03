// Multi-lap races headless: does everyone finish every lap, does the lift
// keep the lap-end order, how long does a lap and a lift ride take?
// node scratch/laps.mjs [nTracks] [laps]
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { randomMarble } from '../src/marbles/catalog.js';

const n = +(process.argv[2] || 5);
const laps = +(process.argv[3] || 2);
for (let i = 0; i < n; i++) {
  const seed = 'g' + i;
  const world = new World();
  let track;
  try {
    track = generateTrack(world, seed, { length: 'medium', racers: 12 });
  } catch (e) {
    console.log(seed, 'gen', e.message);
    continue;
  }
  const defs = [];
  for (let k = 0; k < 12; k++) defs.push(randomMarble(`laps${i}:${k}`));
  const race = new Race(world, track, defs, { maxTime: 240, afterWinner: 90, laps });
  for (let k = 0; k < 120; k++) world.step();
  race.go();
  const dt = world.dt;
  let frames = 0;
  const lapOrder = [], relaunchOrder = [];
  const events = [];
  race.onEvent = (e) => {
    if (e.type === 'lap' && e.lap === 1) lapOrder.push(e.racer.id);
    if (e.type === 'relaunch' && e.lap === 1) relaunchOrder.push(e.racer.id);
    if (e.type === 'lap' || e.type === 'hold' || e.type === 'relaunch' || e.type === 'lift') events.push(`${e.type}${e.phase ? ':' + e.phase : ''}@${e.t.toFixed(1)}`);
  };
  while (race.state === 'running') {
    world.step();
    race.afterStep(dt);
    if (++frames % 4 === 0) race.update(dt * 4);
  }
  const fin = race.racers.filter((r) => r.finished).length;
  const resc = race.racers.reduce((a, r) => a + r.rescues, 0);
  const lap1 = race.racers.map((r) => r.lapTimes[0]).filter(Boolean).sort((a, b) => a - b);
  const sameOrder = lapOrder.join(',') === relaunchOrder.join(',');
  const firstRelaunch = events.find((e) => e.startsWith('relaunch'));
  const holds = events.filter((e) => e.startsWith('hold:red')).length;
  const where = race.events.filter((e) => e.type === 'rescue').map((e) => { const p = track.route[track.pieceIndexAt(e.at)]; return `${e.why}:${p.type}/${p.kind}`; });
  if (process.env.V) console.log('   rescues:', where.join(' | '));
  console.log(`${seed} fin=${fin}/12 resc=${resc} lap1 lead=${(lap1[0] || 0).toFixed(1)}s win=${race.winnerTime.toFixed(1)}s order kept=${sameOrder} (${lapOrder.length}/${relaunchOrder.length}) firstRelaunch=${firstRelaunch} reds=${holds} lift=${track.lift.length.toFixed(0)}`);
}
