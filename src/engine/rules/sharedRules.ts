import type {
  CreepBehaviorType,
  CreepLayer,
  EnemyTemplate,
  GameDataCatalog,
  MapTemplate,
  RankEntry,
  TargetingLayer,
  TowerInstance,
  TowerLevelData,
  TowerTemplate,
  WaveData,
  WaveSpawnData,
} from '../types.ts';

export const FIXED_STEP_MS = 1000 / 60;
export const MAX_TOWER_LEVEL_INDEX = 4; // 0..4 => Lv1..Lv5
/** C++ [0x4a1c5f0c]: construction (state 1) & upgrade (state 2) both take 3000 ms */
export const TOWER_BUILD_DURATION_MS = 3000;

/**
 * 取得砲塔指定等級的外觀階級索引（0 = Lv.1–2, 1 = Lv.3–4, 2 = Lv.5）。
 * 原版砲塔僅在升級至 Lv.3 與 Lv.5 時更換砲塔外觀貼圖。
 */
export function getTowerVisualTier(levelIndex: number): 0 | 1 | 2 {
  if (levelIndex <= 1) return 0;
  if (levelIndex <= 3) return 1;
  return 2;
}

/**
 * 取得砲塔指定等級的數值資料（0-indexed）。
 */
export function getTowerLevelData(
  template: TowerTemplate,
  levelIndex: number,
): TowerLevelData {
  const clamped = Math.max(0, Math.min(template.levels.length - 1, levelIndex));
  return template.levels[clamped];
}

/**
 * 取得砲塔考慮被降級干擾（TYPE_DOWNGRADE）後的有效等級。
 */
export function getEffectiveTowerLevelIndex(
  tower: TowerInstance,
  elapsedMs: number,
): number {
  if (tower.downgradedUntilMs > elapsedMs) {
    return Math.max(0, tower.levelIndex - 1);
  }
  return tower.levelIndex;
}

/**
 * 取得砲塔升級至下一級的增量費用；若已滿級則回傳 null。
 */
export function getTowerUpgradeCost(
  template: TowerTemplate,
  currentLevelIndex: number,
): number | null {
  if (currentLevelIndex >= template.levels.length - 1) {
    return null;
  }
  return template.levels[currentLevelIndex + 1].cost;
}

/**
 * 單一真相層：計算砲塔出售退費（向下取整，預設 80%）。
 */
export function getTowerSellRefund(
  investedCost: number,
  sellRefundRatio: number,
): number {
  return Math.floor(investedCost * sellRefundRatio);
}

/**
 * 單一真相層：取得砲塔加速後的有效冷卻時間（C++ `0x03d790`: trunc(cooldown_ms * 100 / rateBoostPct)）。
 */
export function getBoostedCooldownMs(
  baseCooldownMs: number,
  rateBoostPct = 100,
): number {
  if (baseCooldownMs <= 0) return 0;
  const pct = Math.max(100, rateBoostPct);
  return Math.max(1, Math.trunc((baseCooldownMs * 100) / pct));
}

/**
 * 單一真相層：取得砲塔次要／濺射／穿透傷害（templates.group.bin 中存於 splash_radius 欄位）。
 */
export function getTowerSecondaryDamage(level: TowerLevelData): number {
  return level.splash_radius !== null && level.splash_radius > 0
    ? level.splash_radius
    : level.damage;
}

/**
 * 單一真相層：取得砲塔濺射／連鎖／火焰／穿透有效半徑（C++ `0x02a850`, `0x006180`, `0x031734`: range / 2）。
 */
export function getTowerEffectRadius(level: TowerLevelData): number {
  return level.range / 2;
}

/**
 * 計算砲塔 DPS（供 UI 顯示與數值評估共用）。
 */
export function getTowerDps(
  level: TowerLevelData,
  boostMult = 1,
  rateBoostMult = 1,
): number {
  const effectiveCd = getBoostedCooldownMs(level.cooldown_ms, Math.round(rateBoostMult * 100));
  if (effectiveCd <= 0) return 0;
  return (level.damage * boostMult * 1000) / effectiveCd;
}

/**
 * 判斷砲塔目標層級是否可攻擊指定怪物層級。
 */
export function canTowerTargetLayer(
  targeting: TargetingLayer,
  creepLayer: CreepLayer,
): boolean {
  if (targeting === 'ground_and_air') return true;
  return targeting === creepLayer;
}

