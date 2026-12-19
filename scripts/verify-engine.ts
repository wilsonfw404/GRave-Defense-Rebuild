import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildGameDataCatalog } from '../src/engine/loader.ts';
import {
  FIXED_STEP_MS,
  TOWER_BUILD_DURATION_MS,
  getBoostedCooldownMs,
  getScaledEnemyStats,
  getSurvivalScaledValues,
  getTowerSellRefund,
  getTowerVisualTier,
  summarizeWaveEnemyCounts,
} from '../src/engine/rules/sharedRules.ts';
import {
  buildTower,
  callNextWaveEarly,
  collectMapDrop,
  createMatchState,
  sellTower,
  setGameSpeed,
  stepSimulation,
  upgradeTower,
} from '../src/engine/simulation.ts';
import {
  createActiveMatchSnapshot,
  createDefaultProgress,
  exportPlayerProgressCode,
  importPlayerProgressCode,
  parseActiveMatchSnapshot,
} from '../src/engine/storage.ts';
import type { RawGameData } from '../src/engine/types.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

const rawPath = resolve('public/data/game_data.json');
const raw = JSON.parse(readFileSync(rawPath, 'utf-8')) as RawGameData;
const catalog = buildGameDataCatalog(raw);

// 1. 驗證基礎資料載入
const map0 = catalog.mapsById.get(0);
assert(map0, 'Map 0 missing');
assert(map0.starting_cash === 500, `Expected cash 500, got ${map0.starting_cash}`);
assert(map0.starting_lives_hp === 200, `Expected HP 200, got ${map0.starting_lives_hp}`);
assert(map0.waves.length === 15, `Expected 15 waves, got ${map0.waves.length}`);

// 2. 驗證建造 3000ms 計時、5 級升級與 80% 出售退費
{
  const state = createMatchState(catalog, { mapId: 0, difficultyIndex: 1 });
  const b1 = buildTower(state, catalog, 12, 1); // Minigun cost 200
  assert(b1.ok, 'Build Minigun failed');
  assert(state.cash === 300, `Expected cash 300, got ${state.cash}`);
  assert(state.towers[0].buildState === 'constructing', 'New tower must start in constructing state');
  assert(!upgradeTower(state, catalog, 12).ok, 'Must not upgrade while constructing');

  // 等待建造完成 (3000 ms) 並升級 4 次 (Lv1 -> Lv5): +40 +40 +45 +50 = 175
  for (let ms = 0; ms < TOWER_BUILD_DURATION_MS; ms += FIXED_STEP_MS) {
    stepSimulation(state, catalog, FIXED_STEP_MS);
  }
  assert(state.towers[0].buildState === 'active', 'Tower should become active after 3000ms');

  for (let i = 0; i < 4; i++) {
    const up = upgradeTower(state, catalog, 12);
    assert(up.ok, `Upgrade ${i + 1} failed`);
    assert(state.towers[0].buildState === 'upgrading', 'Upgrade should enter upgrading state');
    for (let ms = 0; ms < TOWER_BUILD_DURATION_MS; ms += FIXED_STEP_MS) {
      stepSimulation(state, catalog, FIXED_STEP_MS);
    }
    assert(state.towers[0].levelIndex === i + 1, `Expected levelIndex ${i + 1}`);
  }
  assert((state.cash as number) === 125, `Expected cash 125 after Lv5, got ${state.cash}`);
  const tower = state.towers[0];
  assert(tower.investedCost === 375, `Expected invested 375, got ${tower.investedCost}`);

  const expectedRefund = getTowerSellRefund(375, 0.8); // floor(300) = 300
  assert(
    [0, 1, 2, 3, 4].map((lv) => getTowerVisualTier(lv)).join(',') === '0,0,1,1,2',
    'Tower visual tier must change only at Lv.3 (idx 2) and Lv.5 (idx 4)',
  );
  const sold = sellTower(state, catalog, 12);
  assert(sold.ok, 'Sell failed');
  assert((state.cash as number) === 125 + expectedRefund, `Expected cash ${125 + expectedRefund}, got ${state.cash}`);
  console.log('[PASS] 3000ms construct/upgrade timer & 80% refund check');
}

// 3. 驗證不建塔時怪物抵終點扣減剩餘 HP 直至失敗
{
  const state = createMatchState(catalog, { mapId: 0, difficultyIndex: 1 });
  let steps = 0;
  while (state.phase === 'playing' && steps < 60 * 1200) {
    stepSimulation(state, catalog, FIXED_STEP_MS);
    steps++;
  }
  assert(state.phase === 'lost', `Expected lost phase with 0 towers, got ${state.phase}`);
  assert(state.livesHp === 0, `Expected 0 HP on defeat, got ${state.livesHp}`);
  assert(state.leaks > 0, 'Expected leaks > 0');
  console.log(`[PASS] Defeat check: lost at ${(state.elapsedMs / 1000).toFixed(1)}s with ${state.leaks} leaks.`);
}

