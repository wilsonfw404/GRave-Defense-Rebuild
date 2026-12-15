import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildGameDataCatalog } from '../src/engine/loader.ts';
import { FIXED_STEP_MS } from '../src/engine/rules/sharedRules.ts';
import {
  buildTower,
  createMatchState,
  finishTowerConstructionForTest,
  stepSimulation,
  upgradeTower,
} from '../src/engine/simulation.ts';
import type {
  GameDataCatalog,
  MapTemplate,
  Point2D,
  RawGameData,
  WaveData,
} from '../src/engine/types.ts';

const raw = JSON.parse(readFileSync(resolve('public/data/game_data.json'), 'utf-8')) as RawGameData;
const baseCatalog = buildGameDataCatalog(raw);

function makeSyntheticCatalog(
  slots: Point2D[],
  paths: Record<string, Point2D[]>,
  waves: WaveData[],
  startingCash = 100000,
  startingLives = 1000000,
): GameDataCatalog {
  const synthMap: MapTemplate = {
    id: 'synth',
    numeric_id: 900,
    is_test_or_special: true,
    name: 'Synthetic Arena',
    name_zh: '合成測試場',
    description: '',
    background: '',
    grid_size: {
      width_px: 640,
      height_px: 480,
      tile_size_px: 32,
      tile_cols: 20,
      tile_rows: 15,
      spatial_cell_px: 64,
      spatial_cols: 10,
      spatial_rows: 8,
    },
    starting_cash: startingCash,
    starting_lives_hp: startingLives,
    sell_refund_ratio: 0.8,
    scores_difficulty: 1,
    towers_enabled: Array.from({ length: 18 }, (_, i) => i),
    new_towers: [],
    new_creeps: [],
    new_bonuses: [],
    difficulty_multipliers: {
      levels: ['Casual', 'Normal', 'Hard', 'Insane'],
      creeps_hp_pct: [100, 100, 100, 100],
      creeps_speed_pct: [100, 100, 100, 100],
    },
    bonus_rules: [],
    waypoints: [],
    paths,
    tower_slots: slots,
    areas: [],
    waves,
  };

  const mapsById = new Map(baseCatalog.mapsById);
  mapsById.set(900, synthMap);
  return { ...baseCatalog, mapsById };
}

interface TowerPlacement {
  slotIndex: number;
  towerId: number;
  targetLevel: number; // 1..5
}

function runArena(
  slots: Point2D[],
  paths: Record<string, Point2D[]>,
  waves: WaveData[],
  placements: TowerPlacement[],
  instantBuild = true,
) {
  const cat = makeSyntheticCatalog(slots, paths, waves, 500000, 1000000);
  const state = createMatchState(cat, {
    mapId: 900,
    difficultyIndex: 2,
    sandboxUnlockAllTowers: true,
    seed: 12345,
  });

  for (const p of placements) {
    const res = buildTower(state, cat, p.slotIndex, p.towerId);
    if (!res.ok) throw new Error(`Build failed: ${res.reason}`);
    const t = state.towers[state.towers.length - 1];
    if (instantBuild) {
      finishTowerConstructionForTest(t);
    }
    for (let lv = 1; lv < p.targetLevel; lv++) {
      const up = upgradeTower(state, cat, p.slotIndex);
      if (!up.ok) throw new Error(`Upgrade failed: ${up.reason}`);
      if (instantBuild) {
        t.levelIndex += 1;
        t.buildState = 'active';
        t.cooldownMs = 0;
      }
    }
  }

  let ticks = 0;
  while (state.phase === 'playing' && ticks < 60 * 300) {
    stepSimulation(state, cat, FIXED_STEP_MS);
    ticks++;
  }

  const totalDamage = state.towers.reduce((s, t) => s + t.totalDamage, 0);
  const totalInvested = state.towers.reduce((s, t) => s + t.investedCost, 0);
  const totalKills = state.towers.reduce((s, t) => s + t.kills, 0);
  const leakedHp = 1000000 - state.livesHp;

  return {
    totalDamage: Math.round(totalDamage),
    totalInvested,
    dpg: +(totalDamage / Math.max(1, totalInvested)).toFixed(3),
    kills: totalKills,
    leaks: state.leaks,
    leakedHp,
    elapsedSec: +(state.elapsedMs / 1000).toFixed(2),
    perTower: state.towers.map((t) => ({
      id: t.templateId,
      lv: t.levelIndex + 1,
      dmg: Math.round(t.totalDamage),
      kills: t.kills,
      cost: t.investedCost,
      dpg: +(t.totalDamage / t.investedCost).toFixed(3),
    })),
  };
}

