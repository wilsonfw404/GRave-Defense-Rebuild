import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildGameDataCatalog } from '../src/engine/loader.ts';
import {
  canTowerTargetLayer,
  getTowerUpgradeCost,
} from '../src/engine/rules/sharedRules.ts';
import {
  buildTower,
  callNextWaveEarly,
  collectMapDrop,
  createMatchState,
  sellTower,
  stepSimulation,
  upgradeTower,
} from '../src/engine/simulation.ts';
import type { MapTemplate, RawGameData } from '../src/engine/types.ts';

const raw = JSON.parse(readFileSync(resolve('public/data/game_data.json'), 'utf-8')) as RawGameData;
const catalog = buildGameDataCatalog(raw);

interface SlotMetric {
  idx: number;
  x: number;
  y: number;
  minDistAny: number;
  distByPath: Record<string, number>;
  lenByPath: Record<string, Record<number, number>>;
  pathsHit85: number;
  pathsHit100: number;
  pathsHit120: number;
  totalLen100: number;
}

function analyzeSlots(map: MapTemplate): SlotMetric[] {
  const pathKeys = Object.keys(map.paths);
  return map.tower_slots.map((slot, idx) => {
    const distByPath: Record<string, number> = {};
    const lenByPath: Record<string, Record<number, number>> = {};
    let minDistAny = Infinity;

    for (const pk of pathKeys) {
      const pts = map.paths[pk];
      let minD = Infinity;
      const lens: Record<number, number> = { 65: 0, 75: 0, 85: 0, 100: 0, 120: 0, 135: 0, 150: 0, 200: 0 };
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
          for (const r of [65, 75, 85, 100, 120, 135, 150, 200]) {
            if (d <= r) lens[r] += segL / steps;
          }
        }
      }
      distByPath[pk] = minD;
      if (minD < minDistAny) minDistAny = minD;
      lenByPath[pk] = lens;
    }

    return {
      idx,
      x: slot[0],
      y: slot[1],
      minDistAny,
      distByPath,
      lenByPath,
      pathsHit85: pathKeys.filter((pk) => distByPath[pk] <= 85).length,
      pathsHit100: pathKeys.filter((pk) => distByPath[pk] <= 100).length,
      pathsHit120: pathKeys.filter((pk) => distByPath[pk] <= 120).length,
      totalLen100: pathKeys.reduce((s, pk) => s + lenByPath[pk][100], 0),
    };
  });
}

function snapR(r: number): number {
  if (r >= 190) return 200;
  if (r >= 145) return 150;
  if (r >= 130) return 135;
  if (r >= 115) return 120;
  if (r >= 95) return 100;
  if (r >= 80) return 85;
  if (r >= 70) return 75;
  return 65;
}

interface CustomMapPlan {
  openSeq?: number[];
  maxCheap?: number; // cap cheap towers (Minigun/Vulcan) so slots remain for endgame towers!
  midTargets?: Array<{ id: number; minWave: number; maxCount: number }>;
  dpsOrder?: number[];
  useEmergencyMines?: boolean;
  avoidExplode?: boolean;
  saveForMid?: boolean;
}

