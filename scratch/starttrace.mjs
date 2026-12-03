// Follow marbles through the start: plate, funnel, exit.  node scratch/starttrace.mjs seed
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
const seed = process.argv[2] || 'g1';
const world = new World();
const track = generateTrack(world, seed, { length: 'medium', racers: 12 });
const pl = track.gate, fun = track.route[1];
console.log('plate W', pl.W.toFixed(2), 'D', pl.D.toFixed(2), 'funnel R', fun.R.toFixed(2), 'cy', fun.cy.toFixed(2), 'top', (fun.cy + fun.top).toFixed(2), 'plateY', pl.O[1].toFixed(2));
const rr = new RNG('race:' + seed);
const race = new Race(world, track, TEST_FIELD, { maxTime: 240, afterWinner: 60, rand: () => rr.float(0, 1) });
for (let k = 0; k < 120; k++) world.step();
const r = race.racers[+(process.argv[3] || 0)];
const b = r.ball;
const loc = () => { const O = pl.O, U = pl.U, V = pl.V; const rx = b.px - O[0], ry = b.py - O[1], rz = b.pz - O[2]; return [rx * U[0] + rz * U[2], rx * V[0] + rz * V[2], ry]; };
console.log('after settle: u,v,n', loc().map((x) => x.toFixed(2)).join(','), 'contact', b.inContact);
race.go();
const dt = world.dt;
for (let f = 0; f < 240 * +(process.argv[4] || 6); f++) {
  world.step();
  race.afterStep(dt);
  if (f % 4 === 3) race.update(dt * 4);
  if (f % 36 === 0) {
    const [u, v, n] = loc();
    const dr = Math.hypot(b.px - fun.cx, b.pz - fun.cz);
    console.log(`t=${race.t.toFixed(2)} theta=${(pl.theta * 57.3).toFixed(1)} u=${u.toFixed(2)} v=${v.toFixed(2)} n=${n.toFixed(2)} | funnel r=${dr.toFixed(2)} y-cy=${(b.py - fun.cy).toFixed(2)} | piece=${r.piece} s=${r.s.toFixed(2)} speed=${Math.hypot(b.vx, b.vy, b.vz).toFixed(2)} rescue=${!!r.rescue}`);
  }
}
// what touches it now?
const hits = [];
for (const p of world.pieces) {
  const rec = { contact(bb, nx, ny, nz, d) { hits.push({ type: p.type, kind: p.kind, n: [nx, ny, nz].map((x) => +x.toFixed(2)), d: +d.toFixed(3) }); } };
  p.collide(b, rec);
}
console.log('contacts now:', JSON.stringify(hits));
const others = race.racers.filter((o) => o !== r).map((o) => +Math.hypot(o.ball.px - b.px, o.ball.py - b.py, o.ball.pz - b.pz).toFixed(2)).sort((x, y) => x - y).slice(0, 3);
console.log('nearest marbles', others);
