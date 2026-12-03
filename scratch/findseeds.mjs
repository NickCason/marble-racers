// seeds whose ordinary track (10 racers, medium) has each new obstacle
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
const want = { kickback: 'THE KNOCKOUT', cannon: 'THE CANNON', whirlpool: 'THE WHIRLPOOL', seesaw: 'THE SEESAW', trampoline: 'THE TRAMPOLINES', paddles: 'WINDMILLS' };
const found = {};
for (let i = 0; i < 120 && Object.keys(found).length < Object.keys(want).length; i++) {
  const seed = 'ob' + i;
  let tr;
  try { tr = generateTrack(new World(), seed, { length: 'medium', racers: 10 }); } catch (e) { continue; }
  const labels = new Set(tr.features.map((f) => f.label));
  for (const [k, l] of Object.entries(want)) if (!found[k] && labels.has(l)) found[k] = seed;
}
console.log(JSON.stringify(found));