const MAP_PLANS: Record<number, CustomMapPlan> = {
  0: { dpsOrder: [2, 1] },
  1: { dpsOrder: [1] },
  2: { dpsOrder: [1, 2] },
  3: {
    // Destroyed building: $2500, 1 path, Wave 15 is Dracula (10k Air Boss). Build Vulcans -> 1x Freezer + 2x Harpoon!
    openSeq: [2, 2, 2, 2, 2],
    maxCheap: 12,
    midTargets: [
      { id: 8, minWave: 7, maxCount: 1 },   // Freezer (#8) slows Dracula 75%
      { id: 11, minWave: 9, maxCount: 3 },  // Harpoon (#11) 200px sniper destroys Dracula!
      { id: 4, minWave: 5, maxCount: 3 },
    ],
    dpsOrder: [11, 4, 6, 2, 1],
    saveForMid: true,
  },
  4: {
    // City: $1250, 1 path, 3 bosses. Build Vulcans -> upgrade -> Freezer (#8) -> Harpoon (#11) -> Flamethrower (#10) (skip Cannon!)
    openSeq: [2, 2, 2, 2, 2],
    maxCheap: 22,
    midTargets: [
      { id: 8, minWave: 8, maxCount: 1 },
      { id: 11, minWave: 10, maxCount: 2 },
      { id: 10, minWave: 12, maxCount: 3 },
    ],
    dpsOrder: [2, 6, 10, 11],
    saveForMid: false,
  },
  5: {
    // The Beach: $8500, 10 paths (100% convergence!), W1 = 19x Ghost (Air)
    openSeq: [11, 9],
    midTargets: [
      { id: 10, minWave: 2, maxCount: 3 },
      { id: 11, minWave: 3, maxCount: 5 },
      { id: 9, minWave: 5, maxCount: 4 },
    ],
    dpsOrder: [11, 10, 9],
  },
  7: { dpsOrder: [2, 3] },
  9: {
    // Military Base: $12000, W1 = 28x Skeleton
    openSeq: [10, 11, 9],
    midTargets: [
      { id: 10, minWave: 2, maxCount: 4 },
      { id: 11, minWave: 3, maxCount: 4 },
      { id: 9, minWave: 4, maxCount: 4 },
    ],
    dpsOrder: [10, 11, 9],
  },
  14: {
    // Holiday Horrors: $1000, 11 paths (100% convergence). Keep early Vulcan/Cannon, save for Cryo + Harpoon
    openSeq: [2, 2, 2],
    maxCheap: 12,
    midTargets: [
      { id: 9, minWave: 9, maxCount: 3 },
      { id: 11, minWave: 11, maxCount: 3 },
    ],
    dpsOrder: [2, 3, 11, 9],
    useEmergencyMines: true,
    saveForMid: true,
  },
  22: { dpsOrder: [1, 2] },
  23: {
    openSeq: [1, 1, 1],
    maxCheap: 28,
    midTargets: [{ id: 3, minWave: 10, maxCount: 5 }],
    dpsOrder: [1, 3],
  },
  24: {
    // Destroyed Factory: start with 5x Minigun ($1000), then Rocket + Tesla!
    openSeq: [1, 1, 1, 1, 1],
    maxCheap: 18,
    midTargets: [
      { id: 4, minWave: 8, maxCount: 6 },
      { id: 6, minWave: 11, maxCount: 4 },
    ],
    dpsOrder: [1, 2, 4, 6, 3],
  },
  25: {
    // A Shore of Survivals: W19/20! Don't stall upgrades with saveForMid; cap Vulcans at 18 -> Cryo + Tesla!
    openSeq: [2, 2, 2, 2],
    maxCheap: 18,
    midTargets: [
      { id: 9, minWave: 11, maxCount: 2 },
      { id: 6, minWave: 9, maxCount: 4 },
    ],
    dpsOrder: [2, 6, 9, 3],
    saveForMid: false,
  },
  28: {
    // Area 52: V2 configuration that won 131.7% HP 0 leaks!
    openSeq: [1, 1, 1, 1],
    maxCheap: 16,
    midTargets: [{ id: 9, minWave: 11, maxCount: 5 }],
    dpsOrder: [9, 3, 1],
    saveForMid: false,
  },
  29: {
    // Desert Escape: build Minigun/Vulcan + 1x Cryo + 2x Harpoon (skip Cannon spam!) + emergency Mines
    openSeq: [1, 1, 2, 2],
    maxCheap: 22,
    midTargets: [
      { id: 9, minWave: 14, maxCount: 1 },
      { id: 11, minWave: 15, maxCount: 2 },
    ],
    dpsOrder: [1, 2, 11, 9],
    useEmergencyMines: true,
    avoidExplode: true,
    saveForMid: false,
  },
};

