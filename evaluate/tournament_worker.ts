import { parentPort, workerData } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildGameDataCatalog } from '../src/engine/loader.ts';
import {
  canTowerTargetLayer,
  getAvailableTowerIdsForMap,
  getTowerSellRefund,
  getTowerUpgradeCost,
  parseEnemyBehaviorType,
  resolveWaveCreepCandidates,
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
import type { GameDataCatalog, GameState, MapTemplate, RawGameData } from '../src/engine/types.ts';

export type StrategyId =
  | 'S1_MinigunFirst'
  | 'S2_VulcanFirst'
  | 'S3_BalancedPro'
  | 'S4_BoosterCluster'
  | 'S5_NapalmFrostAoE'
  | 'S6_LaserThunder'
  | 'S7_SellAndPivot'
  | 'S8_AntiSpecialRange';

export interface JobTask {
  mapId: number;
  difficultyIndex: 2 | 3;
  sandbox: boolean;
  strategy: StrategyId;
}

export interface TowerStatRecord {
  templateId: number;
  count: number;
  totalDamage: number;
  kills: number;
  investedCost: number;
}

export interface JobResult {
  mapId: number;
  mapName: string;
  difficultyIndex: 2 | 3;
  sandbox: boolean;
  strategy: StrategyId;
  won: boolean;
  livesHp: number;
  maxLivesHp: number;
  livesPct: number;
  leaks: number;
  kills: number;
  wavesReached: number;
  totalWaves: number;
  elapsedSec: number;
  totalDamage: number;
  totalInvested: number;
  remainingCash: number;
  dpg: number;
  towerStats: TowerStatRecord[];
}

interface SlotProfile {
  slotIndex: number;
  x: number;
  y: number;
  minDist: number;
  covByPath: Record<string, Record<number, number>>;
  cov65: number;
  cov75: number;
  cov85: number;
  cov100: number;
  cov120: number;
  cov150: number;
  cov200: number;
  neighbors95: number[];
  earlyBias: number;
}

interface MapProfile {
  slots: SlotProfile[];
  pathIds: string[];
  hasAir: boolean;
  airRatio: number;
  hasExplode: boolean;
  hasLockOrDowngrade: boolean;
  hasHeavyBoss: boolean;
}

const RADII = [65, 75, 85, 100, 120, 150, 200] as const;

function isInTunnel(x: number, y: number, map: MapTemplate): boolean {
  for (const area of map.areas) {
    if (x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height) {
      if ((area.flags[1] ?? area.flags[0] ?? 1) >= 1) return true;
    }
  }
  return false;
}

function buildMapProfile(map: MapTemplate, catalog: GameDataCatalog): MapProfile {
  const pathSamplesById: Record<string, Array<{ x: number; y: number; progressRatio: number }>> = {};
  const pathIds = Object.keys(map.paths);

  for (const pathId of pathIds) {
    const pts = map.paths[pathId];
    const samples: Array<{ x: number; y: number; progressRatio: number }> = [];
    let totalLen = 0;
    const segLens: number[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      segLens.push(l);
      totalLen += l;
    }
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const l = segLens[i];
      const steps = Math.max(1, Math.ceil(l / 6));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const x = a[0] + (b[0] - a[0]) * t;
        const y = a[1] + (b[1] - a[1]) * t;
        if (!isInTunnel(x, y, map)) {
          samples.push({ x, y, progressRatio: totalLen > 0 ? (acc + l * t) / totalLen : 0 });
        }
      }
      acc += l;
    }
    pathSamplesById[pathId] = samples;
  }

  const slots: SlotProfile[] = map.tower_slots.map((slot, slotIndex) => {
    let minDist = Infinity;
    const covByPath: Record<string, Record<number, number>> = {};
    let cov65 = 0;
    let cov75 = 0;
    let cov85 = 0;
    let cov100 = 0;
    let cov120 = 0;
    let cov150 = 0;
    let cov200 = 0;
    let progSum = 0;
    let progCount = 0;

    for (const pathId of pathIds) {
      const pCov: Record<number, number> = { 65: 0, 75: 0, 85: 0, 100: 0, 120: 0, 150: 0, 200: 0 };
      for (const pt of pathSamplesById[pathId]) {
        const d = Math.hypot(pt.x - slot[0], pt.y - slot[1]);
        if (d < minDist) minDist = d;
        for (const r of RADII) {
          if (d <= r) pCov[r] += 6;
        }
        if (d <= 85) {
          progSum += 1 - pt.progressRatio;
          progCount += 1;
        }
      }
      covByPath[pathId] = pCov;
      cov65 += pCov[65];
      cov75 += pCov[75];
      cov85 += pCov[85];
      cov100 += pCov[100];
      cov120 += pCov[120];
      cov150 += pCov[150];
      cov200 += pCov[200];
    }

    const neighbors95: number[] = [];
    for (let j = 0; j < map.tower_slots.length; j++) {
      if (j === slotIndex) continue;
      const other = map.tower_slots[j];
      if (Math.hypot(other[0] - slot[0], other[1] - slot[1]) <= 95) {
        neighbors95.push(j);
      }
    }

    return {
      slotIndex,
      x: slot[0],
      y: slot[1],
      minDist,
      covByPath,
      cov65,
      cov75,
      cov85,
      cov100,
      cov120,
      cov150,
      cov200,
      neighbors95,
      earlyBias: progCount > 0 ? progSum / progCount : 0,
    };
  });

  let totalCreeps = 0;
  let airCreeps = 0;
  let hasExplode = false;
  let hasLockOrDowngrade = false;
  let hasHeavyBoss = false;
  const bossIds = new Set([10, 11, 12, 20, 24]);

  for (const w of map.waves) {
    const resolvedCandidatesByIndex: number[][] = [];
    for (const s of w.spawns) {
      totalCreeps += s.count;
      for (let i = 0; i < s.count; i++) {
        const ids = resolveWaveCreepCandidates(s, resolvedCandidatesByIndex);
        for (const id of ids) {
          const e = catalog.enemiesById.get(id);
          if (!e) continue;
          if (e.layer === 'air') airCreeps += 1 / ids.length;
          const beh = parseEnemyBehaviorType(e);
          if (beh === 'TYPE_EXPLODE') hasExplode = true;
          if (beh === 'TYPE_LOCK' || beh === 'TYPE_DOWNGRADE') hasLockOrDowngrade = true;
          if (bossIds.has(e.id)) hasHeavyBoss = true;
        }
      }
    }
  }

  return {
    slots,
    pathIds,
    hasAir: airCreeps > 0,
    airRatio: totalCreeps > 0 ? airCreeps / totalCreeps : 0,
    hasExplode,
    hasLockOrDowngrade,
    hasHeavyBoss,
  };
}

