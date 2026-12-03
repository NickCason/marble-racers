// Obstacle check: tracks whose only special is one of the new obstacles
// (made likelier), raced headless. Per track: validation, how long marbles
// spend in it, how the order changes across it, rescues there.
//   node scratch/obscheck.mjs <kickback|cannon|whirlpool|seesaw|trampoline> N [honey]
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { testRace, TEST_FIELD } from '../src/race/validate.js';
const type = process.argv[2] || 'kickback';
const n = +(process.argv[3] || 6);
const honey = process.argv[4] === 'honey';
const ALL = ['loop', 'jump', 'funnel', 'plinko', 'drop', 'bumpers', 'paddles', 'boost', 'hammers', 'slime', 'board', 'tumbler', 'kickback', 'cannon', 'whirlpool', 'seesaw', 'trampoline'];
const OFF = Object.fromEntries(ALL.map((k) => [k, k === type]));
const opts = { length: 'medium', features: OFF, weights: { [type]: 6 }, honey };
const TYPE = { kickback: 'kickback', cannon: 'cannon', whirlpool: 'whirlpool', seesaw: 'seesaw', trampoline: 'trampoline' }[type];
let ok = 0, with_ = 0, resc = 0;
const dwell = [];
let swaps = 0, pairs = 0;
for (let i = 0; i < n; i++) {
  const seed = type.slice(0, 2) + i;
  const r = testRace(seed, opts);
  if (r.ok) ok++;
  const world = new World();
  let track;
  try { track = generateTrack(world, seed, { ...opts, racers: 12 }); } catch (e) { console.log(seed, 'gen fail', e.message); continue; }
  // the stretch of route the obstacle covers: its feature's pieces
  const parts = track.route.filter((p) => p.kind === type || p.type === TYPE);
  if (!parts.length) { console.log(seed, r.ok ? 'OK ' : 'BAD', r.why || '', 'none'); continue; }
  with_++;
  const s0 = Math.min(...parts.map((p) => p.s0)), s1 = Math.max(...parts.map((p) => p.s0 + p.len));
  const field = [...TEST_FIELD.map((d, k) => ({ id: 'm' + k, colors: ['#fff'], ...d })), { id: 'm8', name: 'Glassy2', material: 'glass', size: 'std', colors: ['#fff'] }, { id: 'm9', name: 'Steelie2', material: 'steel', size: 'big', colors: ['#fff'] }];
  const rr = new RNG('race:' + seed);
  const race = new Race(world, track, field, { maxTime: 240, afterWinner: 40, rand: () => rr.float(0, 1) });
  for (let k = 0; k < 120; k++) world.step();
  race.go();
  const tin = new Map(), tout = new Map();
  let frames = 0;
  while (race.state === 'running' && frames < 240 * 240) {
    world.step();
    race.afterStep(world.dt);
    if (++frames % 4 === 0) race.update(world.dt * 4);
    for (const rc of race.racers) {
      if (!tin.has(rc) && rc.progress >= s0) tin.set(rc, world.t);
      if (!tout.has(rc) && rc.progress >= s1) tout.set(rc, world.t);
    }
  }
  const ds = [...tout.entries()].filter(([rc]) => tin.has(rc)).map(([rc, t]) => t - tin.get(rc));
  dwell.push(...ds);
  // order in vs out: how many pairs swapped
  const rcs = race.racers.filter((rc) => tin.has(rc) && tout.has(rc));
  let sw = 0, pr = 0;
  for (let a = 0; a < rcs.length; a++) for (let b = a + 1; b < rcs.length; b++) {
    pr++;
    if ((tin.get(rcs[a]) - tin.get(rcs[b])) * (tout.get(rcs[a]) - tout.get(rcs[b])) < 0) sw++;
  }
  swaps += sw; pairs += pr;
  const rs = (r.rescueAt || []).filter((x) => { const m = /@(\d+)/.exec(x); return m ? +m[1] >= s0 - 1 && +m[1] <= s1 + 1 : false; });
  resc += rs.length;
  console.log(seed, r.ok ? 'OK ' : 'BAD', (r.why || '').padEnd(6), 'fin', r.finished + '/' + r.of, 'through', ds.length + '/' + race.racers.length, 'dwell', ds.length ? (Math.min(...ds).toFixed(1) + '-' + Math.max(...ds).toFixed(1)) : '-', 'swaps', sw + '/' + pr, 'resc', (r.rescueAt || []).length, rs.slice(0, 3).join(' | '));
}
dwell.sort((a, b) => a - b);
console.log(`${type}${honey ? ' (honey)' : ''}: ${ok}/${n} ok; ${with_} with one; dwell median ${dwell.length ? dwell[dwell.length >> 1].toFixed(1) : '-'}s max ${dwell.length ? dwell[dwell.length - 1].toFixed(1) : '-'}; swaps ${pairs ? ((100 * swaps) / pairs).toFixed(0) : '-'}%; rescues in it ${resc}`);
