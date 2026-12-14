import { nextRandomInt } from './rng.ts';
import {
  FIXED_STEP_MS,
  MAX_TOWER_LEVEL_INDEX,
  TOWER_BUILD_DURATION_MS,
  canTowerTargetLayer,
  canUpgradeTower,
  distanceSq,
  getBoostedCooldownMs,
  getScaledEnemyStats,
  getSurvivalScaledValues,
  getTowerEffectRadius,
  getTowerLevelData,
  getTowerSecondaryDamage,
  getTowerSellRefund,
  parseEnemyBehaviorType,
} from './rules/sharedRules.ts';
import type {
  CreepInstance,
  FxEvent,
  GameActionResult,
  GameDataCatalog,
  GameSpeed,
  GameState,
  MapDropInstance,
  MapTemplate,
  Point2D,
  ScheduledSpawn,
  SoundTrigger,
  TowerBuildState,
  TowerInstance,
  TowerTemplate,
} from './types.ts';

export interface CreateMatchOptions {
  mapId?: number;
  difficultyIndex?: number;
  mode?: 'campaign' | 'survival';
  sandboxUnlockAllTowers?: boolean;
  propsCashBonusPct?: number;
  propsLivesBonusPct?: number;
  seed?: number;
}

const PROJECTILE_COLORS: Record<string, number> = {
  SimpleTower: 0xfacc15,
  PierceTower: 0xf97316,
  SplashTargetTower: 0xef4444,
  RangeTower: 0x38bdf8,
  RangeSlowTower: 0x67e8f9,
  SlowTower: 0x22d3ee,
  SplashArcTower: 0xfb923c,
  SplashTargetSlowTower: 0x60a5fa,
  SplashTargetFireTower: 0xdc2626,
  ChainTower: 0xa855f7,
  LaserTower: 0xf43f5e,
  MineTower: 0xf59e0b,
  NetTower: 0xa3e635,
  MineNetTower: 0x84cc16,
  MoneyTower: 0xfbbf24,
  PowerTower: 0x34d399,
};

function getProjectileSpeed(towerClass: string): number {
  switch (towerClass) {
    case 'SplashTargetTower':
    case 'SplashTargetSlowTower':
    case 'SplashTargetFireTower':
      return 340;
    case 'SlowTower':
      return 430;
    case 'NetTower':
      return 420;
    default:
      return 520;
  }
}

function getTowerShootSoundKind(tower: TowerTemplate): 'shoot' | 'cannon' | 'laser' | 'zap' {
  switch (tower.tower_class) {
    case 'ChainTower':
    case 'RangeTower':
      return 'zap';
    case 'LaserTower':
      return 'laser';
    case 'PierceTower':
    case 'SplashTargetTower':
    case 'SplashTargetFireTower':
    case 'SplashTargetSlowTower':
    case 'SlowTower':
      return 'cannon';
    default:
      return 'shoot';
  }
}

function resolveWavePathId(
  map: MapTemplate,
  pathIds: number[],
  rngState: number,
  forcedPathIds?: number[],
): { pathId: string; nextRngState: number } {
  const keys = Object.keys(map.paths);
  if (keys.length === 0) return { pathId: '1', nextRngState: rngState };

  const pool = forcedPathIds && forcedPathIds.length > 0 ? forcedPathIds : pathIds;
  let state = rngState;
  if (pool.length === 1) {
    const k = String(pool[0]);
    if (map.paths[k]) return { pathId: k, nextRngState: state };
  } else if (pool.length > 1) {
    const roll = nextRandomInt(state, pool.length);
    state = roll.nextState;
    const k = String(pool[roll.value]);
    if (map.paths[k]) return { pathId: k, nextRngState: state };
  }

  return { pathId: keys[0], nextRngState: state };
}

function appendWavesToQueue(
  queue: ScheduledSpawn[],
  map: MapTemplate,
  wavesToAdd: MapTemplate['waves'],
  baseOffsetMs: number,
  waveNumberOffset: number,
  initialRngState: number,
  forcedPathIds?: number[],
): number {
  let rngState = initialRngState;

  for (let wIdx = 0; wIdx < wavesToAdd.length; wIdx++) {
    const wave = wavesToAdd[wIdx];
    const pathChoice = resolveWavePathId(map, wave.path_ids, rngState, forcedPathIds);
    rngState = pathChoice.nextRngState;

    // 累加型波次時間（C++ `0x025a6c`: startTime = elapsed + wave_delay_ms）
    let cursorMs = baseOffsetMs + wave.wave_delay_ms;

    for (let sIdx = 0; sIdx < wave.spawns.length; sIdx++) {
      const spawn = wave.spawns[sIdx];
      if (spawn.delay !== null && spawn.delay !== undefined) {
        cursorMs = baseOffsetMs + spawn.delay;
      }

      const intervalMs = spawn.interval > 0 ? spawn.interval : wave.creep_interval_ms;
      const randomPool = spawn.random_enemy_ids?.map((id) => Number(id)) ?? null;

      let rolledEnemyId: number | null = null;
      if (randomPool && randomPool.length > 0 && spawn.reuse_rolled_flag) {
        const roll = nextRandomInt(rngState, randomPool.length);
        rngState = roll.nextState;
        rolledEnemyId = randomPool[roll.value];
      }

      for (let i = 0; i < spawn.count; i++) {
        let enemyId: number;
        if (rolledEnemyId !== null) {
          enemyId = rolledEnemyId;
        } else if (randomPool && randomPool.length > 0) {
          const roll = nextRandomInt(rngState, randomPool.length);
          rngState = roll.nextState;
          enemyId = randomPool[roll.value];
        } else {
          enemyId = Number(spawn.enemy_id);
        }

        queue.push({
          waveNumber: waveNumberOffset + (waveNumberOffset === 0 ? wave.wave : wIdx + 1),
          spawnTimeMs: cursorMs,
          enemyId,
          pathId: pathChoice.pathId,
          spawned: false,
        });

        cursorMs += intervalMs;
      }
    }
  }

  queue.sort((a, b) => a.spawnTimeMs - b.spawnTimeMs || a.waveNumber - b.waveNumber);
  return rngState;
}

function getNextPendingWaveTime(queue: ScheduledSpawn[]): number | null {
  for (const item of queue) {
    if (!item.spawned) return item.spawnTimeMs;
  }
  return null;
}

function getNextUnstartedWaveInfo(
  queue: ScheduledSpawn[],
): { waveNumber: number; spawnTimeMs: number } | null {
  const startedWaves = new Set<number>();
  for (const item of queue) {
    if (item.spawned) startedWaves.add(item.waveNumber);
  }
  for (const item of queue) {
    if (!item.spawned && !startedWaves.has(item.waveNumber)) {
      return { waveNumber: item.waveNumber, spawnTimeMs: item.spawnTimeMs };
    }
  }
  return null;
}

function announceWavePaths(state: GameState, waveNumber: number, durationMs = 3800): void {
  const wavePaths = new Set<string>();
  for (const item of state.spawnQueue) {
    if (item.waveNumber === waveNumber) {
      wavePaths.add(item.pathId);
    }
  }
  for (const pathId of wavePaths) {
    triggerPathHint(state, pathId, 0, 0, durationMs);
  }
}

function getCurrentWaveNumber(queue: ScheduledSpawn[], totalWaves: number): number {
  let maxSpawnedWave = 0;
  for (const item of queue) {
    if (item.spawned && item.waveNumber > maxSpawnedWave) {
      maxSpawnedWave = item.waveNumber;
    }
  }
  return Math.min(totalWaves, maxSpawnedWave);
}

/**
 * 建立一場新的塔防對戰初始狀態。
 */
function getTowerMuzzleAnimId(templateId: number, levelIndex: number): number | undefined {
  switch (templateId) {
    case 1:
      return levelIndex <= 1 ? 8 : levelIndex <= 3 ? 9 : 10;
    case 2:
      return levelIndex <= 1 ? 11 : levelIndex <= 3 ? 12 : 13;
    case 3:
      return 14;
    case 4:
      return levelIndex <= 1 ? 15 : levelIndex <= 3 ? 16 : 17;
    case 5:
      return levelIndex <= 1 ? 18 : levelIndex <= 3 ? 19 : 20;
    case 6:
      return 21;
    case 7:
      return 22;
    case 8:
      return 23;
    case 9:
      return 24;
    case 10:
      return levelIndex >= 4 ? 26 : 25;
    case 11:
      return levelIndex <= 1 ? 27 : levelIndex <= 3 ? 28 : 29;
    case 12:
      return 30;
    case 13:
      return 31;
    case 14:
      return 32;
    case 15:
      return 34;
    case 16:
      return 33;
    default:
      return undefined;
  }
}

export function triggerPathHint(
  state: GameState,
  pathId: string,
  startWaypointIndex = 0,
  startSegmentProgress = 0,
  durationMs = 2800,
): void {
  const existingIdx = state.pathHints.findIndex((h) => h.pathId === pathId);
  const nextHint = {
    uid: allocUid(state),
    pathId,
    startWaypointIndex: Math.max(0, startWaypointIndex),
    startSegmentProgress: Math.max(0, Math.min(1, startSegmentProgress)),
    startedAtMs: state.elapsedMs,
    durationMs,
  };
  if (existingIdx >= 0) {
    state.pathHints[existingIdx] = nextHint;
  } else {
    state.pathHints.push(nextHint);
  }
}

