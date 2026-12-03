// Generation only (no race): how many seeds generate, honey or not.
//   node scratch/gengen.mjs N [honey] [prefix]
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
const n = +(process.argv[2] || 40), honey = process.argv[3] === 'honey', pre = process.argv[4] || (honey ? 'hn' : 'g');
let ok = 0; const bad = [];
for (let i = 0; i < n; i++) {
  const seed = pre + i;
  try { const t = generateTrack(new World(), seed, { length: 'medium', honey }); if (t.seed !== seed) bad.push(seed + '->' + t.seed); else ok++; }
  catch (e) { bad.push(seed + ':' + e.message.slice(0, 24)); }
}
console.log(`${honey ? 'honey' : 'plain'}: ${ok}/${n} generate; bad ${bad.join(' ')}`);
