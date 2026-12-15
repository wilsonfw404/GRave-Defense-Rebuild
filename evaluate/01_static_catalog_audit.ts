import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildGameDataCatalog } from '../src/engine/loader.ts';
import {
  getBoostedCooldownMs,
  getTowerDps,
  getTowerEffectRadius,
  getTowerSecondaryDamage,
  getTowerSellRefund,
  parseEnemyBehaviorType,
  resolveWaveCreepCandidates,
} from '../src/engine/rules/sharedRules.ts';
import type { Point2D, RawGameData, TowerTemplate } from '../src/engine/types.ts';

mkdirSync(resolve('evaluate/results'), { recursive: true });

const raw = JSON.parse(readFileSync(resolve('public/data/game_data.json'), 'utf-8')) as RawGameData;
const catalog = buildGameDataCatalog(raw);

// 1. Tower static economics & marginal value audit
interface TowerLevelAudit {
  level: number;
  upgradeCost: number;
  cumCost: number;
  sellRefund: number;
  netLossOnSell: number;
  damage: number;
  secondaryDamage: number;
  range: number;
  effectRadius: number;
  cooldownMs: number;
  fireRate: number;
  dps: number;
  totalDpsPerGold: number;
  marginalDpsGain: number;
  marginalCostPerDps: number | null;
  areaCoveragePx2: number;
  extraParams: number[] | null;
}

function auditTower(t: TowerTemplate) {
  let cumCost = 0;
  let prevDps = 0;
  const levels: TowerLevelAudit[] = t.levels.map((lv, idx) => {
    cumCost += lv.cost;
    const dps = getTowerDps(lv);
    const marginalDpsGain = idx === 0 ? dps : dps - prevDps;
    const marginalCostPerDps = marginalDpsGain > 0 ? lv.cost / marginalDpsGain : null;
    prevDps = dps;
    return {
      level: lv.level,
      upgradeCost: lv.cost,
      cumCost,
      sellRefund: getTowerSellRefund(cumCost, 0.8),
      netLossOnSell: cumCost - getTowerSellRefund(cumCost, 0.8),
      damage: lv.damage,
      secondaryDamage: getTowerSecondaryDamage(lv),
      range: lv.range,
      effectRadius: getTowerEffectRadius(lv),
      cooldownMs: lv.cooldown_ms,
      fireRate: +(1000 / lv.cooldown_ms).toFixed(3),
      dps: +dps.toFixed(3),
      totalDpsPerGold: +(dps / cumCost).toFixed(5),
      marginalDpsGain: +marginalDpsGain.toFixed(3),
      marginalCostPerDps: marginalCostPerDps !== null ? +marginalCostPerDps.toFixed(2) : null,
      areaCoveragePx2: Math.round(Math.PI * lv.range * lv.range),
      extraParams: lv.extra_params,
    };
  });
  return {
    id: t.numeric_id,
    name: t.name,
    name_zh: t.name_zh,
    tower_class: t.tower_class,
    targeting: t.targeting,
    levels,
  };
}

const towerAudits = raw.towers.map(auditTower);

// 2. Enemy audit
const enemyAudits = raw.enemies.map((e) => ({
  id: e.id,
  name: e.name,
  name_zh: e.name_zh,
  hp: e.hp,
  speed: e.speed,
  speed_scaled: e.speed_scaled,
  speedPxPerSec: +((e.speed_scaled * 60) / 1000).toFixed(2),
  reward: e.reward,
  hpPerGold: e.reward > 0 ? +(e.hp / e.reward).toFixed(2) : Infinity,
  layer: e.layer,
  behavior: parseEnemyBehaviorType(e),
  extra_params: e.extra_params,
  traits: e.traits,
}));

// 3. Map topology & wave audit
function distPointToSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function samplePath(pts: Point2D[], stepPx = 4): Point2D[] {
  const out: Point2D[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(len / stepPx));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  if (pts.length > 0) out.push(pts[pts.length - 1]);
  return out;
}

