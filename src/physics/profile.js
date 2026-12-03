// Track cross-sections ("profiles").
//
// A profile is a 2D shape in the track's own frame: x runs to the marble's
// right, y runs up from the floor at the centreline. It is a short list of
// primitives (line segments and circular arcs), each one the MID-SURFACE of a
// wall `t` thick, so the solid is every point within t/2 of a primitive.
//
// The physics asks one question of a profile: which primitives does a disc of
// radius r centred at (px, py) touch, and with what normal and depth? The
// renderer asks for the outline, sampled, to sweep into a mesh. Both come from
// the same primitives, so what you see is what the marble hits.

export const SEG = 0;
export const ARC = 1;

// One primitive. Arcs run counter-clockwise from a0 to a1 (a1 > a0).
function seg(ax, ay, bx, by) {
  return { type: SEG, ax, ay, bx, by, cx: 0, cy: 0, r: 0, a0: 0, a1: 0 };
}
function arc(cx, cy, r, a0, a1) {
  return { type: ARC, ax: 0, ay: 0, bx: 0, by: 0, cx, cy, r, a0, a1 };
}

const TAU = Math.PI * 2;

// Profile kinds and their parameters (all in world units; a standard marble
// has radius 0.5):
//   u      flat floor, rounded corners, straight walls   {w, h, rf}
//   half   round-bottomed channel (half pipe + walls)    {w, h}
//   tube   closed round pipe                             {w}
//   rails  two rails the marble rides between + guards   {w, h, g, rr}
//   flat   wide tray with low lips                       {w, h}
//   v      V groove                                       {w, h}
// `t` is the wall thickness for every kind.
// A track style can swap the shapes of a whole track: honey mode makes
// every channel a hexagon (open ones and closed tubes). Set while a track is
// generated (track/generator.js), then put back.
let STYLE = null;
const STYLES = {
  honey: { u: 'hex', half: 'hex', flat: 'hex', v: 'hex', tube: 'hextube', box: 'hextube' },
};
export function setProfileStyle(style) {
  STYLE = (style && STYLES[style]) || null;
}

