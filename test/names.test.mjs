// The naming framework's rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FEATURES, trackName } from '../src/names/trackNames.js';
import { randomMarble, fromSkin, SKIN_ORDER } from '../src/marbles/catalog.js';
import { joinOK } from '../src/names/words.js';

test('every feature brings at least three naming strategies', () => {
  for (const [k, f] of Object.entries(FEATURES)) {
    assert.ok(f.strategies.length >= 3, `${k} has ${f.strategies.length}`);
    for (const key of ['adj', 'noun', 'verb']) assert.ok(f[key] && f[key].length >= 3, `${k}.${key}`);
  }
});

test('every obstacle the generator can build is in the naming registry', () => {
  const src = readFileSync(new URL('../src/track/generator.js', import.meta.url), 'utf8');
  const kinds = [...src.matchAll(/^  f_([a-zA-Z]+)\(\) \{/gm)].map((m) => m[1]).filter((k) => !['turnIn', 'helixDown'].includes(k));
  for (const k of kinds) assert.ok(FEATURES[k], `no naming entry for ${k}`);
});

test('track names fit on screen and never repeat a word', () => {
  for (let i = 0; i < 300; i++) {
    const feats = {};
    for (const k of Object.keys(FEATURES)) if ((i * 7 + k.length) % 3 === 0) feats[k] = 1 + (i % 2);
    const n = trackName('t' + i, { features: feats, scene: ['meadow', 'beach', 'snow', 'space', 'candy', 'desert'][i % 6], length: ['short', 'medium', 'long'][i % 3] });
    assert.ok(n.length > 2 && n.length <= 26, n);
    const ws = n.toLowerCase().split(/[\s-]+/);
    assert.equal(new Set(ws).size, ws.length, n);
  }
});

test('marble names: short, filled in, different across a field', () => {
  const taken = new Set();
  for (let i = 0; i < 24; i++) {
    const d = randomMarble('field' + i, taken);
    assert.ok(d.name && d.name.length <= 18, d.name);
    assert.ok(!taken.has(d.name), 'repeat ' + d.name);
    taken.add(d.name);
  }
  for (const k of SKIN_ORDER) assert.ok(fromSkin(k, {}, 3).name, k);
});

test('nothing rude across a compound join', () => {
  assert.equal(joinOK('Ass', 'ist'), true); // the whole of a curated word is fine
  assert.equal(joinOK('Gr', 'ass'), true);
  assert.equal(joinOK('Pa', 'ssword'), false);
  assert.equal(joinOK('Fizz', 'bolt'), true);
});