const mapAudits = raw.maps.map((m) => {
  const pathKeys = Object.keys(m.paths);
  const sampledPaths = pathKeys.map((k) => ({
    pathId: k,
    pts: samplePath(m.paths[k], 4),
    lengthPx: m.paths[k].reduce(
      (acc, p, i, arr) => (i === 0 ? 0 : acc + Math.hypot(p[0] - arr[i - 1][0], p[1] - arr[i - 1][1])),
      0,
    ),
  }));

  // Evaluate every tower slot's distance to nearest path and coverage at R=65, 70, 85, 100, 120
  const slotStats = m.tower_slots.map((slot, idx) => {
    let minDist = Infinity;
    let cov65 = 0;
    let cov70 = 0;
    let cov85 = 0;
    let cov100 = 0;
    let cov120 = 0;
    for (const sp of sampledPaths) {
      for (const pt of sp.pts) {
        const d = Math.hypot(pt[0] - slot[0], pt[1] - slot[1]);
        if (d < minDist) minDist = d;
        if (d <= 65) cov65 += 4;
        if (d <= 70) cov70 += 4;
        if (d <= 85) cov85 += 4;
        if (d <= 100) cov100 += 4;
        if (d <= 120) cov120 += 4;
      }
    }
    const neighborCount65 = m.tower_slots.filter(
      (other, oIdx) => oIdx !== idx && Math.hypot(other[0] - slot[0], other[1] - slot[1]) <= 65,
    ).length;
    const neighborCount85 = m.tower_slots.filter(
      (other, oIdx) => oIdx !== idx && Math.hypot(other[0] - slot[0], other[1] - slot[1]) <= 85,
    ).length;

    return {
      idx,
      minDist: +minDist.toFixed(1),
      cov65,
      cov70,
      cov85,
      cov100,
      cov120,
      neighborCount65,
      neighborCount85,
    };
  });

  // Analyze wave totals (non-random exact + average for random pools)
  let totalHpBase = 0;
  let totalRewardBase = 0;
  let totalCreepCount = 0;
  let airCreepCount = 0;
  let explodeCount = 0;
  let lockCount = 0;
  let downgradeCount = 0;
  let bossCount = 0;
  const bossIds = new Set([10, 11, 12, 20, 24]);

  for (const w of m.waves) {
    const resolvedCandidatesByIndex: number[][] = [];
    for (const s of w.spawns) {
      totalCreepCount += s.count;
      for (let i = 0; i < s.count; i++) {
        const ids = resolveWaveCreepCandidates(s, resolvedCandidatesByIndex);
        let avgHp = 0;
        let avgRew = 0;
        let airFrac = 0;
        let expFrac = 0;
        let lockFrac = 0;
        let downFrac = 0;
        let bossFrac = 0;
        for (const id of ids) {
          const e = catalog.enemiesById.get(id);
          if (!e) continue;
          avgHp += e.hp / ids.length;
          avgRew += e.reward / ids.length;
          if (e.layer === 'air') airFrac += 1 / ids.length;
          const beh = parseEnemyBehaviorType(e);
          if (beh === 'TYPE_EXPLODE') expFrac += 1 / ids.length;
          if (beh === 'TYPE_LOCK') lockFrac += 1 / ids.length;
          if (beh === 'TYPE_DOWNGRADE') downFrac += 1 / ids.length;
          if (bossIds.has(e.id)) bossFrac += 1 / ids.length;
        }
        totalHpBase += avgHp;
        totalRewardBase += avgRew;
        airCreepCount += airFrac;
        explodeCount += expFrac;
        lockCount += lockFrac;
        downgradeCount += downFrac;
        bossCount += bossFrac;
      }
    }
  }

  return {
    id: m.numeric_id,
    name: m.name,
    name_zh: m.name_zh,
    is_test_or_special: m.is_test_or_special,
    starting_cash: m.starting_cash,
    starting_lives_hp: m.starting_lives_hp,
    sell_refund_ratio: m.sell_refund_ratio,
    towers_enabled: m.towers_enabled,
    slotCount: m.tower_slots.length,
    pathCount: pathKeys.length,
    avgPathLengthPx: Math.round(sampledPaths.reduce((a, b) => a + b.lengthPx, 0) / Math.max(1, sampledPaths.length)),
    areaCount: m.areas.length,
    difficulty_multipliers: m.difficulty_multipliers,
    wavesCount: m.waves.length,
    totalCreepCount,
    airPct: +(airCreepCount / Math.max(1, totalCreepCount) * 100).toFixed(1),
    explodeCount: Math.round(explodeCount),
    lockCount: Math.round(lockCount),
    downgradeCount: Math.round(downgradeCount),
    bossCount: Math.round(bossCount),
    totalHpBase: Math.round(totalHpBase),
    totalRewardBase: Math.round(totalRewardBase),
    slotStatsSummary: {
      minDistAvg: +(slotStats.reduce((a, b) => a + b.minDist, 0) / Math.max(1, slotStats.length)).toFixed(1),
      minDistMax: Math.max(...slotStats.map((s) => s.minDist)),
      unreachableAt65: slotStats.filter((s) => s.cov65 === 0).length,
      unreachableAt70: slotStats.filter((s) => s.cov70 === 0).length,
      maxCov85: Math.max(...slotStats.map((s) => s.cov85)),
      maxCov100: Math.max(...slotStats.map((s) => s.cov100)),
      avgNeighbors65: +(slotStats.reduce((a, b) => a + b.neighborCount65, 0) / Math.max(1, slotStats.length)).toFixed(2),
      avgNeighbors85: +(slotStats.reduce((a, b) => a + b.neighborCount85, 0) / Math.max(1, slotStats.length)).toFixed(2),
    },
  };
});

