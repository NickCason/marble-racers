// Textured track surfaces: real wood and brushed metal from the baked
// textures (render/textures.js). On a channel the grain runs along the path
// (its uv: arc length, distance round the profile), the way a bent-wood rail
// would be made; on a piece without uvs (bowls, boards, posts) the texture is
// projected from the three axes and blended by the surface's facing
// (triplanar), like a part carved from a block.
//
// Each surface keeps the track's hologram cutaway and takes the glass
// marbles' caustics, like the plastic does.

import * as THREE from 'three';
import { CUT, HOLO_PARS } from './holo.js';
import { injectCaustics } from './caustics.js';
import { tex } from './textures.js';

// tile: world units the texture spans [along the grain, across it]
export const SURFACES = {
  maple: { tex: 'maple', tint: 0xffe9cf, tile: [7, 2.8], normal: 0.7, clearcoat: 0.6, ccRough: 0.14 },
  walnut: { tex: 'walnut', tint: 0xffffff, tile: [7, 2.8], normal: 0.6, clearcoat: 0.8, ccRough: 0.1 },
  cherry: { tex: 'maple', tint: 0xd98a62, tile: [6, 2.4], normal: 0.6, clearcoat: 0.8, ccRough: 0.1 },
  oak: { tex: 'maple', tint: 0xe6b878, tile: [8, 3.2], normal: 0.75, clearcoat: 0.6, ccRough: 0.16 },
  steel: { metal: 0xc6cbd3, rough: 0.3, tile: [5, 0.5], normal: 0.35 },
  brass: { metal: 0xd9a74e, rough: 0.34, tile: [5, 0.5], normal: 0.3 },
};

const PARS = /* glsl */ `
uniform mat3 normalMatrix; // (three sets it for the vertex shader; the projected normals need it here too)
uniform vec2 uTile;
varying vec2 vSurfUv;
varying vec3 vSurfW;
varying vec3 vSurfN;
vec3 triWeights(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }
// grain along x on top and front faces, along z on the sides
vec2 triX(vec3 p) { return vec2(p.z / uTile.x, p.y / uTile.y); }
vec2 triY(vec3 p) { return vec2(p.x / uTile.x, p.z / uTile.y); }
vec2 triZ(vec3 p) { return vec2(p.x / uTile.x, p.y / uTile.y); }
vec4 triTex(sampler2D t, vec3 p, vec3 w) {
  return texture(t, triX(p)) * w.x + texture(t, triY(p)) * w.y + texture(t, triZ(p)) * w.z;
}
// tangent-space normals from three projections, blended (whiteout)
vec3 triNormal(sampler2D t, vec3 p, vec3 N, vec3 w, float k) {
  vec3 a = texture(t, triX(p)).xyz * 2.0 - 1.0;
  vec3 b = texture(t, triY(p)).xyz * 2.0 - 1.0;
  vec3 c = texture(t, triZ(p)).xyz * 2.0 - 1.0;
  a.xy *= k; b.xy *= k; c.xy *= k;
  a = vec3(a.xy + N.zy, abs(a.z) * N.x);
  b = vec3(b.xy + N.xz, abs(b.z) * N.y);
  c = vec3(c.xy + N.xy, abs(c.z) * N.z);
  return normalize(a.zyx * w.x + b.xzy * w.y + c.xyz * w.z);
}
`;

function patch(sh, tri, hasMap) {
  Object.assign(sh.uniforms, CUT);
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vSurfUv;\nvarying vec3 vSurfW;\nvarying vec3 vSurfN;\nvarying vec3 vCutWorld;')
    .replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vSurfUv = uv;
      {
        // the part's own space (so a turning paddle carries its grain with
        // it); track parts are mostly built in world space anyway
        vec4 sw4 = vec4(transformed, 1.0);
        vec3 sn3 = objectNormal;
        #ifdef USE_INSTANCING
          sw4 = instanceMatrix * sw4;
          sn3 = mat3(instanceMatrix) * sn3;
        #endif
        vSurfW = sw4.xyz;
        vSurfN = normalize(sn3);
        vCutWorld = (modelMatrix * sw4).xyz;
      }`,
    );
  let fs = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vCutWorld;\n' + HOLO_PARS + PARS)
    .replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
      float holoKv = holoK(vCutWorld);
      if (holoDiscard(vCutWorld, holoKv)) discard;
      // (a little drift with position, so pieces don't all start the same)
      vec2 sUv = (vSurfUv + vec2(vSurfW.x * 0.13 + vSurfW.z * 0.07, vSurfW.y * 0.05)) / uTile;
      vec3 sN = normalize(vSurfN);
      vec3 sW = triWeights(sN);`,
    )
    .replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
      if (holoKv > 0.02) gl_FragColor.rgb = holoColor(gl_FragColor.rgb, vCutWorld, inverseTransformDirection(normal, viewMatrix), normalize(cameraPosition - vCutWorld), holoKv);`,
    );
  if (tri) {
    if (hasMap) fs = fs.replace('#include <map_fragment>', 'diffuseColor *= triTex(map, vSurfW, sW);');
    fs = fs
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * triTex(roughnessMap, vSurfW, sW).g;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normalMatrix * triNormal(normalMap, vSurfW, sN, sW, normalScale.x));');
  } else {
    if (hasMap) fs = fs.replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, sUv )'));
    fs = fs
      .replace('#include <roughnessmap_fragment>', THREE.ShaderChunk.roughnessmap_fragment.replace('texture2D( roughnessMap, vRoughnessMapUv )', 'texture2D( roughnessMap, sUv )'))
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replaceAll('vNormalMapUv', 'sUv'))
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv )', 'texture2D( normalMap, sUv )'));
  }
  sh.fragmentShader = fs;
  injectCaustics(sh);
}

// one surface as a material; tri: projected (for geometry without path uvs)
export function surfaceMaterial(name, tri = false) {
  const S = SURFACES[name] || SURFACES.maple;
  const metal = S.metal !== undefined;
  const m = new THREE.MeshPhysicalMaterial(
    metal
      ? {
          color: S.metal,
          metalness: 1,
          roughness: S.rough / 0.26, // the brushed map averages ~0.26

          roughnessMap: tex('steel_rough.jpg'),
          normalMap: tex('steel_normal.jpg'),
          normalScale: new THREE.Vector2(S.normal, S.normal),
        }
      : {
          color: S.tint,
          map: tex(`${S.tex}_albedo.jpg`, true),
          normalMap: tex(`${S.tex}_normal.jpg`),
          normalScale: new THREE.Vector2(S.normal, S.normal),
          roughnessMap: tex(`${S.tex}_rough.jpg`),
          roughness: 1,
          clearcoat: S.clearcoat,
          clearcoatRoughness: S.ccRough,
        },
  );
  const tile = new THREE.Vector2(S.tile[0], S.tile[1]);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTile = { value: tile };
    patch(sh, tri, !metal);
  };
  m.customProgramCacheKey = () => `surface:${metal ? 'metal' : 'wood'}:${tri ? 'tri' : 'uv'}`;
  m.userData.surface = name;
  return m;
}

// a pair: along-the-path for channels, projected for everything else (the
// track view swaps to .userData.tri for geometry without uvs)
export function surfacePair(name) {
  const m = surfaceMaterial(name, false);
  m.userData.tri = surfaceMaterial(name, true);
  return m;
}