export function createMatchState(
  catalog: GameDataCatalog,
  options: CreateMatchOptions = {},
): GameState {
  const mapId = options.mapId ?? 0;
  const map = catalog.mapsById.get(mapId) ?? catalog.raw.maps[0];
  const difficultyIndex = Math.max(0, Math.min(3, options.difficultyIndex ?? 1));
  const seed = options.seed ?? 0x9e3779b9;
  const mode = options.mode ?? 'campaign';
  const propsCashBonusPct = Math.max(0, options.propsCashBonusPct ?? 0);
  const propsLivesBonusPct = Math.max(0, options.propsLivesBonusPct ?? 0);

  const startingCash =
    map.starting_cash + Math.trunc((map.starting_cash * propsCashBonusPct) / 100);
  const startingLives =
    map.starting_lives_hp + Math.trunc((map.starting_lives_hp * propsLivesBonusPct) / 100);

  const queue: ScheduledSpawn[] = [];
  const nextRngState = appendWavesToQueue(queue, map, map.waves, 0, 0, seed);

  const state: GameState = {
    mapId: map.numeric_id,
    difficultyIndex,
    mode,
    survivalCycle: 0,
    sandboxUnlockAllTowers: options.sandboxUnlockAllTowers ?? false,
    propsCashBonusPct,
    propsLivesBonusPct,
    phase: 'playing',
    paused: false,
    gameSpeed: 1,
    elapsedMs: 0,
    cash: startingCash,
    livesHp: startingLives,
    maxLivesHp: startingLives,
    score: 0,
    kills: 0,
    leaks: 0,
    currentWave: 0,
    announcedWaveNumber: 1,
    totalWaves: map.waves.length,
    nextWaveTimeMs: getNextPendingWaveTime(queue),
    selectedSlotIndex: null,
    rngState: nextRngState,
    nextUid: 1,
    towers: [],
    creeps: [],
    projectiles: [],
    firePatches: [],
    deferredSpawns: [],
    diedThisTick: [],
    drops: [],
    freezeFields: [],
    fxEvents: [],
    soundQueue: [],
    spawnQueue: queue,
    pathHints: [],
  };

  // Match start: show wave-1 approaching red/green flags & path pulse once (only for Wave 1's paths)
  announceWavePaths(state, 1, 3800);

  return state;
}

function allocUid(state: GameState): number {
  const uid = state.nextUid;
  state.nextUid += 1;
  return uid;
}

function pushFx(
  state: GameState,
  fx: Omit<FxEvent, 'uid' | 'maxTtlMs'>,
): void {
  state.fxEvents.push({
    ...fx,
    uid: allocUid(state),
    maxTtlMs: fx.ttlMs,
  });
}

function pushSound(
  state: GameState,
  kind: SoundTrigger['kind'],
  extra?: Omit<SoundTrigger, 'kind'>,
): void {
  if (state.soundQueue.length < 18) {
    state.soundQueue.push(extra ? { kind, ...extra } : { kind });
  }
}

function getPathSegmentLengthScaled(p0: Point2D, p1: Point2D): number {
  const dx = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  const dist = Math.hypot(dx, dy);
  return Math.max(1, Math.round(dist * 1000));
}

function updateCreepAreaStatus(creep: CreepInstance, map: MapTemplate): void {
  let areaFlag = 0;
  for (const area of map.areas) {
    if (
      creep.x >= area.x &&
      creep.x <= area.x + area.width &&
      creep.y >= area.y &&
      creep.y <= area.y + area.height
    ) {
      // C++ AreaTemplate::flags = [-1, 1, 0, 0]；[area+0x10] = 1（隧道層級門檻）
      areaFlag = area.flags[1] ?? area.flags[0] ?? 1;
    }
  }
  creep.areaFlag = areaFlag;
  const layerNum = creep.layer === 'ground' ? 1 : 2;
  creep.underTunnel = areaFlag >= layerNum;
}

function spawnCreepAtPath(
  state: GameState,
  catalog: GameDataCatalog,
  map: MapTemplate,
  enemyId: number,
  pathId: string,
  waypointIndex = 0,
  segmentProgress = 0,
  overridePos?: Point2D,
  distanceTraveled = 0,
): CreepInstance | null {
  const tpl = catalog.enemiesById.get(enemyId);
  if (!tpl) return null;

  const path = map.paths[pathId] ?? map.paths[Object.keys(map.paths)[0]];
  if (!path || path.length === 0) return null;

  const idx = Math.max(0, Math.min(path.length - 1, waypointIndex));
  const start = overridePos ?? path[idx];
  const next = path[Math.min(path.length - 1, idx + 1)] ?? start;

  const diffScaled = getScaledEnemyStats(
    tpl.hp,
    tpl.speed,
    map,
    state.difficultyIndex,
    tpl.speed_scaled,
  );
  const survPctHp = map.survival_params?.unk_bytes?.[1] ?? 20;
  const survPctReward = map.survival_params?.unk_bytes?.[0] ?? 20;
  const survScaled = getSurvivalScaledValues(
    diffScaled.hp,
    tpl.reward,
    state.survivalCycle,
    survPctHp,
    survPctReward,
  );

  const creep: CreepInstance = {
    uid: allocUid(state),
    templateId: tpl.id,
    name: tpl.name,
    nameZh: tpl.name_zh,
    layer: tpl.layer,
    originalLayer: tpl.layer,
    netUntilMs: 0,
    creepType: parseEnemyBehaviorType(tpl),
    hp: survScaled.hp,
    maxHp: survScaled.hp,
    speedPxPerSec: diffScaled.speedPxPerSec,
    baseSpeedScaled: diffScaled.speedScaled,
    reward: survScaled.reward,
    pathId,
    waypointIndex: idx,
    segmentProgress,
    x: start[0],
    y: start[1],
    distanceTraveled,
    angleRad: Math.atan2(next[1] - start[1], next[0] - start[0]),
    hitFlashMs: 0,
    slowPct: 0,
    slowUntilMs: 0,
    slowEffects: [],
    burnTicksLeft: 0,
    burnTickIntervalMs: 0,
    burnNextTickMs: 0,
    burnDamagePerTick: 0,
    burnSourceTowerUid: null,
    abilityCooldownMs: state.elapsedMs,
    areaFlag: 0,
    underTunnel: false,
  };

  updateCreepAreaStatus(creep, map);
  state.creeps.push(creep);
  return creep;
}

/**
 * 依 C++ `0x00a5d0` 維護多來源緩速清單（同來源覆蓋更新，有效緩速取最大百分比）。
 */
function applySlowEffect(
  creep: CreepInstance,
  sourceKey: string,
  slowPct: number,
  untilMs: number,
): void {
  if (slowPct <= 0) return;
  const clampedPct = Math.min(99, Math.max(0, slowPct));
  const existing = creep.slowEffects.find((e) => e.sourceKey === sourceKey);
  if (existing) {
    existing.pct = clampedPct;
    existing.untilMs = Math.max(existing.untilMs, untilMs);
  } else {
    creep.slowEffects.push({ sourceKey, pct: clampedPct, untilMs });
  }
  syncCreepSlowState(creep, untilMs - 1);
}

function syncCreepSlowState(creep: CreepInstance, nowMs: number): number {
  creep.slowEffects = creep.slowEffects.filter((e) => e.untilMs > nowMs);
  let maxPct = 0;
  let maxUntil = 0;
  for (const eff of creep.slowEffects) {
    if (eff.pct > maxPct) {
      maxPct = eff.pct;
      maxUntil = eff.untilMs;
    } else if (eff.pct === maxPct && eff.untilMs > maxUntil) {
      maxUntil = eff.untilMs;
    }
  }
  creep.slowPct = maxPct;
  creep.slowUntilMs = maxUntil;
  return maxPct;
}

/**
 * 依 C++ `0x02560c` 計算怪物擊殺時的道具掉落機率。
 */
function tryDropBonus(state: GameState, map: MapTemplate, creep: CreepInstance): void {
  if (map.bonus_rules.length === 0) return;

  const matchingRules: Array<{ rule: MapTemplate['bonus_rules'][number]; cumWeight: number }> = [];
  let totalWeight = 0;

  for (const rule of map.bonus_rules) {
    if (!rule.creep_ids.includes(creep.templateId)) continue;
    const freq =
      rule.frequency_by_difficulty[state.difficultyIndex] ??
      rule.frequency_by_difficulty[0] ??
      0;
    if (freq <= 0) continue;
    totalWeight += freq;
    matchingRules.push({ rule, cumWeight: totalWeight });
  }

  if (matchingRules.length === 0 || totalWeight <= 0) return;

  const roll100 = nextRandomInt(state.rngState, 100);
  state.rngState = roll100.nextState;
  let rollVal = roll100.value;
  if (totalWeight > 100) {
    rollVal *= Math.trunc(totalWeight / 100);
  }

  if (rollVal >= totalWeight) return;

  const chosen = matchingRules.find((m) => rollVal < m.cumWeight)?.rule;
  if (!chosen) return;

  // Christmas Present (`bonus_id === 5`, C++ `0x004b08`) drops as type 0..3 randomly
  let resolvedBonusId = chosen.bonus_id;
  if (resolvedBonusId === 5) {
    const giftRoll = nextRandomInt(state.rngState, 4);
    state.rngState = giftRoll.nextState;
    resolvedBonusId = giftRoll.value;
  }

  const drop: MapDropInstance = {
    uid: allocUid(state),
    bonusId: resolvedBonusId,
    x: creep.x,
    y: creep.y,
    expiresAtMs: state.elapsedMs + (chosen.time_ms > 0 ? chosen.time_ms : 4500),
    value: chosen.value,
    valueRange: chosen.value_range,
    valueTimeMs: chosen.value_time_ms,
    actionTimeMs: chosen.action_time_ms,
  };
  state.drops.push(drop);
}

