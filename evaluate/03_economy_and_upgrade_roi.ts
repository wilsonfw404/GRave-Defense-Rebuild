import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildGameDataCatalog } from '../src/engine/loader.ts';
import {
  FIXED_STEP_MS,
  TOWER_BUILD_DURATION_MS,
  getBoostedCooldownMs,
  getTowerDps,
  getTowerSellRefund,
} from '../src/engine/rules/sharedRules.ts';
import type { RawGameData } from '../src/engine/types.ts';

const raw = JSON.parse(readFileSync(resolve('public/data/game_data.json'), 'utf-8')) as RawGameData;
const catalog = buildGameDataCatalog(raw);

// 1. Upgrade vs Buy New Tower Analysis (accounting for 3000ms downtime!)
console.log('=== 3A: UPGRADE vs BUY NEW TOWER (WITH 3s DOWNTIME OPPORTUNITY COST) ===');

interface UpgradeStepEval {
  towerId: number;
  name: string;
  transition: string;
  upgradeCost: number;
  prevDps: number;
  newDps: number;
  dpsGain: number;
  margDpsPer100G: number;
  buildNewDpsPer100G: number;
  downtimeLostDmg3s: number;
  paybackSecAfterUpgrade: number | null; // time after upgrade finishes for dpsGain to recover 3s downtime loss
  rangeGain: number;
  specialNote: string;
  verdict: string;
}

const upgradeEvals: UpgradeStepEval[] = [];

for (const tpl of raw.towers) {
  if (['MineTower', 'MineNetTower', 'MoneyTower', 'PowerTower', 'RangeSlowTower'].includes(tpl.tower_class)) {
    continue;
  }
  const lv1 = tpl.levels[0];
  const lv1Dps = getTowerDps(lv1);
  const buildNewEff = (lv1Dps / lv1.cost) * 100;

  for (let i = 1; i < tpl.levels.length; i++) {
    const prev = tpl.levels[i - 1];
    const cur = tpl.levels[i];
    const prevDps = getTowerDps(prev);
    const curDps = getTowerDps(cur);
    const dpsGain = curDps - prevDps;
    const margEff = (dpsGain / cur.cost) * 100;
    const lostDmg = prevDps * (TOWER_BUILD_DURATION_MS / 1000);
    const paybackSec = dpsGain > 0 ? lostDmg / dpsGain : null;
    const rangeGain = cur.range - prev.range;

    let specialNote = '';
    if (tpl.tower_class === 'LaserTower') {
      const prevTgt = prev.extra_params?.[0] ?? 1;
      const curTgt = cur.extra_params?.[0] ?? 1;
      specialNote = `beams ${prevTgt}->${curTgt} (effDPS ${(prevDps * prevTgt).toFixed(0)}->${(curDps * curTgt).toFixed(0)})`;
    } else if (tpl.tower_class === 'ChainTower') {
      const prevB = prev.extra_params?.[0] ?? 1;
      const curB = cur.extra_params?.[0] ?? 1;
      specialNote = `bounces ${prevB}->${curB} (effDPS ${(prevDps * prevB).toFixed(0)}->${(curDps * curB).toFixed(0)})`;
    } else if (tpl.tower_class === 'SplashTargetFireTower') {
      specialNote = `firePatch=800 AoE/shot (${(1000 / prev.cooldown_ms * 800).toFixed(0)}->${(1000 / cur.cooldown_ms * 800).toFixed(0)} AoE DPS)`;
    } else if (cur.splash_radius && cur.splash_radius !== prev.splash_radius) {
      specialNote = `splashDmg ${prev.splash_radius}->${cur.splash_radius}`;
    }

    // Account for multi-target scaling on Laser/Chain/Fire
    let effectiveMargEff = margEff;
    let effectiveBuildNewEff = buildNewEff;
    if (tpl.tower_class === 'LaserTower') {
      const prevTgt = prev.extra_params?.[0] ?? 1;
      const curTgt = cur.extra_params?.[0] ?? 1;
      const lv1Tgt = lv1.extra_params?.[0] ?? 1;
      effectiveMargEff = ((curDps * curTgt - prevDps * prevTgt) / cur.cost) * 100;
      effectiveBuildNewEff = ((lv1Dps * lv1Tgt) / lv1.cost) * 100;
    } else if (tpl.tower_class === 'ChainTower') {
      const prevB = prev.extra_params?.[0] ?? 1;
      const curB = cur.extra_params?.[0] ?? 1;
      const lv1B = lv1.extra_params?.[0] ?? 1;
      effectiveMargEff = ((curDps * curB - prevDps * prevB) / cur.cost) * 100;
      effectiveBuildNewEff = ((lv1Dps * lv1B) / lv1.cost) * 100;
    }

    let verdict = '';
    if (effectiveMargEff >= effectiveBuildNewEff * 1.15) {
      verdict = 'UPGRADE_STRONGLY_PREFERRED';
    } else if (effectiveMargEff >= effectiveBuildNewEff * 0.85 || rangeGain >= 10) {
      verdict = rangeGain >= 10 && effectiveMargEff < effectiveBuildNewEff * 0.85 ? 'UPGRADE_FOR_RANGE_ONLY' : 'UPGRADE_COMPETITIVE';
    } else {
      verdict = 'BUY_NEW_IF_GOOD_SLOT_EXISTS';
    }

    upgradeEvals.push({
      towerId: tpl.numeric_id,
      name: tpl.name,
      transition: `Lv${i}->Lv${i + 1}`,
      upgradeCost: cur.cost,
      prevDps: +prevDps.toFixed(2),
      newDps: +curDps.toFixed(2),
      dpsGain: +dpsGain.toFixed(2),
      margDpsPer100G: +effectiveMargEff.toFixed(2),
      buildNewDpsPer100G: +effectiveBuildNewEff.toFixed(2),
      downtimeLostDmg3s: +lostDmg.toFixed(1),
      paybackSecAfterUpgrade: paybackSec !== null ? +paybackSec.toFixed(1) : null,
      rangeGain,
      specialNote,
      verdict,
    });
  }
}

