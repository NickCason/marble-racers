import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validTrack } from '../src/race/validate.js';

// every seed must end up with a track all the test marbles can finish
test('random seeds give finishable tracks', () => {
  for (const seed of ['ci-a', 'ci-b', 'ci-c']) {
    const r = validTrack(seed, { length: 'medium' }, 10);
    assert.ok(r.seed, `${seed}: no valid track in ${r.tries} tries (${r.result && r.result.why})`);
    assert.equal(r.result.finished, r.result.of);
  }
});

test('the same seed builds the same track', () => {
  const a = validTrack('same', {}, 4);
  const b = validTrack('same', {}, 4);
  assert.equal(a.seed, b.seed);
  assert.equal(a.result.length, b.result.length);
  assert.equal(a.result.name, b.result.name);
});