/**
 * 計算兩點之間歐氏距離平方。
 */
export function distanceSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

/**
 * 解析怪物行為類型（TYPE_SIMPLE..TYPE_DOWNGRADE）。
 */
export function parseEnemyBehaviorType(enemy: EnemyTemplate): CreepBehaviorType {
  const found = enemy.traits.find((t) => t.startsWith('creep_type:'));
  const val = found ? found.slice('creep_type:'.length) : 'TYPE_SIMPLE';
  switch (val) {
    case 'TYPE_EXPLODE':
    case 'TYPE_HEAL':
    case 'TYPE_LOCK':
    case 'TYPE_TRANSPORT':
    case 'TYPE_SPAWN':
    case 'TYPE_DOWNGRADE':
      return val;
    default:
      return 'TYPE_SIMPLE';
  }
}

/**
 * 計算難度調整後的怪物 HP、移動速度（px/s）與 60Hz 定點速度（C++ 整數截斷：`0x00c1dc`, `0x00c220`）。
 */
export function getScaledEnemyStats(
  baseHp: number,
  baseSpeedPxPerSec: number,
  map: MapTemplate,
  difficultyIndex: number,
  baseSpeedScaled?: number,
): { hp: number; speedPxPerSec: number; speedScaled: number } {
  const mult = map.difficulty_multipliers;
  const idx = Math.max(0, Math.min(mult.creeps_hp_pct.length - 1, difficultyIndex));
  const hpPct = mult.creeps_hp_pct[idx] ?? 100;
  const speedPct = mult.creeps_speed_pct[idx] ?? 100;
  const rawSpeedScaled =
    baseSpeedScaled !== undefined ? baseSpeedScaled : Math.trunc((baseSpeedPxPerSec * 1000) / 60);
  const scaledSpeedInt = Math.trunc((rawSpeedScaled * speedPct) / 100);
  return {
    hp: Math.max(1, Math.trunc((baseHp * hpPct) / 100)),
    speedPxPerSec: (scaledSpeedInt * 60) / 1000,
    speedScaled: scaledSpeedInt,
  };
}

/**
 * 計算無盡 Survival 模式週期倍率後的怪物 HP 與擊殺金幣（C++ `0x00bd58..0x00bdd0`: trunc(val * (100 + cycle * pct) / 100)）。
 */
export function getSurvivalScaledValues(
  hp: number,
  reward: number,
  survivalCycle: number,
  hpPctPerCycle: number,
  rewardPctPerCycle: number,
): { hp: number; reward: number } {
  if (survivalCycle <= 0) {
    return { hp, reward };
  }
  return {
    hp: Math.max(1, Math.trunc((hp * (100 + survivalCycle * hpPctPerCycle)) / 100)),
    reward: Math.max(0, Math.trunc((reward * (100 + survivalCycle * rewardPctPerCycle)) / 100)),
  };
}

/**
 * 取得某張地圖目前允許建造的砲塔 ID 清單。
 */
export function getAvailableTowerIdsForMap(
  map: MapTemplate,
  sandboxUnlockAllTowers: boolean,
): number[] {
  if (sandboxUnlockAllTowers) {
    return Array.from({ length: 18 }, (_, i) => i);
  }
  return [...map.towers_enabled].sort((a, b) => a - b);
}

/**
 * 檢查砲塔是否可升級（供 UI 與引擎 action 共用）。
 */
export function canUpgradeTower(
  tower: TowerInstance,
  template: TowerTemplate,
  cash: number,
  elapsedMs?: number,
): { ok: true; cost: number } | { ok: false; reason: string } {
  if (tower.buildState === 'constructing' || tower.buildState === 'upgrading') {
    return { ok: false, reason: '砲塔建造／升級中' };
  }
  if (tower.buildState === 'locked' || (elapsedMs !== undefined && tower.lockedUntilMs > elapsedMs)) {
    return { ok: false, reason: '砲塔被冰凍鎖定中，無法升級' };
  }
  if (tower.buildState === 'armed') {
    return { ok: false, reason: '地雷引信啟動中' };
  }
  const cost = getTowerUpgradeCost(template, tower.levelIndex);
  if (cost === null) {
    return { ok: false, reason: '已達最高等級（Lv.5）' };
  }
  if (cash < cost) {
    return { ok: false, reason: `金幣不足（需要 ${cost}）` };
  }
  return { ok: true, cost };
}