export function makeProfile(kind, p) {
  if (STYLE && STYLE[kind]) kind = STYLE[kind];
  const t = p.t ?? 0.14;
  const prims = [];
  const w = p.w;
  // a tube's height is its diameter (the physics culls contacts above h);
  // a hexagonal tube's is twice its apothem
  const h = kind === 'tube' ? w : kind === 'hextube' ? w * 0.8660254 : p.h ?? 1.0;
  switch (kind) {
    case 'hex': {
      // the bottom half of a hexagon standing on a flat: a flat floor, walls
      // leaning out at 60 degrees to the widest point, then leaning back in
      // up to the rim (w across at the widest)
      const R = w / 2, a = R * 0.8660254;
      const top = Math.min(h, 2 * a - 0.05);
      // always five pieces (a blend from short walls to tall ones keeps
      // the same outline): tall walls bend at the widest point, short ones
      // are split halfway up
      const x = (y) => (y <= a ? R / 2 + (R / 2) * (y / a) : R - (R / 2) * ((y - a) / a));
      const ym = top > a ? a : top / 2;
      prims.push(seg(-x(top), top, -x(ym), ym));
      prims.push(seg(-x(ym), ym, -R / 2, 0));
      prims.push(seg(-R / 2, 0, R / 2, 0));
      prims.push(seg(R / 2, 0, x(ym), ym));
      prims.push(seg(x(ym), ym, x(top), top));
      break;
    }
    case 'box': {
      // a closed glass tunnel, square: a channel with a roof (the knockout's)
      const rf = Math.min(p.rf ?? 0.45, w * 0.3, h * 0.45);
      const x = w / 2;
      prims.push(seg(-x, h - rf, -x, rf));
      prims.push(arc(-x + rf, rf, rf, Math.PI, Math.PI * 1.5));
      prims.push(seg(-x + rf, 0, x - rf, 0));
      prims.push(arc(x - rf, rf, rf, Math.PI * 1.5, TAU));
      prims.push(seg(x, rf, x, h - rf));
      prims.push(arc(x - rf, h - rf, rf, 0, Math.PI * 0.5));
      prims.push(seg(x - rf, h, -x + rf, h));
      prims.push(arc(-x + rf, h - rf, rf, Math.PI * 0.5, Math.PI));
      break;
    }
    case 'hextube': {
      // a closed hexagonal pipe on a flat, floor at y = 0
      const R = w / 2, a = R * 0.8660254;
      const pts = [[-R / 2, 0], [R / 2, 0], [R, a], [R / 2, 2 * a], [-R / 2, 2 * a], [-R, a], [-R / 2, 0]];
      for (let i = 0; i < pts.length - 1; i++) prims.push(seg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
      break;
    }
    case 'u': {
      // (roundOK: as round as a half-tube, where a channel takes over from
      // a tube - track/ports.js meldFrom)
      const rf = Math.min(p.rf ?? 0.45, p.roundOK ? w * 0.5 - 0.02 : w * 0.3, h * 0.9);
      const x = w / 2;
      prims.push(seg(-x, h, -x, rf)); // left wall (top to bottom)
      prims.push(arc(-x + rf, rf, rf, Math.PI, Math.PI * 1.5)); // left corner
      prims.push(seg(-x + rf, 0, x - rf, 0)); // floor
      prims.push(arc(x - rf, rf, rf, Math.PI * 1.5, TAU)); // right corner
      prims.push(seg(x, rf, x, h)); // right wall
      break;
    }
    case 'half': {
      const R = w / 2;
      prims.push(seg(-R, h, -R, R)); // left wall
      prims.push(arc(0, R, R, Math.PI, TAU)); // round bottom
      prims.push(seg(R, R, R, h)); // right wall
      break;
    }
    case 'tube': {
      const R = w / 2;
      prims.push(arc(0, R, R, -Math.PI, Math.PI)); // closed pipe, floor at y=0
      break;
    }
    case 'rails': {
      // Two running rails the marble rests between, plus a cage of guard
      // rails up each side, spaced so even a mini marble can't slip between.
      // g = half the gap between the running rails' centres.
      const g = p.g ?? 0.36;
      const rr = p.rr ?? 0.07;
      const gw = w / 2;
      prims.push(arc(-g, 0, rr, -Math.PI, Math.PI));
      prims.push(arc(g, 0, rr, -Math.PI, Math.PI));
      // guard positions for a 2.6-wide track; every gap between neighbouring
      // rails is under a mini marble's diameter (0.72)
      const guards = [[0.78, 0.3], [1.05, 0.72], [1.12, 1.15]];
      const sx = gw / 1.3;
      for (const [gx0, fy] of guards) {
        const gx = gx0 * sx;
        prims.push(arc(-gx, fy * h, rr, -Math.PI, Math.PI));
        prims.push(arc(gx, fy * h, rr, -Math.PI, Math.PI));
      }
      break;
    }
    case 'flat': {
      const x = w / 2;
      const rf = Math.min(0.3, h * 0.8);
      prims.push(seg(-x, h, -x, rf));
      prims.push(arc(-x + rf, rf, rf, Math.PI, Math.PI * 1.5));
      prims.push(seg(-x + rf, 0, x - rf, 0));
      prims.push(arc(x - rf, rf, rf, Math.PI * 1.5, TAU));
      prims.push(seg(x, rf, x, h));
      break;
    }
    case 'v': {
      const x = w / 2;
      const d = p.d ?? 0.6;
      prims.push(seg(-x, h, -x, d));
      prims.push(seg(-x, d, 0, 0));
      prims.push(seg(0, 0, x, d));
      prims.push(seg(x, d, x, h));
      break;
    }
    default:
      throw new Error('unknown profile ' + kind);
  }
  // The floor sits at y = 0 on the mid-surface; lift everything by t/2 so the
  // SURFACE the marble rolls on is at y = 0 (the centreline).
  for (const q of prims) {
    q.ay += t / 2; q.by += t / 2; q.cy += t / 2;
  }
  // one-sided walls: anything whose centre is inside the channel's outline
  // is always pushed further in (never out through a wall it's crossed)
  const oneSided = kind !== 'rails';
  return { kind, t, w, h, prims, closed: kind === 'tube' || kind === 'hextube' || kind === 'box', oneSided, params: { ...p, t } };
}

// Lerp two profiles of the same kind (used for flared catchers and
// open-to-tube transitions).
export function lerpProfile(a, b, f) {
  if (a.kind !== b.kind) return f < 0.5 ? a : b;
  const p = {};
  for (const k of Object.keys(a.params)) {
    const va = a.params[k];
    const vb = b.params[k] ?? va;
    p[k] = typeof va === 'number' ? va + (vb - va) * f : va;
  }
  return makeProfile(a.kind, p);
}

// Contacts of a disc (radius r, centre px,py) with the profile. Writes
// (nx, ny, depth) triples into `out` (a Float64Array) for each primitive it
// overlaps; normals point from the wall toward the disc centre. Returns the
// number of contacts (at most out.length / 3).
export function profileContacts(prof, px, py, r, out) {
  const max = (out.length / 3) | 0;
  const reach = r + prof.t / 2;
  let n = 0;
  const prims = prof.prims;
  // inside the outline? then walls are one-sided: segments push along their
  // left (inside) normal, arcs toward their centre
  const inside = prof.oneSided && Math.abs(px) < prof.w / 2 && py > -0.15 && py < prof.h;
  for (let i = 0; i < prims.length; i++) {
    const q = prims[i];
    let qx, qy; // closest point on the primitive
    if (q.type === SEG) {
      const ex = q.bx - q.ax;
      const ey = q.by - q.ay;
      const ll = ex * ex + ey * ey;
      let u = ll > 0 ? ((px - q.ax) * ex + (py - q.ay) * ey) / ll : 0;
      if (inside && u >= 0 && u <= 1) {
        const l = Math.sqrt(ll);
        const nx = -ey / l, ny = ex / l;
        const ds = (px - q.ax) * nx + (py - q.ay) * ny;
        if (ds < reach && n < max) {
          out[n * 3] = nx;
          out[n * 3 + 1] = ny;
          out[n * 3 + 2] = reach - ds;
          n++;
        }
        continue;
      }
      if (u < 0) u = 0;
      else if (u > 1) u = 1;
      qx = q.ax + ex * u;
      qy = q.ay + ey * u;
    } else {
      const dx = px - q.cx;
      const dy = py - q.cy;
      let a = Math.atan2(dy, dx);
      // bring a into [a0, a0 + 2pi)
      while (a < q.a0) a += TAU;
      while (a >= q.a0 + TAU) a -= TAU;
      if (a <= q.a1) {
        const d = Math.hypot(dx, dy) || 1e-9;
        if (inside) {
          const ds = q.r - d; // distance in from the arc toward its centre
          if (ds < reach && n < max) {
            out[n * 3] = -dx / d;
            out[n * 3 + 1] = -dy / d;
            out[n * 3 + 2] = reach - ds;
            n++;
          }
          continue;
        }
        qx = q.cx + (dx / d) * q.r;
        qy = q.cy + (dy / d) * q.r;
      } else {
        // nearer end of the arc
        const e0x = q.cx + Math.cos(q.a0) * q.r;
        const e0y = q.cy + Math.sin(q.a0) * q.r;
        const e1x = q.cx + Math.cos(q.a1) * q.r;
        const e1y = q.cy + Math.sin(q.a1) * q.r;
        const d0 = (px - e0x) ** 2 + (py - e0y) ** 2;
        const d1 = (px - e1x) ** 2 + (py - e1y) ** 2;
        if (d0 < d1) { qx = e0x; qy = e0y; } else { qx = e1x; qy = e1y; }
      }
    }
    const dx = px - qx;
    const dy = py - qy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= reach * reach) continue;
    const d = Math.sqrt(d2);
    let nx, ny;
    if (d > 1e-9) {
      nx = dx / d;
      ny = dy / d;
    } else {
      nx = 0;
      ny = 1;
    }
    if (n < max) {
      out[n * 3] = nx;
      out[n * 3 + 1] = ny;
      out[n * 3 + 2] = reach - d;
      n++;
    }
  }
  return n;
}

