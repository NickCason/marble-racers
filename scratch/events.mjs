import { testRace } from '../src/race/validate.js';
const r = testRace(process.argv[2] || 'g2', { length: process.argv[3] || 'medium' });
console.log(r.ok, r.why, 'finishS', r.track.finishS.toFixed(1));
for (const w of r.who) console.log(JSON.stringify(w));
