# CityBuilder

Phone-first medieval town builder. The design lives in `GAME_DESIGN.md` (legend: [DECIDED] / [PROPOSED] / [OPEN]); read it before design or gameplay work and keep it updated when decisions change.

## Target device
- **Primary device: the owner's "iPhone Duo"**, a foldable iPhone. Play happens on the **wide inner display in landscape**.
- Folded (outer screen) or any phone held upright = portrait. Portrait is reserved for a later "check-in" mode (chronicle, notables, decisions); until then it shows a "turn your phone sideways" screen.
- Played in **iPhone Safari**, ideally added to the Home Screen (full-screen, safer storage). Safari can't force landscape or go full-screen on a normal page.
- **Measured sizes** (device test, 2026-12-21), in CSS points, devicePixelRatio **3**:
  - Inner display, landscape, **Home Screen app: 951 × 669** (full screen). Aspect ≈ 1.42 — much squarer than a normal phone in landscape (~2.1), closer to a small tablet.
  - Inner display, landscape, **Safari: 951 × 585** (Safari's toolbar takes ~84 pt at the top).
  - Outer display (folded), portrait: **≈ 466 × 678**. Note `screen.width/height` reports these outer-display numbers even when unfolded, so don't use `screen.*` to detect the inner display; use `window.innerWidth/innerHeight`.
  - Home Screen app: the status pill (time, battery, Wi-Fi) floats over the **top-right corner**, about 75 × 115 pt. Keep UI out of that corner; the top-left is clear.
- **Performance:** steady **60 fps** at 300, 600 and 1000 villagers with shadows on and 2× render resolution (1902 × 1338 render). Native 3× not yet tried. Three.js on this device is confirmed.

## Tech
- Three.js + TypeScript + Vite, deployed to GitHub Pages by `.github/workflows/deploy.yml` on push to `main`.
- Simulation runs in a Web Worker (`src/sim/worker.ts` → `src/sim/sim.ts`); the main thread only renders (`src/render/`) and runs the DOM UI (`src/ui/`). All sim state is plain JSON (saved to localStorage each season).
- `index.html` is the game; `test.html` is the device performance test.
- To balance-test the sim without a browser: import `Sim` from `src/sim/sim.ts` in a small script, auto-answer `sim.s.cards`, call `sim.tick(0.05)` in a loop, and run it with `npx tsx`.
- `npm run dev` to develop, `npm run build` to type-check and build into `dist/`.