function collectTowersInRadius(
  state: GameState,
  x: number,
  y: number,
  radius: number,
  closestOnly: boolean,
): TowerInstance[] {
  const rSq = radius * radius;
  const candidates: Array<{ tower: TowerInstance; dSq: number }> = [];
  for (const tower of state.towers) {
    const dSq = distanceSq(x, y, tower.x, tower.y);
    if (dSq <= rSq) {
      candidates.push({ tower, dSq });
    }
  }
  if (candidates.length === 0) return [];
  if (closestOnly) {
    candidates.sort((a, b) => a.dSq - b.dSq);
    return [candidates[0].tower];
  }
  return candidates.map((c) => c.tower);
}

function handleCreepDeath(
  state: GameState,
  catalog: GameDataCatalog,
  map: MapTemplate,
  creep: CreepInstance,
  killerTowerUid: number | null,
): void {
  state.cash += creep.reward;
  state.kills += 1;
  state.score += creep.reward * 2 + 10;
  state.diedThisTick.push({ reward: creep.reward, x: creep.x, y: creep.y });

  if (killerTowerUid !== null) {
    const killer = state.towers.find((t) => t.uid === killerTowerUid);
    if (killer) killer.kills += 1;
  }

  pushFx(state, {
    kind: 'kill',
    x: creep.x,
    y: creep.y - 8,
    radius: 14,
    ttlMs: 480,
    text: `+${creep.reward}`,
    color: 0xfacc15,
  });
  pushSound(state, 'kill', { enemyTemplateId: creep.templateId });
  tryDropBonus(state, map, creep);

  const tpl = catalog.enemiesById.get(creep.templateId);
  const ep = tpl?.extra_params ?? [];
  const isCasual = state.difficultyIndex === 0;

  if (creep.creepType === 'TYPE_EXPLODE') {
    // C++ `0x0095bc`: Kamikaze 死亡摧毀範圍內砲塔（Casual 只摧毀最近 1 座；Normal+ 全部摧毀）
    const radius = ep[0] ?? 70;
    const hitTowers = collectTowersInRadius(state, creep.x, creep.y, radius, isCasual);
    if (hitTowers.length > 0) {
      const deadUids = new Set(hitTowers.map((t) => t.uid));
      for (const t of hitTowers) {
        if (state.selectedSlotIndex === t.slotIndex) {
          state.selectedSlotIndex = null;
        }
        pushFx(state, {
          kind: 'explosion',
          x: t.x,
          y: t.y,
          radius: 26,
          ttlMs: 500,
          text: '摧毀!',
          color: 0xef4444,
          animId: 74,
        });
      }
      state.towers = state.towers.filter((t) => !deadUids.has(t.uid));
      pushSound(state, 'explosion');
    }
    pushFx(state, {
      kind: 'explosion',
      x: creep.x,
      y: creep.y,
      radius,
      ttlMs: 520,
      color: 0xf97316,
      animId: 76,
    });
  } else if (creep.creepType === 'TYPE_LOCK') {
    // C++ `0x00961c`: Frost Spider 死亡冰凍鎖定半徑 70px 內所有砲塔 6000ms
    const radius = ep[0] ?? 70;
    const dur = ep[1] ?? 6000;
    const hitTowers = collectTowersInRadius(state, creep.x, creep.y, radius, false);
    for (const t of hitTowers) {
      if (t.buildState !== 'locked') {
        t.preLockState = t.buildState;
      }
      t.buildState = 'locked';
      t.lockedUntilMs = Math.max(t.lockedUntilMs, state.elapsedMs + dur);
      pushFx(state, {
        kind: 'lock',
        x: t.x,
        y: t.y,
        radius: 22,
        ttlMs: 420,
        text: '鎖定!',
        color: 0x38bdf8,
        animId: 64,
      });
    }
    pushFx(state, {
      kind: 'explosion',
      x: creep.x,
      y: creep.y,
      radius,
      ttlMs: 400,
      color: 0x38bdf8,
      animId: 77,
    });
  } else if (creep.creepType === 'TYPE_DOWNGRADE') {
    // C++ `0x00954c` + `0x03e234`: Zputnik 死亡永久降級（Lv.1 則鎖定 6000ms）；Casual 僅命中最近 1 座
    const radius = ep[0] ?? 70;
    const dur = ep[1] ?? 6000;
    const hitTowers = collectTowersInRadius(state, creep.x, creep.y, radius, isCasual);
    for (const t of hitTowers) {
      if (t.levelIndex > 0) {
        t.levelIndex -= 1;
        pushFx(state, {
          kind: 'lock',
          x: t.x,
          y: t.y - 10,
          radius: 22,
          ttlMs: 450,
          text: '降級 -1',
          color: 0xfbbf24,
        });
      } else {
        if (t.buildState !== 'locked') {
          t.preLockState = t.buildState;
        }
        t.buildState = 'locked';
        t.lockedUntilMs = Math.max(t.lockedUntilMs, state.elapsedMs + dur);
        pushFx(state, {
          kind: 'lock',
          x: t.x,
          y: t.y - 10,
          radius: 22,
          ttlMs: 450,
          text: '干擾鎖定',
          color: 0xfbbf24,
        });
      }
    }
    pushFx(state, {
      kind: 'explosion',
      x: creep.x,
      y: creep.y,
      radius,
      ttlMs: 500,
      color: 0xfbbf24,
      animId: 89,
    });
  } else if (creep.creepType === 'TYPE_TRANSPORT') {
    // C++ `0x0094e0`: Carrier Dragon 死亡後於 600ms 延遲生成 1 隻子體（id=9）
    const delayMs = ep[0] ?? 600;
    const childId = ep[1] ?? 9;
    pushFx(state, {
      kind: 'explosion',
      x: creep.x,
      y: creep.y,
      radius: 42,
      ttlMs: 800,
      color: 0xf59e0b,
      animId: 83,
    });
    state.deferredSpawns.push({
      spawnAtMs: state.elapsedMs + delayMs,
      enemyId: childId,
      pathId: creep.pathId,
      waypointIndex: creep.waypointIndex,
      segmentProgress: creep.segmentProgress,
      distanceTraveled: creep.distanceTraveled,
      x: creep.x,
      y: creep.y,
    });
  }
}

function applyDamageToCreep(
  state: GameState,
  catalog: GameDataCatalog,
  map: MapTemplate,
  creep: CreepInstance,
  rawDamage: number,
  sourceTowerUid: number | null,
): number {
  if (creep.hp <= 0 || rawDamage <= 0) return 0;
  const actual = Math.min(creep.hp, rawDamage);
  creep.hp -= rawDamage;
  creep.hitFlashMs = 120;

  if (sourceTowerUid !== null) {
    const tower = state.towers.find((t) => t.uid === sourceTowerUid);
    if (tower) tower.totalDamage += actual;
  }

  if (creep.hp <= 0) {
    creep.hp = 0;
    handleCreepDeath(state, catalog, map, creep, sourceTowerUid);
  }
  return actual;
}

function isValidTarget(
  tower: TowerInstance,
  tpl: TowerTemplate,
  rangePx: number,
  creep: CreepInstance,
): boolean {
  if (creep.hp <= 0 || creep.underTunnel) return false;
  if (!canTowerTargetLayer(tpl.targeting, creep.layer)) return false;
  return distanceSq(tower.x, tower.y, creep.x, creep.y) <= rangePx * rangePx;
}

function selectTargetCreep(
  state: GameState,
  tower: TowerInstance,
  tpl: TowerTemplate,
  rangePx: number,
): CreepInstance | null {
  // C++ `0x02f034`: 優先沿用已鎖定的有效目標，直到死亡、出圈或進隧道
  if (tower.targetCreepUid !== null) {
    const locked = state.creeps.find((c) => c.uid === tower.targetCreepUid);
    if (locked && isValidTarget(tower, tpl, rangePx, locked)) {
      return locked;
    }
    tower.targetCreepUid = null;
  }

  let best: CreepInstance | null = null;
  let bestDist = -1;
  for (const creep of state.creeps) {
    if (!isValidTarget(tower, tpl, rangePx, creep)) continue;
    if (creep.distanceTraveled > bestDist) {
      bestDist = creep.distanceTraveled;
      best = creep;
    }
  }
  if (best) tower.targetCreepUid = best.uid;
  return best;
}

function updatePassiveBoosterAuras(state: GameState, catalog: GameDataCatalog): void {
  for (const tower of state.towers) {
    tower.damageBoostPct = 100;
    tower.rateBoostPct = 100;
    tower.damageBoostMult = 1;
  }

  for (const booster of state.towers) {
    if (booster.buildState !== 'active') continue;
    const bTpl = catalog.towersById.get(booster.templateId);
    if (!bTpl || bTpl.tower_class !== 'PowerTower') continue;
    const lv = getTowerLevelData(bTpl, booster.levelIndex);
    const dmgPct = 100 + lv.damage;
    const ratePct = 100 + (lv.splash_radius !== null ? lv.splash_radius : lv.damage);
    const rSq = lv.range * lv.range;

    for (const ally of state.towers) {
      if (ally.uid === booster.uid) continue;
      if (distanceSq(booster.x, booster.y, ally.x, ally.y) <= rSq) {
        if (dmgPct > ally.damageBoostPct) {
          ally.damageBoostPct = dmgPct;
          ally.damageBoostMult = dmgPct / 100;
        }
        if (ratePct > ally.rateBoostPct) {
          ally.rateBoostPct = ratePct;
        }
      }
    }
  }
}