// ============================================================
// EXP 2A: Minigun (#1) vs Vulcan (#2) Head-to-Head Matrix
// ============================================================
console.log('=== EXP 2A: MINIGUN vs VULCAN HEAD-TO-HEAD ===');

const straightPath: Record<string, Point2D[]> = {
  '1': [[40, 240], [600, 240]],
};
const uturnPath: Record<string, Point2D[]> = {
  '1': [[40, 210], [380, 210], [380, 270], [40, 270]],
};

const distances = [15, 30, 45, 55, 65, 70, 80, 90];
const mvResults: Array<Record<string, unknown>> = [];

for (const d of distances) {
  const slots: Point2D[] = [[320, 240 - d]];
  // High-HP slow target so neither kills early -> measures pure effective damage across range & projectile speed
  const tankWave: WaveData[] = [{
    wave: 1,
    wave_delay_ms: 0,
    creep_interval_ms: 400,
    path_ids: [1],
    spawns: [{ enemy_id: 11, count: 1, interval: 400, delay: 0 }], // Frankenstein 22,000 HP, 75 px/s
  }];
  // Fast target
  const fastWave: WaveData[] = [{
    wave: 1,
    wave_delay_ms: 0,
    creep_interval_ms: 400,
    path_ids: [1],
    spawns: [{ enemy_id: 7, count: 3, interval: 500, delay: 0 }], // Panther 3,000 HP, 100 px/s
  }];
  // Swarm target (overkill test: Skeleton 180 HP, 25 px/s)
  const swarmWave: WaveData[] = [{
    wave: 1,
    wave_delay_ms: 0,
    creep_interval_ms: 350,
    path_ids: [1],
    spawns: [{ enemy_id: 4, count: 20, interval: 350, delay: 0 }],
  }];

  for (const lv of [1, 3, 5]) {
    const mTank = runArena(slots, straightPath, tankWave, [{ slotIndex: 0, towerId: 1, targetLevel: lv }]);
    const vTank = runArena(slots, straightPath, tankWave, [{ slotIndex: 0, towerId: 2, targetLevel: lv }]);
    const mSwarm = runArena(slots, straightPath, swarmWave, [{ slotIndex: 0, towerId: 1, targetLevel: lv }]);
    const vSwarm = runArena(slots, straightPath, swarmWave, [{ slotIndex: 0, towerId: 2, targetLevel: lv }]);
    const mFast = runArena(slots, straightPath, fastWave, [{ slotIndex: 0, towerId: 1, targetLevel: lv }]);
    const vFast = runArena(slots, straightPath, fastWave, [{ slotIndex: 0, towerId: 2, targetLevel: lv }]);

    mvResults.push({
      dist: d,
      lv,
      minigunCost: mTank.totalInvested,
      vulcanCost: vTank.totalInvested,
      mTankDmg: mTank.totalDamage,
      vTankDmg: vTank.totalDamage,
      mTankDPG: mTank.dpg,
      vTankDPG: vTank.dpg,
      mFastDmg: mFast.totalDamage,
      vFastDmg: vFast.totalDamage,
      mSwarmKills: mSwarm.kills,
      vSwarmKills: vSwarm.kills,
      winnerTankDmg: mTank.totalDamage > vTank.totalDamage ? 'Minigun' : mTank.totalDamage < vTank.totalDamage ? 'Vulcan' : 'Tie',
      winnerTankDPG: mTank.dpg > vTank.dpg ? 'Minigun' : mTank.dpg < vTank.dpg ? 'Vulcan' : 'Tie',
    });
  }
}

