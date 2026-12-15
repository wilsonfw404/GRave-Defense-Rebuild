import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildGameDataCatalog } from '../src/engine/loader.ts';
import { FIXED_STEP_MS } from '../src/engine/rules/sharedRules.ts';
import { buildTower, createMatchState, finishTowerConstructionForTest, stepSimulation } from '../src/engine/simulation.ts';
import type { GameDataCatalog, MapTemplate, Point2D, RawGameData, WaveData } from '../src/engine/types.ts';

const raw = JSON.parse(readFileSync(resolve('public/data/game_data.json'), 'utf-8')) as RawGameData;
const baseCatalog = buildGameDataCatalog(raw);

interface AreaScenario {
  name: string;
  slots: Point2D[];
  paths: Record<string, Point2D[]>;
  areas: MapTemplate['areas'];
  waves: WaveData[];
}

const mixedWave: WaveData[] = [{
  wave: 1,
  wave_delay_ms: 0,
  creep_interval_ms: 300,
  path_ids: [1],
  spawns: [
    { enemy_id: 9, count: 20, interval: 300, delay: 0 },     // 20x Hell Zombie (1200 HP, 25 px/s, ground)
    { enemy_id: 7, count: 4, interval: 1000, delay: 4000 },   // 4x Panther (3000 HP, 100 px/s, ground)
    { enemy_id: 6, count: 15, interval: 350, delay: 6000 },   // 15x Ghost (250 HP, 60 px/s, air)
    { enemy_id: 17, count: 3, interval: 1200, delay: 9000 },  // 3x Dead Witch (5000 HP, 50 px/s, air)
  ],
}];

const groundOnlyWave: WaveData[] = [{
  wave: 1,
  wave_delay_ms: 0,
  creep_interval_ms: 280,
  path_ids: [1],
  spawns: [
    { enemy_id: 9, count: 25, interval: 280, delay: 0 },     // 25x Hell Zombie (1200 HP)
    { enemy_id: 15, count: 10, interval: 600, delay: 5000 }, // 10x Big G (2000 HP)
    { enemy_id: 16, count: 3, interval: 1500, delay: 7000 }, // 3x Death (3000 HP, Heal)
  ],
}];

const areas: AreaScenario[] = [
  {
    name: 'A1_UTurn_Choke_Ground',
    slots: [[320, 240], [285, 240], [355, 240], [320, 205]],
    paths: { '1': [[40, 215], [370, 215], [370, 265], [40, 265]] },
    areas: [],
    waves: groundOnlyWave,
  },
  {
    name: 'A2_Straight_Close_25px_Mixed',
    slots: [[260, 215], [300, 215], [340, 215], [380, 215]],
    paths: { '1': [[40, 240], [600, 240]] },
    areas: [],
    waves: mixedWave,
  },
  {
    name: 'A3_Outer_Far_75px_Mixed',
    slots: [[260, 165], [300, 165], [340, 165], [380, 165]],
    paths: { '1': [[40, 240], [600, 240]] },
    areas: [],
    waves: mixedWave,
  },
  {
    name: 'A4_Outer_Extreme_95px_Mixed',
    slots: [[260, 145], [300, 145], [340, 145], [380, 145]],
    paths: { '1': [[40, 240], [600, 240]] },
    areas: [],
    waves: mixedWave,
  },
  {
    name: 'A5_Crossroad_4Lane_Mixed',
    slots: [[320, 240], [280, 240], [360, 240], [320, 200]],
    paths: {
      '1': [[40, 200], [600, 200]],
      '2': [[40, 280], [600, 280]],
    },
    areas: [],
    waves: [
      { ...mixedWave[0], path_ids: [1] },
      { ...mixedWave[0], wave: 2, wave_delay_ms: 500, path_ids: [2], spawns: mixedWave[0].spawns.map((s) => ({ ...s, delay: s.delay !== null ? s.delay + 500 : null })) },
    ],
  },
  {
    name: 'A6_Tunnel_Exit_Ground',
    slots: [[350, 220], [390, 220], [430, 220], [350, 260]],
    paths: { '1': [[40, 240], [600, 240]] },
    areas: [{ flags: [-1, 1, 0, 0], x: 100, y: 200, width: 200, height: 80 }], // Tunnel from x=100..300!
    waves: groundOnlyWave,
  },
];

