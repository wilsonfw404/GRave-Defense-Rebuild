import {
  ArrowUpCircle,
  Crosshair,
  DollarSign,
  Flame,
  ShieldAlert,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  getAvailableTowerIdsForMap,
  getBoostedCooldownMs,
  getEffectiveTowerLevelIndex,
  getTowerDps,
  getTowerEffectRadius,
  getTowerLevelData,
  getTowerSecondaryDamage,
  getTowerVisualTier,
} from '../engine/rules/sharedRules.ts';
import { getTowerBuildRemainingMs } from '../engine/simulation.ts';
import { useViewportMode } from '../hooks/useViewportMode.ts';
import { getSelectedTowerDetails, useGameStore } from '../store/useGameStore.ts';

function formatTargetLayer(targeting: string): string {
  if (targeting === 'ground_and_air') return '地 + 空';
  if (targeting === 'air') return '僅空中';
  return '僅地面';
}

export function InspectorPanel({ isFullscreen = false }: { isFullscreen?: boolean }) {
  const catalog = useGameStore((s) => s.catalog);
  const storyData = useGameStore((s) => s.storyData);
  const spriteManifest = useGameStore((s) => s.spriteManifest);
  const progress = useGameStore((s) => s.progress);
  const hud = useGameStore((s) => s.hud);
  const lastToast = useGameStore((s) => s.lastToast);
  const buildTowerAction = useGameStore((s) => s.buildTowerAction);
  const upgradeSelectedTowerAction = useGameStore((s) => s.upgradeSelectedTowerAction);
  const sellSelectedTowerAction = useGameStore((s) => s.sellSelectedTowerAction);
  const selectSlotAction = useGameStore((s) => s.selectSlotAction);
  const { isCompactViewport, isLandscapeCompact } = useViewportMode();

  if (!catalog || !hud) return null;

  const map = catalog.mapsById.get(hud.mapId);
  if (!map) return null;

  const isOverlayMode = isFullscreen || isCompactViewport;
  const hasSelection = hud.selectedSlotIndex !== null;

  const handleBuildTower = (slotIndex: number, tid: number) => {
    const res = buildTowerAction(slotIndex, tid);
    if (res.ok && isOverlayMode) {
      selectSlotAction(null);
    }
  };

  const handleUpgradeTower = () => {
    const res = upgradeSelectedTowerAction();
    if (res.ok && isOverlayMode) {
      selectSlotAction(null);
    }
  };

  const selectedDetails = getSelectedTowerDetails(catalog, map, hud);
  const availableTowerIds = getAvailableTowerIdsForMap(map, hud.sandboxUnlockAllTowers);
  const mapStory = storyData?.maps[String(map.numeric_id)];
  const missionDesc =
    progress.language === 'zh'
      ? mapStory?.desc_zh || mapStory?.desc_en || map.description
      : mapStory?.desc_en || map.description;

  const previewWave =
    map.waves.find((w) => w.wave === hud.currentWave + 1) ?? map.waves[map.waves.length - 1];
  const waveEnemyCounts = new Map<number, number>();
  if (previewWave) {
    for (const sp of previewWave.spawns) {
      if (sp.random_enemy_ids && sp.random_enemy_ids.length > 0) {
        const eid = Number(sp.random_enemy_ids[0]);
        waveEnemyCounts.set(eid, (waveEnemyCounts.get(eid) ?? 0) + sp.count);
      } else {
        const eid = Number(sp.enemy_id);
        if (!Number.isNaN(eid)) {
          waveEnemyCounts.set(eid, (waveEnemyCounts.get(eid) ?? 0) + sp.count);
        }
      }
    }
  }

  const panelClasses = [
    'inspector-panel',
    isOverlayMode ? 'is-overlay-mode' : '',
    isFullscreen ? 'is-fullscreen-overlay' : '',
    isCompactViewport ? 'is-compact-viewport' : '',
    isLandscapeCompact ? 'is-landscape-compact' : '',
    hasSelection ? 'has-selection' : 'no-selection',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <aside className={panelClasses} aria-label="戰場操作與資訊面板">
      {lastToast && (
        <div className="toast-banner" role="status">
          <ShieldAlert size={15} aria-hidden="true" />
          <span>{lastToast}</span>
        </div>
      )}

      {!hasSelection && !isOverlayMode && (
        <>
          <section className="panel-card guide-card">
            <h2 className="panel-title">操作導引</h2>
            <p className="panel-desc">
              點擊戰場上的 <strong>32×32</strong> 建築基座即可建塔；怪物掉落的黃金／炸藥／冰凍方塊等道具請<strong>直接點擊拾取</strong>！
            </p>
            <div className="shortcut-grid">
              <div><kbd>1</kbd>–<kbd>9</kbd> 快速建塔</div>
              <div><kbd>U</kbd> 升級砲塔</div>
              <div><kbd>S</kbd> 出售砲塔</div>
              <div><kbd>N</kbd> 提前下一波</div>
              <div><kbd>F</kbd> 切換全螢幕</div>
              <div><kbd>C</kbd> 戰役地圖</div>
              <div><kbd>W</kbd> 全物件圖鑑</div>
              <div><kbd>M</kbd> 暫停選單</div>
            </div>
          </section>

          {missionDesc && (
            <section className="panel-card story-card">
              <h3 className="panel-subtitle">戰場劇情簡報</h3>
              <p className="story-prose story-prose-compact">{missionDesc}</p>
            </section>
          )}
        </>
      )}

      {hud.selectedSlotIndex !== null && !selectedDetails && (
        <section className="panel-card context-action-card">
          {isCompactViewport && !isLandscapeCompact && (
            <div className="sheet-handle-row" aria-hidden="true">
              <span className="sheet-handle" />
            </div>
          )}
          <div className="panel-header-row">
            <h2 className="panel-title">
              建造砲塔（槽位 #{hud.selectedSlotIndex + 1}）
            </h2>
            <button
              type="button"
              className="btn-ghost-sm btn-close-context"
              onClick={() => selectSlotAction(null)}
              aria-label="關閉建塔面板"
            >
              <X size={15} aria-hidden="true" />
              <span>關閉</span>
            </button>
          </div>
          <div className="slot-coord">
            座標：({map.tower_slots[hud.selectedSlotIndex]?.[0]},{' '}
            {map.tower_slots[hud.selectedSlotIndex]?.[1]}) · 可建 {availableTowerIds.length} 種
          </div>

          <div className={`tower-build-list ${availableTowerIds.length > 4 || isOverlayMode ? 'is-compact-grid' : ''}`}>
            {availableTowerIds.map((tid, idx) => {
              const tpl = catalog.towersById.get(tid);
              if (!tpl) return null;
              const lv1 = tpl.levels[0];
              const affordable = hud.cash >= lv1.cost;
              const dps = getTowerDps(lv1);
              const iconUrl = spriteManifest?.towers[String(tid)]?.icons[0];
              const isCompact = availableTowerIds.length > 4 || isOverlayMode;

              return (
                <button
                  key={tid}
                  type="button"
                  className={`tower-build-card ${isCompact ? 'is-compact' : ''} ${affordable ? '' : 'is-disabled'}`}
                  disabled={!affordable || hud.phase !== 'playing'}
                  onClick={() => handleBuildTower(hud.selectedSlotIndex!, tid)}
                  title={`${tpl.name_zh || tpl.name} (${tpl.name}) · ${tpl.tower_class} · ${formatTargetLayer(tpl.targeting)}`}
                >
                  <div className="tower-card-head">
                    <div className="tower-card-title-wrap">
                      {idx < 9 && <span className="hotkey-badge">{idx + 1}</span>}
                      {iconUrl && (
                        <img src={iconUrl} alt={tpl.name} className="build-tower-icon" />
                      )}
                      {!isCompact && (
                        <div className="tower-name-block">
                          <strong>{tpl.name_zh || tpl.name}</strong>
                          <span className="tower-en-name"> ({tpl.name})</span>
                        </div>
                      )}
                    </div>
                    <span className={`cost-badge ${affordable ? '' : 'too-expensive'}`}>
                      ${lv1.cost}
                    </span>
                  </div>
                  {isCompact && (
                    <div className="tower-name-block">
                      <strong>{tpl.name_zh || tpl.name}</strong>
                    </div>
                  )}
                  {!isCompact && (
                    <div className="tower-card-meta">
                      <span>{tpl.tower_class}</span>
                      <span>· {formatTargetLayer(tpl.targeting)}</span>
                      {lv1.splash_radius ? <span>· 濺射 {lv1.splash_radius}px</span> : null}
                    </div>
                  )}
                  <div className="tower-card-stats">
                    <span>傷 {lv1.damage}</span>
                    <span>距 {lv1.range}</span>
                    <span>DPS {dps.toFixed(0)}</span>
                    {isCompact && <span>{formatTargetLayer(tpl.targeting)}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {selectedDetails && (
        <section className="panel-card context-action-card">
          {isCompactViewport && !isLandscapeCompact && (
            <div className="sheet-handle-row" aria-hidden="true">
              <span className="sheet-handle" />
            </div>
          )}
          <div className="panel-header-row">
            <div className="tower-card-title-wrap">
              {(() => {
                const icons = spriteManifest?.towers[String(selectedDetails.template.numeric_id)]?.icons;
                const tier = getTowerVisualTier(selectedDetails.tower.levelIndex);
                const iconUrl = icons?.[tier] ?? icons?.[0];
                return iconUrl ? (
                  <img
                    src={iconUrl}
                    alt={selectedDetails.template.name}
                    className="inspector-tower-icon"
                  />
                ) : null;
              })()}
              <div>
                <h2 className="panel-title">
                  {selectedDetails.template.name_zh || selectedDetails.template.name}
                </h2>
                <div className="slot-coord">
                  {selectedDetails.template.name} · {selectedDetails.template.tower_class} ·{' '}
                  {formatTargetLayer(selectedDetails.template.targeting)}
                </div>
              </div>
            </div>
            <div className="context-head-right">
              <span className="level-pill">
                Lv.{selectedDetails.tower.levelIndex + 1} / 5
              </span>
              {isOverlayMode && (
                <button
                  type="button"
                  className="btn-ghost-sm btn-close-context"
                  onClick={() => selectSlotAction(null)}
                  aria-label="關閉砲塔操作面板"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {(selectedDetails.tower.buildState !== 'active' ||
            selectedDetails.tower.damageBoostPct > 100 ||
            selectedDetails.tower.rateBoostPct > 100) && (
            <div className="tower-status-row">
              {selectedDetails.tower.buildState === 'constructing' && (
                <span className="status-badge status-m2">
                  建造中 ({(getTowerBuildRemainingMs(selectedDetails.tower, hud.elapsedMs) / 1000).toFixed(1)}s)
                </span>
              )}
              {selectedDetails.tower.buildState === 'upgrading' && (
                <span className="status-badge status-m2">
                  升級中 ({(getTowerBuildRemainingMs(selectedDetails.tower, hud.elapsedMs) / 1000).toFixed(1)}s)
                </span>
              )}
              {selectedDetails.tower.buildState === 'armed' && (
                <span className="status-badge status-danger">引信啟動中！</span>
              )}
              {(selectedDetails.tower.damageBoostPct > 100 ||
                selectedDetails.tower.rateBoostPct > 100) && (
                <span className="status-badge status-done">
                  Booster +{selectedDetails.tower.damageBoostPct - 100}% 傷 / +{selectedDetails.tower.rateBoostPct - 100}% 攻速
                </span>
              )}
              {selectedDetails.tower.buildState === 'locked' &&
                selectedDetails.tower.lockedUntilMs > hud.elapsedMs && (
                  <span className="status-badge status-danger">被鎖定暫停開火！</span>
                )}
            </div>
          )}

          {(() => {
            const effIdx = getEffectiveTowerLevelIndex(selectedDetails.tower, hud.elapsedMs);
            const curLv = getTowerLevelData(selectedDetails.template, effIdx);
            const nextLv =
              selectedDetails.tower.levelIndex < selectedDetails.template.levels.length - 1
                ? getTowerLevelData(
                    selectedDetails.template,
                    selectedDetails.tower.levelIndex + 1,
                  )
                : null;
            const rateMult = selectedDetails.tower.rateBoostPct / 100;
            const curDps = getTowerDps(curLv, selectedDetails.tower.damageBoostMult, rateMult);
            const nextDps = nextLv
              ? getTowerDps(nextLv, selectedDetails.tower.damageBoostMult, rateMult)
              : null;
            const curEffCd = getBoostedCooldownMs(curLv.cooldown_ms, selectedDetails.tower.rateBoostPct);
            const nextEffCd = nextLv
              ? getBoostedCooldownMs(nextLv.cooldown_ms, selectedDetails.tower.rateBoostPct)
              : null;

            return (
              <div className="stat-diff-table">
                <div className="stat-row">
                  <span><Flame size={13} /> 單發傷害</span>
                  <span>
                    <strong>
                      {Math.round(curLv.damage * selectedDetails.tower.damageBoostMult)}
                    </strong>
                    {nextLv && nextLv.damage !== curLv.damage && (
                      <span className="stat-next">
                        {' '}
                        → {Math.round(nextLv.damage * selectedDetails.tower.damageBoostMult)}
                      </span>
                    )}
                  </span>
                </div>
                <div className="stat-row">
                  <span><Crosshair size={13} /> 射程</span>
                  <span>
                    <strong>{curLv.range}px</strong>
                    {nextLv && nextLv.range !== curLv.range && (
                      <span className="stat-next"> → {nextLv.range}px</span>
                    )}
                  </span>
                </div>
                <div className="stat-row">
                  <span><Zap size={13} /> 冷卻 / DPS</span>
                  <span>
                    <strong>
                      {curEffCd}ms ({curDps.toFixed(1)})
                    </strong>
                    {nextLv && nextDps !== null && nextEffCd !== null && (
                      <span className="stat-next">
                        {' '}
                        → {nextEffCd}ms ({nextDps.toFixed(1)})
                      </span>
                    )}
                  </span>
                </div>
                {curLv.splash_radius ? (
                  <div className="stat-row">
                    <span>
                      {selectedDetails.template.tower_class === 'PowerTower'
                        ? '攻速加成光環'
                        : `次要傷害 (${getTowerEffectRadius(curLv)}px)`}
                    </span>
                    <span>
                      <strong>
                        {selectedDetails.template.tower_class === 'PowerTower'
                          ? `+${curLv.splash_radius}%`
                          : getTowerSecondaryDamage(curLv)}
                      </strong>
                      {nextLv?.splash_radius && nextLv.splash_radius !== curLv.splash_radius && (
                        <span className="stat-next">
                          {' '}
                          →{' '}
                          {selectedDetails.template.tower_class === 'PowerTower'
                            ? `+${nextLv.splash_radius}%`
                            : getTowerSecondaryDamage(nextLv)}
                        </span>
                      )}
                    </span>
                  </div>
                ) : null}
                <div className="stat-row">
                  <span><DollarSign size={13} /> 累計投入 / 戰績</span>
                  <span>
                    ${selectedDetails.tower.investedCost} · {selectedDetails.tower.kills} 殺 /{' '}
                    {Math.round(selectedDetails.tower.totalDamage)} 傷
                  </span>
                </div>
              </div>
            );
          })()}

          <div className="tower-action-row">
            {selectedDetails.upgradeCost !== null ? (
              <button
                type="button"
                className="btn-primary"
                disabled={
                  selectedDetails.tower.buildState !== 'active' ||
                  hud.cash < selectedDetails.upgradeCost ||
                  hud.phase !== 'playing'
                }
                onClick={() => handleUpgradeTower()}
              >
                <ArrowUpCircle size={16} aria-hidden="true" />
                <span>
                  升級 Lv.{selectedDetails.tower.levelIndex + 2}（${selectedDetails.upgradeCost}）
                </span>
              </button>
            ) : (
              <div className="max-level-badge">已達最高等級 Lv.5</div>
            )}

            <button
              type="button"
              className="btn-danger"
              disabled={hud.phase !== 'playing'}
              onClick={() => sellSelectedTowerAction()}
            >
              <Trash2 size={15} aria-hidden="true" />
              <span>出售 +${selectedDetails.sellRefund}</span>
            </button>
          </div>
        </section>
      )}

      {previewWave && (!isOverlayMode || (!hasSelection && !isLandscapeCompact)) && (
        <section className={`panel-card wave-preview-card ${isOverlayMode ? 'is-slim-wave-bar' : ''}`}>
          <h3 className="panel-subtitle">
            {hud.currentWave >= hud.totalWaves
              ? `最終波次（W${previewWave.wave}）`
              : `下一波：W${previewWave.wave}/${hud.totalWaves}`}
          </h3>
          <div className="wave-enemy-list">
            {Array.from(waveEnemyCounts.entries()).map(([eid, count]) => {
              const enemy = catalog.enemiesById.get(eid);
              if (!enemy) return null;
              const spriteUrl = spriteManifest?.mutants[String(eid)]?.[0];
              return (
                <div key={eid} className="wave-enemy-chip">
                  {spriteUrl ? (
                    <img src={spriteUrl} alt={enemy.name} className="mini-mutant-icon" />
                  ) : (
                    <span className={`layer-dot layer-${enemy.layer}`} />
                  )}
                  <span className="enemy-name">
                    {enemy.name_zh || enemy.name}
                  </span>
                  <span className="enemy-count">×{count}</span>
                  <span className="enemy-hp">HP {enemy.hp}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </aside>
  );
}