/**
 * 執行單一固定步長模擬（支援 1x/2x/3x 與瀏覽器幀步進；內部嚴格依 C++ `World::Update` 60 Hz 步進與執行順序）。
 */
export function stepSimulation(
  state: GameState,
  catalog: GameDataCatalog,
  dtMs: number,
): void {
  if (state.phase !== 'playing' || state.paused || dtMs <= 0) return;

  const map = catalog.mapsById.get(state.mapId);
  if (!map) return;

  const simDt = dtMs * state.gameSpeed;
  const subSteps = Math.max(1, Math.round(simDt / FIXED_STEP_MS));
  const stepDt = simDt / subSteps;

  for (let s = 0; s < subSteps; s++) {
    if (state.phase !== 'playing') break;
    stepSingleTick(state, catalog, map, stepDt);
  }
}

function stepSingleTick(
  state: GameState,
  catalog: GameDataCatalog,
  map: MapTemplate,
  dtMs: number,
): void {
  state.elapsedMs += dtMs;

  // 1. 清理過期場地特效、路徑脈衝指示與凍結領域
  state.freezeFields = state.freezeFields.filter((f) => f.expiresAtMs > state.elapsedMs);
  state.pathHints = state.pathHints.filter((h) => state.elapsedMs - h.startedAtMs < h.durationMs);
  for (let i = state.fxEvents.length - 1; i >= 0; i--) {
    state.fxEvents[i].ttlMs -= dtMs;
    if (state.fxEvents[i].ttlMs <= 0) {
      state.fxEvents.splice(i, 1);
    }
  }

  // 2. 波次與延遲生成處理 (`Waves::Update` + `DeferredSpawns`)
  const prevWave = state.currentWave;
  for (const item of state.spawnQueue) {
    if (item.spawned) continue;
    if (item.spawnTimeMs <= state.elapsedMs) {
      item.spawned = true;
      spawnCreepAtPath(state, catalog, map, item.enemyId, item.pathId);
    } else {
      break;
    }
  }

  if (state.deferredSpawns.length > 0) {
    const remaining: typeof state.deferredSpawns = [];
    for (const def of state.deferredSpawns) {
      if (def.spawnAtMs <= state.elapsedMs) {
        spawnCreepAtPath(
          state,
          catalog,
          map,
          def.enemyId,
          def.pathId,
          def.waypointIndex,
          def.segmentProgress,
          [def.x, def.y],
          def.distanceTraveled,
        );
      } else {
        remaining.push(def);
      }
    }
    state.deferredSpawns = remaining;
  }

  state.currentWave = getCurrentWaveNumber(state.spawnQueue, state.totalWaves);
  state.nextWaveTimeMs = getNextPendingWaveTime(state.spawnQueue);

  // 下一波即將來襲前 5 秒僅提示一次該波路徑（紅旗、綠旗與方向脈衝）
  const nextUnstarted = getNextUnstartedWaveInfo(state.spawnQueue);
  if (
    nextUnstarted &&
    nextUnstarted.waveNumber > state.announcedWaveNumber &&
    nextUnstarted.spawnTimeMs - state.elapsedMs <= 5000
  ) {
    state.announcedWaveNumber = nextUnstarted.waveNumber;
    announceWavePaths(state, nextUnstarted.waveNumber, 3800);
  }

  if (state.currentWave > prevWave) {
    pushSound(state, 'wave');
    // 若玩家提前叫波導致跳過 5 秒預告視窗，於出怪當下補播一次（不會重複播兩次）
    if (state.currentWave > state.announcedWaveNumber) {
      state.announcedWaveNumber = state.currentWave;
      announceWavePaths(state, state.currentWave, 3600);
    }
  }

  // 3. 推進投射物（命中事件於本幀處理）
  stepProjectiles(state, catalog, map, dtMs);

  // 4. 怪物移動、隧道判定與主動技能 (`Creep::Update`)
  stepCreeps(state, catalog, map, dtMs);

  // 5. 火焰地面 (`FirePatch::Update`)
  stepFirePatches(state, catalog, map);

  // 6. 砲塔邏輯、目標鎖定、開火與 MoneyTower 收割 (`World::UpdateTowers`)
  updatePassiveBoosterAuras(state, catalog);
  stepTowers(state, catalog, map, dtMs);

  // 7. 清理死亡怪物與本幀擊殺事件佇列
  state.diedThisTick = [];
  state.creeps = state.creeps.filter((c) => c.hp > 0);

  // 8. 勝負／Survival 下一循環檢查 (`0x07a980`)
  if (state.livesHp <= 0) {
    state.livesHp = 0;
    state.phase = 'lost';
    pushSound(state, 'lose');
    return;
  }

  const pendingSpawns = state.spawnQueue.some((w) => !w.spawned);
  if (
    !pendingSpawns &&
    state.creeps.length === 0 &&
    state.deferredSpawns.length === 0
  ) {
    if (state.mode === 'survival') {
      // C++ `0x025efc`: Survival 無盡模式取尾端 `tail_wave_window` 波循環並 +20% HP／Reward
      state.survivalCycle += 1;
      const tailWindow = Math.max(1, map.survival_params?.tail_wave_window ?? 5);
      const startIdx = Math.max(0, map.waves.length - tailWindow);
      const tailWaves = map.waves.slice(startIdx);
      const firstDelay = tailWaves[0]?.wave_delay_ms ?? 0;
      const baseOffset = state.elapsedMs - firstDelay;
      const prevWaveCount = state.totalWaves;
      const forcedPaths = map.survival_params?.extra_ids;
      state.rngState = appendWavesToQueue(
        state.spawnQueue,
        map,
        tailWaves,
        baseOffset,
        prevWaveCount,
        state.rngState,
        forcedPaths,
      );
      state.totalWaves = prevWaveCount + tailWaves.length;
      state.nextWaveTimeMs = getNextPendingWaveTime(state.spawnQueue);
    } else {
      state.phase = 'won';
      state.score += Math.round(state.livesHp * 5 + state.cash * 0.5);
      pushSound(state, 'win');
    }
  }
}

function stepCreeps(
  state: GameState,
  catalog: GameDataCatalog,
  map: MapTemplate,
  dtMs: number,
): void {
  const stepRatio = dtMs / FIXED_STEP_MS;

  for (const creep of state.creeps) {
    if (creep.hp <= 0) continue;

    if (creep.hitFlashMs > 0) {
      creep.hitFlashMs = Math.max(0, creep.hitFlashMs - dtMs);
    }

    // 捕網過期恢復飛行 (`0x00b254`)
    if (creep.netUntilMs > 0 && creep.netUntilMs <= state.elapsedMs) {
      creep.netUntilMs = 0;
      creep.layer = creep.originalLayer;
    }

    // 場地凍結力場 (`Freezing Cube` bonus 期間範圍緩速)
    for (const field of state.freezeFields) {
      if (distanceSq(creep.x, creep.y, field.x, field.y) <= field.radius * field.radius) {
        applySlowEffect(creep, `freeze_field_${field.uid}`, field.slowPct, state.elapsedMs + 150);
      }
    }

    const slowPct = syncCreepSlowState(creep, state.elapsedMs);
    const effectiveSpeedScaled = Math.trunc((creep.baseSpeedScaled * (100 - slowPct)) / 100);

    // 路徑推進 (`0x00b274..0x00b3a4`)
    const pts = map.paths[creep.pathId] ?? map.paths[Object.keys(map.paths)[0]];
    if (!pts || pts.length < 2) {
      creep.hp = 0;
      continue;
    }

    let segIdx = creep.waypointIndex;
    let progress = creep.segmentProgress + effectiveSpeedScaled * stepRatio;
    const prevTraveled = progress - creep.segmentProgress;
    creep.distanceTraveled += Math.max(0, prevTraveled) / 1000;

    while (segIdx < pts.length - 1) {
      const lenScaled = getPathSegmentLengthScaled(pts[segIdx], pts[segIdx + 1]);
      if (progress <= lenScaled) break;
      progress -= lenScaled;
      segIdx += 1;
    }

    if (segIdx >= pts.length - 1) {
      const leakDmg = Math.max(1, Math.ceil(creep.hp));
      state.livesHp = Math.max(0, state.livesHp - leakDmg);
      state.leaks += 1;
      creep.hp = 0;
      pushFx(state, {
        kind: 'leak',
        x: creep.x,
        y: creep.y,
        radius: 18,
        ttlMs: 550,
        text: `-${leakDmg} HP`,
        color: 0xef4444,
      });
      pushSound(state, 'leak');
      continue;
    }

    const p0 = pts[segIdx];
    const p1 = pts[segIdx + 1];
    const segLenScaled = getPathSegmentLengthScaled(p0, p1);
    const t = Math.max(0, Math.min(1, progress / segLenScaled));
    creep.waypointIndex = segIdx;
    creep.segmentProgress = progress;
    creep.x = p0[0] + (p1[0] - p0[0]) * t;
    creep.y = p0[1] + (p1[1] - p0[1]) * t;
    creep.angleRad = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);

    updateCreepAreaStatus(creep, map);

    // 隧道內不得發動主動技能 (`0x00b3f8`)
    if (creep.areaFlag > 0) continue;

    const tpl = catalog.enemiesById.get(creep.templateId);
    const ep = tpl?.extra_params ?? [];

    if (creep.creepType === 'TYPE_HEAL') {
      // C++ `0x009710`: [radius=80, interval_ms=3000, heal_amount=45]
      const radius = ep[0] ?? 80;
      const interval = ep[1] ?? 3000;
      const healAmount = ep[2] ?? 45;
      if (state.elapsedMs >= creep.abilityCooldownMs + interval) {
        creep.abilityCooldownMs = state.elapsedMs;
        const rSq = radius * radius;
        for (const ally of state.creeps) {
          if (
            ally.hp > 0 &&
            ally.areaFlag <= 0 &&
            ally.hp < ally.maxHp &&
            distanceSq(creep.x, creep.y, ally.x, ally.y) <= rSq
          ) {
            ally.hp = Math.min(ally.maxHp, ally.hp + healAmount);
          }
        }
        pushFx(state, {
          kind: 'heal',
          x: creep.x,
          y: creep.y,
          radius,
          ttlMs: 360,
          text: `+${healAmount}`,
          color: 0x22c55e,
          animId: 80,
        });
      }
    } else if (creep.creepType === 'TYPE_SPAWN') {
      // C++ `0x00a050`: [interval_ms=4000, spawn_delay_ms=3000, anim_id, child_id...]
      const interval = ep[0] ?? 4000;
      const spawnDelay = ep[1] ?? 3000;
      const spawnAnimId = ep[2];
      const pool = ep.slice(3);
      if (pool.length > 0 && state.elapsedMs >= creep.abilityCooldownMs + interval) {
        creep.abilityCooldownMs = state.elapsedMs;
        const roll = nextRandomInt(state.rngState, pool.length);
        state.rngState = roll.nextState;
        const childId = pool[roll.value];
        if (spawnAnimId !== undefined) {
          pushFx(state, {
            kind: 'bonus',
            x: creep.x,
            y: creep.y,
            radius: 36,
            ttlMs: spawnDelay,
            color: 0xa855f7,
            animId: spawnAnimId,
          });
        }
        state.deferredSpawns.push({
          spawnAtMs: state.elapsedMs + spawnDelay,
          enemyId: childId,
          pathId: creep.pathId,
          waypointIndex: creep.waypointIndex,
          segmentProgress: creep.segmentProgress,
          distanceTraveled: creep.distanceTraveled,
          x: creep.x,
          y: creep.y,
        });
      }
    }
  }
}