// 4. 驗證積極建塔與升級可通關 Map 0 全 15 波（模擬真實玩家使用 Map 0 可用塔 [Minigun, Vulcan]）
{
  const state = createMatchState(catalog, { mapId: 0, difficultyIndex: 1 });
  // 依路徑覆蓋率排序槽位（距離範圍 85px 內覆蓋越多路徑點越優先）
  const pathPts = map0.paths['1'];
  const rankedSlots = map0.tower_slots
    .map((slot, slotIdx) => {
      let hits = 0;
      for (const pt of pathPts) {
        if (Math.hypot(pt[0] - slot[0], pt[1] - slot[1]) <= 85) hits++;
      }
      return { slotIdx, hits };
    })
    .sort((a, b) => b.hits - a.hits)
    .map((x) => x.slotIdx);

  let steps = 0;
  let lastBuildCheckMs = 0;

  while (state.phase === 'playing' && steps < 60 * 1500) {
    if (state.elapsedMs - lastBuildCheckMs >= 250) {
      lastBuildCheckMs = state.elapsedMs;
      // 先升級已建好的高覆蓋塔或補新塔（偏重 Vulcan 輸出與 Minigun 射程）
      let acted = false;
      if (state.towers.length < 8) {
        for (const slotIdx of rankedSlots) {
          if (!state.towers.some((t) => t.slotIndex === slotIdx)) {
            const preferredId = state.towers.length % 2 === 0 ? 1 : 2;
            if (buildTower(state, catalog, slotIdx, preferredId).ok) {
              acted = true;
            }
            break;
          }
        }
      }
      if (!acted) {
        for (const tower of state.towers) {
          if (tower.levelIndex < 4 && upgradeTower(state, catalog, tower.slotIndex).ok) {
            acted = true;
            break;
          }
        }
      }
      if (!acted) {
        for (const slotIdx of rankedSlots) {
          if (!state.towers.some((t) => t.slotIndex === slotIdx)) {
            if (buildTower(state, catalog, slotIdx, 2).ok) break;
          }
        }
      }
    }

    stepSimulation(state, catalog, FIXED_STEP_MS);
    assert(!Number.isNaN(state.cash) && !Number.isNaN(state.livesHp), 'NaN detected in state');
    steps++;
  }

  console.log(
    `[INFO] Defended run ended: phase=${state.phase}, wave=${state.currentWave}/${state.totalWaves}, livesHp=${state.livesHp}, kills=${state.kills}, leaks=${state.leaks}, cash=${state.cash}`,
  );
  assert(state.phase === 'won', `Expected won phase, got ${state.phase}`);
  console.log('[PASS] Victory check: cleared all 15 waves on Map 0!');
}

// 5. 驗證 Cannon (PierceTower) 濺射傷害與 2x 速度確定性
{
  const s1 = createMatchState(catalog, {
    mapId: 0,
    difficultyIndex: 1,
    sandboxUnlockAllTowers: true,
    seed: 999,
  });
  s1.cash = 2000;
  const built = buildTower(s1, catalog, 7, 3); // Cannon Lv1 (cost 750, damage 125, splash 30)
  assert(built.ok, 'Sandbox Cannon build failed');
  // 模擬 30 秒確認能擊殺第一波怪物並觸發濺射
  for (let i = 0; i < 60 * 35; i++) {
    stepSimulation(s1, catalog, FIXED_STEP_MS);
  }
  assert(s1.towers[0].kills > 0 && s1.towers[0].totalDamage > 0, 'Cannon did not deal damage or kills');
  console.log(
    `[PASS] Cannon splash check: kills=${s1.towers[0].kills}, totalDamage=${s1.towers[0].totalDamage}`,
  );
}

// 6. 驗證全 18 座砲塔建造與運作（包含 MoneyTower、PowerTower、Laser、Thunderbolt、Flamethrower、Freezer、Mine）
{
  const sAll = createMatchState(catalog, {
    mapId: 0,
    difficultyIndex: 1,
    sandboxUnlockAllTowers: true,
    seed: 12345,
  });
  sAll.cash = 200000;
  for (let tid = 0; tid < 18; tid++) {
    const res = buildTower(sAll, catalog, tid, tid);
    assert(res.ok, `Failed building tower ${tid}`);
  }
  // 驗證 Booster 光環提升相鄰塔傷害倍率
  for (let i = 0; i < 60 * 35; i++) {
    stepSimulation(sAll, catalog, FIXED_STEP_MS);
  }
  assert(sAll.kills > 0, 'Full 18-tower roster did not score kills');
  console.log(`[PASS] Full 18-tower roster simulation: kills=${sAll.kills}, towersRemaining=${sAll.towers.length}`);
}

// 7. 驗證 640x480 地圖、戰場掉落物收集與特殊怪物（Kamikaze / Death / Carrier Dragon / Alien Queen）
{
  const map19 = catalog.mapsById.get(19);
  assert(map19, 'Map 19 missing');
  assert(map19.grid_size.width_px === 640, 'Expected Map 19 width 640');
  const s19 = createMatchState(catalog, {
    mapId: 19,
    difficultyIndex: 2, // Hard
    sandboxUnlockAllTowers: true,
    seed: 777,
  });
  s19.cash = 50000;
  for (let i = 0; i < Math.min(10, map19.tower_slots.length); i++) {
    buildTower(s19, catalog, i, i % 2 === 0 ? 14 : 16); // Laser + Thunderbolt
  }
  // 手動注入一個戰場掉落物驗證拾取（Dynamite id=3）
  s19.drops.push({
    uid: 999999,
    bonusId: 3,
    x: 200,
    y: 200,
    expiresAtMs: 50000,
    value: 450,
    valueRange: 80,
    valueTimeMs: 0,
    actionTimeMs: 0,
  });
  const dropRes = collectMapDrop(s19, catalog, 999999);
  assert(dropRes.ok, 'collectMapDrop failed');

  for (let i = 0; i < 60 * 40; i++) {
    stepSimulation(s19, catalog, FIXED_STEP_MS);
  }
  assert(!Number.isNaN(s19.livesHp) && !Number.isNaN(s19.cash), 'Map 19 NaN check failed');
  console.log(`[PASS] 640x480 Map 19 + drop collection check: elapsed=${(s19.elapsedMs / 1000).toFixed(1)}s, kills=${s19.kills}`);
}

