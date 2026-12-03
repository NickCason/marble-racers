// Track colour themes: what the course is made of. Each scene has one of its
// own (the moon is white, grey and black with clear green glass); race setup
// can pick any of them.
//
//   colors   plastic colours the pieces cycle through
//   finish   how the plastic looks (rough, clearcoat, emissive glow)
//   glass    {tint, share, amt}: that share of the pieces is clear tinted
//            glass, and every glass part (tubes, rims, covers) takes the
//            tint (amt: how strongly; 0.3 if not given)
//   metal    {color, share}: that share of the pieces is polished metal
//   support  colour of the posts holding the course up
//   accent   small bits: rings, frames, chevrons
//   slime    the slime tank's goo
//   joint    how pieces link (render/trackView.js joints): puzzle, melt,
//            shards, gradient, tech, collar, rivet, rope, hex
//   surfaces real textured surfaces instead of plastic (render/surfaces.js):
//            one per colour; supportSurface / accentSurface for posts and
//            trim; the colours then stand in where a part is drawn flat

export const TRACK_THEMES = {
  toybox: {
    label: 'Toybox',
    joint: 'puzzle',
    colors: [0xff4d5e, 0xffa23a, 0xffd23f, 0x3ccf6e, 0x2fb8ff, 0x5b6cff, 0xb05cff, 0xff5fb8],
    support: 0xf4f1ea,
    accent: 0xffd23f,
    slime: 0x7ddc3a,
  },
  workshop: {
    label: 'Workshop',
    joint: 'collar',
    // the marblecrafter's own: maple, walnut, cherry and oak rails, clear
    // glass, brushed steel posts, brass trim
    colors: [0xd9b98a, 0x6a4428, 0xb4623e, 0xd8a86a, 0x6a4428, 0xb4623e],
    surfaces: ['maple', 'walnut', 'cherry', 'oak', 'walnut', 'cherry'],
    finish: { rough: 0.4, clearcoat: 0.7 },
    glass: { tint: 0xf4f9ff, share: 0.18, amt: 0.04 },
    metal: { color: 0xc6cbd3, share: 0.12 },
    support: 0xc6cbd3,
    supportSurface: 'steel',
    accent: 0xd9a74e,
    accentSurface: 'brass',
    slime: 0xffa62b,
  },
  moon: {
    label: 'Moon base',
    joint: 'tech',
    colors: [0xf4f5f7, 0xb9bec8, 0x2b2f38, 0xe2e5ea, 0x6f7582],
    finish: { rough: 0.42, clearcoat: 0.35 },
    glass: { tint: 0x4dff88, share: 0.38 },
    support: 0x2b2f38,
    accent: 0x4dff88,
    slime: 0x4dff88,
  },
  ice: {
    label: 'Ice palace',
    joint: 'shards',
    // deep blues and white: it has to stand out on snow
    colors: [0x2f6fd0, 0x7fc2ff, 0xffffff, 0x1d4fa8, 0xbfe3ff],
    finish: { rough: 0.2, clearcoat: 0.9 },
    glass: { tint: 0x6fcaff, share: 0.26 },
    support: 0xe8f3ff,
    accent: 0x4f8fe0,
    slime: 0x6fd8ff,
  },
  candy: {
    label: 'Candy shop',
    joint: 'gradient',
    // sweet but bold: pastels vanished on the pink ground
    colors: [0xff4f9a, 0x3fd4a8, 0x9b6bff, 0xffd23f, 0x4fb4ff, 0xff8a3d],
    finish: { rough: 0.25, clearcoat: 0.9 },
    glass: { tint: 0xff7fc4, share: 0.15 },
    support: 0xffffff,
    accent: 0xff4d8f,
    slime: 0xff5fb0,
  },
  beach: {
    label: 'Beach',
    joint: 'rope',
    colors: [0x1fb3c9, 0xff6a5a, 0x1a6fa0, 0xffffff, 0xffc93a, 0x0f8f7f],
    glass: { tint: 0x5fdcef, share: 0.2 },
    support: 0xf6e3b4,
    accent: 0xff7a68,
    slime: 0x1fd0c0,
  },
  canyon: {
    label: 'Canyon',
    joint: 'rivet',
    colors: [0xb9502c, 0x2b9c9c, 0x8a3b24, 0x6f8f4a, 0xe0a35a],
    finish: { rough: 0.55, clearcoat: 0.2 },
    glass: { tint: 0xff9a4a, share: 0.12 },
    support: 0x7a4a2f,
    accent: 0x2b9c9c,
    slime: 0xff8a2a,
  },
  jungle: {
    label: 'Jungle',
    joint: 'puzzle',
    colors: [0x2e8f4a, 0x6cc25a, 0x8a5a2b, 0xffd23f, 0xff6a3d],
    finish: { rough: 0.45, clearcoat: 0.3 },
    support: 0x6b4a2e,
    accent: 0xffd23f,
    slime: 0x9be33a,
  },
  neon: {
    label: 'Neon',
    joint: 'tech',
    colors: [0xff2bd6, 0x22ffd5, 0xffe62b, 0x7a5cff, 0x2b9bff],
    finish: { rough: 0.3, clearcoat: 0.6, glow: 0.45 },
    glass: { tint: 0x9b7bff, share: 0.25 },
    support: 0x1a1d2b,
    accent: 0x22ffd5,
    slime: 0xff2bd6,
  },
  lava: {
    label: 'Lava rock',
    joint: 'melt',
    // grey basalt and black obsidian, glowing orange trim, amber glass
    colors: [0x5a5050, 0x2a2426, 0x7a685e, 0x3e3436, 0x6b5a52],
    finish: { rough: 0.3, clearcoat: 0.8 },
    glass: { tint: 0xff8a2a, share: 0.12, amt: 0.14 },
    metal: { color: 0x9a9fa9, share: 0.1 },
    support: 0x2a2426,
    accent: 0xff6a1a,
    accentGlow: 0.9,
    slime: 0xff5a10,
  },
  honey: {
    label: 'Honeycomb',
    joint: 'hex',
    // golden honey, dark honey and wax, amber glass, a bee's black trim
    colors: [0xffb300, 0xffcf40, 0xe08a00, 0xffe08a, 0xc46a00],
    finish: { rough: 0.22, clearcoat: 0.95 },
    glass: { tint: 0xffa000, share: 0.3, amt: 0.32 },
    support: 0x5a3a12,
    accent: 0x1a1208,
    slime: 0xffa400,
  },
  gold: {
    label: 'Black & gold',
    joint: 'collar',
    colors: [0x1c1f2a, 0x2a2e3e, 0x13151d],
    finish: { rough: 0.3, clearcoat: 0.8 },
    metal: { color: 0xffc94a, share: 0.35 },
    support: 0x13151d,
    accent: 0xffc94a,
    slime: 0xffc94a,
  },
};
export const THEME_ORDER = ['toybox', 'workshop', 'moon', 'ice', 'candy', 'beach', 'canyon', 'jungle', 'neon', 'gold', 'lava', 'honey'];

// each scene's own theme
export const SCENE_THEME = { meadow: 'toybox', beach: 'beach', snow: 'ice', space: 'moon', candy: 'candy', desert: 'canyon', volcano: 'lava' };

export function themeFor(id, sceneKind) {
  return TRACK_THEMES[id] || TRACK_THEMES[SCENE_THEME[sceneKind]] || TRACK_THEMES.toybox;
}