function stepFirePatches(
  state: GameState,
  catalog: GameDataCatalog,
  map: MapTemplate,
): void {
  const remaining: typeof state.firePatches = [];
  for (const patch of state.firePatches) {
    if (patch.expiresAtMs <= state.elapsedMs) continue;

    while (state.elapsedMs >= patch.nextTickMs && patch.nextTickMs <= patch.expiresAtMs) {
      patch.nextTickMs += patch.tickIntervalMs;
      const rSq = patch.radius * patch.radius;
      for (const creep of state.creeps) {
        if (
          creep.hp > 0 &&
          creep.layer === 'ground' &&
          creep.areaFlag <= 0 &&
          distanceSq(patch.x, patch.y, creep.x, creep.y) <= rSq
        ) {
          applyDamageToCreep(state, catalog, map, creep, patch.damagePerTick, patch.towerUid);
        }
      }
    }
    remaining.push(patch);
  }
  state.firePatches = remaining;
}

function stepTowers(
  state: GameState,
  catalog: GameDataCatalog,
  map: MapTemplate,
  dtMs: number,
): void {
  const destroyUids = new Set<number>();

  for (const tower of state.towers) {
    const tpl = catalog.towersById.get(tower.templateId);
    if (!tpl) continue;

    // 狀態轉換 (`0x03fd40..0x03ff44`)
    if (tower.buildState === 'locked') {
      if (state.elapsedMs >= tower.lockedUntilMs) {
        tower.lockedUntilMs = 0;
        tower.buildState = tower.preLockState === 'armed' ? 'active' : tower.preLockState;
        tower.stateStartedAtMs = state.elapsedMs;
        tower.cooldownMs = 0;
      } else {
        continue;
      }
    }

    if (tower.buildState === 'constructing') {
      if (state.elapsedMs - tower.stateStartedAtMs >= TOWER_BUILD_DURATION_MS) {
        tower.buildState = 'active';
        tower.cooldownMs = 0;
      } else {
        continue;
      }
    }

    if (tower.buildState === 'upgrading') {
      if (state.elapsedMs - tower.stateStartedAtMs >= TOWER_BUILD_DURATION_MS) {
        tower.levelIndex = Math.min(MAX_TOWER_LEVEL_INDEX, tower.levelIndex + 1);
        tower.buildState = 'active';
        tower.cooldownMs = 0;
      } else {
        continue;
      }
    }

    const lv = getTowerLevelData(tpl, tower.levelIndex);
    const boostedDmg = Math.trunc((lv.damage * tower.damageBoostPct) / 100);
    const boostedCooldown = getBoostedCooldownMs(lv.cooldown_ms, tower.rateBoostPct);
    const effectRadius = getTowerEffectRadius(lv);
    const secDmg = getTowerSecondaryDamage(lv);

    // 地雷引信狀態 (`MineTower` / `MineNetTower` state 5)
    if (tower.buildState === 'armed') {
      if (state.elapsedMs >= tower.armedAtMs) {
        const rSq = lv.range * lv.range;
        const netDur = tpl.tower_class === 'MineNetTower' ? (lv.extra_params?.[1] ?? 7000) : 0;
        for (const c of state.creeps) {
          if (
            c.hp > 0 &&
            !c.underTunnel &&
            canTowerTargetLayer(tpl.targeting, c.layer) &&
            distanceSq(tower.x, tower.y, c.x, c.y) <= rSq
          ) {
            if (netDur > 0 && c.layer === 'air') {
              c.layer = 'ground';
              c.netUntilMs = state.elapsedMs + netDur;
              updateCreepAreaStatus(c, map);
            }
            applyDamageToCreep(state, catalog, map, c, boostedDmg, tower.uid);
          }
        }
        pushFx(state, {
          kind: 'explosion',
          x: tower.x,
          y: tower.y,
          radius: lv.range,
          ttlMs: 510,
          color: tpl.tower_class === 'MineNetTower' ? 0x84cc16 : 0xf97316,
          animId: 75,
          towerTemplateId: tower.templateId,
          towerLevelIndex: tower.levelIndex,
        });
        pushSound(state, 'explosion');
        destroyUids.add(tower.uid);
      }
      continue;
    }

    if (tpl.tower_class === 'PowerTower') continue;

    if (tower.cooldownMs > 0) {
      tower.cooldownMs = Math.max(0, tower.cooldownMs - dtMs);
    }
    if (tower.cooldownMs > 0) continue;

    // 1) MoneyTower 延後至本幀所有擊殺結算後統一收割，避免建造順序影響判定
    if (tpl.tower_class === 'MoneyTower') {
      continue;
    }

    // 2) MineTower / MineNetTower (`0x02931c`, `0x028ff8`): 觸發後進入引信倒數再自毀
    if (tpl.tower_class === 'MineTower' || tpl.tower_class === 'MineNetTower') {
      const rSq = lv.range * lv.range;
      const triggered = state.creeps.some(
        (c) =>
          c.hp > 0 &&
          !c.underTunnel &&
          canTowerTargetLayer(tpl.targeting, c.layer) &&
          distanceSq(tower.x, tower.y, c.x, c.y) <= rSq,
      );
      if (triggered) {
        const fuseMs = lv.extra_params?.[0] ?? 1500;
        tower.buildState = 'armed';
        tower.armedAtMs = state.elapsedMs + fuseMs;
        tower.stateStartedAtMs = state.elapsedMs;
      } else {
        tower.cooldownMs = boostedCooldown;
      }
      continue;
    }

    // 3) RangeTower (Tesla coil) & RangeSlowTower (Freezer): 瞬發圓周掃描
    if (tpl.tower_class === 'RangeTower' || tpl.tower_class === 'RangeSlowTower') {
      const rSq = lv.range * lv.range;
      let hitCount = 0;
      const slowPct = lv.extra_params?.[0] ?? 50;
      const slowDur = lv.extra_params?.[1] ?? 250;
      for (const c of state.creeps) {
        if (
          c.hp > 0 &&
          !c.underTunnel &&
          canTowerTargetLayer(tpl.targeting, c.layer) &&
          distanceSq(tower.x, tower.y, c.x, c.y) <= rSq
        ) {
          hitCount += 1;
          if (tpl.tower_class === 'RangeSlowTower') {
            applySlowEffect(c, `tower_${tower.uid}`, slowPct, state.elapsedMs + slowDur);
          } else {
            applyDamageToCreep(state, catalog, map, c, boostedDmg, tower.uid);
          }
        }
      }
      if (hitCount > 0) {
        const animId = tpl.tower_class === 'RangeSlowTower' ? 23 : 21;
        tower.cooldownMs = boostedCooldown;
        tower.lastFiredAtMs = state.elapsedMs;
        tower.lastFiredAnimId = animId;
        pushFx(state, {
          kind: tpl.tower_class === 'RangeSlowTower' ? 'hit' : 'chain',
          x: tower.x,
          y: tower.y,
          radius: lv.range,
          ttlMs: tpl.tower_class === 'RangeSlowTower' ? 400 : 300,
          color: PROJECTILE_COLORS[tpl.tower_class] ?? 0x38bdf8,
          animId,
          towerTemplateId: tower.templateId,
          towerLevelIndex: tower.levelIndex,
        });
        pushSound(state, tpl.tower_class === 'RangeTower' ? 'zap' : 'shoot', {
          towerTemplateId: tower.templateId,
        });
      }
      continue;
    }

    // 4) LaserTower (`0x023450`): 依路徑進度排序，同時鎖定 extra_params[0] (2..5) 隻目標
    if (tpl.tower_class === 'LaserTower') {
      const maxTargets = lv.extra_params?.[0] ?? 2;
      const inRange = state.creeps
        .filter((c) => isValidTarget(tower, tpl, lv.range, c))
        .sort((a, b) => b.distanceTraveled - a.distanceTraveled)
        .slice(0, maxTargets);

      tower.laserTargetUids = inRange.map((c) => c.uid);
      if (inRange.length === 0) continue;

      tower.angleRad = Math.atan2(inRange[0].y - tower.y, inRange[0].x - tower.x);
      tower.targetCreepUid = inRange[0].uid;
      tower.lastFiredAtMs = state.elapsedMs;
      tower.lastFiredAnimId = 32;
      for (const tgt of inRange) {
        applyDamageToCreep(state, catalog, map, tgt, boostedDmg, tower.uid);
        pushFx(state, {
          kind: 'beam',
          x: tower.x,
          y: tower.y,
          x2: tgt.x,
          y2: tgt.y,
          radius: 4,
          ttlMs: 160,
          color: 0xf43f5e,
          animId: 32,
          angleRad: Math.atan2(tgt.y - tower.y, tgt.x - tower.x),
          towerTemplateId: tower.templateId,
          towerLevelIndex: tower.levelIndex,
        });
      }
      tower.cooldownMs = boostedCooldown;
      pushSound(state, 'laser', { towerTemplateId: tower.templateId });
      continue;
    }

    // 其餘有向瞄準砲塔：先鎖定 / 取得目標
    const target = selectTargetCreep(state, tower, tpl, lv.range);
    if (!target) continue;

    tower.angleRad = Math.atan2(target.y - tower.y, target.x - tower.x);
    tower.cooldownMs = boostedCooldown;
    const muzzleAnimId = getTowerMuzzleAnimId(tower.templateId, tower.levelIndex);
    tower.lastFiredAtMs = state.elapsedMs;
    tower.lastFiredAnimId = muzzleAnimId;
    pushSound(state, getTowerShootSoundKind(tpl), { towerTemplateId: tower.templateId });

    // 5) PierceTower (Cannon `0x02a6a4`, `0x02a850`): 主目標全額 + range/2 內正前方 ±15px 射線穿透 secDmg
    if (tpl.tower_class === 'PierceTower') {
      const dx = target.x - tower.x;
      const dy = target.y - tower.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const rayRadiusSq = effectRadius * effectRadius;

      applyDamageToCreep(state, catalog, map, target, boostedDmg, tower.uid);
      for (const c of state.creeps) {
        if (
          c.uid === target.uid ||
          c.hp <= 0 ||
          c.underTunnel ||
          !canTowerTargetLayer(tpl.targeting, c.layer)
        ) {
          continue;
        }
        const cdx = c.x - tower.x;
        const cdy = c.y - tower.y;
        const dot = cdx * ux + cdy * uy;
        if (dot <= 0) continue;
        if (cdx * cdx + cdy * cdy > rayRadiusSq) continue;
        const perpDist = Math.abs(cdx * uy - cdy * ux);
        if (perpDist <= 15) {
          applyDamageToCreep(state, catalog, map, c, secDmg, tower.uid);
        }
      }
      pushFx(state, {
        kind: 'pierce',
        x: tower.x,
        y: tower.y,
        x2: tower.x + ux * Math.min(lv.range, dist + 28),
        y2: tower.y + uy * Math.min(lv.range, dist + 28),
        radius: 15,
        ttlMs: 201,
        color: 0xf97316,
        animId: 14,
        angleRad: tower.angleRad,
        towerTemplateId: tower.templateId,
        towerLevelIndex: tower.levelIndex,
      });
      continue;
    }

    // 6) ChainTower (Thunderbolt `0x005d9c`): 最多 ep[0] 次，每次找 (range/2) 內最近未命中敵人，全額無衰減
    if (tpl.tower_class === 'ChainTower') {
      const maxTargets = lv.extra_params?.[0] ?? 3;
      const bounceRSq = effectRadius * effectRadius;
      const hitSet = new Set<number>();
      const points: Point2D[] = [[tower.x, tower.y]];

      let current: CreepInstance | null = target;
      for (let b = 0; b < maxTargets && current; b++) {
        hitSet.add(current.uid);
        points.push([current.x, current.y]);
        const fromX = current.x;
        const fromY = current.y;
        applyDamageToCreep(state, catalog, map, current, boostedDmg, tower.uid);

        let nextHop: CreepInstance | null = null;
        let bestDistSq = Infinity;
        for (const cand of state.creeps) {
          if (
            cand.hp <= 0 ||
            cand.underTunnel ||
            hitSet.has(cand.uid) ||
            !canTowerTargetLayer(tpl.targeting, cand.layer)
          ) {
            continue;
          }
          const dSq = distanceSq(fromX, fromY, cand.x, cand.y);
          if (dSq <= bounceRSq && dSq < bestDistSq) {
            bestDistSq = dSq;
            nextHop = cand;
          }
        }
        current = nextHop;
      }

      pushFx(state, {
        kind: 'chain',
        x: tower.x,
        y: tower.y,
        points,
        radius: effectRadius,
        ttlMs: 201,
        color: 0xa855f7,
        animId: 33,
        towerTemplateId: tower.templateId,
        towerLevelIndex: tower.levelIndex,
      });
      continue;
    }

    // 7) SplashArcTower (Flamethrower `0x0307b0`): 主目標 damage + 目標周圍 range/2 內 secDmg (無投射物延遲)
    if (tpl.tower_class === 'SplashArcTower') {
      const splashRSq = effectRadius * effectRadius;
      const tx = target.x;
      const ty = target.y;
      applyDamageToCreep(state, catalog, map, target, boostedDmg, tower.uid);
      for (const c of state.creeps) {
        if (
          c.uid !== target.uid &&
          c.hp > 0 &&
          !c.underTunnel &&
          canTowerTargetLayer(tpl.targeting, c.layer) &&
          distanceSq(tx, ty, c.x, c.y) <= splashRSq
        ) {
          applyDamageToCreep(state, catalog, map, c, secDmg, tower.uid);
        }
      }
      pushFx(state, {
        kind: 'flame',
        x: tx,
        y: ty,
        x2: tower.x,
        y2: tower.y,
        radius: effectRadius,
        ttlMs: 360,
        color: 0xfb923c,
        animId: muzzleAnimId ?? (tower.levelIndex >= 4 ? 26 : 25),
        angleRad: tower.angleRad,
        towerTemplateId: tower.templateId,
        towerLevelIndex: tower.levelIndex,
      });
      continue;
    }

    // 8) 具彈道飛行與命中結算的塔種 (`SimpleTower`, `SlowTower`, `NetTower`, `SplashTarget*`)
    const ep = lv.extra_params ?? [];
    let slowPct = 0;
    let slowDur = 0;
    let splashSlowDur = 0;
    let netDurationMs = 0;
    let firePatch: GameState['projectiles'][number]['firePatch'] = undefined;
    let splashRadius = 0;

    if (tpl.tower_class === 'SlowTower') {
      // C++ `0x02f4a4`: 單體 99% 緩速 4000ms，無濺射
      const procRoll = nextRandomInt(state.rngState, 100);
      state.rngState = procRoll.nextState;
      const procChance = ep[2] ?? 100;
      if (procRoll.value < procChance) {
        slowPct = ep[0] ?? 99;
        slowDur = ep[1] ?? 4000;
      }
    } else if (tpl.tower_class === 'SplashTargetTower') {
      splashRadius = effectRadius;
    } else if (tpl.tower_class === 'SplashTargetSlowTower') {
      splashRadius = effectRadius;
      slowPct = ep[0] ?? 90;
      slowDur = ep[1] ?? 7000;
      splashSlowDur = ep[2] ?? 6000;
    } else if (tpl.tower_class === 'SplashTargetFireTower') {
      splashRadius = effectRadius;
      firePatch = {
        damagePerTick: ep[0] ?? 8,
        tickIntervalMs: ep[1] ?? 40,
        durationMs: ep[2] ?? 4000,
      };
    } else if (tpl.tower_class === 'NetTower') {
      netDurationMs = ep[0] ?? 7000;
    }

    state.projectiles.push({
      uid: allocUid(state),
      towerUid: tower.uid,
      towerClass: tpl.tower_class,
      towerTemplateId: tower.templateId,
      towerLevelIndex: tower.levelIndex,
      x: tower.x,
      y: tower.y,
      startX: tower.x,
      startY: tower.y,
      targetX: target.x,
      targetY: target.y,
      targetCreepUid: target.uid,
      speedPxPerSec: getProjectileSpeed(tpl.tower_class),
      damage: boostedDmg,
      secondaryDamage: secDmg,
      splashRadius,
      slowPct,
      slowDurationMs: slowDur,
      splashSlowDurationMs: splashSlowDur,
      netDurationMs,
      firePatch,
      color: PROJECTILE_COLORS[tpl.tower_class] ?? 0xfacc15,
    });

    pushFx(state, {
      kind: 'muzzle',
      x: tower.x,
      y: tower.y,
      radius: 5,
      ttlMs: muzzleAnimId === 15 || muzzleAnimId === 16 || muzzleAnimId === 17 ? 240 : 180,
      color: PROJECTILE_COLORS[tpl.tower_class] ?? 0xfacc15,
      animId: muzzleAnimId,
      angleRad: tower.angleRad,
      towerTemplateId: tower.templateId,
      towerLevelIndex: tower.levelIndex,
    });
  }

  // MoneyTower 第二段結算：捕捉本幀所有擊殺（投射物、瞬傷、火焰、炸藥）
  for (const tower of state.towers) {
    if (tower.buildState !== 'active') continue;
    const tpl = catalog.towersById.get(tower.templateId);
    if (!tpl || tpl.tower_class !== 'MoneyTower') continue;
    if (tower.cooldownMs > 0) {
      tower.cooldownMs = Math.max(0, tower.cooldownMs - dtMs);
    }
    if (tower.cooldownMs > 0) continue;

    const lv = getTowerLevelData(tpl, tower.levelIndex);
    const boostedDmg = Math.trunc((lv.damage * tower.damageBoostPct) / 100);
    const boostedCooldown = getBoostedCooldownMs(lv.cooldown_ms, tower.rateBoostPct);
    tower.cooldownMs = boostedCooldown;

    const rSq = lv.range * lv.range;
    let earned = 0;
    for (const dead of state.diedThisTick) {
      if (distanceSq(tower.x, tower.y, dead.x, dead.y) <= rSq) {
        earned += Math.trunc((dead.reward * boostedDmg) / 100);
      }
    }
    if (earned > 0) {
      state.cash += earned;
      tower.lastFiredAtMs = state.elapsedMs;
      tower.lastFiredAnimId = 81;
      pushFx(state, {
        kind: 'bonus',
        x: tower.x,
        y: tower.y - 12,
        radius: 18,
        ttlMs: 420,
        text: `+$${earned}`,
        color: 0xfacc15,
        animId: 81,
        towerTemplateId: tower.templateId,
        towerLevelIndex: tower.levelIndex,
      });
      pushSound(state, 'bonus', { towerTemplateId: tower.templateId, bonusId: 0 });
    }
  }

  if (destroyUids.size > 0) {
    for (const t of state.towers) {
      if (destroyUids.has(t.uid) && state.selectedSlotIndex === t.slotIndex) {
        state.selectedSlotIndex = null;
      }
    }
    state.towers = state.towers.filter((t) => !destroyUids.has(t.uid));
  }
}