function snapRadius(range: number): number {
  if (range >= 190) return 200;
  if (range >= 145) return 150;
  if (range >= 115) return 120;
  if (range >= 95) return 100;
  if (range >= 80) return 85;
  if (range >= 70) return 75;
  return 65;
}

function getActiveThreatContext(state: GameState, catalog: GameDataCatalog) {
  const activePaths = new Set<string>();
  const urgentPaths = new Set<string>();
  let needAir = false;
  let needGround = false;

  for (const c of state.creeps) {
    activePaths.add(c.pathId);
    urgentPaths.add(c.pathId);
    if (c.layer === 'air') needAir = true;
    else needGround = true;
  }
  for (const h of state.pathHints) {
    activePaths.add(h.pathId);
  }

  const targetWave = Math.max(1, state.currentWave);
  for (const item of state.spawnQueue) {
    if (item.waveNumber === targetWave || item.waveNumber === targetWave + 1) {
      activePaths.add(item.pathId);
      if (item.waveNumber === targetWave && !item.spawned) {
        urgentPaths.add(item.pathId);
      }
      const e = catalog.enemiesById.get(item.enemyId);
      if (e) {
        if (e.layer === 'air') needAir = true;
        else needGround = true;
      }
    }
  }

  return { activePaths, urgentPaths, needAir, needGround };
}

