// Dev only (not in the game): test benches built in the studio scene, for
// tools/causticlab.mjs. Loaded by the tool through the dev server.

import * as THREE from 'three';
import { fromSkin } from './marbles/catalog.js';
import { MarbleView } from './render/marbleView.js';
import { withCutaway } from './render/trackView.js';
import { SKIES } from './render/env.js';

// Glass marbles resting in a row on a flat board of track plastic.
// view: 'shade' (on the shadow side, looking back toward the sun) or 'top'.
export function causticLab(game, o = {}) {
  const st = game.studio;
  game.app.setStage(st);
  st.clear();
  st.mode = 'lab';
  const env = st.env;
  if (o.sky && SKIES[o.sky]) {
    const k = SKIES[o.sky];
    env.sunDir.set(...k.sunDir).normalize();
    env.sun.color.set(k.sun);
    env.sun.intensity = k.sunI;
  }
  if (o.sunDir) env.sunDir.set(...o.sunDir).normalize();
  env.follow(new THREE.Vector3(0, 0, 0), 14);
  const skins = o.skins || ['clearie', 'ink', 'catseye', 'swirl', 'frosted', 'galaxy'];
  const n = skins.length;
  const gap = o.gap || 1.7;
  const top = 0.3;
  if (!st._labBoard) {
    st._labBoard = new THREE.Mesh(new THREE.BoxGeometry(1, 0.3, 1), withCutaway(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.18 })));
    st._labBoard.receiveShadow = true;
    st._labBoard.castShadow = true;
    st.scene.add(st._labBoard);
  }
  const bd = st._labBoard;
  bd.visible = true;
  bd.material.color.set(o.board || '#f4f1ea');
  bd.scale.set(n * gap + 2, 1, 5);
  bd.position.set(0, top - 0.15, 0);
  const R = o.r || 0.5;
  skins.forEach((s, i) => {
    // 'plain': clear, colourless glass with nothing inside; 'tint:#hex': plain in a tint
    let def;
    if (s === 'plain' || s.startsWith('tint')) {
      def = fromSkin('clearie', { name: s }, i + 3);
      def.inner = { id: 'none', scale: 1, density: 1, twist: 0 };
      def.tint = s.startsWith('tint') ? s.slice(4) : '#ffffff';
    } else def = fromSkin(s, { name: s }, i + 3);
    const v = new MarbleView(def, env);
    v.setRadius(R);
    const lift = o.lift || 0;
    v.object.position.set((i - (n - 1) / 2) * gap, top + R + lift, 0);
    v.baseY = v.object.position.y;
    v.floorY = top;
    if (o.turn) v.mesh.rotation.set(o.turn[0], o.turn[1] + i * 0.7, o.turn[2] || 0);
    st.group.add(v.object);
    st.views.push(v);
  });
  st._frame = null;
  const L = env.sunDir;
  const h = Math.hypot(L.x, L.z) || 1;
  const sx = -(L.x / h), sz = -(L.z / h); // the way shadows fall
  if (o.view === 'top') {
    st.camWantPos.set(sx * 0.8, 7.5 + n * 0.4, sz * 0.8 + 1.4);
    st.camWantLook.set(sx * 0.8, top, sz * 0.8);
  } else {
    // stand where the light lands, beyond the row, looking back up the light
    const d = o.dist || 5.5;
    st.camWantPos.set(sx * d, top + d * 0.75, sz * d);
    st.camWantLook.set(sx * 0.5, top + 0.2, sz * 0.5);
  }
  st.camPos.copy(st.camWantPos);
  st.camLook.copy(st.camWantLook);
  return { sun: L.toArray().map((x) => +x.toFixed(2)), n };
}

export function labOff(game) {
  const st = game.studio;
  if (st._labBoard) st._labBoard.visible = false;
}

// the game's own copy of the caustic uniforms (a page-level import would
// load a second copy of the module under the dev server)
export { LENS } from './render/caustics.js';
