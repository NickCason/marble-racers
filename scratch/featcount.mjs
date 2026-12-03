// how often each special appears on ordinary tracks (generation only)
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
const n = +(process.argv[2] || 30);
const len = process.argv[3] || 'medium';
const honey = process.argv[4] === 'honey';
const count = {};
let fails = 0;
const t0 = Date.now();
for (let i = 0; i < n; i++) {
  let tr;
  try { tr = generateTrack(new World(), 'fc' + i, { length: len, racers: 12, honey }); } catch (e) { fails++; continue; }
  const kinds = new Set(tr.features.map((f) => f.label));
  for (const k of kinds) count[k] = (count[k] || 0) + 1;
}
console.log(`${n} tracks (${len}${honey ? ', honey' : ''}), ${fails} failed, ${((Date.now() - t0) / n).toFixed(0)} ms each`);
console.log(Object.entries(count).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join('  '));