console.table(
  upgradeEvals.map((u) => ({
    Tower: u.name,
    Step: u.transition,
    Cost: u.upgradeCost,
    'MargDPS/100$': u.margDpsPer100G,
    'NewLv1/100$': u.buildNewDpsPer100G,
    '3sLoss': u.downtimeLostDmg3s,
    'Payback(s)': u.paybackSecAfterUpgrade,
    'Rng+': u.rangeGain,
    Verdict: u.verdict,
    Note: u.specialNote,
  })),
);

// 2. Booster (#12 PowerTower) Exact Break-Even & Integer Truncation Table
console.log('\n=== 3B: BOOSTER (#12) INTEGER TRUNCATION & ROI BREAK-EVEN ===');
const boosterTpl = catalog.towersById.get(12)!;
const boosterLevels = boosterTpl.levels; // dmg/rate boost pct: 20, 40, 60, 70, 100; cost: 1500, 200, 300, 400, 500 (cum 2900)

const targetIdsForBooster = [1, 2, 3, 4, 6, 10, 11, 14, 15, 16];
const boosterMatrix: Array<Record<string, unknown>> = [];

for (const tid of targetIdsForBooster) {
  const tpl = catalog.towersById.get(tid)!;
  const lv5 = tpl.levels[4];
  const baseCd = lv5.cooldown_ms;
  const baseDps = getTowerDps(lv5);
  const lv5Cost = tpl.levels.reduce((s, l) => s + l.cost, 0);

  const row: Record<string, unknown> = {
    Tower: `${tpl.name} Lv5`,
    BaseDmg: lv5.damage,
    BaseCD: baseCd,
    BaseDPS: +baseDps.toFixed(2),
    TowerCost: lv5Cost,
  };

  for (let bIdx = 0; bIdx < boosterLevels.length; bIdx++) {
    const bLv = boosterLevels[bIdx];
    const dmgPct = 100 + bLv.damage;
    const ratePct = 100 + bLv.damage;
    const effDmg = Math.trunc((lv5.damage * dmgPct) / 100);
    const effCd = getBoostedCooldownMs(baseCd, ratePct);
    const effDps = (effDmg * 1000) / effCd;
    const mult = effDps / baseDps;
    row[`B_Lv${bIdx + 1}(+${bLv.damage}%)`] = `${mult.toFixed(2)}x (${effDmg}d/${effCd}ms)`;
  }

  // Break-even: how many Lv5 towers of this type inside Booster Lv5 ($2900) radius give > 1 extra copy of that tower's worth of DPS?
  const b5Lv = boosterLevels[4];
  const effDmg5 = Math.trunc((lv5.damage * 200) / 100);
  const effCd5 = getBoostedCooldownMs(baseCd, 200);
  const mult5 = (effDmg5 * 1000 / effCd5) / baseDps;
  const gainedEquivTowersPerTarget = mult5 - 1; // e.g., 3.0 means Booster adds +3 copies worth of DPS per covered tower!
  const breakEvenTowers = 2900 / (gainedEquivTowersPerTarget * lv5Cost);
  row['BreakEven_Count_vs_B_Lv5'] = +breakEvenTowers.toFixed(2);
  boosterMatrix.push(row);
}
console.table(boosterMatrix);

