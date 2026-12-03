// Odd marbles (render/oddMarbles.js): every one builds, fits its ball,
// lights up the way it should, and races on a material that has all it
// needs (the material matrix covers the rest).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SKINS, ODD_KINDS, ODD_DEFAULTS, fromSkin } from '../src/marbles/catalog.js';
import { MATERIALS, ballProps } from '../src/marbles/physics.js';
import { buildOdd } from '../src/render/oddMarbles.js';
import { opticsOf } from '../src/render/caustics.js';

const oddSkins = Object.keys(SKINS).filter((k) => SKINS[k].type === 'odd');

test('every odd kind has a skin, defaults and knobs', () => {
  for (const [kind] of ODD_KINDS) {
    assert.ok(ODD_DEFAULTS[kind], `${kind}: no defaults`);
    assert.ok(oddSkins.some((k) => SKINS[k].odd.kind === kind), `${kind}: no skin`);
  }
});

test('every odd skin builds, and fits its ball', () => {
  const v = new THREE.Vector3();
  for (const k of oddSkins) {
    const d = fromSkin(k, {}, 5);
    const o = buildOdd(d);
    assert.equal(o.kind, d.odd.kind, `${k}: built as ${o.kind}`);
    o.root.updateMatrixWorld(true);
    let reach = 0, verts = 0;
    o.root.traverse((m) => {
      if (!m.isMesh) return;
      const p = m.geometry.attributes.position;
      verts += p.count;
      for (let i = 0; i < p.count; i++) reach = Math.max(reach, v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).length());
    });
    // (a die's corners stand a little proud: it tumbles)
    assert.ok(reach > 0.9 && reach < (d.odd.kind === 'dice' ? 1.12 : 1.04), `${k}: reaches ${reach.toFixed(3)} of its radius`);
    assert.ok(verts < 60000, `${k}: ${verts} vertices`);
    o.dispose();
  }
});

test('odd marbles light up as they should', () => {
  for (const k of oddSkins) {
    const d = fromSkin(k, {}, 5);
    const o = opticsOf(d);
    if (d.odd.kind === 'disco') assert.ok(o.disco && Math.abs(o.rows) >= 8 && Math.abs(o.rows) <= 22, `${k}: disco light`);
    else if (d.odd.kind === 'jelly') assert.ok(o.lens && o.frost === 1 && o.T, `${k}: jelly light`);
    else assert.ok(!o.lens && !o.disco, `${k}: unexpected light`);
  }
});

test('a material for one kind of odd marble belongs to a real kind', () => {
  const kinds = new Set(ODD_KINDS.map(([k]) => k));
  for (const [id, m] of Object.entries(MATERIALS)) if (m.only) assert.ok(kinds.has(m.only), `${id}: only for '${m.only}'`);
  // and only the hamster runs on by itself
  for (const k of oddSkins) {
    const d = fromSkin(k, {}, 5);
    assert.equal(ballProps(d).drive > 0, d.odd.kind === 'hamster', `${k}: drive`);
  }
});
