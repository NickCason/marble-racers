import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
const [seed, x, y, z, r = '0.6'] = process.argv.slice(2);
const world = new World();
const track = generateTrack(world, seed, { length: 'medium', racers: 12 });
const probe = { px: +x, py: +y, pz: +z, r: +r, id: -9 };
const hits = [];
for (const p of world.pieces) {
  let n = 0;
  const fake = { contact(b, nx, ny, nz, d) { n++; hits.push({ type: p.type, kind: p.kind, n: [nx, ny, nz].map((v) => +v.toFixed(2)), d: +d.toFixed(3), idx: track.route.indexOf(p), extra: track.extras.indexOf(p) }); } };
  p.collide(probe, fake);
}
console.log(JSON.stringify(hits, null, 0));
