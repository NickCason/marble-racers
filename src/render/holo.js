// The cutaway, as a hologram: track between the camera and the marbles
// you're watching turns into glowing cyan scanlines you can see through,
// drifting upward, brighter at their edges and at the rim of the window.
// Shared by the track's plastic and metal (trackView.withCutaway) and its
// glass (glassPass.trackGlassMaterial).

import * as THREE from 'three';

export const CUT = {
  uCutCam: { value: new THREE.Vector3() },
  uCutTarget: { value: new THREE.Vector4(0, -999, 0, 1) },
  uCutOn: { value: 0 }, // 0..1: eases in only while something blocks the view
  uCutT: { value: 0 }, // time, for the drifting scanlines
};

export const HOLO_PARS = /* glsl */ `
uniform vec3 uCutCam;
uniform vec4 uCutTarget;
uniform float uCutOn;
uniform float uCutT;
// how far into the see-through window this point is (0 outside, 1 deep in)
float holoK(vec3 w) {
  if (uCutOn <= 0.01) return 0.0;
  vec3 seg = uCutTarget.xyz - uCutCam;
  float L = length(seg);
  vec3 dir = seg / max(L, 0.001);
  vec3 rel = w - uCutCam;
  float along = dot(rel, dir);
  if (along < 0.2 || along > L - uCutTarget.w * 0.5) return 0.0;
  float dist = length(rel - dir * along);
  float rad = mix(0.35, uCutTarget.w * 0.55 + 0.45, clamp(along / L, 0.0, 1.0));
  return (1.0 - smoothstep(rad * 0.55, rad, dist)) * uCutOn;
}
// scanlines drifting up; between them you see through (more in the middle)
float holoBand(vec3 w) { return fract(w.y * 9.0 + (w.x + w.z) * 0.9 - uCutT * 1.3); }
bool holoDiscard(vec3 w, float k) {
  return k > 0.02 && holoBand(w) < 0.25 + 0.57 * k;
}
// what's left glows: cyan, brighter where the surface turns away from you,
// at the top edge of each scanline, and round the window's rim
vec3 holoColor(vec3 col, vec3 w, vec3 n, vec3 v, float k) {
  if (k <= 0.02) return col;
  float fres = pow(1.0 - abs(dot(normalize(n), v)), 2.0);
  float b = holoBand(w);
  float lip = smoothstep(0.8, 1.0, b);
  float rim = smoothstep(0.08, 0.3, k) * (1.0 - smoothstep(0.45, 0.8, k));
  vec3 holo = vec3(0.25, 0.85, 1.0) * (0.45 + 0.9 * fres) + vec3(0.7, 1.0, 1.0) * (0.5 * lip + 0.8 * rim);
  return mix(col, holo, clamp(0.25 + k * 1.1, 0.0, 0.92));
}
`;
