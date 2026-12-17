import { AlertTriangle, CheckCircle2, Clock, Crosshair, Play, Waves, X } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  getScaledEnemyStats,
  getSurvivalScaledValues,
  summarizeWaveEnemyCounts,
} from '../engine/rules/sharedRules.ts';
import type { EnemyTemplate } from '../engine/types.ts';
import { useGameStore } from '../store/useGameStore.ts';
import {
  getDifficultyShortLabel,
  getEnemyDisplayName,
  getMapDisplayName,
  pickLang,
} from '../utils/i18n.ts';
import { collectWaveThreatBadges, getEnemyThreatBadges } from '../utils/tacticalMeta.ts';
import { useLightDismissFallback } from './GameDialogs.tsx';

type WaveFilter = 'all' | 'upcoming' | 'special';
type WaveStatus = 'cleared' | 'active' | 'next' | 'upcoming';

interface WaveSummaryEntry {
  waveNumber: number;
  cycle: number;
  status: WaveStatus;
  totalEnemies: number;
  pathCount: number;
  enemies: Array<{ enemyId: number; count: number }>;
}

function findTargetWaveNumber(
  waves: Array<{ waveNumber: number; status: WaveStatus }>,
  currentWave: number,
): number | null {
  const active = waves.find((w) => w.status === 'active');
  if (active) return active.waveNumber;

  const next = waves.find((w) => w.status === 'next');
  if (next) return next.waveNumber;

  if (currentWave > 0) {
    const matchingCurrent = waves.find((w) => w.waveNumber === currentWave);
    if (matchingCurrent) return matchingCurrent.waveNumber;
  }

  const upcoming = waves.find((w) => w.status === 'upcoming');
  if (upcoming) return upcoming.waveNumber;

  return null;
}

