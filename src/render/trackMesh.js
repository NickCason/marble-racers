// Meshes for channel pieces: the profile's walls, thickened, swept along the
// path. Positions and normals come straight from the same profile primitives
// and path frames the physics uses.

import * as THREE from 'three';
import { profileOutline, SEG } from '../physics/profile.js';
import { lerpProfile } from '../physics/profile.js';

// Chain the profile's primitives end to end into polylines with normals.
// Returns [{pts, nrm, closed}].
function chains(prof) {
  const parts = profileOutline(prof, 14);
  const out = [];
  let cur = null;
  for (const p of parts) {
    if (p.closed) {
      out.push({ pts: p.pts.slice(), nrm: p.nrm.slice(), closed: true, rod: prof.kind === 'rails' });
      cur = null;
      continue;
    }
    // orient arc normals to match segment normals (both should point to the
    // marble side). Segment normals from profileOutline point to the left of
    // a->b; for the profiles here (walls listed top->bottom on the left,
    // bottom->top on the right) that's the inside. Arcs give outward radial
    // normals; the inside of the channel is toward the arc centre.
    let nrm = p.nrm;
    if (p.arc) nrm = nrm.map(([x, y]) => [-x, -y]);
    if (cur) {
      const last = cur.pts[cur.pts.length - 1];
      const first = p.pts[0];
      if (Math.hypot(last[0] - first[0], last[1] - first[1]) < 1e-6) {
        // join: average the normal at the shared point
        const ln = cur.nrm[cur.nrm.length - 1];
        const fn = nrm[0];
        const ax = ln[0] + fn[0], ay = ln[1] + fn[1];
        const l = Math.hypot(ax, ay) || 1;
        cur.nrm[cur.nrm.length - 1] = [ax / l, ay / l];
        for (let i = 1; i < p.pts.length; i++) {
          cur.pts.push(p.pts[i]);
          cur.nrm.push(nrm[i]);
        }
        continue;
      }
    }
    cur = { pts: p.pts.slice(), nrm: nrm.slice(), closed: false, rod: false };
    out.push(cur);
  }
  return out;
}

// The 2D outline (closed loop) of one thick chain: [{x,y,nx,ny,v}]
function thickOutline(ch, t) {
  const h = t / 2;
  const loop = [];
  const n = ch.pts.length;
  if (ch.closed) {
    // rings: the stored normals point outward (radially); the outer surface
    // runs clockwise so its left normal faces out, the inner one (the inside
    // of a tube) counter-clockwise. Rods (rails) only need the outside.
    const outer = [];
    const inner = [];
    for (let i = 0; i <= n; i++) {
      const k = i % n;
      const [x, y] = ch.pts[k];
      const [nx, ny] = ch.nrm[k];
      outer.push({ x: x + nx * h, y: y + ny * h, nx, ny });
      inner.push({ x: x - nx * h, y: y - ny * h, nx: -nx, ny: -ny });
    }
    outer.reverse();
    return ch.rod ? [outer] : [outer, inner];
  }
  // inside face, along the chain
  for (let i = 0; i < n; i++) {
    const [x, y] = ch.pts[i];
    const [nx, ny] = ch.nrm[i];
    loop.push({ x: x + nx * h, y: y + ny * h, nx, ny });
  }
  // end cap (half circle) at the last point
  capArc(loop, ch.pts[n - 1], ch.nrm[n - 1], h, true);
  // outside face, back along the chain
  for (let i = n - 1; i >= 0; i--) {
    const [x, y] = ch.pts[i];
    const [nx, ny] = ch.nrm[i];
    loop.push({ x: x - nx * h, y: y - ny * h, nx: -nx, ny: -ny });
  }
  capArc(loop, ch.pts[0], ch.nrm[0], h, false);
  loop.push({ ...loop[0] }); // close the loop
  return [loop];
}

