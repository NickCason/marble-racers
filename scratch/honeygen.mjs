// Honey generation only (no race): which seeds fail to generate, and why.
//   node scratch/honeygen.mjs N [tubeW]
import { World } from '../src/physics/world.js';
import { generateTrack, PROFILES } from '../src/track/generator.js';
import { makeProfile } from '../src/physics/profile.js';
const n = +(process.argv[2] || 16);
if (process.argv[3]) PROFILES.tube = () => makeProfile('tube', { w: +process.argv[3] });
let ok = 0; const bad = [];
for (let i = 0; i < n; i++) {
  const seed = 'hn' + i;
  try { generateTrack(new World(), seed, { length: 'medium', honey: true }); ok++; }
  catch (e) { bad.push(seed + ':' + e.message.slice(0, 30)); }
}
console.log(`tube ${process.argv[3] || 'current'}: ${ok}/${n} generate; bad ${bad.join(' ')}`);