function playInsaneCampaignMap(map: MapTemplate) {
  const plan = MAP_PLANS[map.numeric_id] ?? {};
  const state = createMatchState(catalog, {
    mapId: map.numeric_id,
    difficultyIndex: 3,
    sandboxUnlockAllTowers: false,
    seed: 0x13579bdf,
  });

  const slots = analyzeSlots(map);
  const pathKeys = Object.keys(map.paths);
  const avail = new Set(map.towers_enabled);

  let openIdx = 0;
  let cd = 0;
  let minesUsed = 0;
  let soldCount = 0;
  let firstLeakWave: number | null = null;

  while (state.phase === 'playing' && state.elapsedMs < 4500 * 1000) {
    const prevLeaks = state.leaks;
    for (const d of [...state.drops]) {
      collectMapDrop(state, catalog, d.uid);
    }
    const busy = state.towers.some((t) => t.buildState === 'constructing' || t.buildState === 'upgrading');
    if (!busy && state.creeps.length === 0 && state.deferredSpawns.length === 0 && state.firePatches.length === 0 && state.nextWaveTimeMs !== null && state.nextWaveTimeMs - state.elapsedMs > 800) {
      callNextWaveEarly(state);
    }

    if (cd <= 0) {
      cd = 300;
      const occupied = new Set(state.towers.map((t) => t.slotIndex));
      const free = slots.filter((s) => !occupied.has(s.idx));

      const activePids = new Set<string>();
      const urgentPids = new Set<string>();
      let needAir = false;
      let needGround = false;
      for (const c of state.creeps) {
        activePids.add(c.pathId);
        urgentPids.add(c.pathId);
        if (c.layer === 'air') needAir = true;
        else needGround = true;
      }
      for (const h of state.pathHints) activePids.add(h.pathId);
      const curW = Math.max(1, state.currentWave);
      for (const q of state.spawnQueue) {
        if (q.waveNumber === curW || q.waveNumber === curW + 1) {
          activePids.add(q.pathId);
          if (q.waveNumber === curW && !q.spawned) urgentPids.add(q.pathId);
          const e = catalog.enemiesById.get(q.enemyId);
          if (e?.layer === 'air') needAir = true;
          else if (e) needGround = true;
        }
      }

      const pickBestSlot = (tid: number) => {
        const tpl = catalog.towersById.get(tid)!;
        const r1 = snapR(tpl.levels[0].range);
        const r5 = snapR(tpl.levels[4].range);
        const hitsAir = canTowerTargetLayer(tpl.targeting, 'air');
        const hitsGround = canTowerTargetLayer(tpl.targeting, 'ground');

        return free
          .map((s) => {
            let activeCov = 0;
            let urgentCov = 0;
            let uncoveredBonus = 0;
            for (const pid of activePids) {
              const l1 = s.lenByPath[pid]?.[r1] ?? 0;
              if (l1 > 0) {
                activeCov += l1;
                if (urgentPids.has(pid)) urgentCov += l1;
                const covered = state.towers.some((t) => {
                  if (t.templateId === 7 || t.templateId === 12 || t.templateId === 0 || t.templateId === 17) return false;
                  const tTpl = catalog.towersById.get(t.templateId)!;
                  if (hitsAir && needAir && !canTowerTargetLayer(tTpl.targeting, 'air')) return false;
                  if (hitsGround && needGround && !canTowerTargetLayer(tTpl.targeting, 'ground')) return false;
                  const tr = tTpl.levels[t.levelIndex].range;
                  return (slots[t.slotIndex].distByPath[pid] ?? Infinity) <= tr;
                });
                if (!covered) uncoveredBonus += l1 * 12;
              }
            }
            const totalCov = pathKeys.reduce((acc, pk) => acc + (s.lenByPath[pk]?.[r5] ?? 0), 0);
            if (activeCov === 0 && totalCov === 0) return { s, score: -1 };
            const convPaths = pathKeys.filter((pk) => s.distByPath[pk] <= r1).length;
            let score = urgentCov * 3 + activeCov * 1.5 + totalCov * 0.4 + uncoveredBonus;
            score *= 1 + (convPaths / Math.max(1, pathKeys.length)) * 2.5;
            if (plan.avoidExplode && tpl.levels[0].cost >= 1000 && s.minDistAny <= 70) {
              score *= 0.25;
            }
            return { s, score };
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)[0]?.s;
      };

      const tryBuild = (tid: number, ignoreCheapCap = false): boolean => {
        if (!avail.has(tid)) return false;
        if (!ignoreCheapCap && plan.maxCheap !== undefined && (tid === 1 || tid === 2)) {
          const cheapCount = state.towers.filter((t) => t.templateId === 1 || t.templateId === 2).length;
          if (cheapCount >= plan.maxCheap) return false;
        }
        const tpl = catalog.towersById.get(tid)!;
        if (state.cash < tpl.levels[0].cost) return false;
        const sl = pickBestSlot(tid);
        if (!sl) return false;
        return buildTower(state, catalog, sl.idx, tid).ok;
      };

      // Sell a cheap tower to make room for an expensive midTarget if free slots are scarce or empty!
      const tryReplaceCheapWith = (tid: number): boolean => {
        if (!avail.has(tid)) return false;
        const tpl = catalog.towersById.get(tid)!;
        if (state.cash < tpl.levels[0].cost) return false;
        const cheap = state.towers
          .filter((t) => (t.templateId === 1 || t.templateId === 2 || t.templateId === 3) && t.buildState === 'active')
          .sort((a, b) => slots[b.slotIndex].totalLen100 - slots[a.slotIndex].totalLen100)[0];
        if (!cheap) return false;
        const sIdx = cheap.slotIndex;
        if (sellTower(state, catalog, sIdx).ok) {
          soldCount++;
          return buildTower(state, catalog, sIdx, tid).ok;
        }
        return false;
      };

      let acted = false;

      if (plan.useEmergencyMines && avail.has(0) && minesUsed < 8 && state.cash >= 75 && state.creeps.length > 0) {
        const threatCreep = [...state.creeps]
          .filter((c) => c.layer === 'ground' && !c.underTunnel)
          .sort((a, b) => b.distanceTraveled - a.distanceTraveled)[0];
        if (threatCreep && (state.leaks > 0 || threatCreep.maxHp >= 10000 || threatCreep.creepType === 'TYPE_EXPLODE')) {
          const nearSlot = free.find((s) => Math.hypot(s.x - threatCreep.x, s.y - threatCreep.y) <= 68);
          if (nearSlot && buildTower(state, catalog, nearSlot.idx, 0).ok) {
            minesUsed++;
            acted = true;
          }
        }
      }

      if (!acted && plan.openSeq && openIdx < plan.openSeq.length) {
        const want = plan.openSeq[openIdx];
        if (tryBuild(want, true)) {
          openIdx++;
          acted = true;
        }
      }

      if (!acted && needAir) {
        const airUncovered = [...urgentPids].some((pk) =>
          !state.towers.some((t) => {
            const tTpl = catalog.towersById.get(t.templateId)!;
            return canTowerTargetLayer(tTpl.targeting, 'air') && (slots[t.slotIndex].distByPath[pk] ?? Infinity) <= tTpl.levels[t.levelIndex].range;
          }),
        );
        if (airUncovered) {
          for (const tid of [11, 16, 14, 1, 2, 4, 6, 9, 5]) {
            if (tryBuild(tid, true)) { acted = true; break; }
          }
        }
      }
      if (!acted && needGround) {
        const gndUncovered = [...urgentPids].some((pk) =>
          !state.towers.some((t) => {
            const tTpl = catalog.towersById.get(t.templateId)!;
            return canTowerTargetLayer(tTpl.targeting, 'ground') && (slots[t.slotIndex].distByPath[pk] ?? Infinity) <= tTpl.levels[t.levelIndex].range;
          }),
        );
        if (gndUncovered) {
          for (const tid of [2, 1, 3, 10, 4, 6, 9]) {
            if (tryBuild(tid, true)) { acted = true; break; }
          }
        }
      }

      let savingForMid = false;
      if (!acted && plan.midTargets) {
        for (const mt of plan.midTargets) {
          if (!avail.has(mt.id) || state.currentWave < mt.minWave) continue;
          const cnt = state.towers.filter((t) => t.templateId === mt.id).length;
          if (cnt >= mt.maxCount) continue;
          const cost = catalog.towersById.get(mt.id)!.levels[0].cost;
          if (state.cash >= cost) {
            if (tryBuild(mt.id, true) || (free.length === 0 && tryReplaceCheapWith(mt.id))) {
              acted = true;
              break;
            }
          } else if (plan.saveForMid && state.towers.length >= 6 && state.livesHp >= state.maxLivesHp * 0.65) {
            savingForMid = true;
            break;
          }
        }
      }

      if (!acted && !savingForMid) {
        const up = state.towers
          .filter((t) => t.buildState === 'active' && t.levelIndex < 4)
          .map((t) => {
            const tpl = catalog.towersById.get(t.templateId)!;
            const cost = getTowerUpgradeCost(tpl, t.levelIndex);
            if (cost === null || state.cash < cost) return null;
            const sl = slots[t.slotIndex];
            const conv = sl.pathsHit100 / Math.max(1, pathKeys.length);
            let prio = conv * 10;
            if ([11, 14, 16, 8, 9, 10, 12].includes(t.templateId)) prio += 9;
            if (t.templateId === 2) prio += 5;
            if (t.templateId === 1 && t.levelIndex === 2) prio += 4;
            return { t, cost, prio };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .sort((a, b) => b.prio - a.prio || a.cost - b.cost)[0];

        if (up && (up.prio >= 1 || free.length === 0 || state.towers.length >= 4)) {
          if (upgradeTower(state, catalog, up.t.slotIndex).ok) acted = true;
        }
      }

      if (!acted && !savingForMid) {
        const order = plan.dpsOrder ?? [2, 1, 4, 6, 3, 10, 11, 9];
        for (const tid of order) {
          if (tryBuild(tid)) { acted = true; break; }
        }
      }

      if (!acted && !savingForMid) {
        const anyUp = state.towers
          .filter((t) => t.buildState === 'active' && t.levelIndex < 4)
          .map((t) => ({ t, cost: getTowerUpgradeCost(catalog.towersById.get(t.templateId)!, t.levelIndex) }))
          .filter((x) => x.cost !== null && state.cash >= x.cost)
          .sort((a, b) => a.cost! - b.cost!)[0];
        if (anyUp) upgradeTower(state, catalog, anyUp.t.slotIndex);
      }
    }

    stepSimulation(state, catalog, 250);
    if (state.leaks > prevLeaks && firstLeakWave === null) {
      firstLeakWave = state.currentWave;
    }
    cd -= 250;
  }

  return {
    id: map.numeric_id,
    name: map.name,
    won: state.phase === 'won',
    livesPct: +((state.livesHp / state.maxLivesHp) * 100).toFixed(1),
    wave: `${state.currentWave}/${state.totalWaves}`,
    leaks: state.leaks,
    firstLeakWave,
    sold: soldCount,
    remCash: state.cash,
    topTowers: Object.entries(
      state.towers.reduce((acc, t) => {
        const nm = catalog.towersById.get(t.templateId)!.name;
        acc[nm] = (acc[nm] || 0) + 1;
        return acc;
      }, {} as Record<string, number>),
    ).map(([k, v]) => `${k}x${v}`).join(', '),
  };
}

const targetMapIds = [0, 1, 2, 3, 4, 5, 7, 9, 14, 22, 23, 24, 25, 28, 29];
const results = targetMapIds.map((id) => playInsaneCampaignMap(catalog.mapsById.get(id)!));

console.log('=== INSANE CAMPAIGN PLAYER ATTEMPT V2 (15 MAPS, 0% PROPS) ===');
console.table(results);
console.log('Total Insane Campaign Wins:', results.filter((r) => r.won).length + '/' + results.length);
writeFileSync(resolve('evaluate/results/insane_campaign_wins.json'), JSON.stringify(results, null, 2));
