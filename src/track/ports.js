// Ports: how one piece meets the next. Every piece has a native kind (what
// it is: an open channel, a tube, a funnel, a drum...) and two ports, an
// inlet where marbles come in and an outlet where they leave, each with a
// cross-section family and its size. Where one piece's outlet meets the
// next one's inlet is a link; TRANSITIONS says how a link changes from one
// family to another (a tube opening into a channel gets tall walls to come
// down into, a channel flares into a funnel's rim...), and the track view
// draws a joint at every link in the theme's style (track/trackView.js).
//
// So a new kind of piece only has to say what its ports are, and it links
// to everything else; test/ports.test.mjs checks every link on generated
// tracks lines up, has a known transition, and melds: no edge meets a
// mismatched edge.

import { makeProfile } from '../physics/profile.js';

// cross-section families by profile kind (physics/profile.js)
export const FAMILY = { u: 'open', flat: 'open', v: 'open', half: 'open-round', tube: 'closed-round', rails: 'rails', hex: 'open-hex', hextube: 'closed-hex', box: 'closed-box' };

// the native kind of every piece type (channels: by their profile)
export const NATIVE = {
  channel: (p) => FAMILY[p.profile.kind] || 'open',
  revolution: (p) => (p.kind === 'bowl' ? 'bowl' : p.slime ? 'slime-tank' : 'funnel'),
  plinko: () => 'board',
  board: () => 'board',
  tumbler: () => 'drum',
  kickback: () => 'kickback',
  cannon: () => 'cannon',
  whirlpool: () => 'whirlpool',
  seesaw: () => 'seesaw',
  trampoline: () => 'trampoline',
  startplate: () => 'start',
  gap: () => 'air',
  gate: () => 'gate',
  posts: () => 'posts',
  paddles: () => 'paddles',
  pendulum: () => 'swing',
};

// from family -> to family: how the link is made
export const TRANSITIONS = {
  'closed-round>open': 'tall-walls',
  'closed-round>open-round': 'tall-walls',
  'closed-hex>open-hex': 'tall-walls',
  'open>closed-round': 'mouth',
  'open-round>closed-round': 'mouth',
  'open-hex>closed-hex': 'mouth',
  'open>open-round': 'morph',
  'open-round>open': 'morph',
  'open>closed-box': 'mouth',
  'closed-box>open': 'tall-walls',
  'open-round>closed-box': 'mouth',
  'closed-box>open-round': 'tall-walls',
  'rails>closed-box': 'mouth',
  'closed-round>closed-box': 'mouth',
  'closed-box>closed-round': 'mouth',
  'open>rails': 'morph',
  'rails>open': 'morph',
  'open-round>rails': 'morph',
  'rails>open-round': 'morph',
};

export function transition(from, to) {
  if (from === to) return 'weld';
  return TRANSITIONS[`${from}>${to}`] || 'hand-off'; // a special piece takes over
}

// a piece's port at its start ('in') or end ('out'): family, size, place.
// Every piece says its own (ports()): a channel its outline at each end, a
// board or drum the notch in its wall, a funnel its rim and its pipe, a jump
// the air.
export function portOf(p, end) {
  const nat = (NATIVE[p.type] || (() => p.type))(p);
  if (p.ports) {
    const q = p.ports()[end === 'in' ? 'in' : 'out'];
    const family = p.type === 'channel' ? FAMILY[q.kind] || 'open' : q.kind === 'pipe' ? 'closed-round' : q.kind === 'mouth' ? 'mouth' : nat;
    return { family, native: nat, h: 0, p: null, t: null, ...q };
  }
  return { family: nat, kind: nat, w: 0, h: 0, native: nat, p: null, t: null };
}

// Do two ends meet edge to edge? (test/ports.test.mjs holds every link to
// this.) Channels: the same outline (out of a tube: a channel as wide, as
// tall, round at the bottom; into one: a bell at least as wide as the
// chute, up to 1.4 wider than the tube). A chute into a notch (a board's
// top wall, a drum's end): just fits. A notch or a pipe into a chute: the
// chute as wide. Rims, edges and air: nothing meets, nothing to line up.
export function linkMatches(out, inn) {
  const free = new Set(['rim', 'edge', 'air', 'start']);
  if (free.has(out.kind) || free.has(inn.kind)) return { ok: true };
  if (out.kind === 'rails' || inn.kind === 'rails') return { ok: true };
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  if (out.prof && inn.prof) {
    const pe = out.prof, pb = inn.prof;
    if (pb.closed && pe.closed) return { ok: near(pe.w, pb.w, 0.06), why: 'closed into closed: widths differ' };
    if (pb.closed) return { ok: pb.w >= Math.min(pe.w, 99) - 0.06 || pb.w >= 3.5, why: 'bell mouth narrower than the chute' };
    // out of a closed piece the channel carries on as its lower half, split
    // open: as wide, walls up to at least its middle (a box: its walls on)
    if (pe.kind === 'box') return { ok: near(pe.w, pb.w, 0.06) && pb.h >= pe.h / 2 - 0.06, why: 'out of a tunnel: not as wide or tall' };
    if (pe.closed) {
      const round = pb.kind === 'half' || pb.kind === 'hex' || pb.kind === 'v' || (pb.kind === 'u' && pb.params.roundOK);
      return { ok: near(pe.w, pb.w, 0.06) && pb.h >= pe.h / 2 - 0.06 && round, why: 'out of a tube: not as wide, tall or round' };
    }
    return { ok: near(pe.w, pb.w, 0.06) && near(pe.h, pb.h, 0.1), why: 'open ends differ' };
  }
  if (out.prof && inn.kind === 'mouth') return { ok: out.prof.w <= inn.w + 0.1 && out.prof.w >= inn.w - 0.7, why: `chute ${out.prof.w.toFixed(2)} into a ${inn.w.toFixed(2)} notch` };
  if ((out.kind === 'mouth' || out.kind === 'pipe') && inn.prof) return { ok: near(out.w, inn.prof.w, out.kind === 'pipe' ? 0.2 : 0.6), why: `${out.kind} ${out.w.toFixed(2)} into a ${inn.prof.w.toFixed(2)} chute` };
  return { ok: true };
}