function capArc(loop, p, n, h, atEnd) {
  // End cap: from +n round through the end direction to -n (angles falling).
  // Start cap: from -n round through the back direction to +n.
  const steps = 5;
  const a0 = Math.atan2(n[1], n[0]);
  for (let k = 1; k < steps; k++) {
    const f = k / steps;
    const a = atEnd ? a0 - Math.PI * f : a0 + Math.PI * (1 - f);
    const cx = Math.cos(a), cy = Math.sin(a);
    loop.push({ x: p[0] + cx * h, y: p[1] + cy * h, nx: cx, ny: cy });
  }
}

// Build a BufferGeometry for a channel. `stride` skips path samples on
// straight-ish stretches to save vertices.
export function channelGeometry(ch) {
  const P = ch.path;
  const t = ch.profile.t;
  // sample indices: every sample where it bends, every 2nd on straights
  const idx = [0];
  for (let i = 1; i < P.n - 1; i++) {
    const dot = P.tx[i] * P.tx[idx[idx.length - 1]] + P.ty[i] * P.ty[idx[idx.length - 1]] + P.tz[i] * P.tz[idx[idx.length - 1]];
    const nd = P.nx[i] * P.nx[idx[idx.length - 1]] + P.ny[i] * P.ny[idx[idx.length - 1]] + P.nz[i] * P.nz[idx[idx.length - 1]];
    if (dot < 0.9995 || nd < 0.9995 || i - idx[idx.length - 1] >= 4 || ch.profileB || (ch.meld && P.s[i] < ch.meldLen + 0.3)) idx.push(i);
  }
  idx.push(P.n - 1);

  // outlines per sample (same topology along the piece)
  const outlinesAt = (i) => {
    let prof = ch.profile;
    // (the same shape the physics uses, melds and all)
    if (ch.profileAt) prof = ch.profileAt(P.s[i] / P.len);
    else if (ch.profileB) prof = lerpProfile(ch.profile, ch.profileB, ch.blend(P.s[i] / P.len));
    return chains(prof).flatMap((c) => thickOutline(c, t));
  };
  const first = outlinesAt(idx[0]);
  const loops = first.length;
  const pos = [];
  const nrm = [];
  const uv = [];
  const index = [];
  let vbase = 0;
  const perSample = [];
  for (const i of idx) perSample.push(outlinesAt(i));
  for (let L = 0; L < loops; L++) {
    const m = first[L].length;
    // v coordinate: running length along the outline
    const vacc = [0];
    for (let j = 1; j < m; j++) {
      const a = first[L][j - 1], b = first[L][j];
      vacc.push(vacc[j - 1] + Math.hypot(b.x - a.x, b.y - a.y));
    }
    for (let q = 0; q < idx.length; q++) {
      const i = idx[q];
      const ol = perSample[q][L];
      const cx = P.cx[i], cy = P.cy[i], cz = P.cz[i];
      const Nx = P.nx[i], Ny = P.ny[i], Nz = P.nz[i];
      const Bx = P.bx[i], By = P.by[i], Bz = P.bz[i];
      for (let j = 0; j < m; j++) {
        const o = ol[j];
        pos.push(cx + o.x * Nx + o.y * Bx, cy + o.x * Ny + o.y * By, cz + o.x * Nz + o.y * Bz);
        nrm.push(o.nx * Nx + o.ny * Bx, o.nx * Ny + o.ny * By, o.nx * Nz + o.ny * Bz);
        uv.push(P.s[i], vacc[j]);
      }
    }
    const segs = m - 1; // loops repeat their first vertex at the end
    for (let q = 0; q < idx.length - 1; q++) {
      const r0 = vbase + q * m;
      const r1 = vbase + (q + 1) * m;
      for (let j = 0; j < segs; j++) {
        const a = r0 + j, b = r0 + j + 1, c = r1 + j, d = r1 + j + 1;
        index.push(a, b, c, b, d, c);
      }
    }
    vbase += idx.length * m;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

export { chains, thickOutline, SEG };
