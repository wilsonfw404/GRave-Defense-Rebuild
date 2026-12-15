import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildGameDataCatalog } from '../src/engine/loader.ts';
import { FIXED_STEP_MS, getAvailableTowerIdsForMap, getTowerUpgradeCost, canTowerTargetLayer, getTowerSellRefund } from '../src/engine/rules/sharedRules.ts';
import { buildTower, callNextWaveEarly, collectMapDrop, createMatchState, sellTower, stepSimulation, upgradeTower } from '../src/engine/simulation.ts';
import type { MapTemplate, RawGameData } from '../src/engine/types.ts';

const raw = JSON.parse(readFileSync(resolve('public/data/game_data.json'), 'utf-8')) as RawGameData;
const catalog = buildGameDataCatalog(raw);

// 1. Analyze Path Convergence on Multi-Path Maps!
// For each map, check what % of paths pass within 85px / 100px / 120px of the best slot!
console.log('=== 5A: MULTI-PATH CONVERGENCE TOPOLOGY AUDIT ===');
const convergenceAudit = raw.maps
  .filter((m) => !m.is_test_or_special)
  .map((m) => {
    const pathKeys = Object.keys(m.paths);
    let bestShare85 = 0;
    let bestShare100 = 0;
    let bestShare120 = 0;
    let bestSlot85 = -1;
    let bestSlot120 = -1;

    m.tower_slots.forEach((slot, idx) => {
      let hit85 = 0;
      let hit100 = 0;
      let hit120 = 0;
      for (const pk of pathKeys) {
        const pts = m.paths[pk];
        let minD = Infinity;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const l2 = dx * dx + dy * dy;
          const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((slot[0] - a[0]) * dx + (slot[1] - a[1]) * dy) / l2));
          const d = Math.hypot(slot[0] - (a[0] + t * dx), slot[1] - (a[1] + t * dy));
          if (d < minD) minD = d;
        }
        if (minD <= 85) hit85++;
        if (minD <= 100) hit100++;
        if (minD <= 120) hit120++;
      }
      const s85 = hit85 / pathKeys.length;
      const s100 = hit100 / pathKeys.length;
      const s120 = hit120 / pathKeys.length;
      if (s85 > bestShare85) { bestShare85 = s85; bestSlot85 = idx; }
      if (s100 > bestShare100) bestShare100 = s100;
      if (s120 > bestShare120) { bestShare120 = s120; bestSlot120 = idx; }
    });

    return {
      ID: m.numeric_id,
      Map: m.name,
      Paths: pathKeys.length,
      'BestSlot_R85_PathCover%': `${Math.round(bestShare85 * 100)}%`,
      'BestSlot_R100_PathCover%': `${Math.round(bestShare100 * 100)}%`,
      'BestSlot_R120_PathCover%': `${Math.round(bestShare120 * 100)}%`,
      BestSlot85: bestSlot85,
      BestSlot120: bestSlot120,
    };
  });

console.table(convergenceAudit.filter((x) => x.Paths > 1));