function stepProjectiles(
  state: GameState,
  catalog: GameDataCatalog,
  map: MapTemplate,
  dtMs: number,
): void {
  const remaining: typeof state.projectiles = [];

  for (const proj of state.projectiles) {
    const tracked = state.creeps.find((c) => c.uid === proj.targetCreepUid);
    if (tracked && tracked.hp > 0) {
      proj.targetX = tracked.x;
      proj.targetY = tracked.y;
    }

    const dx = proj.targetX - proj.x;
    const dy = proj.targetY - proj.y;
    const dist = Math.hypot(dx, dy);
    const step = (proj.speedPxPerSec * dtMs) / 1000;

    if (dist > step) {
      proj.x += (dx / dist) * step;
      proj.y += (dy / dist) * step;
      remaining.push(proj);
      continue;
    }

    const hitX = proj.targetX;
    const hitY = proj.targetY;
    const sourceTower = state.towers.find((t) => t.uid === proj.towerUid);
    const sourceTpl = sourceTower ? catalog.towersById.get(sourceTower.templateId) : null;
    const targeting = sourceTpl?.targeting ?? 'ground_and_air';

    if (tracked && tracked.hp > 0 && !tracked.underTunnel) {
      if (proj.netDurationMs > 0 && tracked.layer === 'air') {
        // C++ `0x00a59c`: 將空中怪轉為地面層級但不停止移動
        tracked.layer = 'ground';
        tracked.netUntilMs = state.elapsedMs + proj.netDurationMs;
        updateCreepAreaStatus(tracked, map);
        pushFx(state, {
          kind: 'net',
          x: tracked.x,
          y: tracked.y,
          radius: 16,
          ttlMs: 320,
          text: '落地!',
          color: 0xa3e635,
        });
      }
      if (proj.slowPct > 0 && proj.slowDurationMs > 0) {
        applySlowEffect(
          tracked,
          `tower_${proj.towerUid}`,
          proj.slowPct,
          state.elapsedMs + proj.slowDurationMs,
        );
      }
      applyDamageToCreep(state, catalog, map, tracked, proj.damage, proj.towerUid);
    }

    if (proj.splashRadius > 0) {
      const splashRSq = proj.splashRadius * proj.splashRadius;
      if (proj.firePatch) {
        // Napalm Cannon: 於命中的生成 FirePatch（半徑 = range/2）
        state.firePatches.push({
          uid: allocUid(state),
          towerUid: proj.towerUid,
          x: hitX,
          y: hitY,
          radius: proj.splashRadius,
          damagePerTick: proj.firePatch.damagePerTick,
          tickIntervalMs: proj.firePatch.tickIntervalMs,
          nextTickMs: state.elapsedMs + proj.firePatch.tickIntervalMs,
          expiresAtMs: state.elapsedMs + proj.firePatch.durationMs,
        });
        pushSound(state, 'explosion');
      } else {
        for (const c of state.creeps) {
          if (
            c.uid === proj.targetCreepUid ||
            c.hp <= 0 ||
            c.underTunnel ||
            !canTowerTargetLayer(targeting, c.layer) ||
            distanceSq(hitX, hitY, c.x, c.y) > splashRSq
          ) {
            continue;
          }
          if (proj.slowPct > 0 && proj.splashSlowDurationMs > 0) {
            applySlowEffect(
              c,
              `tower_${proj.towerUid}_splash`,
              proj.slowPct,
              state.elapsedMs + proj.splashSlowDurationMs,
            );
          }
          applyDamageToCreep(state, catalog, map, c, proj.secondaryDamage, proj.towerUid);
        }
      }
      const explosionAnimId =
        proj.towerTemplateId === 13
          ? 78
          : proj.towerTemplateId === 15
            ? 88
            : proj.towerTemplateId === 4
              ? 74
              : 74;
      pushFx(state, {
        kind: 'explosion',
        x: hitX,
        y: hitY,
        radius: proj.splashRadius,
        ttlMs: 420,
        color: proj.color,
        animId: explosionAnimId,
        towerTemplateId: proj.towerTemplateId,
        towerLevelIndex: proj.towerLevelIndex,
      });
    } else {
      pushFx(state, {
        kind: 'hit',
        x: hitX,
        y: hitY,
        radius: 8,
        ttlMs: 260,
        color: proj.color,
        animId: 65,
        towerTemplateId: proj.towerTemplateId,
        towerLevelIndex: proj.towerLevelIndex,
      });
    }
  }

  state.projectiles = remaining;
}