function getPathDefenseMap(
  state: GameState,
  profile: MapProfile,
  catalog: GameDataCatalog,
): Record<string, { groundCov: number; airCov: number; groundCount: number; airCount: number }> {
  const res: Record<string, { groundCov: number; airCov: number; groundCount: number; airCount: number }> = {};
  for (const pid of profile.pathIds) {
    res[pid] = { groundCov: 0, airCov: 0, groundCount: 0, airCount: 0 };
  }
  for (const t of state.towers) {
    if (t.templateId === 12 || t.templateId === 7 || t.templateId === 8) continue;
    const tpl = catalog.towersById.get(t.templateId);
    if (!tpl) continue;
    const lv = tpl.levels[t.levelIndex];
    const rKey = snapRadius(lv.range);
    const slot = profile.slots[t.slotIndex];
    if (!slot) continue;
    for (const pid of profile.pathIds) {
      const cov = slot.covByPath[pid]?.[rKey] ?? 0;
      if (cov > 0) {
        if (canTowerTargetLayer(tpl.targeting, 'ground')) {
          res[pid].groundCov += cov;
          res[pid].groundCount += 1;
        }
        if (canTowerTargetLayer(tpl.targeting, 'air')) {
          res[pid].airCov += cov;
          res[pid].airCount += 1;
        }
      }
    }
  }
  return res;
}

