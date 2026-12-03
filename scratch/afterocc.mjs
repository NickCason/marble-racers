// after a feature is placed: where do the next steps conflict, and with
// what (the stored claim's g, relative to the feature's own range)?
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
const type = process.argv[2] || 'cannon';
const seed = process.argv[3] || 'ca0';
const ALL = ['loop', 'jump', 'funnel', 'plinko', 'drop', 'bumpers', 'paddles', 'boost', 'hammers', 'slime', 'board', 'tumbler', 'kickback', 'cannon', 'whirlpool', 'seesaw', 'trampoline'];
const OFF = Object.fromEntries(ALL.map((k) => [k, k === type]));
let armed = 0, shown = 0, lastT = '';
let g0 = 0;
try {
  generateTrack(new World(), seed, { length: 'medium', racers: 12, features: OFF, weights: { [type]: 6 },
    debug: (t, why, dy, step) => { lastT = t; if (t === type && why === 'ok') { armed = 12; shown = 0; console.log('--- placed', type, 'g1', step.g1.toFixed(1));
      let g = step.g1 - step.route.reduce((a, p) => a + p.len, 0);
      for (const p of step.route) { const a = p.frameAtS ? p.frameAtS(0) : null, b = p.frameAtS ? p.frameAtS(p.len) : null; console.log('   ', p.type, p.kind || '', 'g', g.toFixed(1), '..', (g + p.len).toFixed(1), a ? `from (${a.px.toFixed(1)},${a.py.toFixed(1)},${a.pz.toFixed(1)}) to (${b.px.toFixed(1)},${b.py.toFixed(1)},${b.pz.toFixed(1)})` : (p.cx !== undefined ? `centre (${p.cx.toFixed(1)},${p.cy.toFixed(1)},${p.cz.toFixed(1)}) R ${p.R}` : '')); g += p.len; }
    } else if (armed > 0) armed--; },
    debugOcc: (x, y, z, g, o) => { if (armed > 0 && shown < 14) { shown++; console.log(`  next step conflict at (${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}) g=${g.toFixed(1)} vs claim g=${o.toFixed(1)} (dg ${(g - o).toFixed(1)})`); } },
  });
} catch (e) { console.log('genfail', e.message); }
