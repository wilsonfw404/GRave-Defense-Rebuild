import { cpus } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { RawGameData } from '../src/engine/types.ts';
import type { JobResult, JobTask, StrategyId } from './tournament_worker.ts';

const raw = JSON.parse(readFileSync(resolve('public/data/game_data.json'), 'utf-8')) as RawGameData;
const playableMaps = raw.maps.filter((m) => !m.is_test_or_special).map((m) => m.numeric_id);

const strategies: StrategyId[] = [
  'S1_MinigunFirst',
  'S2_VulcanFirst',
  'S3_BalancedPro',
  'S4_BoosterCluster',
  'S5_NapalmFrostAoE',
  'S6_LaserThunder',
  'S7_SellAndPivot',
  'S8_AntiSpecialRange',
];

const jobs: JobTask[] = [];
for (const mapId of playableMaps) {
  for (const difficultyIndex of [2, 3] as const) {
    for (const sandbox of [false, true]) {
      for (const strategy of strategies) {
        jobs.push({ mapId, difficultyIndex, sandbox, strategy });
      }
    }
  }
}

console.log(`Dispatching ${jobs.length} matches across workers (${playableMaps.length} maps x 2 diffs x 2 modes x ${strategies.length} strategies)...`);
const t0 = performance.now();

const workerCount = Math.max(2, Math.min(8, cpus().length));
const chunks: JobTask[][] = Array.from({ length: workerCount }, () => []);
for (let i = 0; i < jobs.length; i++) {
  chunks[i % workerCount].push(jobs[i]);
}

const workerPath = resolve('evaluate/tournament_worker.ts');
const allResults = (
  await Promise.all(
    chunks
      .filter((c) => c.length > 0)
      .map(
        (chunk) =>
          new Promise<JobResult[]>((res, rej) => {
            const w = new Worker(workerPath, {
              workerData: { jobs: chunk },
              execArgv: ['--experimental-strip-types'],
            });
            w.on('message', (msg: JobResult[]) => res(msg));
            w.on('error', rej);
            w.on('exit', (code) => {
              if (code !== 0) rej(new Error(`Worker exited with ${code}`));
            });
          }),
      ),
  )
).flat();

const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);
console.log(`Completed ${allResults.length} simulations in ${elapsedSec}s!`);

// Aggregate Strategy Leaderboard per (difficultyIndex, sandbox)
const leaderboard: Array<Record<string, unknown>> = [];
for (const difficultyIndex of [2, 3] as const) {
  const diffLabel = difficultyIndex === 2 ? 'Hard' : 'Insane';
  for (const sandbox of [false, true]) {
    const modeLabel = sandbox ? 'Sandbox' : 'Campaign';
    for (const strat of strategies) {
      const sub = allResults.filter(
        (r) => r.difficultyIndex === difficultyIndex && r.sandbox === sandbox && r.strategy === strat,
      );
      const wins = sub.filter((r) => r.won).length;
      const avgLivesPct = sub.reduce((s, r) => s + r.livesPct, 0) / sub.length;
      const avgDpg = sub.reduce((s, r) => s + r.dpg, 0) / sub.length;
      const avgLeaks = sub.reduce((s, r) => s + r.leaks, 0) / sub.length;
      leaderboard.push({
        Diff: diffLabel,
        Mode: modeLabel,
        Strategy: strat,
        Wins: `${wins}/${sub.length}`,
        WinRate: `${((wins / sub.length) * 100).toFixed(1)}%`,
        AvgLivesPct: `${avgLivesPct.toFixed(1)}%`,
        AvgDPG: +avgDpg.toFixed(2),
        AvgLeaks: +avgLeaks.toFixed(1),
      });
    }
  }
}

console.log('\n=== TOURNAMENT LEADERBOARD (41 MAPS) ===');
console.table(leaderboard);

// Aggregate Tower Performance Attribution in Sandbox (equal opportunity!) vs Campaign
const towerNames = new Map(raw.towers.map((t) => [t.numeric_id, t.name]));
const towerPerf: Array<Record<string, unknown>> = [];