console.table(mvResults.filter((r) => r.lv === 1 || r.lv === 5));

// Equal-budget Minigun vs Vulcan on U-turn & Straight (approx ~$1900-$2000 budget, and ~$1000 early budget)
console.log('\n=== EXP 2A-2: EQUAL BUDGET MINIGUN vs VULCAN (with & without Booster) ===');
const multiSlots: Point2D[] = [
  [220, 240], [260, 240], [300, 240], [340, 240], [380, 240], [300, 200],
];
const waveMixedEarly: WaveData[] = [{
  wave: 1,
  wave_delay_ms: 0,
  creep_interval_ms: 400,
  path_ids: [1],
  spawns: [
    { enemy_id: 2, count: 10, interval: 450, delay: 0 }, // 10x Evil Zombie (1000 HP, 20 px/s)
    { enemy_id: 6, count: 10, interval: 400, delay: 5000 }, // 10x Ghost (250 HP, 60 px/s, air)
  ],
}];

const budgetTests: Array<{ label: string; placements: TowerPlacement[] }> = [
  {
    label: '~$1000: 5x Minigun Lv1 ($1000)',
    placements: [0, 1, 2, 3, 4].map((s) => ({ slotIndex: s, towerId: 1, targetLevel: 1 })),
  },
  {
    label: '~$1000: 4x Vulcan Lv1 ($1000)',
    placements: [0, 1, 2, 3].map((s) => ({ slotIndex: s, towerId: 2, targetLevel: 1 })),
  },
  {
    label: '~$1000: 2x Minigun Lv5 + 1x Lv1 ($950)',
    placements: [
      { slotIndex: 1, towerId: 1, targetLevel: 5 },
      { slotIndex: 2, towerId: 1, targetLevel: 5 },
      { slotIndex: 3, towerId: 1, targetLevel: 1 },
    ],
  },
  {
    label: '~$1000: 2x Vulcan Lv5 ($960)',
    placements: [
      { slotIndex: 1, towerId: 2, targetLevel: 5 },
      { slotIndex: 2, towerId: 2, targetLevel: 5 },
    ],
  },
  {
    label: '~$1900: 5x Minigun Lv5 ($1875)',
    placements: [0, 1, 2, 3, 4].map((s) => ({ slotIndex: s, towerId: 1, targetLevel: 5 })),
  },
  {
    label: '~$1900: 4x Vulcan Lv5 ($1920)',
    placements: [0, 1, 2, 3].map((s) => ({ slotIndex: s, towerId: 2, targetLevel: 5 })),
  },
  {
    label: '~$4800 w/ Booster: 5x Minigun Lv5 + Booster Lv5 ($4775)',
    placements: [
      ...[0, 1, 2, 3, 4].map((s) => ({ slotIndex: s, towerId: 1, targetLevel: 5 })),
      { slotIndex: 5, towerId: 12, targetLevel: 5 },
    ],
  },
  {
    label: '~$4800 w/ Booster: 4x Vulcan Lv5 + Booster Lv5 ($4820)',
    placements: [
      ...[0, 1, 2, 3].map((s) => ({ slotIndex: s, towerId: 2, targetLevel: 5 })),
      { slotIndex: 5, towerId: 12, targetLevel: 5 },
    ],
  },
];

const budgetSummary = budgetTests.map((t) => {
  const res = runArena(multiSlots, uturnPath, waveMixedEarly, t.placements);
  return {
    Scenario: t.label,
    Cost: res.totalInvested,
    Damage: res.totalDamage,
    Kills: res.kills,
    Leaks: res.leaks,
    LeakedHP: res.leakedHp,
    DPG: res.dpg,
  };
});
console.table(budgetSummary);