// every link down the route: [{i, a, b, out, in, how}]
export function linksOf(track) {
  const out = [];
  const r = track.route;
  for (let i = 0; i < r.length - 1; i++) {
    const a = r[i], b = r[i + 1];
    const po = portOf(a, 'out'), pi = portOf(b, 'in');
    out.push({ i, a, b, out: po, in: pi, how: transition(po.family, pi.family), meld: linkMatches(po, pi) });
  }
  return out;
}

// ---- melding -------------------------------------------------------------
// The shape a channel should start as, given the shape the piece before it
// ends as (pe) and its own (pb); null if they already match. The channel
// blends from it into its own over its first few units (track/channel.js
// meld), so the walls, floor and rims meet edge to edge:
//   out of a tube    a bottom as round as it and as wide, walls up to its
//                    middle (the tube split open along its length)
//   into a tube      a bell mouth as wide as the channel that feeds it
//   open into open   width, height and the bottom's roundness carried over
export function meldFrom(pe, pb) {
  if (!pe || !pb || pe.kind === 'rails' || pb.kind === 'rails') return null;
  const P = pb.params;
  const rfOf = (q) => (q.kind === 'half' ? q.w / 2 - 0.02 : q.kind === 'u' ? Math.min(q.params.rf ?? 0.45, q.params.roundOK ? q.w * 0.5 - 0.02 : q.w * 0.3, q.h * 0.9) : null);
  const same = pe.kind === pb.kind && Math.abs(pe.w - pb.w) < 0.05 && Math.abs(pe.h - pb.h) < 0.08 && (pb.kind !== 'u' || Math.abs(rfOf(pe) - rfOf(pb)) < 0.05);
  if (same) return null;
  if (pb.closed) {
    // into a tube: a bell mouth (or a closed shape as wide as the one before)
    const w = pe.closed ? pe.w : Math.max(pb.w, Math.min(pe.w, pb.w + 1.4));
    return Math.abs(w - pb.w) < 0.05 ? null : makeProfile(pb.kind, { ...P, w });
  }
  // out of a closed piece: its lower half carries on, split open - walls up
  // to its middle (or the channel's own, if taller)
  const mid = (q) => q.h / 2 + 0.05;
  if (pe.kind === 'box') {
    if (pb.kind === 'u') return makeProfile('u', { ...P, w: pe.w, h: Math.max(pb.h, mid(pe)), rf: pe.params.rf ?? 0.45 });
    if (pb.kind === 'half' || pb.kind === 'v' || pb.kind === 'hex') return makeProfile(pb.kind, { ...P, w: pe.w, h: Math.max(pb.h, mid(pe)) });
    return null;
  }
  if (pe.closed) {
    if (pb.kind === 'u') return makeProfile('u', { ...P, w: pe.w, h: Math.max(pb.h, mid(pe)), rf: pe.w / 2 - 0.02, roundOK: true });
    if (pb.kind === 'half') return makeProfile('half', { ...P, w: pe.w, h: Math.max(pb.h, mid(pe)) });
    if (pb.kind === 'hex') return makeProfile('hex', { ...P, w: pe.w, h: Math.max(pb.h, mid(pe)) });
    // (a vee as deep as the tube is round)
    if (pb.kind === 'v') return makeProfile('v', { ...P, w: pe.w, h: Math.max(pb.h, mid(pe)), d: pe.w * 0.45 });
    return null;
  }
  if (pb.kind === 'v') return makeProfile('v', { ...P, w: pe.w, h: pe.h });
  // open into open
  if (pb.kind === 'u' && (pe.kind === 'u' || pe.kind === 'half' || pe.kind === 'flat')) return makeProfile('u', { ...P, w: pe.w, h: pe.h, rf: rfOf(pe) ?? P.rf, roundOK: true });
  if (pb.kind === 'half' && (pe.kind === 'half' || pe.kind === 'u')) return makeProfile('half', { ...P, w: pe.w, h: pe.h });
  if (pb.kind === pe.kind) return makeProfile(pb.kind, { ...P, w: pe.w, h: pe.h });
  return null;
}

// how long a meld takes: long and gentle (a change in wall height reads as
// a swell, not a pinch), never more than half a short piece
export function meldLength(len) {
  return Math.max(0.8, Math.min(6, len * 0.5));
}