for (const sandbox of [false, true]) {
  const sub = allResults.filter((r) => r.sandbox === sandbox);
  const acc = new Map<
    number,
    { appearances: number; winAppearances: number; totalCount: number; dmg: number; kills: number; cost: number }
  >();
  for (const r of sub) {
    for (const ts of r.towerStats) {
      const cur = acc.get(ts.templateId) ?? {
        appearances: 0,
        winAppearances: 0,
        totalCount: 0,
        dmg: 0,
        kills: 0,
        cost: 0,
      };
      cur.appearances += 1;
      if (r.won) cur.winAppearances += 1;
      cur.totalCount += ts.count;
      cur.dmg += ts.totalDamage;
      cur.kills += ts.kills;
      cur.cost += ts.investedCost;
      acc.set(ts.templateId, cur);
    }
  }
  for (const [tid, a] of [...acc.entries()].sort((x, y) => x[0] - y[0])) {
    towerPerf.push({
      Mode: sandbox ? 'Sandbox' : 'Campaign',
      ID: tid,
      Tower: towerNames.get(tid) ?? String(tid),
      MatchesUsed: a.appearances,
      WinRateWhenUsed: `${((a.winAppearances / a.appearances) * 100).toFixed(1)}%`,
      AvgUnitsPerMatch: +(a.totalCount / a.appearances).toFixed(2),
      RealAvgDPG: a.cost > 0 ? +(a.dmg / a.cost).toFixed(2) : 0,
      AvgDmgPerMatch: Math.round(a.dmg / a.appearances),
      AvgKillsPerMatch: +(a.kills / a.appearances).toFixed(1),
    });
  }
}

console.log('\n=== TOWER REAL-MATCH PERFORMANCE ATTRIBUTION (HARD + INSANE) ===');
console.table(towerPerf);

// Identify Hardest Campaign Maps & Best Strategy per Map
const mapSummary = playableMaps.map((mapId) => {
  const m = raw.maps.find((x) => x.numeric_id === mapId)!;
  const campHard = allResults.filter((r) => r.mapId === mapId && r.difficultyIndex === 2 && !r.sandbox);
  const campInsane = allResults.filter((r) => r.mapId === mapId && r.difficultyIndex === 3 && !r.sandbox);
  const sbxInsane = allResults.filter((r) => r.mapId === mapId && r.difficultyIndex === 3 && r.sandbox);

  const bestCampHard = [...campHard].sort((a, b) => Number(b.won) - Number(a.won) || b.livesPct - a.livesPct || a.leaks - b.leaks)[0];
  const bestCampInsane = [...campInsane].sort((a, b) => Number(b.won) - Number(a.won) || b.livesPct - a.livesPct || a.leaks - b.leaks)[0];
  const bestSbxInsane = [...sbxInsane].sort((a, b) => Number(b.won) - Number(a.won) || b.livesPct - a.livesPct || a.leaks - b.leaks)[0];

  return {
    mapId,
    name: m.name,
    campHardWins: campHard.filter((x) => x.won).length,
    campInsaneWins: campInsane.filter((x) => x.won).length,
    sbxInsaneWins: sbxInsane.filter((x) => x.won).length,
    bestCampHard: `${bestCampHard.strategy}(${bestCampHard.won ? 'WIN ' + bestCampHard.livesPct + '%' : 'W' + bestCampHard.wavesReached + '/' + bestCampHard.totalWaves})`,
    bestCampInsane: `${bestCampInsane.strategy}(${bestCampInsane.won ? 'WIN ' + bestCampInsane.livesPct + '%' : 'W' + bestCampInsane.wavesReached + '/' + bestCampInsane.totalWaves})`,
    bestSbxInsane: `${bestSbxInsane.strategy}(${bestSbxInsane.won ? 'WIN ' + bestSbxInsane.livesPct + '%' : 'W' + bestSbxInsane.wavesReached + '/' + bestSbxInsane.totalWaves})`,
  };
});

console.log('\n=== PER-MAP BEST STRATEGY & CLEARABILITY ===');
console.table(mapSummary);

writeFileSync(resolve('evaluate/results/tournament_results.json'), JSON.stringify(allResults));
writeFileSync(
  resolve('evaluate/results/tournament_summary.json'),
  JSON.stringify({ leaderboard, towerPerf, mapSummary }, null, 2),
);