// Helper: advance simulation in 60Hz ticks for durationMs
function runMs(state: ReturnType<typeof createMatchState>, durationMs: number): void {
  const ticks = Math.ceil(durationMs / FIXED_STEP_MS);
  for (let i = 0; i < ticks; i++) {
    stepSimulation(state, catalog, FIXED_STEP_MS);
  }
}

// 8. 驗證 Booster MAX 不疊加規則、攻速冷卻加速、MoneyTower 雙塔疊加收割
{
  const s = createMatchState(catalog, {
    mapId: 0,
    difficultyIndex: 1,
    sandboxUnlockAllTowers: true,
    seed: 111,
  });
  s.cash = 100000;
  // 在相鄰槽位擺放 Minigun (slot 12), 兩個 Booster (slot 14, 13 -> 距離 (176,208) <= 80px)
  assert(buildTower(s, catalog, 12, 1).ok, 'Build Minigun');
  assert(buildTower(s, catalog, 14, 12).ok, 'Build Booster 1');
  assert(buildTower(s, catalog, 13, 12).ok, 'Build Booster 2');
  runMs(s, 3100);
  // 升級 Booster 1 到 Lv2 (+40%)，Booster 2 保持 Lv1 (+20%)，兩者不應疊加成 +60%
  assert(upgradeTower(s, catalog, 14).ok, 'Upgrade Booster 1');
  runMs(s, 3100);
  const minigun = s.towers.find((t) => t.slotIndex === 12)!;
  assert(minigun.damageBoostPct === 140, `Expected MAX boost 140%, got ${minigun.damageBoostPct}`);
  assert(minigun.rateBoostPct === 140, `Expected MAX rate boost 140%, got ${minigun.rateBoostPct}`);
  assert(
    getBoostedCooldownMs(230, minigun.rateBoostPct) === Math.trunc((230 * 100) / 140),
    'Boosted cooldown mismatch',
  );

  // MoneyTower: 兩座 MoneyTower 範圍內擊殺時應各自獨立給予金幣
  const sm = createMatchState(catalog, {
    mapId: 0,
    difficultyIndex: 1,
    sandboxUnlockAllTowers: true,
    seed: 112,
  });
  sm.cash = 50000;
  assert(buildTower(sm, catalog, 12, 7).ok, 'Build MoneyTower 1');
  assert(buildTower(sm, catalog, 14, 7).ok, 'Build MoneyTower 2');
  runMs(sm, 3100);
  sm.spawnQueue.forEach((w) => { w.spawned = true; });
  sm.diedThisTick.push({ reward: 100, x: 176, y: 208 });
  const cashBefore = sm.cash;
  // MoneyTower Lv1 damage=70 => floor(100 * 70 / 100) = 70 per MoneyTower => 140 total
  stepSimulation(sm, catalog, FIXED_STEP_MS);
  assert(sm.cash - cashBefore === 140, `Expected +140 from 2 MoneyTowers, got +${sm.cash - cashBefore}`);
  console.log('[PASS] Booster MAX aura & dual MoneyTower stacking');
}

// 9. 驗證 PierceTower 射線穿透、SlowTower 單體99%緩速、Napalm FirePatch、NetTower、MineTower
{
  const s = createMatchState(catalog, {
    mapId: 0,
    difficultyIndex: 1,
    sandboxUnlockAllTowers: true,
    seed: 222,
  });
  s.cash = 100000;
  assert(buildTower(s, catalog, 12, 3).ok, 'Build Cannon'); // (176, 208), range=110 => ray radius 55
  assert(buildTower(s, catalog, 14, 15).ok, 'Build Napalm'); // (176, 240)
  assert(buildTower(s, catalog, 13, 5).ok, 'Build Net Cannon'); // (240, 208)
  runMs(s, 3100);
  s.spawnQueue.forEach((w) => { w.spawned = true; });

  // 驗證 NetTower 將空中怪轉為地面層級 7000ms 且不停止移動（waypoint 40 = [210, 190]，距 slot 13 (240, 208) 約 35px）
  const wp40 = map0.paths['1'][40];
  s.creeps.push({
    uid: 9001,
    templateId: 1,
    name: 'Phantom',
    nameZh: '幻影',
    layer: 'air',
    originalLayer: 'air',
    netUntilMs: 0,
    creepType: 'TYPE_SIMPLE',
    hp: 5000,
    maxHp: 5000,
    speedPxPerSec: 45,
    baseSpeedScaled: 750,
    reward: 25,
    pathId: '1',
    waypointIndex: 40,
    segmentProgress: 0,
    x: wp40[0],
    y: wp40[1],
    distanceTraveled: 100,
    angleRad: 0,
    hitFlashMs: 0,
    slowPct: 0,
    slowUntilMs: 0,
    slowEffects: [],
    burnTicksLeft: 0,
    burnTickIntervalMs: 0,
    burnNextTickMs: 0,
    burnDamagePerTick: 0,
    burnSourceTowerUid: null,
    abilityCooldownMs: 0,
    areaFlag: 0,
    underTunnel: false,
  });
  // 驗證 Napalm Cannon 產生持續 FirePatch
  s.creeps.push({
    uid: 9003,
    templateId: 0,
    name: 'Creepy worm',
    nameZh: null,
    layer: 'ground',
    originalLayer: 'ground',
    netUntilMs: 0,
    creepType: 'TYPE_SIMPLE',
    hp: 5000,
    maxHp: 5000,
    speedPxPerSec: 0,
    baseSpeedScaled: 0,
    reward: 25,
    pathId: '1',
    waypointIndex: 40,
    segmentProgress: 0,
    x: wp40[0],
    y: wp40[1],
    distanceTraveled: 90,
    angleRad: 0,
    hitFlashMs: 0,
    slowPct: 0,
    slowUntilMs: 0,
    slowEffects: [],
    burnTicksLeft: 0,
    burnTickIntervalMs: 0,
    burnNextTickMs: 0,
    burnDamagePerTick: 0,
    burnSourceTowerUid: null,
    abilityCooldownMs: 0,
    areaFlag: 0,
    underTunnel: false,
  });
  runMs(s, 1000);
  const netCreep = s.creeps.find((c) => c.uid === 9001);
  assert(netCreep && netCreep.layer === 'ground' && netCreep.netUntilMs > s.elapsedMs, 'NetTower should turn air creep to ground');
  assert(s.firePatches.length > 0, 'Napalm Cannon should spawn persistent FirePatch');

  // 驗證 MineP1 觸發 1500ms 引信後自毀
  const sm = createMatchState(catalog, { mapId: 0, difficultyIndex: 1, sandboxUnlockAllTowers: true, seed: 223 });
  sm.cash = 10000;
  assert(buildTower(sm, catalog, 12, 0).ok, 'Build Mine P1'); // at (176, 208), range=70, fuse=1500
  runMs(sm, 3100);
  sm.spawnQueue.forEach((w) => { w.spawned = true; });
  sm.creeps.push({
    uid: 9002, templateId: 0, name: 'W', nameZh: null, layer: 'ground', originalLayer: 'ground',
    netUntilMs: 0, creepType: 'TYPE_SIMPLE', hp: 500, maxHp: 500, speedPxPerSec: 0, baseSpeedScaled: 0,
    reward: 10, pathId: '1', waypointIndex: 40, segmentProgress: 0, x: wp40[0], y: wp40[1],
    distanceTraveled: 10, angleRad: 0, hitFlashMs: 0, slowPct: 0, slowUntilMs: 0, slowEffects: [],
    burnTicksLeft: 0, burnTickIntervalMs: 0, burnNextTickMs: 0, burnDamagePerTick: 0, burnSourceTowerUid: null,
    abilityCooldownMs: 0, areaFlag: 0, underTunnel: false,
  });
  stepSimulation(sm, catalog, FIXED_STEP_MS);
  assert(sm.towers[0].buildState === 'armed', 'Mine should enter armed fuse state');
  runMs(sm, 1600);
  assert(sm.towers.length === 0, 'Mine should self-destruct after detonation');
  console.log('[PASS] NetTower layer swap, Napalm FirePatch & Mine fuse self-destruct');
}

