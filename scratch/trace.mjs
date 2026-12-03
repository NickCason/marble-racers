// trace one racer on one seed: node scratch/trace.mjs seed racerName [t0] [t1]
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { TEST_FIELD } from '../src/race/validate.js';
const [seed, who, T0 = '0', T1 = '200'] = process.argv.slice(2);
const world = new World();
const track = generateTrack(world, seed, { racers: 12 });
const race = new Race(world, track, TEST_FIELD, {});
for (let i = 0; i < 120; i++) world.step();
race.go();
const r = race.racers.find((x) => x.name === who);
let frames = 0;
const dt = world.dt;
let lastPiece = -1;
while (race.state === 'running' && race.t < +T1) {
  world.step();
  race.afterStep(dt);
  if (++frames % 4 === 0) race.update(dt * 4);
  if (race.t >= +T0 && frames % 12 === 0) {
    const b = r.ball;
    const p = track.route[r.piece];
    console.log(race.t.toFixed(2), `piece#${r.piece} ${p.type}/${p.kind}`, 'prog', r.progress.toFixed(1), 'pos', b.px.toFixed(2), b.py.toFixed(2), b.pz.toFixed(2), 'vel', b.vx.toFixed(1), b.vy.toFixed(1), b.vz.toFixed(1), 'lost', r.lostFor.toFixed(2), r.rescue ? 'RESCUE' : '', b.inContact ? 'c' : 'air');
  }
  if (r.rescues > 1) break;
}
for (const [i, p] of track.route.entries()) console.log('#' + i, p.type, p.kind, 's0=' + p.s0.toFixed(1), 'len=' + p.len.toFixed(1), p.type === 'revolution' ? `c=(${p.cx.toFixed(1)},${p.cy.toFixed(1)},${p.cz.toFixed(1)}) R=${p.R.toFixed(1)}` : p.type === 'gap' ? `a=${p.a.map((x) => x.toFixed(1))} b=${p.b.map((x) => x.toFixed(1))}` : `start=(${p.path.cx[0].toFixed(1)},${p.path.cy[0].toFixed(1)},${p.path.cz[0].toFixed(1)}) end=(${p.path.cx[p.path.n - 1].toFixed(1)},${p.path.cy[p.path.n - 1].toFixed(1)},${p.path.cz[p.path.n - 1].toFixed(1)})`);