/**
 * 依總積分查詢玩家目前軍銜與下一階門檻。
 */
export function getPlayerRankProgress(
  catalog: GameDataCatalog,
  totalPoints: number,
): { current: RankEntry; next: RankEntry | null } {
  const ranks = catalog.ranks;
  let current: RankEntry = ranks[0] ?? {
    id: 0,
    name: 'Not ranked',
    name_zh: '尚無軍銜',
    required_points: 0,
    bonus: 0,
  };
  let next: RankEntry | null = null;

  for (let i = 0; i < ranks.length; i++) {
    if (totalPoints >= ranks[i].required_points) {
      current = ranks[i];
      next = ranks[i + 1] ?? null;
    } else {
      if (!next) next = ranks[i];
      break;
    }
  }
  return { current, next };
}

/**
 * 計算通關某張地圖後獲得的積分（含難度與剩餘生命比例加成）。
 */
export function calculateMatchScorePoints(
  map: MapTemplate,
  difficultyIndex: number,
  livesHp: number,
  maxLivesHp: number,
  kills: number,
): number {
  const hpRatio = maxLivesHp > 0 ? livesHp / maxLivesHp : 0;
  const diffMult = 1 + difficultyIndex * 0.35;
  const basePts = 15 + map.waves.length * 2 + Math.floor(kills / 25);
  return Math.max(10, Math.round(basePts * diffMult * (0.6 + 0.4 * hpRatio)));
}

function getRawSpawnEnemyPool(spawn: WaveSpawnData): number[] {
  return spawn.random_enemy_ids && spawn.random_enemy_ids.length > 0
    ? spawn.random_enemy_ids.map((id) => Number(id))
    : [Number(spawn.enemy_id)];
}

/**
 * 解析波次中單隻怪獸的候選 ID 清單（C++ `Wave::Update` @ `0x07d270..0x07d324`）：
 * 當 `reuse_rolled_flag != 0` 且 `currentIndex > refIdx`（`refIdx = pool[0]`）時，
 * `pool[0]` 為該波 0-based 前置怪獸索引，需沿用第 `refIdx` 隻怪獸的候選池。
 */
export function resolveWaveCreepCandidates(
  spawn: WaveSpawnData,
  resolvedCandidatesByIndex: number[][],
): number[] {
  const pool = getRawSpawnEnemyPool(spawn);
  const currentIndex = resolvedCandidatesByIndex.length;
  const refIdx = pool[0];
  const candidates =
    spawn.reuse_rolled_flag && refIdx >= 0 && currentIndex > refIdx
      ? resolvedCandidatesByIndex[refIdx]
      : pool;
  resolvedCandidatesByIndex.push(candidates);
  return candidates;
}

/**
 * 解析並記錄波次中單隻怪獸實際生成的 ID（C++ `Wave::Update` @ `0x07d270..0x07d324`）。
 */
export function resolveWaveCreepEnemyId(
  spawn: WaveSpawnData,
  rolledEnemyIds: number[],
  pickRandom?: (pool: number[]) => number,
): number {
  const pool = getRawSpawnEnemyPool(spawn);
  const currentIndex = rolledEnemyIds.length;
  const refIdx = pool[0];
  let enemyId: number;
  if (spawn.reuse_rolled_flag && refIdx >= 0 && currentIndex > refIdx) {
    enemyId = rolledEnemyIds[refIdx];
  } else if (pool.length > 1 && pickRandom) {
    enemyId = pickRandom(pool);
  } else {
    enemyId = pool[0];
  }
  rolledEnemyIds.push(enemyId);
  return enemyId;
}

/**
 * 靜態彙總單一波次的怪獸種類與數量（供 UI 無對戰狀態時預覽使用）。
 */
export function summarizeWaveEnemyCounts(
  wave: WaveData,
): Array<{ enemyId: number; count: number }> {
  const counts = new Map<number, number>();
  const rolledEnemyIds: number[] = [];
  for (const sp of wave.spawns) {
    for (let i = 0; i < sp.count; i++) {
      const eid = resolveWaveCreepEnemyId(sp, rolledEnemyIds);
      if (!Number.isNaN(eid)) {
        counts.set(eid, (counts.get(eid) ?? 0) + 1);
      }
    }
  }
  return Array.from(counts.entries()).map(([enemyId, count]) => ({ enemyId, count }));
}
