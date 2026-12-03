// Where a race happens. Each track has one of its own (picked from its
// seed) and race setup can choose another. Pure data (no three.js) so the
// track generator's worker and the namer can use it. Skies: render/env.js;
// props: render/scenery.js.
import { RNG } from './rng.js';

export const SCENES = {
  meadow: { label: 'Meadow', skies: { day: 7, sunset: 2, night: 1 } },
  beach: { label: 'Beach', sky: 'beach' },
  snow: { label: 'Snowy', sky: 'snow' },
  space: { label: 'Space', sky: 'space' },
  candy: { label: 'Candy', sky: 'candy' },
  desert: { label: 'Desert', sky: 'desert' },
};
export const SCENE_ORDER = ['meadow', 'beach', 'snow', 'space', 'candy', 'desert'];

// a track's own scene: meadow most often, the rest for variety
export function sceneForSeed(rng) {
  return rng.weighted({ meadow: 4, beach: 2, snow: 2, space: 2, candy: 2, desert: 2 });
}

// the scene a track gets when nobody picks one
export function defaultScene(seed) {
  return sceneForSeed(new RNG('scene:' + seed));
}