function evalSetup(area: AreaScenario, buildSpec: Array<{ slot: number; id: number; lv: number }>) {
  const m: MapTemplate = {
    id: 'area_test',
    numeric_id: 950,
    is_test_or_special: true,
    name: area.name,
    name_zh: area.name,
    description: '',
    background: '',
    grid_size: { width_px: 640, height_px: 480, tile_size_px: 32, tile_cols: 20, tile_rows: 15, spatial_cell_px: 64, spatial_cols: 10, spatial_rows: 8 },
    starting_cash: 500000,
    starting_lives_hp: 1000000,
    sell_refund_ratio: 0.8,
    scores_difficulty: 1,
    towers_enabled: Array.from({ length: 18 }, (_, i) => i),
    new_towers: [], new_creeps: [], new_bonuses: [],
    difficulty_multipliers: { levels: ['Casual', 'Normal', 'Hard', 'Insane'], creeps_hp_pct: [100, 100, 100, 100], creeps_speed_pct: [100, 100, 100, 100] },
    bonus_rules: [], waypoints: [],
    paths: area.paths,
    tower_slots: area.slots,
    areas: area.areas,
    waves: area.waves,
  };
  const cat: GameDataCatalog = { ...baseCatalog, mapsById: new Map(baseCatalog.mapsById).set(950, m) };
  const state = createMatchState(cat, { mapId: 950, difficultyIndex: 2, sandboxUnlockAllTowers: true, seed: 777 });

  let realCost = 0;
  for (const b of buildSpec) {
    const tpl = cat.towersById.get(b.id)!;
    const costLv = tpl.levels.slice(0, b.lv).reduce((s, l) => s + l.cost, 0);
    realCost += costLv;
    buildTower(state, cat, b.slot, b.id);
    const t = state.towers.at(-1)!;
    finishTowerConstructionForTest(t);
    t.levelIndex = b.lv - 1;
    t.investedCost = costLv;
  }

  let ticks = 0;
  while (state.phase === 'playing' && ticks < 60 * 180) {
    stepSimulation(state, cat, FIXED_STEP_MS);
    ticks++;
  }
  const dmg = Math.round(state.towers.reduce((s, t) => s + t.totalDamage, 0));
  return {
    Cost: realCost,
    Damage: dmg,
    Kills: state.kills,
    Leaks: state.leaks,
    DPG: +(dmg / Math.max(1, realCost)).toFixed(3),
  };
}

// Single-slot showdown per Area at Lv5
const testTowers = [1, 2, 3, 4, 6, 9, 10, 11, 13, 14, 15, 16];
const singleSlotMatrix: Array<Record<string, unknown>> = [];

for (const area of areas) {
  for (const tid of testTowers) {
    const tpl = baseCatalog.towersById.get(tid)!;
    const res = evalSetup(area, [{ slot: 0, id: tid, lv: 5 }]);
    singleSlotMatrix.push({
      Area: area.name,
      Tower: tpl.name,
      Target: tpl.targeting,
      Cost: res.Cost,
      Damage: res.Damage,
      Kills: res.Kills,
      DPG: res.DPG,
    });
  }
}

console.log('=== 6A: BEST SINGLE TOWER (LV.5) PER MAP AREA ===');
for (const area of areas) {
  console.log(`\n--- ${area.name} ---`);
  const rows = singleSlotMatrix
    .filter((r) => r.Area === area.name && (r.Damage as number) > 0)
    .sort((a, b) => (b.Damage as number) - (a.Damage as number));
  console.table(rows.map(({ Area: _a, ...rest }) => rest));
}

