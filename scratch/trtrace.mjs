// trampoline: where a marble that gets stuck in the box is (box-local)
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
const seed = process.argv[2] || 'tr3', who = process.argv[3] || 'Bricky';
const ALL = ['loop', 'jump', 'funnel', 'plinko', 'drop', 'bumpers', 'paddles', 'boost', 'hammers', 'slime', 'board', 'tumbler', 'kickback', 'cannon', 'whirlpool', 'seesaw', 'trampoline'];
const OFF = Object.fromEntries(ALL.map((k) => [k, k === 'trampoline']));
const world = new World();
const track = generateTrack(world, seed, { length: 'medium', racers: 12, features: OFF, weights: { trampoline: 6 } });
const Tr = track.route.find((p) => p.type === 'trampoline');
const field = [...TEST_FIELD.map((d, k) => ({ id: 'm' + k, colors: ['#fff'], ...d })), { id: 'm8', name: 'Glassy2', material: 'glass', size: 'std', colors: ['#fff'] }, { id: 'm9', name: 'Steelie2', material: 'steel', size: 'big', colors: ['#fff'] }];
const rr = new RNG('race:' + seed);
const race = new Race(world, track, field, { maxTime: 100, afterWinner: 30, rand: () => rr.float(0, 1) });
for (let k = 0; k < 120; k++) world.step();
race.go();
let frames = 0, last = '';
while (race.state === 'running' && frames < 240 * 100) {
  world.step();
  race.afterStep(world.dt);
  if (++frames % 4 === 0) race.update(world.dt * 4);
  if (frames % 60) continue;
  const rc = race.racers.find((r) => r.name === who);
  const b = rc.ball;
  const [a, x, y] = Tr._local(b);
  if (a > -1 && a < Tr.L + 1 && Math.abs(x) < 3 && y > -3 && y < 8) {
    const l = `t${world.t.toFixed(1)} a${a.toFixed(2)} x${x.toFixed(2)} y${y.toFixed(2)} floor${Tr.floorY(a).toFixed(2)} v${Math.hypot(b.vx, b.vy, b.vz).toFixed(2)} ${rc.rescue ? 'RESCUE' : ''}`;
    if (l !== last) console.log(l);
    last = l;
  }
}