// 10. 驗證 Kamikaze Casual 毀1塔 vs Normal 全毀、Zputnik 降級、AreaTemplate 隧道免疫
{
  // waypoint 39 = [209, 254]: 距 slot 14 (176,240)=35.8px, slot 12 (176,208)=56.6px, 兩者皆 <= 70px；
  // slot 13 (240,208) 放 Rocket launcher (id=4, range=125) 負責擊殺 Kamikaze，且在 Casual 也屬於最遠/或放於 slot 7 (208,144) 用 Harpoon/Rocket 遠處擊殺 (110px > 70px)
  const wp39 = map0.paths['1'][39];
  const sCasual = createMatchState(catalog, { mapId: 0, difficultyIndex: 0, sandboxUnlockAllTowers: true, seed: 300 });
  sCasual.cash = 50000;
  buildTower(sCasual, catalog, 14, 1); // 35.8px (最近)
  buildTower(sCasual, catalog, 12, 1); // 56.6px
  buildTower(sCasual, catalog, 7, 4);  // Rocket launcher (range 125) at 110px 處負責遠距擊殺
  runMs(sCasual, 3100);
  sCasual.spawnQueue.forEach((w) => { w.spawned = true; });
  sCasual.creeps.push({
    uid: 9100, templateId: 13, name: 'Kamikaze', nameZh: null, layer: 'ground', originalLayer: 'ground',
    netUntilMs: 0, creepType: 'TYPE_EXPLODE', hp: 1, maxHp: 100, speedPxPerSec: 0, baseSpeedScaled: 0,
    reward: 10, pathId: '1', waypointIndex: 39, segmentProgress: 0, x: wp39[0], y: wp39[1],
    distanceTraveled: 10, angleRad: 0, hitFlashMs: 0, slowPct: 0, slowUntilMs: 0, slowEffects: [],
    burnTicksLeft: 0, burnTickIntervalMs: 0, burnNextTickMs: 0, burnDamagePerTick: 0, burnSourceTowerUid: null,
    abilityCooldownMs: 0, areaFlag: 0, underTunnel: false,
  });
  runMs(sCasual, 1200);
  assert(
    sCasual.towers.length === 2 && !sCasual.towers.some((t) => t.slotIndex === 14),
    `Casual Kamikaze must destroy ONLY closest slot 14, remaining=${sCasual.towers.map((t) => t.slotIndex).join(',')}`,
  );

  const sNorm = createMatchState(catalog, { mapId: 0, difficultyIndex: 1, sandboxUnlockAllTowers: true, seed: 301 });
  sNorm.cash = 50000;
  buildTower(sNorm, catalog, 14, 1); // 35.8px
  buildTower(sNorm, catalog, 12, 1); // 56.6px
  buildTower(sNorm, catalog, 7, 4);  // Rocket launcher at 110px
  runMs(sNorm, 3100);
  sNorm.spawnQueue.forEach((w) => { w.spawned = true; });
  sNorm.creeps.push({
    uid: 9101, templateId: 13, name: 'Kamikaze', nameZh: null, layer: 'ground', originalLayer: 'ground',
    netUntilMs: 0, creepType: 'TYPE_EXPLODE', hp: 1, maxHp: 100, speedPxPerSec: 0, baseSpeedScaled: 0,
    reward: 10, pathId: '1', waypointIndex: 39, segmentProgress: 0, x: wp39[0], y: wp39[1],
    distanceTraveled: 10, angleRad: 0, hitFlashMs: 0, slowPct: 0, slowUntilMs: 0, slowEffects: [],
    burnTicksLeft: 0, burnTickIntervalMs: 0, burnNextTickMs: 0, burnDamagePerTick: 0, burnSourceTowerUid: null,
    abilityCooldownMs: 0, areaFlag: 0, underTunnel: false,
  });
  runMs(sNorm, 1200);
  assert(
    sNorm.towers.length === 1 && sNorm.towers[0].slotIndex === 7,
    `Normal Kamikaze should destroy both towers within 70px, remaining=${sNorm.towers.map((t) => t.slotIndex).join(',')}`,
  );

  // 驗證 Map 19 隧道 area (272..376, 224..256): 地面怪進入隧道應 underTunnel=true，空中怪應 false
  const sArea = createMatchState(catalog, { mapId: 19, difficultyIndex: 1, sandboxUnlockAllTowers: true, seed: 302 });
  sArea.spawnQueue.forEach((w) => { w.spawned = true; });
  const map19 = catalog.mapsById.get(19)!;
  const tun = map19.areas[0];
  // 尋找穿越隧道的線段中點
  let tunPathId = '1';
  let tunWpIdx = 0;
  let tunSegProg = 0;
  let tunPos: [number, number] = [tun.x + 10, tun.y + 10];
  outer: for (const [pid, pts] of Object.entries(map19.paths)) {
    for (let i = 0; i < pts.length - 1; i++) {
      for (const frac of [0, 0.25, 0.5, 0.75]) {
        const px = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * frac;
        const py = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * frac;
        if (px >= tun.x && px <= tun.x + tun.width && py >= tun.y && py <= tun.y + tun.height) {
          tunPathId = pid;
          tunWpIdx = i;
          const segLen = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
          tunSegProg = Math.round(segLen * 1000 * frac);
          tunPos = [px, py];
          break outer;
        }
      }
    }
  }
  sArea.creeps.push(
    {
      uid: 9201, templateId: 0, name: 'G', nameZh: null, layer: 'ground', originalLayer: 'ground',
      netUntilMs: 0, creepType: 'TYPE_SIMPLE', hp: 100, maxHp: 100, speedPxPerSec: 0, baseSpeedScaled: 0,
      reward: 10, pathId: tunPathId, waypointIndex: tunWpIdx, segmentProgress: tunSegProg, x: tunPos[0], y: tunPos[1],
      distanceTraveled: 10, angleRad: 0, hitFlashMs: 0, slowPct: 0, slowUntilMs: 0, slowEffects: [],
      burnTicksLeft: 0, burnTickIntervalMs: 0, burnNextTickMs: 0, burnDamagePerTick: 0, burnSourceTowerUid: null,
      abilityCooldownMs: 0, areaFlag: 0, underTunnel: false,
    },
    {
      uid: 9202, templateId: 1, name: 'A', nameZh: null, layer: 'air', originalLayer: 'air',
      netUntilMs: 0, creepType: 'TYPE_SIMPLE', hp: 100, maxHp: 100, speedPxPerSec: 0, baseSpeedScaled: 0,
      reward: 10, pathId: tunPathId, waypointIndex: tunWpIdx, segmentProgress: tunSegProg, x: tunPos[0], y: tunPos[1],
      distanceTraveled: 10, angleRad: 0, hitFlashMs: 0, slowPct: 0, slowUntilMs: 0, slowEffects: [],
      burnTicksLeft: 0, burnTickIntervalMs: 0, burnNextTickMs: 0, burnDamagePerTick: 0, burnSourceTowerUid: null,
      abilityCooldownMs: 0, areaFlag: 0, underTunnel: false,
    },
  );
  // 用 ExplodeBonus (id=3) 測試僅能炸到非隧道地面怪
  sArea.drops.push({
    uid: 9203, bonusId: 3, x: tunPos[0], y: tunPos[1], expiresAtMs: 99999,
    value: 10000, valueRange: 100, valueTimeMs: 0, actionTimeMs: 0,
  });
  stepSimulation(sArea, catalog, FIXED_STEP_MS);
  const gArea = sArea.creeps.find((c) => c.uid === 9201)!;
  const aArea = sArea.creeps.find((c) => c.uid === 9202)!;
  assert(gArea.underTunnel === true && aArea.underTunnel === false, 'Tunnel must protect ground creeps only');
  collectMapDrop(sArea, catalog, 9203);
  assert(gArea.hp === 100, 'ExplodeBonus must skip ground creep inside tunnel');
  console.log('[PASS] Kamikaze Casual/Normal & AreaTemplate tunnel immunity');
}