export function WavesDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const catalog = useGameStore((s) => s.catalog);
  const storyData = useGameStore((s) => s.storyData);
  const spriteManifest = useGameStore((s) => s.spriteManifest);
  const progress = useGameStore((s) => s.progress);
  const engineState = useGameStore((s) => s.engineState);
  const hud = useGameStore((s) => s.hud);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const waveCardRefs = useRef<Map<number, HTMLElement>>(new Map());
  const targetWaveRef = useRef<number | null>(null);
  const titleId = useId();
  const [filter, setFilter] = useState<WaveFilter>('all');

  useLightDismissFallback(dialogRef, onClose);

  const scrollToWave = useCallback((waveNumber: number | null, behavior: ScrollBehavior = 'auto') => {
    const body = bodyRef.current;
    if (!body) return;
    if (waveNumber === null) {
      body.scrollTop = 0;
      return;
    }
    const card = waveCardRefs.current.get(waveNumber);
    if (!card) {
      body.scrollTop = 0;
      return;
    }
    const targetTop = Math.max(0, card.offsetTop - 6);
    if (behavior === 'auto') {
      body.scrollTop = targetTop;
    } else {
      body.scrollTo({ top: targetTop, behavior });
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    scrollToWave(targetWaveRef.current, 'auto');
  }, [open, filter, scrollToWave]);

  const mapId = hud?.mapId ?? null;
  const currentWave = hud?.currentWave ?? 0;
  const totalWaves = hud?.totalWaves ?? 0;
  const nextWaveNumber = hud?.nextWaveNumber ?? null;
  const difficultyIndex = hud?.difficultyIndex ?? 1;
  const mode = hud?.mode ?? 'campaign';
  const survivalCycle = hud?.survivalCycle ?? 0;
  const phase = hud?.phase ?? 'playing';

  const map = catalog && mapId !== null ? catalog.mapsById.get(mapId) : undefined;
  const lang = progress.language;

  const wavesSummary = useMemo<WaveSummaryEntry[]>(() => {
    if (!open || !catalog || !map) return [];

    const baseWaveCount = map.waves.length;
    const tailWindow = Math.max(1, map.survival_params?.tail_wave_window ?? 5);
    const computeCycle = (waveNum: number) =>
      mode === 'survival' && waveNum > baseWaveCount
        ? Math.floor((waveNum - baseWaveCount - 1) / tailWindow) + 1
        : 0;

    if (engineState && engineState.mapId === map.numeric_id && engineState.spawnQueue.length > 0) {
      const byWave = new Map<
        number,
        {
          total: number;
          spawned: number;
          paths: Set<string>;
          counts: Map<number, number>;
        }
      >();

      for (const item of engineState.spawnQueue) {
        let group = byWave.get(item.waveNumber);
        if (!group) {
          group = {
            total: 0,
            spawned: 0,
            paths: new Set<string>(),
            counts: new Map<number, number>(),
          };
          byWave.set(item.waveNumber, group);
        }
        group.total += 1;
        if (item.spawned) group.spawned += 1;
        group.paths.add(item.pathId);
        group.counts.set(item.enemyId, (group.counts.get(item.enemyId) ?? 0) + 1);
      }

      return Array.from(byWave.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([waveNum, group]) => {
          const allSpawned = group.total > 0 && group.spawned === group.total;
          let status: WaveStatus = 'upcoming';
          if (phase === 'won' && allSpawned) {
            status = 'cleared';
          } else if (group.spawned > 0 && group.spawned < group.total) {
            status = 'active';
          } else if (allSpawned) {
            status = waveNum === currentWave ? 'active' : 'cleared';
          } else if (nextWaveNumber === waveNum) {
            status = 'next';
          }

          return {
            waveNumber: waveNum,
            cycle: computeCycle(waveNum),
            status,
            totalEnemies: group.total,
            pathCount: group.paths.size,
            enemies: Array.from(group.counts.entries()).map(([enemyId, count]) => ({
              enemyId,
              count,
            })),
          };
        });
    }

    return map.waves.map((wave) => {
      const enemies = summarizeWaveEnemyCounts(wave);
      const total = enemies.reduce((acc, e) => acc + e.count, 0);

      let status: WaveStatus = 'upcoming';
      if (wave.wave < currentWave) status = 'cleared';
      else if (wave.wave === currentWave && currentWave > 0) status = 'active';
      else if (wave.wave === nextWaveNumber) status = 'next';

      return {
        waveNumber: wave.wave,
        cycle: 0,
        status,
        totalEnemies: total,
        pathCount: wave.path_ids.length,
        enemies,
      };
    });
  }, [
    open,
    catalog,
    map,
    engineState,
    currentWave,
    totalWaves,
    nextWaveNumber,
    mode,
    survivalCycle,
    phase,
  ]);

  if (!catalog || !hud || !map) return null;

  const mapStory = storyData?.maps[String(map.numeric_id)];
  const mapTitle = getMapDisplayName(map, mapStory, lang);
  const rawDifficultyName =
    map.difficulty_multipliers.levels[difficultyIndex] ?? `Difficulty ${difficultyIndex}`;
  const difficultyName = getDifficultyShortLabel(rawDifficultyName, lang);

  const enrichedWaves = wavesSummary.map((wave) => {
    const enemyTemplates = wave.enemies
      .map((e) => catalog.enemiesById.get(e.enemyId))
      .filter((e): e is EnemyTemplate => Boolean(e));
    const threatBadges = collectWaveThreatBadges(enemyTemplates, lang);
    return {
      ...wave,
      threatBadges,
    };
  });

  const totalEnemyCount = enrichedWaves.reduce((acc, w) => acc + w.totalEnemies, 0);
  const remainingWavesCount = enrichedWaves.filter((w) => w.status !== 'cleared').length;
  const specialWavesCount = enrichedWaves.filter((w) => w.threatBadges.length > 0).length;

  const visibleWaves = enrichedWaves.filter((w) => {
    if (filter === 'upcoming') return w.status !== 'cleared';
    if (filter === 'special') return w.threatBadges.length > 0;
    return true;
  });

  const targetWaveNumber = findTargetWaveNumber(visibleWaves, currentWave);
  targetWaveRef.current = targetWaveNumber;

  const hpPctPerCycle = map.survival_params?.unk_bytes?.[0] ?? 20;
  const rewardPctPerCycle = map.survival_params?.unk_bytes?.[1] ?? 20;

  return (
    <dialog
      ref={dialogRef}
      className="wiki-dialog waves-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <header className="wiki-header">
        <div className="wiki-title-group">
          <Waves size={20} aria-hidden="true" />
          <div>
            <h1 id={titleId} className="dialog-title">
              {pickLang(
                lang,
                `Map ${map.numeric_id}：${mapTitle} — 全波次怪物明細`,
                `Map ${map.numeric_id}：${mapTitle} — 全波次怪物明细`,
                `Map ${map.numeric_id}: ${mapTitle} — All Waves`,
              )}
            </h1>
            <p className="wiki-subtitle">
              {pickLang(
                lang,
                `共 ${enrichedWaves.length} 波 · 合計 ${totalEnemyCount} 隻敵人 · 難度：${difficultyName} · 目前進度 W${currentWave}/${totalWaves}`,
                `共 ${enrichedWaves.length} 波 · 合计 ${totalEnemyCount} 只敌人 · 难度：${difficultyName} · 当前进度 W${currentWave}/${totalWaves}`,
                `${enrichedWaves.length} waves · ${totalEnemyCount} total enemies · ${difficultyName} · Progress W${currentWave}/${totalWaves}`,
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          className="btn-control"
          autoFocus
          onClick={() => dialogRef.current?.close()}
          aria-label={pickLang(lang, '關閉全波次視窗', '关闭全波次窗口', 'Close waves overview')}
        >
          <X size={16} aria-hidden="true" />
          <span>{pickLang(lang, '關閉', '关闭', 'Close')}</span>
        </button>
      </header>

      <div className="wiki-toolbar">
        <div
          className="wiki-tablist"
          role="tablist"
          aria-label={pickLang(lang, '波次篩選', '波次筛选', 'Wave filter')}
        >
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            className="wiki-tab"
            onClick={() => setFilter('all')}
          >
            <span>{pickLang(lang, '全部波次', '全部波次', 'All Waves')}</span>
            <span className="wiki-tab-count">{enrichedWaves.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'upcoming'}
            className="wiki-tab"
            onClick={() => setFilter('upcoming')}
          >
            <span>{pickLang(lang, '剩餘波次', '剩余波次', 'Remaining')}</span>
            <span className="wiki-tab-count">{remainingWavesCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'special'}
            className="wiki-tab"
            onClick={() => setFilter('special')}
          >
            <span>{pickLang(lang, '頭目／空中／特殊', '头目／空中／特殊', 'Boss / Air / Special')}</span>
            <span className="wiki-tab-count">{specialWavesCount}</span>
          </button>
        </div>

        <div className="waves-toolbar-meta">
          {targetWaveNumber !== null && (
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => {
                const prefersReducedMotion =
                  typeof window !== 'undefined' &&
                  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
                scrollToWave(targetWaveNumber, prefersReducedMotion ? 'auto' : 'smooth');
              }}
              title={pickLang(
                lang,
                `捲動至目前波次 W${targetWaveNumber}`,
                `滚动至当前波次 W${targetWaveNumber}`,
                `Scroll to current wave W${targetWaveNumber}`,
              )}
            >
              <Crosshair size={13} aria-hidden="true" />
              <span>
                {pickLang(
                  lang,
                  `跳至 W${targetWaveNumber}`,
                  `跳至 W${targetWaveNumber}`,
                  `Jump to W${targetWaveNumber}`,
                )}
              </span>
            </button>
          )}
          <div className="waves-scale-note">
            {pickLang(
              lang,
              `顯示血量已依「${difficultyName}」難度倍率換算`,
              `显示血量已按“${difficultyName}”难度倍率换算`,
              `HP scaled for ${difficultyName} difficulty`,
            )}
          </div>
        </div>
      </div>

      <div ref={bodyRef} className="waves-dialog-body">
        {open &&
          (visibleWaves.length === 0 ? (
            <div className="waves-empty-state">
              {pickLang(
                lang,
                '目前篩選條件下沒有符合的波次。',
                '当前筛选条件下没有符合的波次。',
                'No waves match the current filter.',
              )}
            </div>
          ) : (
            <div className="waves-schedule-list">
              {visibleWaves.map((wave) => {
                const statusLabel =
                  wave.status === 'cleared'
                    ? pickLang(lang, '已出怪', '已出怪', 'Cleared')
                    : wave.status === 'active'
                      ? pickLang(lang, '進行中', '进行中', 'Active')
                      : wave.status === 'next'
                        ? pickLang(lang, '下一波', '下一波', 'Next')
                        : pickLang(lang, '待命', '待命', 'Upcoming');

                return (
                  <article
                    key={wave.waveNumber}
                    ref={(el) => {
                      if (el) {
                        waveCardRefs.current.set(wave.waveNumber, el);
                      } else {
                        waveCardRefs.current.delete(wave.waveNumber);
                      }
                    }}
                    className={`wave-schedule-card is-${wave.status}`}
                  >
                    <div className="wave-schedule-head">
                      <div className="wave-schedule-title-row">
                        <span className="wave-number-pill">
                          {mode === 'survival' && wave.cycle > 0
                            ? `S#${wave.cycle + 1} · W${wave.waveNumber}`
                            : `W${wave.waveNumber}`}
                        </span>
                        <span className={`wave-status-pill is-${wave.status}`}>
                          {wave.status === 'cleared' ? (
                            <CheckCircle2 size={11} aria-hidden="true" />
                          ) : wave.status === 'active' || wave.status === 'next' ? (
                            <Play size={11} aria-hidden="true" />
                          ) : (
                            <Clock size={11} aria-hidden="true" />
                          )}
                          <span>{statusLabel}</span>
                        </span>
                        <span className="wave-total-pill">
                          {pickLang(
                            lang,
                            `共 ${wave.totalEnemies} 隻`,
                            `共 ${wave.totalEnemies} 只`,
                            `${wave.totalEnemies} enemies`,
                          )}
                        </span>
                        {wave.pathCount > 1 && (
                          <span className="wave-path-pill">
                            {pickLang(
                              lang,
                              `${wave.pathCount} 條路徑`,
                              `${wave.pathCount} 条路径`,
                              `${wave.pathCount} paths`,
                            )}
                          </span>
                        )}
                      </div>

                      {wave.threatBadges.length > 0 && (
                        <div className="wave-schedule-threats">
                          <AlertTriangle
                            size={12}
                            className="threat-summary-icon"
                            aria-hidden="true"
                          />
                          {wave.threatBadges.map((badge) => (
                            <span
                              key={badge.id}
                              className={`threat-badge threat-${badge.tone}`}
                              title={badge.description}
                            >
                              <span aria-hidden="true">{badge.symbol}</span> {badge.shortLabel}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="wave-schedule-enemies">
                      {wave.enemies.map(({ enemyId, count }) => {
                        const enemy = catalog.enemiesById.get(enemyId);
                        if (!enemy) return null;
                        const spriteUrl = spriteManifest?.mutants[String(enemyId)]?.[0];
                        const enemyName = getEnemyDisplayName(enemy, lang);
                        const enemyBadges = getEnemyThreatBadges(enemy, lang);
                        const diffScaled = getScaledEnemyStats(
                          enemy.hp,
                          enemy.speed,
                          map,
                          difficultyIndex,
                          enemy.speed_scaled,
                        );
                        const finalStats = getSurvivalScaledValues(
                          diffScaled.hp,
                          enemy.reward,
                          wave.cycle,
                          hpPctPerCycle,
                          rewardPctPerCycle,
                        );

                        return (
                          <div key={enemyId} className="wave-schedule-enemy-chip">
                            {spriteUrl ? (
                              <img
                                src={spriteUrl}
                                alt={enemyName}
                                className="mini-mutant-icon"
                              />
                            ) : (
                              <span
                                className={`layer-shape layer-${enemy.layer}`}
                                aria-label={enemy.layer === 'air' ? 'Air' : 'Ground'}
                              >
                                {enemy.layer === 'air' ? '▲' : '■'}
                              </span>
                            )}
                            <div className="wave-schedule-enemy-info">
                              <div className="wave-schedule-enemy-name-row">
                                <span className="enemy-name">{enemyName}</span>
                                <span className="enemy-count">×{count}</span>
                              </div>
                              <div className="wave-schedule-enemy-meta">
                                <span className="enemy-hp">HP {finalStats.hp.toLocaleString('en-US')}</span>
                                {enemyBadges.map((badge) => (
                                  <span
                                    key={badge.id}
                                    className={`threat-badge threat-${badge.tone}`}
                                    title={badge.description}
                                  >
                                    <span aria-hidden="true">{badge.symbol}</span> {badge.shortLabel}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          ))}
      </div>
    </dialog>
  );
}
