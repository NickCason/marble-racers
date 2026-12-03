// Ports (src/track/ports.js): every piece meets the next through typed
// ports. On generated tracks - ordinary and honeycomb - every link between
// two channels must line up, and every change of family between channels
// must be a known transition (a special piece may take over: 'hand-off').
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { linksOf, NATIVE, FAMILY } from '../src/track/ports.js';

const tracks = [];
for (const honey of [false, true]) {
  for (let i = 0; i < 6; i++) {
    try {
      tracks.push({ name: (honey ? 'honey ' : '') + 'pt' + i, t: generateTrack(new World(), 'pt' + i, { length: 'medium', racers: 12, honey }) });
    } catch (e) {
      // a seed the generator gives up on is the validator's business
    }
  }
}

test('generated some tracks of both kinds', () => {
  assert.ok(tracks.filter((x) => x.t.honey).length >= 3);
  assert.ok(tracks.filter((x) => !x.t.honey).length >= 3);
});

test('every piece has a native kind and ports', () => {
  for (const { name, t } of tracks) {
    for (const p of t.route) {
      assert.ok(NATIVE[p.type], `${name}: no native kind for a ${p.type}`);
      if (p.type === 'channel') assert.ok(FAMILY[p.profile.kind], `${name}: no family for profile ${p.profile.kind}`);
    }
  }
});

test('channel links line up and change family only by a known transition', () => {
  for (const { name, t } of tracks) {
    for (const L of linksOf(t)) {
      if (L.a.type !== 'channel' || L.b.type !== 'channel') continue;
      const d = Math.hypot(L.out.p[0] - L.in.p[0], L.out.p[1] - L.in.p[1], L.out.p[2] - L.in.p[2]);
      assert.ok(d < 0.35, `${name} link ${L.i}: ends ${d.toFixed(2)} apart`);
      assert.notEqual(L.how, 'hand-off', `${name} link ${L.i}: ${L.out.family} -> ${L.in.family} has no transition`);
    }
  }
});

test('honeycomb tracks are hexagons all through', () => {
  for (const { name, t } of tracks) {
    if (!t.honey) continue;
    for (const p of t.route) if (p.type === 'channel') assert.ok(['hex', 'hextube'].includes(p.profile.kind), `${name}: a ${p.profile.kind} channel`);
  }
});

test('every piece says its native kind and its ports', () => {
  for (const { name, t } of tracks) {
    for (const p of t.route) {
      assert.equal(typeof p.ports, 'function', `${name}: a ${p.type} has no ports()`);
      const q = p.ports();
      assert.ok(q.in && q.out && q.in.kind && q.out.kind, `${name}: a ${p.type}'s ports are incomplete`);
    }
  }
});

test('every link melds: no edge meets a mismatched edge', () => {
  const bad = [];
  for (const { name, t } of tracks) {
    for (const L of linksOf(t)) {
      if (!L.meld.ok) bad.push(`${name} link ${L.i} (${L.a.type} ${L.out.kind} -> ${L.b.type} ${L.in.kind}): ${L.meld.why}`);
    }
  }
  assert.deepEqual(bad, []);
});
