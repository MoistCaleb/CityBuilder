# CityBuilder

A phone-first medieval town builder, played as a web app. See `GAME_DESIGN.md` for the design.

**Play:** https://moistcaleb.github.io/CityBuilder/ — on iPhone, open in Safari, then Share → Add to Home Screen for full-screen play. Landscape only.

## Current build: first prototype (design doc 16.1)
Five families, a wheat → flour → bread chain, and five years of seasons. Old Bren Ashford is the only master baker; pick his apprentice before he dies in Year 3. Eastmere, the village to the east, asks for bread and a marriage. Progress saves automatically at the end of each season.

Controls: one finger pans, pinch zooms, two-finger twist rotates. Tap villagers and buildings to inspect them. Build: tap a building, move the map so the ghost sits where you want it, tap Build. Roads: tap Road, drag to draw, tap Done.

The device performance test is still at `test.html`.

## Code
- `src/sim/` — the simulation (runs in a Web Worker): `sim.ts` (villagers, jobs, production, seasons, story events), `grid.ts` (pathfinding), `data.ts` (tuning and the starting town), `types.ts` (shared types and messages).
- `src/render/` — Three.js: `world.ts` (lighting, seasons, snow, trees), `town.ts` (buildings, roads, villagers).
- `src/ui/` — DOM interface and styles.
- `src/main.ts` — glue: input, picking, placement, saves.

## Development
```
npm install
npm run dev      # local server (also reachable from a phone on the same network)
npm run build    # type-check and build into dist/
```
Pushing to `main` deploys to GitHub Pages.
