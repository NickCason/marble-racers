// The hand-built test track (first slice).
import { Turtle } from '../physics/path.js';
import { makeProfile } from '../physics/profile.js';
import { Channel } from './channel.js';
import * as B from './builders.js';

export function buildTestTrack(world) {
  const t = new Turtle(0, 30, 0, 0, -6 * B.DEG);
  const half = makeProfile('half', { w: 2.6, h: 1.1 });
  const pieces = [];
  const add = (frames, prof = half, opts = {}) => {
    const ch = world.addPiece(new Channel(frames, prof, opts));
    pieces.push(ch);
    return ch;
  };
  add(B.straight(t, 10));
  add(B.turn(t, 7, Math.PI * 0.75, -6 * B.DEG));
  add(B.dive(t, 14, -24 * B.DEG, -5 * B.DEG));
  add(B.helix(t, 6, 1.5, -9 * B.DEG, -1), makeProfile('u', { w: 2.8, h: 1.1 }), { color: 1 });
  add(B.dive(t, 16, -32 * B.DEG, 0), makeProfile('tube', { w: 2.0 }), { material: 'glass' });
  add(B.loop(t, 3.0, 3.2), makeProfile('tube', { w: 2.0 }), { material: 'glass' });
  add(B.straight(t, 8, -5 * B.DEG), makeProfile('rails', { w: 2.4, h: 1.0, t: 0.1, rr: 0.04 }), { material: 'metal' });
  add(B.rollers(t, 20, 9 * B.DEG, 3));
  add(B.turn(t, 5, -Math.PI, -5 * B.DEG));
  add(B.straight(t, 12, -3 * B.DEG), makeProfile('flat', { w: 4, h: 0.6 }));
  let s = 0;
  for (const p of pieces) { p.s0 = s; s += p.len; }
  world.buildGrid();
  return pieces;
}
