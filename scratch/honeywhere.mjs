import { testRace } from '../src/race/validate.js';
for (const seed of process.argv.slice(2)) {
  const r = testRace(seed, { length: 'medium', honey: true });
  console.log(seed, r.ok ? 'OK' : 'BAD ' + r.why, (r.rescueAt || []).join(' | '));
}