// ============================================================
// EXP 2B: ALL COMBAT TOWERS ARENA (Lv5 across 5 Archetypes)
// ============================================================
console.log('\n=== EXP 2B: ALL 18 TOWERS BENCHMARK AT LV.5 ACROSS ARCHETYPES ===');

const arenaSlots: Point2D[] = [[320, 240], [280, 240]]; // slot 0 at center of uturn/straight; slot 1 for booster/net synergy
const archetypes: Array<{ name: string; path: Record<string, Point2D[]>; wave: WaveData[]; layer: 'ground' | 'air' | 'both' }> = [
  {
    name: 'SingleBoss_Ground (Mutant Queen 33k)',
    path: straightPath,
    layer: 'ground',
    wave: [{ wave: 1, wave_delay_ms: 0, creep_interval_ms: 1000, path_ids: [1], spawns: [{ enemy_id: 12, count: 1, interval: 1000, delay: 0 }] }],
  },
  {
    name: 'Straight_Swarm_Ground (35x Hell Zombie 1200HP)',
    path: straightPath,
    layer: 'ground',
    wave: [{ wave: 1, wave_delay_ms: 0, creep_interval_ms: 250, path_ids: [1], spawns: [{ enemy_id: 9, count: 35, interval: 250, delay: 0 }] }],
  },
  {
    name: 'UTurn_Swarm_Ground (40x Big G 2000HP)',
    path: uturnPath,
    layer: 'ground',
    wave: [{ wave: 1, wave_delay_ms: 0, creep_interval_ms: 250, path_ids: [1], spawns: [{ enemy_id: 15, count: 40, interval: 250, delay: 0 }] }],
  },
  {
    name: 'Fast_Runners (10x Panther 3000HP 100px/s)',
    path: straightPath,
    layer: 'ground',
    wave: [{ wave: 1, wave_delay_ms: 0, creep_interval_ms: 500, path_ids: [1], spawns: [{ enemy_id: 7, count: 10, interval: 500, delay: 0 }] }],
  },
  {
    name: 'Air_Fleet (20x Ghost + 4x Dead Witch + 1x Dracula)',
    path: straightPath,
    layer: 'air',
    wave: [{
      wave: 1, wave_delay_ms: 0, creep_interval_ms: 300, path_ids: [1],
      spawns: [
        { enemy_id: 6, count: 20, interval: 300, delay: 0 },
        { enemy_id: 17, count: 4, interval: 800, delay: 2000 },
        { enemy_id: 10, count: 1, interval: 1000, delay: 5000 },
      ],
    }],
  },
];

const combatTowerIds = [1, 2, 3, 4, 5, 6, 9, 10, 11, 13, 14, 15, 16];
const towerArenaRows: Array<Record<string, unknown>> = [];

for (const tid of combatTowerIds) {
  const tpl = baseCatalog.towersById.get(tid)!;
  const row: Record<string, unknown> = {
    ID: tid,
    Tower: tpl.name,
    Class: tpl.tower_class,
    Target: tpl.targeting,
    Lv5Cost: tpl.levels.reduce((s, l) => s + l.cost, 0),
  };

  for (const arch of archetypes) {
    const res = runArena(arenaSlots, arch.path, arch.wave, [{ slotIndex: 0, towerId: tid, targetLevel: 5 }]);
    row[`${arch.name.split(' ')[0]}_Dmg`] = res.totalDamage;
    row[`${arch.name.split(' ')[0]}_DPG`] = res.dpg;
    row[`${arch.name.split(' ')[0]}_Kills`] = res.kills;
  }
  towerArenaRows.push(row);
}

console.table(towerArenaRows);

