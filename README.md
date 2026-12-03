# Orbola

Race your own marbles on tracks made just for you. A 3D marble-run racing game for the browser (three.js), built for kids on iPads and phones.

**Play:** https://nickcason.github.io/orbola/ (the old address, nickcason.github.io/marble-racers/, sends you here)

- New racers pick a first marble from a row, name it, and get a brand-new track of their own for their first race.
- Every track is invented from a seed: spirals, funnels, glass-silo drops, plinko boards, loop-the-loops, jumps, metal rails, pinball bumpers, windmills, tumblers and boost strips. Before anyone sees a track, eight test marbles race it headlessly; tracks they can't all finish are thrown away.
- Marbles have real physics. Size, weight, bounce, grip and solid-vs-hollow all change how they race, and the stat bars come straight from those numbers.
- 18 styles plus the brick ball: Rainbow Ink, Galaxy, Cat's Eye, Swirl, Lava Core, Opal, Clearie, Treasure, Steelie, Planet, Eyeball, Disco Ball, Peppermint, Agate, Pearl, Wooden, Bright and Confetti. Glass marbles are ray-marched, so their insides have depth and turn as they roll.
- Races are shown like a sports broadcast: a TV director, a follow cam, a ride-along cam and a free camera, plus a standings tower, a lower third, a progress strip and an announcer.

## Develop

```
npm install
npm run dev        # http://localhost:5270
npm test           # physics + generator tests
npm run build
```

Dev views: `?showroom` (every marble style), `?dev&seed=abc` (a race on one seed), `?showroom&icon=ink` (the icon render).

## How it works

- `src/physics/` — the marble engine: spheres with spin on analytic surfaces. Track cross-sections (profiles) are swept along paths with smooth frames, so marbles never tick over triangle seams. Contacts use sequential impulses with Coulomb friction, rolling resistance and restitution.
- `src/track/` — pieces (channels, funnels/bowls, plinko, gates, bumpers, paddle wheels) and the generator. A turtle grows the track feature by feature, checks every candidate against an occupancy grid, and keeps a speed estimate so loops get enough run-up and fast turns become tubes.
- `src/race/` — race logic (progress, placings, finish timing between physics steps, rescue drone, stuck nudges), the validator, and the camera director.
- `src/render/` — the marble shader, track meshes, sky and environment.
- `src/game.js` + `src/ui/` — screens, the broadcast HUD, and the bag, workshop and setup screens.

Fonts: Racing Sans One and Baloo 2 (SIL Open Font License, see `public/licenses/`).
