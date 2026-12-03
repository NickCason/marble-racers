import { World, Ball } from '../src/physics/world.js';
import { buildTestTrack } from '../src/track/testTrack.js';
const w = new World();
const pieces = buildTestTrack(w);
const b = w.addBall(new Ball(1, {}));
const f0 = pieces[0].frameAtS(1);
b.setPos(f0.px + f0.bx * 0.6, f0.py + f0.by * 0.6, f0.pz + f0.bz * 0.6);
let cur = 0, lastPrint = -1;
for (let i = 0; i < 240 * 40; i++) {
  w.step();
  // progress: search current and next pieces
  for (let k = Math.max(0, cur - 1); k < Math.min(pieces.length, cur + 3); k++) {
    const s = pieces[k].progress(b);
    if (s >= 0) { cur = k; break; }
  }
  const sec = Math.floor(i / 120);
  if (sec !== lastPrint) {
    lastPrint = sec;
    const s = pieces[cur].progress(b);
    console.log((i / 240).toFixed(1).padStart(5), 'piece', cur, pieces[cur].kind, 's=' + s.toFixed(1) + '/' + pieces[cur].len.toFixed(1), 'v=' + b.speed().toFixed(2), 'y=' + b.py.toFixed(2), 'air=' + b.airTime.toFixed(2));
  }
  if (b.py < -3) { console.log('FELL at', (i/240).toFixed(2), 'piece', cur); break; }
}
