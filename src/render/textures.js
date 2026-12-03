// The baked surface textures (public/textures, made in Blender by
// tools/blender/bake_textures.py): loaded once, shared by every material
// that uses them. Loading starts on first use, so a scene that never shows
// wood never downloads it.

import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const TEX = new Map();

export function tex(file, srgb = false) {
  let t = TEX.get(file);
  if (!t) {
    t = loader.load(`./textures/${file}`, () => {
      for (const c of t.userData.copies) c.needsUpdate = true;
    });
    t.userData.copies = [];
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    TEX.set(file, t);
  }
  return t;
}

// the same picture at another scale (shares the image); it uploads once the
// picture has arrived
export function texAt(file, srgb, rx, ry = rx) {
  const base = tex(file, srgb);
  const t = new THREE.Texture();
  t.source = base.source;
  t.colorSpace = base.colorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = base.anisotropy;
  t.repeat.set(rx, ry);
  if (base.image) t.needsUpdate = true;
  else base.userData.copies.push(t);
  return t;
}