// The outline of each primitive's mid-surface as 2D points, for rendering.
// Returns [{pts:[[x,y]...], nrm:[[nx,ny]...], closed}] - normals point to the
// primitive's left (for segments) or outward (arcs); the mesher offsets both
// ways by t/2.
export function profileOutline(prof, arcSteps = 10) {
  const out = [];
  for (const q of prof.prims) {
    if (q.type === SEG) {
      const ex = q.bx - q.ax;
      const ey = q.by - q.ay;
      const l = Math.hypot(ex, ey) || 1;
      const nx = -ey / l;
      const ny = ex / l;
      out.push({ pts: [[q.ax, q.ay], [q.bx, q.by]], nrm: [[nx, ny], [nx, ny]], closed: false, arc: false, prim: q });
    } else {
      const full = q.a1 - q.a0 >= TAU - 1e-6;
      const span = q.a1 - q.a0;
      // step count depends on the span only, so lerped profiles keep the
      // same topology
      const steps = Math.max(3, Math.ceil(arcSteps * (span / Math.PI)));
      const pts = [];
      const nrm = [];
      const N = full ? steps : steps + 1;
      for (let i = 0; i < N; i++) {
        const a = q.a0 + (span * i) / steps;
        const c = Math.cos(a);
        const s = Math.sin(a);
        pts.push([q.cx + c * q.r, q.cy + s * q.r]);
        nrm.push([c, s]);
      }
      out.push({ pts, nrm, closed: full, arc: true, prim: q });
    }
  }
  return out;
}