export function selectSlot(state: GameState, slotIndex: number | null): void {
  state.selectedSlotIndex = slotIndex;
}

export function buildTower(
  state: GameState,
  catalog: GameDataCatalog,
  slotIndex: number,
  towerId: number,
): GameActionResult {
  if (state.phase !== 'playing') {
    return { ok: false, reason: '遊戲已結束，請重新開始或切換關卡' };
  }
  const map = catalog.mapsById.get(state.mapId);
  if (!map) return { ok: false, reason: '找不到地圖資料' };

  const slot = map.tower_slots[slotIndex];
  if (!slot) return { ok: false, reason: '無效的建築格位置' };

  if (state.towers.some((t) => t.slotIndex === slotIndex)) {
    return { ok: false, reason: '此建築格已有砲塔' };
  }

  if (!state.sandboxUnlockAllTowers && !map.towers_enabled.includes(towerId)) {
    return { ok: false, reason: '此關卡尚未解鎖該砲塔' };
  }

  const tpl = catalog.towersById.get(towerId);
  if (!tpl) return { ok: false, reason: '無效的砲塔類型' };

  const lv1 = getTowerLevelData(tpl, 0);
  if (state.cash < lv1.cost) {
    return { ok: false, reason: `金幣不足（需要 ${lv1.cost}）` };
  }

  state.cash -= lv1.cost;
  const tower: TowerInstance = {
    uid: allocUid(state),
    templateId: towerId,
    slotIndex,
    x: slot[0],
    y: slot[1],
    levelIndex: 0,
    investedCost: lv1.cost,
    cooldownMs: 0,
    angleRad: -Math.PI / 2,
    targetCreepUid: null,
    laserTargetUids: [],
    totalDamage: 0,
    kills: 0,
    // C++ `0x03f8b4`: 新造砲塔由 Constructing (state=1) 開始，耗時 3000ms
    buildState: 'constructing',
    stateStartedAtMs: state.elapsedMs,
    preLockState: 'active',
    lockedUntilMs: 0,
    downgradedUntilMs: 0,
    armedAtMs: 0,
    damageBoostPct: 100,
    rateBoostPct: 100,
    damageBoostMult: 1,
  };
  state.towers.push(tower);
  state.selectedSlotIndex = slotIndex;

  pushFx(state, {
    kind: 'build',
    x: slot[0],
    y: slot[1],
    radius: 24,
    ttlMs: 360,
    color: 0x38bdf8,
  });
  pushSound(state, 'build');
  return { ok: true };
}