writeFileSync(resolve('evaluate/results/audit_towers.json'), JSON.stringify(towerAudits, null, 2));
writeFileSync(resolve('evaluate/results/audit_enemies.json'), JSON.stringify(enemyAudits, null, 2));
writeFileSync(resolve('evaluate/results/audit_maps.json'), JSON.stringify(mapAudits, null, 2));

console.log('=== TOWER LEVEL SUMMARY (Lv1 -> Lv5) ===');
for (const t of towerAudits) {
  const l1 = t.levels[0];
  const l5 = t.levels[t.levels.length - 1];
  console.log(
    `#${String(t.id).padStart(2)} ${t.name.padEnd(16)} [${t.tower_class.padEnd(21)} | ${t.targeting.padEnd(14)}] ` +
    `Lv1: $${String(l1.cumCost).padStart(4)} dmg=${String(l1.damage).padStart(4)} sec=${String(l1.secondaryDamage).padStart(4)} r=${String(l1.range).padStart(3)} cd=${String(l1.cooldownMs).padStart(4)}ms dps=${l1.dps.toFixed(1).padStart(5)} | ` +
    `Lv5: $${String(l5.cumCost).padStart(4)} dmg=${String(l5.damage).padStart(4)} sec=${String(l5.secondaryDamage).padStart(4)} r=${String(l5.range).padStart(3)} cd=${String(l5.cooldownMs).padStart(4)}ms dps=${l5.dps.toFixed(1).padStart(6)} (DPS/$=${(l5.dps/l5.cumCost*100).toFixed(2)}%/G)`
  );
}

console.log('\n=== ENEMY SUMMARY ===');
for (const e of enemyAudits) {
  console.log(
    `#${String(e.id).padStart(2)} ${e.name.padEnd(18)} [${e.layer.padEnd(6)} | ${e.behavior.padEnd(14)}] ` +
    `HP=${String(e.hp).padStart(5)} Spd=${String(e.speedPxPerSec).padStart(5)}px/s Rew=${String(e.reward).padStart(3)} HP/$=${String(e.hpPerGold).padStart(6)} ep=${JSON.stringify(e.extra_params)}`
  );
}
