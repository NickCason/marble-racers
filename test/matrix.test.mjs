// The material matrix (src/materials/matrix.js): every marble against every
// surface it can roll on. These fail the build when either side is missing
// something a pairing needs - a new marble material without a knock or a
// note, a new surface without a sound or a tone, a theme naming a surface
// nobody defined, a marble look the caustics don't know.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS } from '../src/marbles/physics.js';
import { MATERIAL_VOICE, VOICE_NAMES } from '../src/audio/sfx.js';
import { MARBLE_SIDE, MARBLE_FIELDS, SURFACES, SURFACE_FIELDS, TAG_SURFACE, TAG_PHYSICS, BEDS, pairing, surfaceOf, toneOf } from '../src/materials/matrix.js';
import { TRACK_THEMES } from '../src/render/themes.js';
import { SURFACES as LOOKS } from '../src/render/surfaces.js';
import { INTERIORS, PATTERNS, SKINS, fromSkin } from '../src/marbles/catalog.js';
import { opticsOf } from '../src/render/caustics.js';

const typeOk = (want, v) => {
  if (Array.isArray(want)) return want.includes(v);
  if (want === 'tone') return v === null || (Number.isInteger(v) && v >= 0 && v <= 0xffffff);
  return typeof v === want;
};

test('every marble material declares its whole side', () => {
  for (const k of Object.keys(MATERIALS)) {
    const v = MATERIAL_VOICE[k];
    assert.ok(v, `${k}: no knock (audio/sfx.js MATERIAL_VOICE)`);
    assert.ok(VOICE_NAMES.includes(v.voice), `${k}: knock voice '${v.voice}' doesn't exist`);
    for (const f of ['hard', 'weight']) assert.ok(typeof v[f] === 'number' && v[f] > 0, `${k}: voice.${f}`);
    const side = MARBLE_SIDE[k];
    assert.ok(side, `${k}: no entry in MARBLE_SIDE (materials/matrix.js)`);
    for (const [f, want] of Object.entries(MARBLE_FIELDS)) assert.ok(typeOk(want, side[f]), `${k}: MARBLE_SIDE.${f}`);
    for (const f of ['density', 'e', 'eBall', 'mu', 'crr', 'k', 'air']) assert.ok(Number.isFinite(MATERIALS[k][f]), `${k}: physics ${f}`);
  }
  // and nothing on the marble side for a material that doesn't exist
  for (const k of Object.keys(MARBLE_SIDE)) assert.ok(MATERIALS[k], `MARBLE_SIDE has '${k}', not a material`);
  for (const k of Object.keys(MATERIAL_VOICE)) assert.ok(MATERIALS[k], `MATERIAL_VOICE has '${k}', not a material`);
});

test('every surface declares its whole side', () => {
  for (const [id, s] of Object.entries(SURFACES)) {
    for (const [f, want] of Object.entries(SURFACE_FIELDS)) assert.ok(typeOk(want, s[f]), `surface ${id}: ${f} = ${s[f]}`);
    assert.ok(VOICE_NAMES.includes(s.knock), `surface ${id}: knock voice '${s.knock}' doesn't exist`);
    assert.ok(BEDS.includes(s.bed), `surface ${id}: no rolling bed '${s.bed}'`);
    for (const f of ['grip', 'bounce', 'drag']) assert.ok(s[f] > 0.3 && s[f] < 3, `surface ${id}: ${f} out of range`);
    for (const f of ['shine', 'clear']) assert.ok(s[f] >= 0 && s[f] <= 1, `surface ${id}: ${f} out of 0..1`);
  }
});

test('every pairing of marble and surface comes out sane', () => {
  const theme = TRACK_THEMES.toybox;
  for (const m of Object.keys(MATERIALS)) {
    for (const s of Object.keys(SURFACES)) {
      const p = pairing(m, s);
      assert.ok(p.e > 0 && p.e <= 0.98, `${m} on ${s}: bounce ${p.e}`);
      assert.ok(p.mu > 0 && Number.isFinite(p.mu), `${m} on ${s}: grip`);
      assert.ok(p.crr > 0 && Number.isFinite(p.crr), `${m} on ${s}: drag`);
      assert.ok(VOICE_NAMES.includes(p.knock) && VOICE_NAMES.includes(p.ring), `${m} on ${s}: voices`);
      const t = toneOf(s, theme, 3);
      for (const c of t) assert.ok(c >= 0 && c <= 1, `${m} on ${s}: tone`);
    }
  }
});

test('every contact tag is a surface, with physics', () => {
  for (const [tag, id] of Object.entries(TAG_SURFACE)) {
    assert.ok(SURFACES[id], `tag ${tag}: no surface '${id}'`);
    assert.ok(TAG_PHYSICS[tag], `tag ${tag}: no physics`);
  }
});

test('every track theme only names surfaces that exist, looks and all', () => {
  for (const [k, th] of Object.entries(TRACK_THEMES)) {
    for (const look of ['plastic', 'glass', 'metal', 'support', 'accent']) {
      for (let c = 0; c < (th.colors || [0]).length; c++) {
        const s = surfaceOf(look, th, c);
        assert.ok(SURFACES[s], `theme ${k}: ${look} is '${s}', not a surface`);
        // a textured surface needs its look (render/surfaces.js) too
        if (th.surfaces && !['plastic', 'glass', 'metal'].includes(s)) assert.ok(LOOKS[s], `theme ${k}: surface '${s}' has no look in render/surfaces.js`);
      }
    }
  }
});

test('every glass interior and pattern is a marble the light knows', () => {
  // glass: every interior focuses light (caustics)
  for (const id of Object.keys(INTERIORS)) {
    const o = opticsOf({ type: 'glass', colors: ['#ff0000', '#00ff00', '#0000ff'], tint: '#ffffff', inner: { id }, finish: {} });
    assert.ok(o.lens, `interior ${id}: no lens`);
    assert.ok(Number.isFinite(o.kind) && o.T && o.cols.length === 4, `interior ${id}: optics incomplete`);
  }
  // painted and metal: no lens, and a glow only when asked for
  for (const id of Object.keys(PATTERNS)) {
    const o = opticsOf({ type: 'solid', colors: ['#ff0000'], pattern: { id }, finish: {} });
    assert.ok(!o.lens && o.glow === 0, `pattern ${id}: unexpected optics`);
  }
  // every skin in the catalogue makes a marble whose material has a side
  for (const id of Object.keys(SKINS)) {
    const d = fromSkin(id, {}, 1);
    const mat = d.material || (d.type === 'glass' ? 'glass' : d.type === 'bricks' ? 'brick' : 'stone');
    assert.ok(MARBLE_SIDE[mat], `skin ${id}: material '${mat}' has no side`);
  }
});
