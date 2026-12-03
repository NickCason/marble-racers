// Path builders: each grows the turtle by one shaped run and returns the
// frames. Every builder starts and ends with zero turn rate, zero bank and the
// pitch it was asked to end on, so any two can follow each other smoothly.

import { ease, smooth, smoother, turtleFrame, tangentOf } from '../physics/path.js';

const DEG = Math.PI / 180;

// integral of ease(u, edge) over [0,1]
function easeArea(edge) {
  let a = 0;
  const N = 400;
  for (let i = 0; i < N; i++) a += ease((i + 0.5) / N, edge);
  return a / N;
}

// Straight run; pitch may ease from the current value to `pitch`.
export function straight(t, L, pitch = t.pitch) {
  const p0 = t.pitch;
  return t.run(L, {
    pitchAt: p0 === pitch ? null : (u) => p0 + (pitch - p0) * smoother(u),
  });
}

// Horizontal turn of `angle` radians (positive = left) on a circle of radius
// R (horizontal), descending at `pitch`. Banked toward the inside, eased in
// and out.
export function turn(t, R, angle, pitch = t.pitch, bank = null, edge = 0.18) {
  const p0 = t.pitch;
  const pm = (p0 + pitch) / 2;
  const L = (Math.abs(angle) * R) / Math.cos(pm);
  const area = easeArea(edge);
  const k = angle / (L * area);
  const bmax = bank ?? Math.sign(angle) * Math.min(0.5, 0.06 * (12 / R) + 0.12);
  return t.run(L, {
    yawRate: (u) => k * ease(u, edge),
    pitchAt: p0 === pitch ? null : (u) => p0 + (pitch - p0) * smoother(u),
    bankAt: (u) => bmax * ease(u, edge + 0.05),
  });
}

// Descending helix: `turns` full circles of radius R. Steeper is faster.
export function helix(t, R, turns, pitch, dir = 1, bank = null) {
  const p0 = t.pitch;
  const angle = dir * turns * Math.PI * 2;
  const L = (turns * Math.PI * 2 * R) / Math.cos(pitch);
  const edge = Math.min(0.15, 1.2 / (turns * 2 * Math.PI));
  const area = easeArea(edge);
  const k = angle / (L * area);
  const bmax = bank ?? dir * Math.min(0.55, 0.22 + 2.4 / R);
  return t.run(L, {
    yawRate: (u) => k * ease(u, edge),
    pitchAt: (u) => {
      // ease into the helix pitch and back out to the entry pitch
      const w = ease(u, edge);
      return p0 + (pitch - p0) * w;
    },
    bankAt: (u) => bmax * ease(u, edge),
  });
}

// Dive: pitch goes down to `deep` and back to `exitPitch` over L. The crest
// (convex, where fast marbles take off) eases over the first `inFrac` of the
// run; the bottom (concave, marbles are pressed in) over the last `outFrac`.
export function dive(t, L, deep, exitPitch = t.pitch, inFrac = 0.45, outFrac = 0.3) {
  const p0 = t.pitch;
  return t.run(L, {
    pitchAt: (u) => {
      if (u < inFrac) return p0 + (deep - p0) * smooth(u / inFrac);
      if (u > 1 - outFrac) return deep + (exitPitch - deep) * smooth((u - (1 - outFrac)) / outFrac);
      return deep;
    },
  });
}

// Rollers: a run with sinusoidal bumps (pitch oscillation around the base).
export function rollers(t, L, amp, waves) {
  const p0 = t.pitch;
  return t.run(L, {
    pitchAt: (u) => p0 + amp * Math.sin(u * Math.PI * 2 * waves) * ease(u, 0.12),
  });
}

// S-bend: left then right (or right then left).
export function sbend(t, R, angle, pitch, frames = []) {
  const a = turn(t, R, angle, pitch);
  const b = turn(t, R, -angle, pitch);
  return a.concat(b.slice(1));
}

// Vertical loop of radius R with a sideways shift `side` (so the exit clears
// the entry). Built from explicit frames; the floor normal points to the
// loop's centre. Entry and exit are level-ish at the turtle's pitch.
export function loop(t, R, side = 1.8, ds = 0.18) {
  const frames = [];
  const yaw = t.yaw;
  const H = tangentOf(yaw, 0); // heading (horizontal)
  const right = [-Math.cos(yaw), 0, Math.sin(yaw)];
  const x0 = t.x, y0 = t.y, z0 = t.z;
  const L = 2 * Math.PI * R;
  const n = Math.ceil(L / ds);
  for (let i = 0; i <= n; i++) {
    const th = (i / n) * Math.PI * 2;
    // lateral drift eased so the loop starts and ends straight
    const lat = side * smoother(i / n);
    const dlat = side * ((30 * Math.pow(i / n, 2) * Math.pow(1 - i / n, 2)) / (Math.PI * 2)); // d(lat)/dth
    const p = [
      x0 + H[0] * R * Math.sin(th) + right[0] * lat,
      y0 + R * (1 - Math.cos(th)),
      z0 + H[2] * R * Math.sin(th) + right[2] * lat,
    ];
    // tangent = d/dth
    let tx = H[0] * R * Math.cos(th) + right[0] * dlat;
    let ty = R * Math.sin(th);
    let tz = H[2] * R * Math.cos(th) + right[2] * dlat;
    const l = Math.hypot(tx, ty, tz);
    tx /= l; ty /= l; tz /= l;
    // up = toward the centre of the loop circle (in the vertical plane)
    const cx = x0 + right[0] * lat, cy = y0 + R, cz = z0 + right[2] * lat;
    let ux = cx - p[0], uy = cy - p[1], uz = cz - p[2];
    // remove the tangent component
    const d = ux * tx + uy * ty + uz * tz;
    ux -= d * tx; uy -= d * ty; uz -= d * tz;
    const ul = Math.hypot(ux, uy, uz);
    ux /= ul; uy /= ul; uz /= ul;
    // N = T x U
    const nx = ty * uz - tz * uy;
    const ny = tz * ux - tx * uz;
    const nz = tx * uy - ty * ux;
    frames.push({ p, t: [tx, ty, tz], n: [nx, ny, nz], b: [ux, uy, uz] });
  }
  t.x = frames[n].p[0];
  t.y = frames[n].p[1];
  t.z = frames[n].p[2];
  t.pitch = 0;
  t.bank = 0;
  return frames;
}

// Jump kicker: a short upward curve that launches marbles. Ends with the
// channel open; the generator puts a catcher where they land.
export function kicker(t, L, lift) {
  const p0 = t.pitch;
  return t.run(L, {
    pitchAt: (u) => p0 + (lift - p0) * smooth(u),
  });
}

export { DEG, turtleFrame };
