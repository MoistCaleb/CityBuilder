# CityBuilder

Phone-first medieval town builder. The design lives in `GAME_DESIGN.md` (legend: [DECIDED] / [PROPOSED] / [OPEN]); read it before design or gameplay work and keep it updated when decisions change.

## Target device
- **Primary device: the owner's "iPhone Duo"**, a foldable iPhone. Play happens on the **wide inner display in landscape**.
- Folded (outer screen) or any phone held upright = portrait. Portrait is reserved for a later "check-in" mode (chronicle, notables, decisions); until then it shows a "turn your phone sideways" screen.
- Played in **iPhone Safari**, ideally added to the Home Screen (full-screen, safer storage). Safari can't force landscape or go full-screen on a normal page.
- Exact screen sizes: not yet recorded. The device test's stats overlay shows viewport, devicePixelRatio and screen size; record them here once the owner reports them.

## Tech
- Three.js + TypeScript + Vite, deployed to GitHub Pages by `.github/workflows/deploy.yml` on push to `main`.
- Simulation runs in a Web Worker (`src/sim.worker.ts`); the main thread only renders.
- `npm run dev` to develop, `npm run build` to type-check and build into `dist/`.