// 6B: 4-Slot Cluster Showdown (~$10k-$24k budget vs ~$2k early budget)
console.log('\n=== 6B: 4-SLOT CLUSTER BUDGET SHOWDOWN (Mixed & Ground Choke) ===');
const clusterTests: Array<{ label: string; areaIdx: number; spec: Array<{ slot: number; id: number; lv: number }> }> = [
  // ~$1900 Early 4-slot
  { label: 'Early ~$1900: 4x Vulcan Lv5 (Close Straight)', areaIdx: 1, spec: [0, 1, 2, 3].map((s) => ({ slot: s, id: 2, lv: 5 })) },
  { label: 'Early ~$1500: 4x Minigun Lv5 (Close Straight)', areaIdx: 1, spec: [0, 1, 2, 3].map((s) => ({ slot: s, id: 1, lv: 5 })) },
  { label: 'Early ~$1900: 4x Vulcan Lv5 (Far 75px)', areaIdx: 2, spec: [0, 1, 2, 3].map((s) => ({ slot: s, id: 2, lv: 5 })) },
  { label: 'Early ~$1500: 4x Minigun Lv5 (Far 75px)', areaIdx: 2, spec: [0, 1, 2, 3].map((s) => ({ slot: s, id: 1, lv: 5 })) },
  // Mid ~$8000-$12000 4-slot
  { label: 'Mid ~$8k: 4x Rocket Lv5 + no boost (Close Mixed)', areaIdx: 1, spec: [0, 1, 2, 3].map((s) => ({ slot: s, id: 4, lv: 5 })) },
  { label: 'Mid ~$8.5k: 3x Rocket Lv5 + Booster Lv5 (Close Mixed)', areaIdx: 1, spec: [{ slot: 0, id: 4, lv: 5 }, { slot: 1, id: 12, lv: 5 }, { slot: 2, id: 4, lv: 5 }, { slot: 3, id: 4, lv: 5 }] },
  { label: 'Mid ~$11k: 4x Tesla Lv5 (UTurn Ground)', areaIdx: 0, spec: [0, 1, 2, 3].map((s) => ({ slot: s, id: 6, lv: 5 })) },
  { label: 'Mid ~$11.1k: 3x Tesla Lv5 + Booster Lv5 (UTurn Ground)', areaIdx: 0, spec: [{ slot: 0, id: 6, lv: 5 }, { slot: 1, id: 12, lv: 5 }, { slot: 2, id: 6, lv: 5 }, { slot: 3, id: 6, lv: 5 }] },
  // Endgame 4-slot
  { label: 'End ~$26k: 1x Booster + 2x Laser + 1x Thunderbolt (Close Mixed)', areaIdx: 1, spec: [{ slot: 0, id: 12, lv: 5 }, { slot: 1, id: 14, lv: 5 }, { slot: 2, id: 14, lv: 5 }, { slot: 3, id: 16, lv: 5 }] },
  { label: 'End ~$24k: 1x Booster + 1x Freezer + 1x Napalm + 1x Thunderbolt (Close Mixed)', areaIdx: 1, spec: [{ slot: 0, id: 12, lv: 5 }, { slot: 1, id: 8, lv: 5 }, { slot: 2, id: 15, lv: 5 }, { slot: 3, id: 16, lv: 5 }] },
  { label: 'End ~$26k: 1x Booster + 1x Napalm + 1x Frost + 1x Laser (UTurn Ground)', areaIdx: 0, spec: [{ slot: 0, id: 12, lv: 5 }, { slot: 1, id: 15, lv: 5 }, { slot: 2, id: 13, lv: 5 }, { slot: 3, id: 14, lv: 5 }] },
  { label: 'End ~$34k: 1x Booster + 1x Freezer + 2x Napalm (UTurn Ground)', areaIdx: 0, spec: [{ slot: 0, id: 12, lv: 5 }, { slot: 1, id: 8, lv: 5 }, { slot: 2, id: 15, lv: 5 }, { slot: 3, id: 15, lv: 5 }] },
];

const clusterRows = clusterTests.map((t) => ({
  Setup: t.label,
  ...evalSetup(areas[t.areaIdx], t.spec),
}));
console.table(clusterRows);

writeFileSync(resolve('evaluate/results/area_matrix.json'), JSON.stringify({ singleSlotMatrix, clusterRows }, null, 2));
