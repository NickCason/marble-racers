// Odd marbles: each skin builds, how big it is (it should fit its ball:
// radius ~1, the dice a little over) and how many vertices it draws.
//   node scratch/oddcheck.mjs
import * as THREE from 'three';
import { SKINS, fromSkin } from '../src/marbles/catalog.js';
import { buildOdd } from '../src/render/oddMarbles.js';
import { opticsOf } from '../src/render/caustics.js';
import { ballProps, marbleStats } from '../src/marbles/physics.js';
for (const [k, sk] of Object.entries(SKINS)) {
  if (sk.type !== 'odd') continue;
  const d = fromSkin(k, {}, 3);
  const o = buildOdd(d);
  let verts = 0, rmax = 0;
  o.root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  o.root.traverse((m) => {
    if (!m.isMesh) return;
    const p = m.geometry.attributes.position;
    verts += p.count;
    for (let i = 0; i < p.count; i++) rmax = Math.max(rmax, v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).length());
  });
  const op = opticsOf(d);
  console.log(k.padEnd(13), d.odd.kind.padEnd(8), 'verts', String(verts).padStart(6), 'reach', rmax.toFixed(3), 'optics', op.disco ? 'disco rows ' + op.rows : op.lens ? 'lens' : '-', 'stats', JSON.stringify(marbleStats(d)), 'drive', ballProps(d).drive);
  o.dispose();
}
