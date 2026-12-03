import { testRace } from '../src/race/validate.js';
const n = +(process.argv[2] || 10);
const len = process.argv[3] || 'medium';
let ok = 0;
const t0 = Date.now();
for (let i = 0; i < n; i++) {
  const seed = 'g' + i;
  const t1 = Date.now();
  const r = testRace(seed, { length: len });
  const ms = Date.now() - t1;
  if (r.ok) ok++;
  console.log(`${seed.padEnd(5)} ${r.ok ? 'OK ' : 'BAD'} ${(r.why || '').padEnd(8)} len=${(r.length || 0).toFixed(0).padStart(4)} pieces=${String(r.pieces).padStart(3)} fin=${r.finished}/${r.of} resc=${r.rescues} nudge=${r.nudges} win=${(r.win || 0).toFixed(1)} last=${(r.last || 0).toFixed(1)} ${ms}ms ${r.name || ''}`);
  if (process.env.V && r.rescueAt) console.log('   rescues:', r.rescueAt.join(' | '));
  if (process.env.L && r.log) console.log('   ', r.log.join(' / '));
}
console.log(`${ok}/${n} ok in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
