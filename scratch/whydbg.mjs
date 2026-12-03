// why does a feature fail to place? tallies attempt outcomes per step type
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
const type = process.argv[2] || 'whirlpool';
const n = +(process.argv[3] || 6);
const ALL = ['loop', 'jump', 'funnel', 'plinko', 'drop', 'bumpers', 'paddles', 'boost', 'hammers', 'slime', 'board', 'tumbler', 'kickback', 'cannon', 'whirlpool', 'seesaw', 'trampoline'];
const OFF = Object.fromEntries(ALL.map((k) => [k, k === type]));
const tally = {};
let placed = 0;
for (let i = 0; i < n; i++) {
  const w = new World();
  let tr;
  try { tr = generateTrack(w, type.slice(0, 2) + i, { length: 'medium', racers: 12, features: OFF, weights: { [type]: 6 }, debug: (t, why, dy) => { if (t === type) { tally[why] = (tally[why] || 0) + 1; if (dy !== undefined) (tally.dy = tally.dy || []).push(+dy.toFixed(1)); } } }); } catch (e) { tally.genfail = (tally.genfail || 0) + 1; continue; }
  if (tr.route.some((p) => p.kind === type || p.type === type)) placed++;
}
if (tally.dy) tally.dy = [Math.min(...tally.dy), Math.max(...tally.dy)];
console.log(type, 'placed on', placed + '/' + n, tally);
