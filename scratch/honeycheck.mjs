// Honey mode: hexagonal channels everywhere. Validation rate and rescues.
//   node scratch/honeycheck.mjs N
import { testRace } from '../src/race/validate.js';
const n = +(process.argv[2] || 12);
let ok = 0;
for (let i = 0; i < n; i++) {
  const seed = 'hn' + i;
  const r = testRace(seed, { length: 'medium', honey: true });
  if (r.ok) ok++;
  const kinds = r.track ? [...new Set(r.track.route.filter((p) => p.profile).map((p) => p.profile.kind))].join(',') : '-';
  console.log(seed, r.ok ? 'OK ' : 'BAD', (r.why || '').padEnd(10), 'fin', r.finished + '/' + r.of, 'resc', r.rescues, 'kinds', kinds, process.env.V ? (r.rescueAt || []).slice(0, 3).join(' | ') : '');
}
console.log(`${ok}/${n} ok`);
