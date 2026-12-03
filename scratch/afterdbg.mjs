// after a feature is placed, what fails next?
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
const type = process.argv[2] || 'cannon';
const n = +(process.argv[3] || 4);
const ALL = ['loop', 'jump', 'funnel', 'plinko', 'drop', 'bumpers', 'paddles', 'boost', 'hammers', 'slime', 'board', 'tumbler', 'kickback', 'cannon', 'whirlpool', 'seesaw', 'trampoline'];
const OFF = Object.fromEntries(ALL.map((k) => [k, k === type]));
const after = {};
for (let i = 0; i < n; i++) {
  let armed = 0;
  try {
    generateTrack(new World(), type.slice(0, 2) + i, { length: 'medium', racers: 12, features: OFF, weights: { [type]: 6 }, debug: (t, why) => {
      if (t === type && why === 'ok') { armed = 25; return; }
      if (armed > 0) { armed--; const k = t + ':' + why; after[k] = (after[k] || 0) + 1; }
    } });
  } catch (e) { after.genfail = (after.genfail || 0) + 1; }
}
console.log(type, Object.entries(after).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => k + '=' + v).join(' '));