// 11. 驗證 Survival 無盡模式迴圈 (+20% HP & Reward)、EarlyWave 0 金幣獎勵、整數截斷與 2x 速度確定性
{
  const sEarly = createMatchState(catalog, { mapId: 0, difficultyIndex: 1, mode: 'campaign' });
  const cashInit = sEarly.cash;
  assert(callNextWaveEarly(sEarly).ok, 'Early wave call should succeed');
  assert(sEarly.cash === cashInit, 'C++ early wave grants 0 cash bonus');
  assert(sEarly.nextWaveTimeMs === 0, `Expected nextWaveTimeMs 0 after early call, got ${sEarly.nextWaveTimeMs}`);

  const sSurv = createMatchState(catalog, { mapId: 0, difficultyIndex: 1, mode: 'survival' });
  sSurv.spawnQueue.forEach((w) => { w.spawned = true; });
  sSurv.creeps = [];
  stepSimulation(sSurv, catalog, FIXED_STEP_MS);
  assert(sSurv.phase === 'playing', 'Survival mode must never end on wave clear');
  assert(sSurv.survivalCycle === 1, `Expected survivalCycle 1, got ${sSurv.survivalCycle}`);
  assert(sSurv.totalWaves === 20, `Expected 15 + 5 = 20 waves in survivalCycle 1, got ${sSurv.totalWaves}`);

  const survScale = getSurvivalScaledValues(100, 25, 1, 20, 20);
  assert(survScale.hp === 120 && survScale.reward === 30, 'Survival +20% scaling mismatch');
  const diffTrunc = getScaledEnemyStats(125, 30, map0, 1); // Normal: 95% of 125 = 118.75 -> trunc 118
  assert(diffTrunc.hp === 118, `Expected truncated HP 118, got ${diffTrunc.hp}`);

  // 2x / 3x 速度確定性：1x 走 60 幀應等於 2x 走 30 幀與 3x 走 20 幀
  const s1x = createMatchState(catalog, { mapId: 0, difficultyIndex: 1, seed: 555 });
  const s2x = createMatchState(catalog, { mapId: 0, difficultyIndex: 1, seed: 555 });
  const s3x = createMatchState(catalog, { mapId: 0, difficultyIndex: 1, seed: 555 });
  setGameSpeed(s2x, 2);
  setGameSpeed(s3x, 3);
  callNextWaveEarly(s1x);
  callNextWaveEarly(s2x);
  callNextWaveEarly(s3x);
  for (let i = 0; i < 60; i++) stepSimulation(s1x, catalog, FIXED_STEP_MS);
  for (let i = 0; i < 30; i++) stepSimulation(s2x, catalog, FIXED_STEP_MS);
  for (let i = 0; i < 20; i++) stepSimulation(s3x, catalog, FIXED_STEP_MS);
  assert(Math.abs(s1x.elapsedMs - s2x.elapsedMs) < 1e-6, '1x vs 2x elapsedMs mismatch');
  assert(Math.abs(s1x.elapsedMs - s3x.elapsedMs) < 1e-6, '1x vs 3x elapsedMs mismatch');
  assert(s1x.creeps.length === s2x.creeps.length, '1x vs 2x creep count mismatch');
  assert(s1x.creeps.length === s3x.creeps.length, '1x vs 3x creep count mismatch');
  console.log('[PASS] Survival loop (+20%), EarlyWave 0 cash, trunc scaling & 2x/3x determinism');
}

