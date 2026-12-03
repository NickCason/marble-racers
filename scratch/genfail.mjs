import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
const n = +(process.argv[2] || 40);
for (let i = 0; i < n; i++) {
  try { generateTrack(new World(), 'fc' + i, { length: process.argv[3] || 'medium', racers: 12 }); } catch (e) { console.log('fc' + i, e.message); }
}