// 2. Test Convergence-Prioritized Grandmaster Bot across Campaign Maps on Normal(1), Hard(2), Insane(3)
// Specifically checks if prioritizing multi-path convergence + Cryo/Freezer/Harpoon/Booster/Mine solves Maps 3, 5, 6, 8, 9, 14, 28, 29, 32!
function solveMapGrandmaster(map: MapTemplate, diff: 1 | 2 | 3, sandbox: boolean) {
  const state = createMatchState(catalog, {
    mapId: map.numeric_id,
    difficultyIndex: diff,
    sandboxUnlockAllTowers: sandbox,
    seed: 0x2468ace0,
  });
  const avail = new Set(getAvailableTowerIdsForMap(map, sandbox));
  const pathKeys = Object.keys(map.paths);

  // Precompute per-slot path coverage (distinct paths hit + path length inside R, weighted toward convergence!)
  const slotData = map.tower_slots.map((slot, idx) => {
    const distByPath: Record<string, number> = {};
    const lenByPath: Record<string, Record<number, number>> = {};
    for (const pk of pathKeys) {
      const pts = map.paths[pk];
      let minD = Infinity;
      const lens: Record<number, number> = { 65: 0, 85: 0, 100: 0, 120: 0, 150: 0, 200: 0 };
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const segL = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(segL / 8));
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          const x = a[0] + (b[0] - a[0]) * t;
          const y = a[1] + (b[1] - a[1]) * t;
          const d = Math.hypot(x - slot[0], y - slot[1]);
          if (d < minD) minD = d;
          for (const r of [65, 85, 100, 120, 150, 200]) {
            if (d <= r) lens[r] += segL / steps;
          }
        }
      }
      distByPath[pk] = minD;
      lenByPath[pk] = lens;
    }
    const pathsHit85 = pathKeys.filter((pk) => distByPath[pk] <= 85).length;
    const pathsHit120 = pathKeys.filter((pk) => distByPath[pk] <= 120).length;
    const totalLen100 = pathKeys.reduce((s, pk) => s + lenByPath[pk][100], 0);
    return { idx, x: slot[0], y: slot[1], distByPath, lenByPath, pathsHit85, pathsHit120, totalLen100 };
  });

  let cd = 0;
  while (state.phase === 'playing' && state.elapsedMs < 4500 * 1000) {
    for (const d of [...state.drops]) {
      collectMapDrop(state, catalog, d.uid);
    }
    const busy = state.towers.some((t) => t.buildState === 'constructing' || t.buildState === 'upgrading');
    if (!busy && state.creeps.length === 0 && state.deferredSpawns.length === 0 && state.firePatches.length === 0 && state.nextWaveTimeMs !== null && state.nextWaveTimeMs - state.elapsedMs > 800) {
      callNextWaveEarly(state);
    }

    if (cd <= 0) {
      cd = 350;
      const occupied = new Set(state.towers.map((t) => t.slotIndex));
      const free = slotData.filter((s) => !occupied.has(s.idx));
      const activePids = new Set<string>();
      let needAir = false;
      for (const c of state.creeps) {
        activePids.add(c.pathId);
        if (c.layer === 'air') needAir = true;
      }
      const curW = Math.max(1, state.currentWave);
      for (const q of state.spawnQueue) {
        if (q.waveNumber === curW || q.waveNumber === curW + 1) {
          activePids.add(q.pathId);
          const e = catalog.enemiesById.get(q.enemyId);
          if (e?.layer === 'air') needAir = true;
        }
      }

      const pickSlotFor = (tid: number) => {
        const tpl = catalog.towersById.get(tid)!;
        const r = tpl.levels[0].range;
        const rSnap = r >= 150 ? 150 : r >= 120 ? 120 : r >= 100 ? 100 : r >= 85 ? 85 : 65;
        if (tid === 12) {
          return free
            .map((s) => ({
              s,
              score: state.towers.filter((t) => t.templateId !== 12 && Math.hypot(t.x - s.x, t.y - s.y) <= 95).reduce((a, b) => a + b.investedCost, 0),
            }))
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score)[0]?.s;
        }
        return free
          .map((s) => {
            let activeLen = 0;
            let activePathsHit = 0;
            for (const pk of activePids) {
              const l = s.lenByPath[pk]?.[rSnap] ?? 0;
              if (l > 0) {
                activeLen += l;
                activePathsHit += 1;
              }
            }
            if (activeLen === 0) return { s, score: -1 };
            // Heavy convergence multiplier: hitting 4+ active paths > hitting 1 path!
            const totalPathsHit = pathKeys.filter((pk) => s.distByPath[pk] <= rSnap).length;
            const boosterBonus = state.towers.some((t) => t.templateId === 12 && Math.hypot(t.x - s.x, t.y - s.y) <= 95) ? 1.5 : 1;
            const score = activeLen * (1 + totalPathsHit * 0.5) * (1 + activePathsHit * 0.5) * boosterBonus;
            return { s, score };
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)[0]?.s;
      };

      let acted = false;
      // Check if an active path lacks air coverage
      if (needAir) {
        const airUncovered = [...activePids].some((pk) =>
          !state.towers.some((t) => {
            const tpl = catalog.towersById.get(t.templateId)!;
            if (!canTowerTargetLayer(tpl.targeting, 'air')) return false;
            const r = tpl.levels[t.levelIndex].range;
            return (slotData[t.slotIndex].distByPath[pk] ?? Infinity) <= r;
          }),
        );
        if (airUncovered) {
          for (const tid of [16, 14, 11, 2, 1, 4, 6, 9]) {
            if (!avail.has(tid)) continue;
            const tpl = catalog.towersById.get(tid)!;
            if (state.cash >= tpl.levels[0].cost) {
              const sl = pickSlotFor(tid);
              if (sl && buildTower(state, catalog, sl.idx, tid).ok) { acted = true; break; }
            }
          }
        }
      }

      // Build Booster if >= 2000 combat invested & available
      if (!acted && avail.has(12) && !state.towers.some((t) => t.templateId === 12)) {
        const inv = state.towers.reduce((s, t) => s + t.investedCost, 0);
        if (inv >= 1500 && state.cash >= 1500) {
          const sl = pickSlotFor(12);
          if (sl && buildTower(state, catalog, sl.idx, 12).ok) acted = true;
        }
      }

      // Add Slow tower (Cryo #9 or Freezer #8 or Frost #13) by mid-game if available!
      if (!acted && state.currentWave >= 5 && !state.towers.some((t) => t.templateId === 8 || t.templateId === 9 || t.templateId === 13)) {
        for (const tid of [8, 13, 9]) {
          if (avail.has(tid) && state.cash >= catalog.towersById.get(tid)!.levels[0].cost) {
            const sl = pickSlotFor(tid);
            if (sl && buildTower(state, catalog, sl.idx, tid).ok) { acted = true; break; }
          }
        }
      }

      // Upgrade existing high-value towers (Booster, Laser, Thunderbolt, Napalm, Frost, Harpoon, Vulcan, Minigun)
      if (!acted && state.towers.length >= 2) {
        const up = state.towers
          .filter((t) => t.buildState === 'active' && t.levelIndex < 4)
          .map((t) => {
            const tpl = catalog.towersById.get(t.templateId)!;
            const cost = getTowerUpgradeCost(tpl, t.levelIndex);
            if (cost === null || state.cash < cost) return null;
            const prio = t.templateId === 12 ? 15 : [14, 16, 15, 13, 11].includes(t.templateId) ? 10 : t.templateId === 2 ? 7 : 6;
            return { t, cost, prio };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .sort((a, b) => b.prio - a.prio || a.cost - b.cost)[0];
        if (up && upgradeTower(state, catalog, up.t.slotIndex).ok) acted = true;
      }

      // Build new tower
      if (!acted) {
        const prefs = state.cash >= 5500
          ? [15, 13, 14, 16, 10, 11, 8, 9, 4, 6, 3, 2, 1]
          : state.cash >= 3000
            ? [16, 14, 8, 9, 11, 4, 6, 3, 2, 1]
            : [4, 6, 3, 2, 1];
        for (const tid of prefs) {
          if (!avail.has(tid)) continue;
          if (state.cash >= catalog.towersById.get(tid)!.levels[0].cost) {
            const sl = pickSlotFor(tid);
            if (sl && buildTower(state, catalog, sl.idx, tid).ok) { acted = true; break; }
          }
        }
      }
    }

    stepSimulation(state, catalog, 250);
    cd -= 250;
  }

  return {
    diff: diff === 1 ? 'Normal' : diff === 2 ? 'Hard' : 'Insane',
    mode: sandbox ? 'Sandbox' : 'Campaign',
    won: state.phase === 'won',
    livesPct: +((state.livesHp / state.maxLivesHp) * 100).toFixed(1),
    wave: `${state.currentWave}/${state.totalWaves}`,
    leaks: state.leaks,
  };
}

console.log('\n=== 5B: CONVERGENCE SOLVER CHECK ON KEY MAPS (NORMAL vs HARD vs INSANE) ===');
const keyMaps = [3, 5, 6, 8, 9, 14, 28, 29, 32, 35];
const solveRows: Array<Record<string, unknown>> = [];
for (const mid of keyMaps) {
  const m = catalog.mapsById.get(mid)!;
  const nC = solveMapGrandmaster(m, 1, false);
  const hC = solveMapGrandmaster(m, 2, false);
  const iC = solveMapGrandmaster(m, 3, false);
  const hS = solveMapGrandmaster(m, 2, true);
  const iS = solveMapGrandmaster(m, 3, true);
  solveRows.push({
    ID: mid,
    Map: m.name,
    Normal_Camp: nC.won ? `WIN(${nC.livesPct}%)` : `LOSS(${nC.wave})`,
    Hard_Camp: hC.won ? `WIN(${hC.livesPct}%)` : `LOSS(${hC.wave})`,
    Insane_Camp: iC.won ? `WIN(${iC.livesPct}%)` : `LOSS(${iC.wave})`,
    Hard_Sbx: hS.won ? `WIN(${hS.livesPct}%)` : `LOSS(${hS.wave})`,
    Insane_Sbx: iS.won ? `WIN(${iS.livesPct}%)` : `LOSS(${iS.wave})`,
  });
}
console.table(solveRows);

// 3. Survival Mode Scaling Benchmark (Map 0 The Village, Sandbox, Hard)
// Tests how many Survival Cycles different endgame cores last!
console.log('\n=== 5C: SURVIVAL MODE ENDLESS SCALING BENCHMARK (Map 0, Hard) ===');
function testSurvivalCore(label: string, coreBuilder: (state: ReturnType<typeof createMatchState>, m: MapTemplate) => void) {
  const m = catalog.mapsById.get(0)!;
  const state = createMatchState(catalog, {
    mapId: 0,
    difficultyIndex: 2,
    mode: 'survival',
    sandboxUnlockAllTowers: true,
    seed: 999,
  });
  state.cash = 100000;
  coreBuilder(state, m);
  for (const t of state.towers) {
    t.buildState = 'active';
    t.levelIndex = 4;
    t.cooldownMs = 0;
  }

  let ticks = 0;
  while (state.phase === 'playing' && ticks < 4 * 60 * 3600 && state.survivalCycle < 25) {
    if (state.creeps.length === 0 && state.deferredSpawns.length === 0 && state.firePatches.length === 0 && state.nextWaveTimeMs !== null && state.nextWaveTimeMs - state.elapsedMs > 500) {
      callNextWaveEarly(state);
    }
    stepSimulation(state, catalog, 250);
    ticks++;
  }
  return {
    Core: label,
    Invested: state.towers.reduce((s, t) => s + t.investedCost, 0),
    CycleReached: state.survivalCycle,
    WavesCleared: state.currentWave,
    Kills: state.kills,
    TotalDmg: Math.round(state.towers.reduce((s, t) => s + t.totalDamage, 0)),
  };
}

// Pick 6 best central slots on Map 0
const m0 = catalog.mapsById.get(0)!;
const p0 = m0.paths['1'];
const topSlots0 = m0.tower_slots
  .map((s, idx) => ({
    idx,
    cov: p0.filter((pt) => Math.hypot(pt[0] - s[0], pt[1] - s[1]) <= 100).length,
  }))
  .sort((a, b) => b.cov - a.cov)
  .map((x) => x.idx);

const survResults = [
  testSurvivalCore('6x Minigun Lv5', (st) => {
    for (let i = 0; i < 6; i++) buildTower(st, catalog, topSlots0[i], 1);
  }),
  testSurvivalCore('6x Vulcan Lv5', (st) => {
    for (let i = 0; i < 6; i++) buildTower(st, catalog, topSlots0[i], 2);
  }),
  testSurvivalCore('5x Vulcan Lv5 + Booster Lv5', (st) => {
    buildTower(st, catalog, topSlots0[0], 12);
    for (let i = 1; i <= 5; i++) buildTower(st, catalog, topSlots0[i], 2);
  }),
  testSurvivalCore('1x Booster + 2x Laser + 2x Thunderbolt + 1x Napalm (Lv5)', (st) => {
    buildTower(st, catalog, topSlots0[0], 12);
    buildTower(st, catalog, topSlots0[1], 15);
    buildTower(st, catalog, topSlots0[2], 14);
    buildTower(st, catalog, topSlots0[3], 14);
    buildTower(st, catalog, topSlots0[4], 16);
    buildTower(st, catalog, topSlots0[5], 16);
  }),
  testSurvivalCore('1x Booster + 1x Freezer + 1x Napalm + 1x Frost + 2x Laser (Lv5)', (st) => {
    buildTower(st, catalog, topSlots0[0], 12);
    buildTower(st, catalog, topSlots0[1], 8);
    buildTower(st, catalog, topSlots0[2], 15);
    buildTower(st, catalog, topSlots0[3], 13);
    buildTower(st, catalog, topSlots0[4], 14);
    buildTower(st, catalog, topSlots0[5], 14);
  }),
];
console.table(survResults);

writeFileSync(resolve('evaluate/results/deep_dive_tactics.json'), JSON.stringify({ convergenceAudit, solveRows, survResults }, null, 2));