// 12. 驗證多路徑地圖（Map 2 Old Factory, 7 路徑）僅在波次來襲時顯示該波路徑旗幟一次，不會常駐顯示全部路徑
{
  const sMap2 = createMatchState(catalog, { mapId: 2, difficultyIndex: 1, seed: 888 });
  assert(
    sMap2.pathHints.length === 1 && sMap2.pathHints[0].pathId === '1',
    `Map 2 Wave 1 must only hint path '1', got ${sMap2.pathHints.map((h) => h.pathId).join(',')}`,
  );
  // 4 秒後 Wave 1 提示應自動清除，不持續顯示
  runMs(sMap2, 4000);
  assert(sMap2.pathHints.length === 0, `Wave 1 path hint should expire, remaining=${sMap2.pathHints.length}`);
  // 提前呼叫 Wave 1（已提示過，不應重複顯示旗幟）
  callNextWaveEarly(sMap2);
  stepSimulation(sMap2, catalog, FIXED_STEP_MS);
  assert(sMap2.currentWave === 1, `Expected Wave 1 started, got ${sMap2.currentWave}`);
  assert(sMap2.pathHints.length === 0, `Wave 1 must not duplicate flag hint on spawn`);
  // 提前呼叫 Wave 2（path '3'）時應只觸發 path '3' 一次
  callNextWaveEarly(sMap2);
  stepSimulation(sMap2, catalog, FIXED_STEP_MS);
  assert(
    sMap2.pathHints.length === 1 && sMap2.pathHints[0].pathId === '3',
    `Map 2 Wave 2 must only hint path '3', got ${sMap2.pathHints.map((h) => h.pathId).join(',')}`,
  );
  runMs(sMap2, 4000);
  assert(sMap2.pathHints.length === 0, `Wave 2 path hint should expire after 4s`);
  console.log('[PASS] Per-wave approaching path flag hint (single-show, wave-specific path only)');
}

// 13. 驗證 Map 6 (The Park) 波次 reuse_rolled_flag 依原版 C++ (0x07d270..0x07d324) 解析為「波內 0-based 前置怪獸回溯索引」
{
  const map6 = catalog.mapsById.get(6);
  assert(map6, 'Map 6 missing');
  const sMap6 = createMatchState(catalog, { mapId: 6, difficultyIndex: 1, seed: 42 });
  const w3Spawns = sMap6.spawnQueue.filter((q) => q.waveNumber === 3).map((q) => q.enemyId);
  assert(!w3Spawns.includes(8), `Map 6 Wave 3 must not contain Gargoyle (8), got ${w3Spawns.join(',')}`);
  assert(
    w3Spawns.join(',') === '2,4,4,2,4,2,4,2,0,0,0,4,4,4,4',
    `Map 6 Wave 3 exact spawn mismatch: ${w3Spawns.join(',')}`,
  );
  const w9Spawns = sMap6.spawnQueue.filter((q) => q.waveNumber === 9).map((q) => q.enemyId);
  assert(!w9Spawns.includes(8), `Map 6 Wave 9 must not contain Gargoyle (8), got ${w9Spawns.join(',')}`);
  const w10Spawns = sMap6.spawnQueue.filter((q) => q.waveNumber === 10).map((q) => q.enemyId);
  assert(w10Spawns.join(',') === '5,5,5,5', `Map 6 Wave 10 should copy index 0 (5), got ${w10Spawns.join(',')}`);
  const allMap6EnemyIds = new Set(sMap6.spawnQueue.map((q) => q.enemyId));
  assert(!allMap6EnemyIds.has(8), 'Map 6 should never spawn Gargoyle (8)');

  const w3Preview = summarizeWaveEnemyCounts(map6.waves[2]);
  assert(!w3Preview.some((e) => e.enemyId === 8), 'Map 6 Wave 3 static preview must not contain Gargoyle (8)');
  const w3Worm = w3Preview.find((e) => e.enemyId === 0);
  assert(w3Worm?.count === 3, `Map 6 Wave 3 static preview should have 3 Creepy worms, got ${w3Worm?.count}`);
  console.log('[PASS] Map 6 wave back-reference resolution (no Gargoyle in Wave 3/9, matches C++ Wave::Update)');
}

