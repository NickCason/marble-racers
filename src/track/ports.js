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
// tracks lines up and has a known transition.

// cross-section families by profile kind (physics/profile.js)
export const FAMILY = { u: 'open', flat: 'open', v: 'open', half: 'open-round', tube: 'closed-round', rails: 'rails', hex: 'open-hex', hextube: 'closed-hex' };

// the native kind of every piece type (channels: by their profile)
export const NATIVE = {
  channel: (p) => FAMILY[p.profile.kind] || 'open',
  revolution: (p) => (p.kind === 'bowl' ? 'bowl' : p.slime ? 'slime-tank' : 'funnel'),
  plinko: () => 'board',
  board: () => 'board',
  tumbler: () => 'drum',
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
  'open>rails': 'morph',
  'rails>open': 'morph',
  'open-round>rails': 'morph',
  'rails>open-round': 'morph',
};

export function transition(from, to) {
  if (from === to) return 'weld';
  return TRANSITIONS[`${from}>${to}`] || 'hand-off'; // a special piece takes over
}

// a piece's port at its start ('in') or end ('out'): family, size, place
export function portOf(p, end) {
  const nat = (NATIVE[p.type] || (() => p.type))(p);
  if (p.type === 'channel' && p.path) {
    const prof = p.profileAt ? p.profileAt(end === 'in' ? 0 : 1) : p.profile;
    const f = p.frameAtS(end === 'in' ? 0 : p.len);
    return { family: FAMILY[prof.kind] || 'open', kind: prof.kind, w: prof.w, h: prof.h, native: nat, p: [f.px, f.py, f.pz], t: [f.tx, f.ty, f.tz] };
  }
  return { family: nat, kind: nat, w: 0, h: 0, native: nat, p: null, t: null };
}

// every link down the route: [{i, a, b, out, in, how}]
export function linksOf(track) {
  const out = [];
  const r = track.route;
  for (let i = 0; i < r.length - 1; i++) {
    const a = r[i], b = r[i + 1];
    const po = portOf(a, 'out'), pi = portOf(b, 'in');
    out.push({ i, a, b, out: po, in: pi, how: transition(po.family, pi.family) });
  }
  return out;
}