function getPreferredSlot(
  profile: MapProfile,
  occupied: Set<number>,
  towerId: number,
  catalog: GameDataCatalog,
  state: GameState,
  threat: ReturnType<typeof getActiveThreatContext>,
  pathDef: Record<string, { groundCov: number; airCov: number; groundCount: number; airCount: number }>,
  avoidExplodeRadius: boolean,
): SlotProfile | null {
  const tpl = catalog.towersById.get(towerId);
  if (!tpl) return null;
  const lv5Range = tpl.levels[4].range;
  const lv1Range = tpl.levels[0].range;
  const rKey1 = snapRadius(lv1Range);
  const rKey5 = snapRadius(lv5Range);

  const free = profile.slots.filter((s) => !occupied.has(s.slotIndex));
  if (free.length === 0) return null;

  if (towerId === 12) {
    let best: SlotProfile | null = null;
    let bestScore = -1;
    for (const s of free) {
      let existingValue = 0;
      for (const t of state.towers) {
        if (t.templateId === 12) continue;
        if (Math.hypot(t.x - s.x, t.y - s.y) <= 95) {
          existingValue += t.investedCost + 500;
        }
      }
      if (existingValue === 0 && s.neighbors95.length < 2) continue;
      const neighborPotential = s.neighbors95.reduce((sum, idx) => sum + (profile.slots[idx].cov85 > 0 ? 120 : 0), 0);
      const score = existingValue * 2.5 + neighborPotential + s.cov85 * 0.15;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  if (towerId === 7) {
    let best: SlotProfile | null = null;
    let bestScore = -1;
    for (const s of free) {
      if (s.cov85 < 80) continue;
      const nearbyDps = state.towers.filter((t) => t.templateId !== 7 && Math.hypot(t.x - s.x, t.y - s.y) <= 95).length;
      if (nearbyDps === 0) continue;
      const score = s.cov85 * (1 + nearbyDps * 0.6) * (0.7 + 0.3 * s.earlyBias);
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  const hitsAir = canTowerTargetLayer(tpl.targeting, 'air');
  const hitsGround = canTowerTargetLayer(tpl.targeting, 'ground');
  const boosterPositions = state.towers.filter((t) => t.templateId === 12);

  let best: SlotProfile | null = null;
  let bestScore = -Infinity;

  for (const s of free) {
    let activeCov1 = 0;
    let totalCov5 = 0;
    let uncoveredBonus = 0;

    for (const pid of profile.pathIds) {
      const c1 = s.covByPath[pid]?.[rKey1] ?? 0;
      const c5 = s.covByPath[pid]?.[rKey5] ?? 0;
      totalCov5 += c5;

      if (threat.activePaths.has(pid) && c1 > 0) {
        const isUrgent = threat.urgentPaths.has(pid);
        const weight = isUrgent ? 3.5 : 2.0;
        activeCov1 += c1 * weight;

        const def = pathDef[pid];
        if (hitsAir && threat.needAir && def.airCount === 0) {
          uncoveredBonus += c1 * 10;
        }
        if (hitsGround && threat.needGround && def.groundCount === 0) {
          uncoveredBonus += c1 * 8;
        }
      }
    }

    if (activeCov1 === 0 && totalCov5 === 0) continue;
    if (lv1Range <= 70 && activeCov1 === 0 && s.cov65 === 0 && s.cov75 === 0) continue;

    let score = activeCov1 + totalCov5 * 0.35 + uncoveredBonus;

    const insideBooster = boosterPositions.some((b) => Math.hypot(b.x - s.x, b.y - s.y) <= 95);
    if (insideBooster) score *= 1.55;
    score += s.neighbors95.length * 14;

    if (avoidExplodeRadius && profile.hasExplode && tpl.levels[0].cost >= 750) {
      score *= s.minDist <= 72 ? 0.3 : 1.2;
    }

    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

function runSingleMatch(
  catalog: GameDataCatalog,
  map: MapTemplate,
  profile: MapProfile,
  job: JobTask,
): JobResult {
  const state = createMatchState(catalog, {
    mapId: job.mapId,
    difficultyIndex: job.difficultyIndex,
    sandboxUnlockAllTowers: job.sandbox,
    seed: 0x13579bdf,
  });

  const available = new Set(getAvailableTowerIdsForMap(map, job.sandbox));
  const pickAvail = (prefs: number[], reqLayer?: 'air' | 'ground'): number | null => {
    for (const id of prefs) {
      if (!available.has(id)) continue;
      if (reqLayer) {
        const tpl = catalog.towersById.get(id);
        if (!tpl || !canTowerTargetLayer(tpl.targeting, reqLayer)) continue;
      }
      return id;
    }
    return null;
  };

  let decisionCooldownMs = 0;
  let minesPlaced = 0;
  let moneyTowerBuilt = false;
  let pivotDoneCount = 0;
  const maxIdleTimeMs = 4500 * 1000;

  while (state.phase === 'playing' && state.elapsedMs < maxIdleTimeMs) {
    for (const drop of [...state.drops]) {
      if (state.elapsedMs - (drop.expiresAtMs - 4500) >= 350) {
        collectMapDrop(state, catalog, drop.uid);
      }
    }

    const busyBuilding = state.towers.some((t) => t.buildState === 'constructing' || t.buildState === 'upgrading');
    if (
      !busyBuilding &&
      state.creeps.length === 0 &&
      state.deferredSpawns.length === 0 &&
      state.firePatches.length === 0 &&
      state.nextWaveTimeMs !== null &&
      state.nextWaveTimeMs - state.elapsedMs > 800
    ) {
      callNextWaveEarly(state);
    }

    if (decisionCooldownMs <= 0) {
      decisionCooldownMs = 400;
      const occupied = new Set(state.towers.map((t) => t.slotIndex));
      const threat = getActiveThreatContext(state, catalog);
      const pathDef = getPathDefenseMap(state, profile, catalog);
      const waveProgress = state.currentWave / Math.max(1, state.totalWaves);

      // Only trigger emergency plug when an active urgent path has ZERO towers covering that layer!
      let urgentNeedsAir = false;
      let urgentNeedsGround = false;
      for (const pid of threat.urgentPaths) {
        if (threat.needAir && (pathDef[pid]?.airCount ?? 0) === 0) urgentNeedsAir = true;
        if (threat.needGround && (pathDef[pid]?.groundCount ?? 0) === 0) urgentNeedsGround = true;
      }

      const totalCombatInvested = state.towers
        .filter((t) => t.templateId !== 12 && t.templateId !== 7)
        .reduce((s, t) => s + t.investedCost, 0);
      const hasBooster = state.towers.some((t) => t.templateId === 12);

      let acted = false;

      const tryBuild = (tid: number | null, avoidExplode = false): boolean => {
        if (tid === null) return false;
        const tpl = catalog.towersById.get(tid);
        if (!tpl || state.cash < tpl.levels[0].cost) return false;
        const slot = getPreferredSlot(profile, occupied, tid, catalog, state, threat, pathDef, avoidExplode);
        if (!slot) return false;
        return buildTower(state, catalog, slot.slotIndex, tid).ok;
      };

      const tryUpgradePriority = (priorityFilter?: (tid: number) => number): boolean => {
        const cands = state.towers
          .filter((t) => t.buildState === 'active' && t.levelIndex < 4)
          .map((t) => {
            const tpl = catalog.towersById.get(t.templateId)!;
            const cost = getTowerUpgradeCost(tpl, t.levelIndex);
            if (cost === null || state.cash < cost) return null;
            let prio = priorityFilter ? priorityFilter(t.templateId) : 1;
            if (t.templateId === 12) {
              const covered = state.towers.filter(
                (o) => o.uid !== t.uid && o.templateId !== 12 && Math.hypot(o.x - t.x, o.y - t.y) <= 95,
              ).length;
              prio = covered >= 2 ? 15 : 1;
            }
            if (t.templateId === 1 && t.levelIndex === 2) prio += 3;
            if (t.templateId === 14 || t.templateId === 16) prio += 4;
            const slot = profile.slots[t.slotIndex];
            const touchesActive = slot && [...threat.activePaths].some((pid) => (slot.covByPath[pid]?.[100] ?? 0) > 0);
            if (!touchesActive) prio -= 5;
            return { tower: t, cost, prio };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .sort((a, b) => b.prio - a.prio || a.cost - b.cost);

        if (cands.length > 0) {
          return upgradeTower(state, catalog, cands[0].tower.slotIndex).ok;
        }
        return false;
      };

      // 1) Emergency gap-plugging ONLY when 0 towers cover that layer on an active path
      if (urgentNeedsAir) {
        const airPick =
          job.strategy === 'S2_VulcanFirst'
            ? pickAvail([11, 16, 14, 2, 1, 4, 6, 9], 'air')
            : job.strategy === 'S6_LaserThunder'
              ? pickAvail([16, 14, 11, 4, 1, 2, 6, 9], 'air')
              : pickAvail([11, 16, 14, 1, 2, 4, 6, 9], 'air');
        if (tryBuild(airPick)) acted = true;
      }
      if (!acted && urgentNeedsGround) {
        const gndPick =
          job.strategy === 'S1_MinigunFirst'
            ? pickAvail([1, 2, 3, 4, 10, 6, 14, 15, 16], 'ground')
            : job.strategy === 'S5_NapalmFrostAoE'
              ? pickAvail([15, 13, 10, 4, 3, 9, 2, 1, 6], 'ground')
              : pickAvail([15, 10, 9, 3, 2, 1, 4, 6, 14, 16], 'ground');
        if (tryBuild(gndPick)) acted = true;
      }

      // 2) Emergency Mine P1 / Net Mine in S8
      if (
        !acted &&
        job.strategy === 'S8_AntiSpecialRange' &&
        (state.leaks > 0 || (profile.hasHeavyBoss && waveProgress > 0.6)) &&
        minesPlaced < 5 &&
        state.creeps.length > 0
      ) {
        const leading = [...state.creeps].sort((a, b) => b.distanceTraveled - a.distanceTraveled)[0];
        const mineId = leading.layer === 'air' ? pickAvail([17]) : pickAvail([0]);
        if (mineId !== null && state.cash >= 100) {
          const nearSlot = profile.slots.find(
            (s) => !occupied.has(s.slotIndex) && Math.hypot(s.x - leading.x, s.y - leading.y) <= 75,
          );
          if (nearSlot && buildTower(state, catalog, nearSlot.slotIndex, mineId).ok) {
            minesPlaced++;
            acted = true;
          }
        }
      }

      // 3) S7 Sell & Pivot when stable and >= 5 towers
      if (
        !acted &&
        job.strategy === 'S7_SellAndPivot' &&
        waveProgress >= 0.4 &&
        pivotDoneCount < 6 &&
        state.livesHp >= state.maxLivesHp * 0.7 &&
        state.towers.length >= 5
      ) {
        const endgameTarget = pickAvail([15, 14, 16, 13, 10, 11]);
        if (endgameTarget !== null) {
          const tgtCost = catalog.towersById.get(endgameTarget)!.levels[0].cost;
          const sellCand = state.towers
            .filter((t) => (t.templateId === 1 || t.templateId === 2 || t.templateId === 7) && t.buildState === 'active')
            .sort((a, b) => a.investedCost - b.investedCost)[0];
          if (sellCand) {
            const refund = getTowerSellRefund(sellCand.investedCost, map.sell_refund_ratio ?? 0.8);
            if (state.cash < tgtCost && state.cash + refund >= tgtCost) {
              if (sellTower(state, catalog, sellCand.slotIndex).ok) {
                buildTower(state, catalog, sellCand.slotIndex, endgameTarget);
                pivotDoneCount++;
                acted = true;
              }
            }
          }
        }
      }

      // 4) Strategy-specific decision logic
      if (!acted) {
        switch (job.strategy) {
          case 'S1_MinigunFirst': {
            if (state.towers.length < 4) {
              acted = tryBuild(pickAvail([1, 2, 3, 4, 11, 16, 14, 10]));
            }
            if (!acted) acted = tryUpgradePriority((tid) => (tid === 1 ? 9 : 6));
            if (!acted) {
              const tid =
                state.towers.length >= 5 && state.cash >= 1500
                  ? pickAvail([12, 16, 14, 11, 4, 1, 2])
                  : pickAvail([1, 2, 11, 4, 16, 14, 3, 10]);
              acted = tryBuild(tid);
            }
            break;
          }

          case 'S2_VulcanFirst': {
            if (state.towers.length < 4) {
              acted = tryBuild(pickAvail([2, 1, 3, 4, 11, 16, 14, 10]));
            }
            if (!acted) acted = tryUpgradePriority((tid) => (tid === 2 ? 9 : 6));
            if (!acted) {
              const tid =
                state.towers.length >= 5 && state.cash >= 1500
                  ? pickAvail([12, 16, 14, 11, 4, 2, 1])
                  : pickAvail([2, 1, 11, 4, 16, 14, 3, 10]);
              acted = tryBuild(tid);
            }
            break;
          }

          case 'S3_BalancedPro': {
            if (!hasBooster && available.has(12) && totalCombatInvested >= 1500 && state.cash >= 1500) {
              acted = tryBuild(12);
            }
            if (!acted && (state.towers.length >= 4 || state.cash < 1500)) {
              acted = tryUpgradePriority((tid) =>
                tid === 12 ? 14 : tid === 14 || tid === 16 ? 11 : tid === 15 || tid === 13 || tid === 8 ? 9 : 6,
              );
            }
            if (!acted) {
              const target =
                state.cash >= 5500
                  ? pickAvail([15, 13, 14, 16, 10, 11, 8, 9, 4, 6, 3, 2, 1])
                  : state.cash >= 3000
                    ? pickAvail([16, 14, 8, 9, 4, 6, 3, 2, 1])
                    : state.cash >= 1000
                      ? pickAvail([4, 6, 3, 2, 1])
                      : pickAvail([2, 1]);
              acted = tryBuild(target);
            }
            break;
          }

          case 'S4_BoosterCluster': {
            if (available.has(12) && state.towers.filter((t) => t.templateId === 12).length < 2 && totalCombatInvested >= 1200 && state.cash >= 1500) {
              acted = tryBuild(12);
            }
            if (!acted) {
              acted = tryUpgradePriority((tid) => (tid === 12 ? 15 : tid === 14 || tid === 16 || tid === 15 ? 11 : 7));
            }
            if (!acted) {
              const target =
                state.cash >= 3000
                  ? pickAvail([15, 14, 16, 13, 10, 11, 8, 4, 6, 3, 2, 1])
                  : pickAvail([4, 6, 3, 2, 1]);
              acted = tryBuild(target);
            }
            break;
          }

          case 'S5_NapalmFrostAoE': {
            if (!hasBooster && available.has(12) && totalCombatInvested >= 2000 && state.cash >= 1500) {
              acted = tryBuild(12);
            }
            if (!acted) {
              acted = tryUpgradePriority((tid) => (tid === 12 ? 14 : tid === 15 || tid === 13 || tid === 8 || tid === 9 ? 11 : 6));
            }
            if (!acted) {
              const target =
                state.cash >= 5500
                  ? pickAvail([15, 13, 10, 8, 9, 16, 11, 4])
                  : state.cash >= 3000
                    ? pickAvail([8, 9, 16, 4, 6, 3])
                    : pickAvail([4, 6, 3, 2, 1]);
              acted = tryBuild(target);
            }
            break;
          }

          case 'S6_LaserThunder': {
            if (!hasBooster && available.has(12) && totalCombatInvested >= 2000 && state.cash >= 1500) {
              acted = tryBuild(12);
            }
            if (!acted) {
              acted = tryUpgradePriority((tid) => (tid === 12 ? 14 : tid === 14 || tid === 16 ? 12 : 5));
            }
            if (!acted) {
              const target =
                state.cash >= 3000
                  ? pickAvail([16, 14, 12, 11, 8, 4, 6])
                  : pickAvail([4, 6, 3, 2, 1]);
              acted = tryBuild(target);
            }
            break;
          }

          case 'S7_SellAndPivot': {
            if (!moneyTowerBuilt && available.has(7) && state.towers.length >= 2 && state.cash >= 1200 && waveProgress < 0.35) {
              if (tryBuild(7)) {
                moneyTowerBuilt = true;
                acted = true;
              }
            }
            if (!acted && !hasBooster && available.has(12) && totalCombatInvested >= 1500 && state.cash >= 1500) {
              acted = tryBuild(12);
            }
            if (!acted) {
              acted = tryUpgradePriority((tid) => (tid === 12 ? 14 : tid === 15 || tid === 14 || tid === 16 ? 11 : tid === 7 ? 7 : 5));
            }
            if (!acted) {
              const target =
                state.cash >= 3000
                  ? pickAvail([15, 14, 16, 13, 11, 10])
                  : pickAvail([4, 6, 3, 2, 1]);
              acted = tryBuild(target);
            }
            break;
          }

          case 'S8_AntiSpecialRange': {
            if (!hasBooster && available.has(12) && totalCombatInvested >= 1500 && state.cash >= 1500) {
              acted = tryBuild(12);
            }
            if (!acted) {
              acted = tryUpgradePriority((tid) => (tid === 12 ? 14 : tid === 14 || tid === 16 || tid === 15 || tid === 13 || tid === 9 ? 11 : 6));
            }
            if (!acted) {
              const target =
                state.cash >= 3000
                  ? pickAvail([15, 13, 14, 16, 11, 9, 8, 10])
                  : pickAvail([4, 3, 1, 2, 6]);
              acted = tryBuild(target, true);
            }
            break;
          }
        }
      }
    }

    stepSimulation(state, catalog, 250);
    decisionCooldownMs -= 250;
  }

  const byType = new Map<number, TowerStatRecord>();
  let totalDamage = 0;
  let totalInvested = 0;
  for (const t of state.towers) {
    totalDamage += t.totalDamage;
    totalInvested += t.investedCost;
    const rec = byType.get(t.templateId) ?? {
      templateId: t.templateId,
      count: 0,
      totalDamage: 0,
      kills: 0,
      investedCost: 0,
    };
    rec.count += 1;
    rec.totalDamage += t.totalDamage;
    rec.kills += t.kills;
    rec.investedCost += t.investedCost;
    byType.set(t.templateId, rec);
  }

  return {
    mapId: job.mapId,
    mapName: map.name,
    difficultyIndex: job.difficultyIndex,
    sandbox: job.sandbox,
    strategy: job.strategy,
    won: state.phase === 'won',
    livesHp: state.livesHp,
    maxLivesHp: state.maxLivesHp,
    livesPct: state.maxLivesHp > 0 ? +((state.livesHp / state.maxLivesHp) * 100).toFixed(1) : 0,
    leaks: state.leaks,
    kills: state.kills,
    wavesReached: state.currentWave,
    totalWaves: state.totalWaves,
    elapsedSec: +(state.elapsedMs / 1000).toFixed(1),
    totalDamage: Math.round(totalDamage),
    totalInvested,
    remainingCash: state.cash,
    dpg: totalInvested > 0 ? +(totalDamage / totalInvested).toFixed(3) : 0,
    towerStats: Array.from(byType.values()),
  };
}

if (parentPort) {
  const { jobs } = workerData as { jobs: JobTask[] };
  const raw = JSON.parse(readFileSync(resolve('public/data/game_data.json'), 'utf-8')) as RawGameData;
  const catalog = buildGameDataCatalog(raw);
  const profiles = new Map<number, MapProfile>();

  const results: JobResult[] = [];
  for (const job of jobs) {
    const map = catalog.mapsById.get(job.mapId)!;
    let prof = profiles.get(job.mapId);
    if (!prof) {
      prof = buildMapProfile(map, catalog);
      profiles.set(job.mapId, prof);
    }
    results.push(runSingleMatch(catalog, map, prof, job));
  }
  parentPort.postMessage(results);
}