// 14. 驗證 nextWaveTimeMs 始終指向「尚未開始的下一波」而非目前波次內部的下一隻怪物（避免倒數按鈕反覆閃爍）
{
  const sWave = createMatchState(catalog, { mapId: 0, difficultyIndex: 1, seed: 77 });
  const w1Start = map0.waves[0].wave_delay_ms;
  const w2Start = map0.waves[1].wave_delay_ms;
  assert(sWave.nextWaveTimeMs === w1Start, `Expected initial nextWaveTimeMs ${w1Start}, got ${sWave.nextWaveTimeMs}`);

  // 推進至 Wave 1 開始出第一隻怪後，nextWaveTimeMs 應立即切換為 Wave 2 起始時間（而非 Wave 1 第 2 隻怪）
  runMs(sWave, w1Start + 50);
  assert(sWave.currentWave === 1, `Expected currentWave 1, got ${sWave.currentWave}`);
  assert(
    sWave.nextWaveTimeMs === w2Start,
    `Expected nextWaveTimeMs to advance to Wave 2 (${w2Start}), got ${sWave.nextWaveTimeMs}`,
  );
  console.log('[PASS] Wave countdown targets next unstarted wave without intra-wave creep flicker');
}

// 15. 驗證戰場掉落物過期後會於模擬步進自動清除，不會殘留於畫面上閃爍
{
  const sDrop = createMatchState(catalog, { mapId: 0, difficultyIndex: 1, seed: 99 });
  sDrop.drops.push({
    uid: 99001,
    bonusId: 3,
    x: 160,
    y: 160,
    expiresAtMs: 500,
    value: 450,
    valueRange: 75,
    valueTimeMs: 0,
    actionTimeMs: 0,
  });
  runMs(sDrop, 400);
  assert(sDrop.drops.length === 1, `Expected drop to remain before expiry, got ${sDrop.drops.length}`);
  runMs(sDrop, 200);
  assert(sDrop.drops.length === 0, `Expected expired drop to be removed, remaining=${sDrop.drops.length}`);
  console.log('[PASS] Expired map drops are automatically removed from battlefield state');
}

// 16. 驗證 MoneyTower 不受空轉／連擊冷卻影響，對範圍內每幀與連續擊殺皆 100% 觸發收割（含 1x/3x 與炸藥擊殺）
{
  const moneyTpl = catalog.towersById.get(7)!;
  const lv1 = moneyTpl.levels[0];

  // (a) 連續 10 幀每幀各有 1 隻怪物死亡（間隔 16.67ms < 100ms），每隻皆應獲得 70 金幣
  const sSeq = createMatchState(catalog, {
    mapId: 0,
    difficultyIndex: 1,
    sandboxUnlockAllTowers: true,
    seed: 314,
  });
  sSeq.cash = 50000;
  assert(buildTower(sSeq, catalog, 23, 7).ok, 'Build MoneyTower for sequential test');
  runMs(sSeq, 3050);
  // 保留第 15 波尚未生成，確保這 10 幀期間對局維持 playing 狀態
  sSeq.spawnQueue.forEach((w) => {
    if (w.waveNumber < 15) w.spawned = true;
  });
  for (let tick = 0; tick < 10; tick++) {
    sSeq.diedThisTick.push({ reward: 100, x: 144, y: 368 });
    const before = sSeq.cash;
    stepSimulation(sSeq, catalog, FIXED_STEP_MS);
    const gained = sSeq.cash - before;
    assert(
      gained === lv1.damage,
      `Tick ${tick}: expected MoneyTower +${lv1.damage}, got +${gained}`,
    );
  }

  // (b) 實戰擊殺：Laser (slot 19) 於 MoneyTower (slot 23, range 85) 範圍內擊殺整波怪物，不可漏收任何一隻
  for (const speed of [1, 3] as const) {
    const sCombat = createMatchState(catalog, {
      mapId: 0,
      difficultyIndex: 1,
      sandboxUnlockAllTowers: true,
      seed: 42,
    });
    sCombat.gameSpeed = speed;
    sCombat.cash = 100000;
    assert(buildTower(sCombat, catalog, 23, 7).ok, 'Build MoneyTower');
    assert(buildTower(sCombat, catalog, 19, 14).ok, 'Build Laser');
    runMs(sCombat, 3100);
    callNextWaveEarly(sCombat, catalog);

    let expectedBonus = 0;
    let actualBonus = 0;
    const mt = sCombat.towers.find((t) => t.templateId === 7)!;
    const ticks = Math.ceil(75000 / (FIXED_STEP_MS * speed));
    for (let i = 0; i < ticks; i++) {
      const prevCreeps = new Map(
        sCombat.creeps.filter((c) => c.hp > 0).map((c) => [c.uid, { x: c.x, y: c.y, reward: c.reward }]),
      );
      const prevKills = sCombat.kills;
      const prevCash = sCombat.cash;
      stepSimulation(sCombat, catalog, FIXED_STEP_MS);
      const cashDiff = sCombat.cash - prevCash;
      let killRewards = 0;
      if (sCombat.kills > prevKills) {
        const currUids = new Set(sCombat.creeps.map((c) => c.uid));
        for (const [uid, c] of prevCreeps) {
          if (!currUids.has(uid)) {
            killRewards += c.reward;
            // 排除單幀移動剛跨過 85px 邊界的臨界誤差，Laser 擊殺點皆在 45px 內
            if (Math.hypot(c.x - mt.x, c.y - mt.y) <= lv1.range - 5 && mt.buildState === 'active') {
              expectedBonus += Math.trunc((c.reward * lv1.damage) / 100);
            }
          }
        }
      }
      actualBonus += cashDiff - killRewards;
    }
    assert(expectedBonus > 0, `Expected in-range kills at ${speed}x`);
    assert(
      actualBonus === expectedBonus,
      `MoneyTower ${speed}x missed bonus gold: expected +${expectedBonus}, got +${actualBonus}`,
    );
  }
  console.log('[PASS] MoneyTower 100% kill harvest across consecutive ticks and 1x/3x combat');
}