function triggerTowerUpgrade(
  state: GameState,
  tower: TowerInstance,
  tpl: TowerTemplate,
  isFree: boolean,
): GameActionResult {
  if (
    tower.buildState === 'constructing' ||
    tower.buildState === 'upgrading' ||
    tower.buildState === 'locked' ||
    tower.buildState === 'armed'
  ) {
    return { ok: false, reason: '砲塔忙碌或被鎖定中，目前無法升級' };
  }
  if (tower.levelIndex >= MAX_TOWER_LEVEL_INDEX || tower.levelIndex >= tpl.levels.length - 1) {
    return { ok: false, reason: '已達最高等級（Lv.5）' };
  }

  const check = canUpgradeTower(tower, tpl, isFree ? Infinity : state.cash, state.elapsedMs);
  if (!check.ok) return check;

  if (!isFree) {
    state.cash -= check.cost;
    tower.investedCost += check.cost;
  }

  // C++ `0x03dc24`: 進入 upgrading (state=2)，3000ms 後升階完成
  tower.buildState = 'upgrading';
  tower.stateStartedAtMs = state.elapsedMs;

  pushFx(state, {
    kind: 'build',
    x: tower.x,
    y: tower.y,
    radius: 26,
    ttlMs: 360,
    text: `Lv.${tower.levelIndex + 2} 升級中`,
    color: 0xfacc15,
  });
  pushSound(state, 'build');
  return { ok: true };
}

export function upgradeTower(
  state: GameState,
  catalog: GameDataCatalog,
  slotIndex: number,
): GameActionResult {
  if (state.phase !== 'playing') {
    return { ok: false, reason: '遊戲已結束' };
  }
  const tower = state.towers.find((t) => t.slotIndex === slotIndex);
  if (!tower) return { ok: false, reason: '該位置沒有砲塔' };
  const tpl = catalog.towersById.get(tower.templateId);
  if (!tpl) return { ok: false, reason: '找不到砲塔模板' };

  return triggerTowerUpgrade(state, tower, tpl, false);
}

export function sellTower(
  state: GameState,
  catalog: GameDataCatalog,
  slotIndex: number,
): GameActionResult {
  if (state.phase !== 'playing') {
    return { ok: false, reason: '遊戲已結束' };
  }
  const idx = state.towers.findIndex((t) => t.slotIndex === slotIndex);
  if (idx === -1) return { ok: false, reason: '該位置沒有砲塔' };

  const tower = state.towers[idx];
  const map = catalog.mapsById.get(state.mapId);
  const ratio = map?.sell_refund_ratio ?? 0.8;
  const refund = getTowerSellRefund(tower.investedCost, ratio);

  state.cash += refund;
  state.towers.splice(idx, 1);
  if (state.selectedSlotIndex === slotIndex) {
    state.selectedSlotIndex = null;
  }

  pushFx(state, {
    kind: 'sell',
    x: tower.x,
    y: tower.y,
    radius: 20,
    ttlMs: 420,
    text: `+${refund}`,
    color: 0x34d399,
  });
  pushSound(state, 'sell');
  return { ok: true, message: `已出售，退還 ${refund} 金幣` };
}

export function collectMapDrop(
  state: GameState,
  catalog: GameDataCatalog,
  dropUid: number,
): GameActionResult {
  const idx = state.drops.findIndex((d) => d.uid === dropUid);
  if (idx === -1) return { ok: false, reason: '道具已消失' };

  const drop = state.drops[idx];
  state.drops.splice(idx, 1);

  if (drop.expiresAtMs <= state.elapsedMs) {
    return { ok: false, reason: '道具已過期' };
  }

  let label = '+道具';
  let bonusId = drop.bonusId;
  if (bonusId === 5) {
    const roll = nextRandomInt(state.rngState, 4);
    state.rngState = roll.nextState;
    bonusId = roll.value;
  }

  if (bonusId === 0) {
    // MoneyBonus (`0x004fe4`)
    const gain = drop.value || 25;
    state.cash += gain;
    label = `+$${gain}`;
  } else if (bonusId === 1) {
    // LifeBonus (`0x0051d4`)
    const gain = drop.value || 10;
    state.livesHp = Math.min(state.maxLivesHp + 100, state.livesHp + gain);
    label = `+${gain} HP`;
  } else if (bonusId === 2) {
    // UpgradeBonus (`0x0050d4` + `0x0043a8`): 免費將範圍內所有可用砲塔啟動 3s 升級
    const rSq = (drop.valueRange || 65) ** 2;
    let upgraded = 0;
    for (const tower of state.towers) {
      if (distanceSq(drop.x, drop.y, tower.x, tower.y) <= rSq) {
        const tpl = catalog.towersById.get(tower.templateId);
        if (tpl && triggerTowerUpgrade(state, tower, tpl, true).ok) {
          upgraded += 1;
        }
      }
    }
    label = upgraded > 0 ? `免費升級 ×${upgraded}` : '範圍內無可升級塔';
  } else if (bonusId === 3) {
    // ExplodeBonus (`0x0053b8` + `0x00437c`): 僅擊中地面且非隧道怪物
    const map = catalog.mapsById.get(state.mapId);
    const radius = drop.valueRange || 75;
    const rSq = radius * radius;
    const dmg = drop.value || 10000;
    if (map) {
      for (const c of state.creeps) {
        if (
          c.hp > 0 &&
          c.layer === 'ground' &&
          c.areaFlag <= 0 &&
          distanceSq(drop.x, drop.y, c.x, c.y) <= rSq
        ) {
          applyDamageToCreep(state, catalog, map, c, dmg, null);
        }
      }
    }
    pushFx(state, {
      kind: 'explosion',
      x: drop.x,
      y: drop.y,
      radius,
      ttlMs: 510,
      color: 0xef4444,
      animId: 75,
    });
    pushSound(state, 'explosion');
    label = '炸藥引爆!';
  } else if (bonusId === 4) {
    // FreezeBonus (`0x0052bc` + `0x00435c`): 緩速百分比為 (100 - drop.value)%
    const radius = drop.valueRange || 100;
    const dur = drop.actionTimeMs || 6000;
    const slowPct = Math.max(0, Math.min(99, 100 - drop.value));
    state.freezeFields.push({
      uid: allocUid(state),
      x: drop.x,
      y: drop.y,
      radius,
      expiresAtMs: state.elapsedMs + dur,
      slowPct,
    });
    pushFx(state, {
      kind: 'explosion',
      x: drop.x,
      y: drop.y,
      radius,
      ttlMs: 420,
      color: 0x38bdf8,
      animId: 79,
    });
    label = `全場緩速 ${slowPct}%`;
  }

  pushFx(state, {
    kind: 'bonus',
    x: drop.x,
    y: drop.y - 10,
    radius: 26,
    ttlMs: 650,
    text: label,
    color: 0x22d3ee,
  });
  pushSound(state, 'bonus', { bonusId: drop.bonusId === 5 ? 5 : bonusId });
  return { ok: true, message: label };
}

export function callNextWaveEarly(state: GameState): GameActionResult {
  if (state.phase !== 'playing') return { ok: false, reason: '遊戲已結束' };

  // 找出所有「尚未開始出怪」的波次（C++ `0x025280` 無額外金幣獎勵）
  const startedWaves = new Set<number>();
  for (const item of state.spawnQueue) {
    if (item.spawned) startedWaves.add(item.waveNumber);
  }

  let minDelta = Infinity;
  for (const item of state.spawnQueue) {
    if (!item.spawned && !startedWaves.has(item.waveNumber)) {
      const delta = item.spawnTimeMs - state.elapsedMs;
      if (delta < minDelta) minDelta = delta;
    }
  }

  if (!Number.isFinite(minDelta) || minDelta <= 0) {
    return { ok: false, reason: '所有波次皆已進行或完成' };
  }

  for (const item of state.spawnQueue) {
    if (!item.spawned && !startedWaves.has(item.waveNumber)) {
      item.spawnTimeMs = Math.max(state.elapsedMs, item.spawnTimeMs - minDelta);
    }
  }

  state.spawnQueue.sort((a, b) => a.spawnTimeMs - b.spawnTimeMs || a.waveNumber - b.waveNumber);
  state.nextWaveTimeMs = getNextPendingWaveTime(state.spawnQueue);
  return { ok: true };
}

export function setGameSpeed(state: GameState, speed: GameSpeed): void {
  state.gameSpeed = speed;
}

export function setPaused(state: GameState, paused: boolean): void {
  state.paused = paused;
}

export function setSandboxUnlockAllTowers(state: GameState, enabled: boolean): void {
  state.sandboxUnlockAllTowers = enabled;
}

/**
 * 供 `scripts/verify-engine.ts` 等確定測試快速檢查各塔種的建構／升級狀態。
 */
export function finishTowerConstructionForTest(tower: TowerInstance): void {
  if (tower.buildState === 'constructing') {
    tower.buildState = 'active';
    tower.cooldownMs = 0;
  }
}

export function getTowerBuildRemainingMs(tower: TowerInstance, elapsedMs: number): number {
  if (tower.buildState !== 'constructing' && tower.buildState !== 'upgrading') return 0;
  return Math.max(0, TOWER_BUILD_DURATION_MS - (elapsedMs - tower.stateStartedAtMs));
}

export type { TowerBuildState };