// Check Minigun Lv1-3 & Laser Lv1 truncation trap!
console.log('\n=== 3B-2: INTEGER TRUNCATION TRAP ON LOW-DAMAGE TOWERS ===');
const lowDmgCheck = [
  { name: 'Minigun Lv1-3 (dmg=3)', dmg: 3, cd: 220 },
  { name: 'Minigun Lv4-5 (dmg=4)', dmg: 4, cd: 180 },
  { name: 'Vulcan Lv2-3 (dmg=5)', dmg: 5, cd: 240 },
  { name: 'Vulcan Lv5 (dmg=7)', dmg: 7, cd: 220 },
  { name: 'Laser Lv1 (dmg=2)', dmg: 2, cd: 100 },
  { name: 'Laser Lv2-3 (dmg=3)', dmg: 3, cd: 100 },
  { name: 'Laser Lv5 (dmg=5)', dmg: 5, cd: 80 },
  { name: 'Tesla Lv5 (dmg=7)', dmg: 7, cd: 380 },
];
console.table(
  lowDmgCheck.map((c) => {
    const r: Record<string, unknown> = { Unit: c.name };
    for (const pct of [120, 140, 160, 170, 200]) {
      const d = Math.trunc((c.dmg * pct) / 100);
      const cd = getBoostedCooldownMs(c.cd, pct);
      const ticks60Hz = Math.ceil(cd / FIXED_STEP_MS) * FIXED_STEP_MS;
      const realMult = ((d * 1000) / ticks60Hz) / ((c.dmg * 1000) / (Math.ceil(c.cd / FIXED_STEP_MS) * FIXED_STEP_MS));
      r[`+${pct - 100}%`] = `dmg=${d} (${Math.round((d / c.dmg - 1) * 100)}%) real=${realMult.toFixed(2)}x`;
    }
    return r;
  }),
);

// 3. Money Tower (#7) ROI & Break-Even Analysis
console.log('\n=== 3C: MONEY TOWER (#7) ROI & BREAK-EVEN ===');
const moneyTpl = catalog.towersById.get(7)!;
let mCum = 0;
const moneyRoi = moneyTpl.levels.map((lv) => {
  mCum += lv.cost;
  const sellRefund = getTowerSellRefund(mCum, 0.8);
  const netSellCost = mCum - sellRefund;
  const bonusPct = lv.damage / 100; // 0.70 .. 1.10
  return {
    Level: lv.level,
    CumCost: mCum,
    SellRefund80: sellRefund,
    NetSunkCostIfSold: netSellCost,
    BonusPct: `${lv.damage}%`,
    Range: lv.range,
    BreakEvenKillGold_KeepForever: Math.round(mCum / bonusPct),
    BreakEvenKillGold_IfSoldLater: Math.round(netSellCost / bonusPct),
    WithBoosterLv5_BonusPct: `${lv.damage * 2}%`,
    WithBooster_BreakEvenIfSold: Math.round(netSellCost / (bonusPct * 2)),
  };
});
console.table(moneyRoi);

// Also summarize real maps' total reward pool to see which maps Money Tower pays off on!
const mapsAudit = JSON.parse(readFileSync(resolve('evaluate/results/audit_maps.json'), 'utf-8')) as Array<{
  id: number;
  name: string;
  is_test_or_special: boolean;
  starting_cash: number;
  towers_enabled: number[];
  totalRewardBase: number;
  wavesCount: number;
}>;
const moneyMaps = mapsAudit
  .filter((m) => !m.is_test_or_special && m.towers_enabled.includes(7))
  .map((m) => ({
    ID: m.id,
    Map: m.name,
    StartCash: m.starting_cash,
    Waves: m.wavesCount,
    TotalWaveReward: m.totalRewardBase,
    'Lv1_BreakEvenShare%': `${((1071 / Math.max(1, m.totalRewardBase)) * 100).toFixed(1)}%`,
    'Lv1_IfSoldShare%': `${((214 / Math.max(1, m.totalRewardBase)) * 100).toFixed(1)}%`,
  }));
console.log('\nMaps with Money Tower (#7) enabled in Campaign:');
console.table(moneyMaps);

writeFileSync(
  resolve('evaluate/results/economy_roi.json'),
  JSON.stringify({ upgradeEvals, boosterMatrix, moneyRoi, moneyMaps }, null, 2),
);