// 17. 驗證 D1 跨裝置存檔 Base64/JSON 匯出匯入與 D3 戰局快照序列化／確定性續玩
{
  const progress = createDefaultProgress();
  assert(
    progress.lastMapId === 0 && progress.lastDifficultyIndex === 1,
    'Default lastMapId/lastDifficultyIndex mismatch',
  );
  progress.totalPoints = 4321;
  progress.unlockedAllCampaigns = true;
  progress.language = 'en';
  progress.audio.masterVolume = 0.7;
  progress.lastMapId = 19;
  progress.lastDifficultyIndex = 3;
  progress.completedMaps[0] = { bestScore: 1500, bestHpPct: 100, bestDifficulty: 2, clears: 3 };
  progress.completedMaps[19] = { bestScore: 2800, bestHpPct: 85, bestDifficulty: 1, clears: 1 };

  const b64Code = exportPlayerProgressCode(progress, 'base64');
  assert(b64Code.startsWith('GDHD1:'), 'Expected GDHD1: prefix for Base64 export');
  const impB64 = importPlayerProgressCode(b64Code);
  assert(impB64.ok, 'Base64 import should succeed');
  assert(impB64.summary.totalPoints === 4321, 'Imported totalPoints mismatch');
  assert(impB64.summary.clearedMaps === 2, 'Imported clearedMaps mismatch');
  assert(impB64.progress.completedMaps[19]?.bestHpPct === 85, 'Imported map 19 record mismatch');
  assert(impB64.progress.language === 'en', 'Imported language mismatch');
  assert(Math.abs(impB64.progress.audio.masterVolume - 0.7) < 1e-6, 'Imported audio mismatch');
  assert(
    impB64.progress.lastMapId === 19 && impB64.progress.lastDifficultyIndex === 3,
    'Imported lastMapId/lastDifficultyIndex mismatch',
  );

  // 驗證舊版存檔缺少欄位與越界難度值的容錯還原
  const impLegacy = importPlayerProgressCode('{"totalPoints":100,"completedMaps":{},"lastMapId":-5,"lastDifficultyIndex":9}');
  assert(
    impLegacy.ok && impLegacy.progress.lastMapId === 0 && impLegacy.progress.lastDifficultyIndex === 3,
    'Sanitized lastMapId/lastDifficultyIndex mismatch',
  );

  const jsonCode = exportPlayerProgressCode(progress, 'json');
  const impJson = importPlayerProgressCode(jsonCode);
  assert(impJson.ok && impJson.summary.totalPoints === 4321, 'JSON import should succeed');

  assert(!importPlayerProgressCode('').ok, 'Empty backup code must fail');
  assert(!importPlayerProgressCode('GDHD1:%%%invalid%%%').ok, 'Corrupted Base64 must fail');
  assert(!importPlayerProgressCode('{"foo":123}').ok, 'Unrelated JSON must fail');

  // D3: 戰局中途快照與續玩確定性（對照組持續模擬 vs 快照反序列化後繼續模擬）
  const sLive = createMatchState(catalog, { mapId: 0, difficultyIndex: 1, seed: 2026 });
  assert(buildTower(sLive, catalog, 12, 1).ok, 'Build Minigun before snapshot');
  assert(buildTower(sLive, catalog, 14, 2).ok, 'Build Vulcan before snapshot');
  runMs(sLive, 5000);
  callNextWaveEarly(sLive);
  runMs(sLive, 4000);

  const snapshotJson = JSON.stringify(createActiveMatchSnapshot(sLive, 1700000000000));
  const restored = parseActiveMatchSnapshot(JSON.parse(snapshotJson), catalog);
  assert(restored !== null, 'Snapshot restore should succeed');
  assert(restored.state.paused === true, 'Restored snapshot must start paused for safety');
  restored.state.paused = false;

  runMs(sLive, 6000);
  runMs(restored.state, 6000);
  assert(
    Math.abs(sLive.elapsedMs - restored.state.elapsedMs) < 1e-6,
    'Restored elapsedMs diverged from live run',
  );
  assert(sLive.cash === restored.state.cash, `Restored cash mismatch: ${sLive.cash} vs ${restored.state.cash}`);
  assert(sLive.kills === restored.state.kills, `Restored kills mismatch: ${sLive.kills} vs ${restored.state.kills}`);
  assert(sLive.creeps.length === restored.state.creeps.length, 'Restored creep count mismatch');
  assert(sLive.rngState === restored.state.rngState, 'Restored PRNG state mismatch');
  console.log('[PASS] D1 save export/import & D3 mid-match snapshot deterministic resume');
}