// Synergy checks: DPS + Freezer Lv5, DPS + Booster Lv5, Net Cannon + Napalm Cannon vs Air
console.log('\n=== EXP 2C: SYNERGY MULTIPLIERS (BOOSTER / FREEZER / NET COMBO) ===');
const synergyTests: Array<{ name: string; archIdx: number; placements: TowerPlacement[] }> = [
  { name: 'Napalm Lv5 solo (UTurn Swarm)', archIdx: 2, placements: [{ slotIndex: 0, towerId: 15, targetLevel: 5 }] },
  { name: 'Napalm Lv5 + Freezer Lv5 (UTurn Swarm)', archIdx: 2, placements: [{ slotIndex: 0, towerId: 15, targetLevel: 5 }, { slotIndex: 1, towerId: 8, targetLevel: 5 }] },
  { name: 'Napalm Lv5 + Booster Lv5 (UTurn Swarm)', archIdx: 2, placements: [{ slotIndex: 0, towerId: 15, targetLevel: 5 }, { slotIndex: 1, towerId: 12, targetLevel: 5 }] },
  { name: 'Laser Lv5 solo (UTurn Swarm)', archIdx: 2, placements: [{ slotIndex: 0, towerId: 14, targetLevel: 5 }] },
  { name: 'Laser Lv5 + Booster Lv5 (UTurn Swarm)', archIdx: 2, placements: [{ slotIndex: 0, towerId: 14, targetLevel: 5 }, { slotIndex: 1, towerId: 12, targetLevel: 5 }] },
  { name: 'Laser Lv5 + Freezer Lv5 (UTurn Swarm)', archIdx: 2, placements: [{ slotIndex: 0, towerId: 14, targetLevel: 5 }, { slotIndex: 1, towerId: 8, targetLevel: 5 }] },
  { name: 'Thunderbolt Lv5 solo (UTurn Swarm)', archIdx: 2, placements: [{ slotIndex: 0, towerId: 16, targetLevel: 5 }] },
  { name: 'Thunderbolt Lv5 + Booster Lv5 (UTurn Swarm)', archIdx: 2, placements: [{ slotIndex: 0, towerId: 16, targetLevel: 5 }, { slotIndex: 1, towerId: 12, targetLevel: 5 }] },
  { name: 'Flamethrower Lv5 solo (UTurn Swarm)', archIdx: 2, placements: [{ slotIndex: 0, towerId: 10, targetLevel: 5 }] },
  { name: 'Flamethrower Lv5 + Booster Lv5 (UTurn Swarm)', archIdx: 2, placements: [{ slotIndex: 0, towerId: 10, targetLevel: 5 }, { slotIndex: 1, towerId: 12, targetLevel: 5 }] },
  { name: 'Net Cannon Lv5 + Napalm Lv5 (Air Fleet)', archIdx: 4, placements: [{ slotIndex: 0, towerId: 15, targetLevel: 5 }, { slotIndex: 1, towerId: 5, targetLevel: 5 }] },
  { name: 'Harpoon Lv5 solo (Air Fleet)', archIdx: 4, placements: [{ slotIndex: 0, towerId: 11, targetLevel: 5 }] },
  { name: 'Harpoon Lv5 + Booster Lv5 (Air Fleet)', archIdx: 4, placements: [{ slotIndex: 0, towerId: 11, targetLevel: 5 }, { slotIndex: 1, towerId: 12, targetLevel: 5 }] },
];

const synergyRows = synergyTests.map((t) => {
  const arch = archetypes[t.archIdx];
  const res = runArena(arenaSlots, arch.path, arch.wave, t.placements);
  return {
    Setup: t.name,
    Cost: res.totalInvested,
    TotalDmg: res.totalDamage,
    Kills: res.kills,
    Leaks: res.leaks,
    DPG: res.dpg,
  };
});
console.table(synergyRows);

writeFileSync(
  resolve('evaluate/results/micro_benchmarks.json'),
  JSON.stringify({ mvResults, budgetSummary, towerArenaRows, synergyRows }, null, 2),
);
