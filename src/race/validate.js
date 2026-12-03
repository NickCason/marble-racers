// Race test marbles on a freshly generated track before anyone sees it.
// A track passes if every test marble finishes, nobody needs carrying back
// more than once, and the winning time is in range.

import { World } from '../physics/world.js';
import { generateTrack } from '../track/generator.js';
import { Race } from './race.js';
import { RNG } from '../rng.js';

export const TEST_FIELD = [
  { name: 'Glassy', material: 'glass', size: 'std' },
  { name: 'Steelie', material: 'steel', size: 'std' },
  { name: 'Bouncer', material: 'rubber', size: 'std' },
  { name: 'Woody', material: 'wood', size: 'big' },
  { name: 'Bricky', material: 'brick', size: 'mini' },
  { name: 'Bubble', material: 'shell', size: 'std' },
  { name: 'Boulder', material: 'stone', size: 'mega' },
  { name: 'Pebble', material: 'crystal', size: 'small' },
];

// Run one headless race; returns stats.
export function testRace(seed, opts = {}, field = TEST_FIELD) {
  const world = new World();
  let track;
  try {
    track = generateTrack(world, seed, { ...opts, racers: Math.max(opts.racers ?? 12, field.length) });
  } catch (e) {
    return { ok: false, why: 'gen: ' + e.message, seed };
  }
  const rr = new RNG('race:' + seed);
  const race = new Race(world, track, field, { maxTime: opts.maxTime ?? 240, afterWinner: 60, rand: () => rr.float(0, 1) });
  // settle on the grid, then go
  for (let i = 0; i < 120; i++) world.step();
  race.go();
  const dt = world.dt;
  let frames = 0;
  while (race.state === 'running') {
    world.step();
    race.afterStep(dt);
    if (++frames % 4 === 0) race.update(dt * 4);
  }
  const rescues = race.racers.reduce((a, r) => a + r.rescues, 0);
  const nudges = race.racers.reduce((a, r) => a + r.nudges, 0);
  const finished = race.racers.filter((r) => r.finished).length;
  const times = race.racers.filter((r) => r.finished).map((r) => r.finishTime).sort((a, b) => a - b);
  const res = {
    seed,
    name: track.name,
    length: track.length,
    pieces: track.route.length,
    finished,
    of: race.racers.length,
    rescues,
    nudges,
    win: times[0] || 0,
    last: times[times.length - 1] || 0,
    log: track.log,
    who: race.racers.map((r) => ({ name: r.name, place: r.place, t: r.finished ? +r.finishTime.toFixed(2) : null, rescues: r.rescues, nudges: r.nudges, at: r.finished ? null : +r.progress.toFixed(1) })),
    rescueAt: race.events.filter((e) => e.type === 'rescue').map((e) => `${e.racer.name}@${e.at.toFixed(0)}t${e.t.toFixed(0)}:${e.why}:${featureAt(track, e.at)}`),
    track,
  };
  const lim = { short: [20, 120], medium: [30, 170], long: [40, 240] }[opts.length || 'medium'];
  res.ok = finished === race.racers.length && rescues <= 1 && res.win >= lim[0] && res.win <= lim[1];
  if (!res.ok) res.why = finished < race.racers.length ? 'dnf' : rescues > 1 ? 'rescues' : 'time';
  return res;
}

function featureAt(track, s) {
  const i = track.pieceIndexAt(s);
  const p = track.route[i];
  return `${p.type}/${p.kind}${p.profile ? '(' + p.profile.kind + ')' : ''}#${i}`;
}

// Generate until a track passes (seed, seed~1, seed~2, ...).
export function validTrack(seed, opts = {}, tries = 8, onTry = null) {
  let last = null;
  for (let i = 0; i < tries; i++) {
    const s = i === 0 ? String(seed) : `${seed}~${i}`;
    if (onTry) onTry(s, i);
    const r = testRace(s, opts);
    if (r.ok) return { seed: s, result: r, tries: i + 1 };
    last = r;
  }
  return { seed: null, result: last, tries };
}
