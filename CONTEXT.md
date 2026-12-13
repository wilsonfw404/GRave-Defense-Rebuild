# GRave Defense HD — Web Rebuild (`CONTEXT.md`)

## Architecture & Module Boundaries
- `src/engine/`: **100% Pure TypeScript** (zero `react`, `window`, `document`, `pixi.js` imports).
  - `types.ts`: Canonical data schema for `game_data.json` + simulation `GameState`, `TowerInstance`, `CreepInstance`, `ProjectileInstance`, `FxEvent`.
  - `loader.ts`: Validates and indexes `RawGameData` into `GameDataCatalog` (`towersById`, `enemiesById`, `mapsById`).
  - `rng.ts`: Deterministic Mulberry32 PRNG (`nextFloat`, `nextInt`).
  - `rules/sharedRules.ts`: Single Source of Truth for tower upgrade costs, 80% sell refund, difficulty scaling, targeting filter, and DPS/stats queries.
  - `simulation.ts`: Fixed-timestep (60 Hz = `16.6667ms` or exact `dtMs`) deterministic simulation (`createMatchState`, `stepSimulation`, `buildTower`, `upgradeTower`, `sellTower`, `setGameSpeed`, `callNextWaveEarly`, `setPaused`).
- `src/store/`: Zustand store bridging `src/engine/` with React HUD and PixiJS renderer.
- `src/render/`: PixiJS v8 `GameViewport` managing logical coordinate scaling (`320x480` / `640x480`), map background texture + vector fallback, interactive `tower_slots`, towers, creeps, projectiles, muzzle flashes, and floating combat feedback.
- `src/components/`: React HUD overlay, tower build/upgrade inspector, wave timeline, and native `<dialog>` modals.

## AI Context Saving Notes
- `public/data/game_data.json` is ~3.27 MB; do NOT read it whole—use `scripts/` or Node/Python queries.
- Relative imports inside `src/engine/` must keep `.ts` extensions and `import type` so Node can run `npm run verify:engine` directly.

## Verification Commands
- `npm run verify:engine` — Headless Node verification of Map 0 simulation
- `npm run build` — `tsc -b && vite build`
