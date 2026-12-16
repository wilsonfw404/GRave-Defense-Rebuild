import {
  AlertTriangle,
  ArrowUpCircle,
  BookMarked,
  ChevronDown,
  Crosshair,
  DollarSign,
  Eye,
  Flame,
  Info,
  Keyboard,
  ListOrdered,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  distanceSq,
  getAvailableTowerIdsForMap,
  getBoostedCooldownMs,
  getEffectiveTowerLevelIndex,
  getTowerDps,
  getTowerEffectRadius,
  getTowerLevelData,
  getTowerSecondaryDamage,
  getTowerVisualTier,
  summarizeWaveEnemyCounts,
} from '../engine/rules/sharedRules.ts';
import type { EnemyTemplate } from '../engine/types.ts';
import { getTowerBuildRemainingMs } from '../engine/simulation.ts';
import { useViewportMode } from '../hooks/useViewportMode.ts';
import { getSelectedTowerDetails, useGameStore } from '../store/useGameStore.ts';
import {
  formatTargetLayer,
  getEnemyDisplayName,
  getMapDescription,
  getTowerDisplayName,
  isChineseLang,
  localizeEngineMessage,
  pickLang,
} from '../utils/i18n.ts';
import { getTowerClassLabel } from '../utils/wikiI18n.ts';
import { collectWaveThreatBadges, getEnemyThreatBadges } from '../utils/tacticalMeta.ts';

function getTargetShapeSymbol(targeting: string): string {
  if (targeting === 'ground_and_air') return '◆';
  if (targeting === 'air') return '▲';
  return '■';
}

type BuildTowerFilter = 'all' | 'ground' | 'air' | 'support';

function isSupportTowerClass(towerClass: string): boolean {
  return (
    towerClass === 'PowerTower' ||
    towerClass === 'MoneyTower' ||
    towerClass === 'Net' ||
    towerClass === 'Slow' ||
    towerClass === 'RangeSlow'
  );
}

function getToastTone(message: string): 'info' | 'success' | 'error' {
  if (
    message.includes('自動暫停') ||
    message.includes('自动暂停') ||
    message.includes('Auto-paused') ||
    message.includes('目前沒有可立即升級') ||
    message.includes('当前没有可立即升级') ||
    message.includes('No towers are currently upgradeable')
  ) {
    return 'info';
  }
  if (
    message.includes('拾取') ||
    message.includes('獲得') ||
    message.includes('获得') ||
    message.includes('Collected') ||
    message.includes('+')
  ) {
    return 'success';
  }
  return 'error';
}

export function InspectorPanel({
  isFullscreen = false,
  upgradeableCount = 0,
  onCycleUpgradeableTower,
  onRequestSellTower,
  onOpenWaves,
}: {
  isFullscreen?: boolean;
  upgradeableCount?: number;
  onCycleUpgradeableTower?: () => void;
  onRequestSellTower?: () => void;
  onOpenWaves?: () => void;
}) {
  const catalog = useGameStore((s) => s.catalog);
  const storyData = useGameStore((s) => s.storyData);
  const spriteManifest = useGameStore((s) => s.spriteManifest);
  const progress = useGameStore((s) => s.progress);
  const engineState = useGameStore((s) => s.engineState);
  const hud = useGameStore((s) => s.hud);
  const lastToast = useGameStore((s) => s.lastToast);
  const clearToast = useGameStore((s) => s.clearToast);
  const previewBuildTowerId = useGameStore((s) => s.previewBuildTowerId);
  const previewWaveHover = useGameStore((s) => s.previewWaveHover);
  const previewWavePinned = useGameStore((s) => s.previewWavePinned);
  const buildTowerAction = useGameStore((s) => s.buildTowerAction);
  const upgradeSelectedTowerAction = useGameStore((s) => s.upgradeSelectedTowerAction);
  const sellSelectedTowerAction = useGameStore((s) => s.sellSelectedTowerAction);
  const selectSlotAction = useGameStore((s) => s.selectSlotAction);
  const setPreviewBuildTowerId = useGameStore((s) => s.setPreviewBuildTowerId);
  const setPreviewWaveHover = useGameStore((s) => s.setPreviewWaveHover);
  const togglePreviewWavePinned = useGameStore((s) => s.togglePreviewWavePinned);
  const { isCompactViewport, isLandscapeCompact } = useViewportMode();
  const lastPointerTypeRef = useRef<string>('mouse');
  const [buildFilter, setBuildFilter] = useState<BuildTowerFilter>('all');

  useEffect(() => {
    setBuildFilter('all');
  }, [hud?.mapId, hud?.sandboxUnlockAllTowers]);

  if (!catalog || !hud) return null;

  const map = catalog.mapsById.get(hud.mapId);
  if (!map) return null;

  const lang = progress.language;
  const isZh = isChineseLang(lang);
  const isOverlayMode = isFullscreen || isCompactViewport;
  const hasSelection = hud.selectedSlotIndex !== null;

  const handleBuildTower = (slotIndex: number, tid: number) => {
    const res = buildTowerAction(slotIndex, tid);
    if (res.ok && isOverlayMode) {
      selectSlotAction(null);
    }
  };

  const handleBuildCardClick = (slotIndex: number, tid: number, affordable: boolean) => {
    const isTouch = lastPointerTypeRef.current === 'touch';
    if (isTouch && previewBuildTowerId !== tid) {
      setPreviewBuildTowerId(tid);
      return;
    }
    if (!affordable || hud.phase !== 'playing') {
      if (isTouch) setPreviewBuildTowerId(tid);
      return;
    }
    handleBuildTower(slotIndex, tid);
  };

  const handleUpgradeTower = () => {
    const res = upgradeSelectedTowerAction();
    if (res.ok && isOverlayMode) {
      selectSlotAction(null);
    }
  };

  const handleSellTower = () => {
    if (onRequestSellTower) {
      onRequestSellTower();
    } else {
      sellSelectedTowerAction();
    }
  };

  const selectedDetails = getSelectedTowerDetails(catalog, map, hud);
  const availableTowerIds = getAvailableTowerIdsForMap(map, hud.sandboxUnlockAllTowers);
  const mapStory = storyData?.maps[String(map.numeric_id)];
  const missionDesc = getMapDescription(map, mapStory, lang);

  const previewWaveNumber =
    hud.nextWaveNumber ??
    (hud.totalWaves > 0 ? Math.min(hud.totalWaves, hud.currentWave + 1) : null);
  const previewWave =
    (previewWaveNumber !== null
      ? map.waves.find((w) => w.wave === previewWaveNumber)
      : undefined) ?? map.waves[map.waves.length - 1];

  const waveEnemyEntries: Array<{ enemyId: number; count: number }> =
    hud.nextWaveEnemyCounts.length > 0
      ? hud.nextWaveEnemyCounts
      : previewWave
        ? summarizeWaveEnemyCounts(previewWave)
        : [];

  const waveEnemies = waveEnemyEntries
    .map((entry) => catalog.enemiesById.get(entry.enemyId))
    .filter((e): e is EnemyTemplate => Boolean(e));
  const waveThreatBadges = collectWaveThreatBadges(waveEnemies, lang);
  const wavePathCount =
    hud.nextWavePathIds.length > 0
      ? hud.nextWavePathIds.length
      : previewWave?.path_ids.length ?? 0;
  const isWavePreviewActive = previewWaveHover || previewWavePinned;

  // 計算建塔預覽的光環／增益即時提示
  let previewSynergyHint: string | null = null;
  if (
    hud.selectedSlotIndex !== null &&
    !selectedDetails &&
    previewBuildTowerId !== null &&
    engineState
  ) {
    const slotPos = map.tower_slots[hud.selectedSlotIndex];
    const previewTpl = catalog.towersById.get(previewBuildTowerId);
    if (slotPos && previewTpl) {
      const [sx, sy] = slotPos;
      const lv1 = getTowerLevelData(previewTpl, 0);
      if (previewTpl.tower_class === 'PowerTower') {
        const covered = engineState.towers.filter(
          (t) => distanceSq(sx, sy, t.x, t.y) <= lv1.range * lv1.range,
        ).length;
        previewSynergyHint =
          covered > 0
            ? pickLang(
                lang,
                `光環覆蓋 ${covered} 座相鄰砲塔（+${lv1.damage}% 傷害／+${lv1.splash_radius ?? lv1.damage}% 攻速）`,
                `光环覆盖 ${covered} 座相邻炮塔（+${lv1.damage}% 伤害／+${lv1.splash_radius ?? lv1.damage}% 攻速）`,
                `Aura covers ${covered} adjacent tower${covered > 1 ? 's' : ''} (+${lv1.damage}% DMG / +${lv1.splash_radius ?? lv1.damage}% ROF)`,
              )
            : pickLang(
                lang,
                `光環半徑 ${lv1.range}px（目前範圍內尚無相鄰砲塔）`,
                `光环半径 ${lv1.range}px（当前范围内尚无相邻炮塔）`,
                `Aura radius ${lv1.range}px (no adjacent towers in range yet)`,
              );
      } else if (previewTpl.tower_class === 'MoneyTower') {
        const covered = engineState.towers.filter(
          (t) => distanceSq(sx, sy, t.x, t.y) <= lv1.range * lv1.range,
        ).length;
        previewSynergyHint =
          covered > 0
            ? pickLang(
                lang,
                `增金範圍涵蓋 ${covered} 座相鄰砲塔（範圍內擊殺 +${lv1.damage}% 金幣）`,
                `增金范围涵盖 ${covered} 座相邻炮塔（范围内击杀 +${lv1.damage}% 金币）`,
                `Bonus gold radius covers ${covered} nearby tower${covered > 1 ? 's' : ''} (+${lv1.damage}% bounty)`,
              )
            : pickLang(
                lang,
                `增金半徑 ${lv1.range}px（範圍內擊殺 +${lv1.damage}% 金幣）`,
                `增金半径 ${lv1.range}px（范围内击杀 +${lv1.damage}% 金币）`,
                `Bonus gold radius ${lv1.range}px (+${lv1.damage}% kill bounty)`,
              );
      } else {
        const boostersInRange = engineState.towers.filter((b) => {
          const bTpl = catalog.towersById.get(b.templateId);
          if (!bTpl || bTpl.tower_class !== 'PowerTower') return false;
          const bLv = getTowerLevelData(bTpl, b.levelIndex);
          return distanceSq(b.x, b.y, sx, sy) <= bLv.range * bLv.range;
        });
        if (boostersInRange.length > 0) {
          previewSynergyHint = pickLang(
            lang,
            `此槽位受 ${boostersInRange.length} 座助推器光環增益覆蓋`,
            `此槽位受 ${boostersInRange.length} 座助推器光环增益覆盖`,
            `This slot is buffed by ${boostersInRange.length} adjacent Booster aura${boostersInRange.length > 1 ? 's' : ''}`,
          );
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

  const localizedToast = lastToast ? localizeEngineMessage(lastToast, lang) : null;
  const toastTone = localizedToast ? getToastTone(localizedToast) : 'error';

  const showBuildFilters = availableTowerIds.length > 4;
  const buildTowerEntries = availableTowerIds
    .map((tid, idx) => ({ tid, idx, tpl: catalog.towersById.get(tid) }))
    .filter((entry): entry is { tid: number; idx: number; tpl: NonNullable<typeof entry.tpl> } =>
      Boolean(entry.tpl),
    );

  const filterCounts = showBuildFilters
    ? {
        all: buildTowerEntries.length,
        ground: buildTowerEntries.filter(
          (e) => e.tpl.targeting === 'ground' || e.tpl.targeting === 'ground_and_air',
        ).length,
        air: buildTowerEntries.filter(
          (e) => e.tpl.targeting === 'air' || e.tpl.targeting === 'ground_and_air',
        ).length,
        support: buildTowerEntries.filter((e) => isSupportTowerClass(e.tpl.tower_class)).length,
      }
    : null;

  const visibleBuildEntries = showBuildFilters
    ? buildTowerEntries.filter(({ tpl }) => {
        if (buildFilter === 'ground') {
          return tpl.targeting === 'ground' || tpl.targeting === 'ground_and_air';
        }
        if (buildFilter === 'air') {
          return tpl.targeting === 'air' || tpl.targeting === 'ground_and_air';
        }
        if (buildFilter === 'support') {
          return isSupportTowerClass(tpl.tower_class);
        }
        return true;
      })
    : buildTowerEntries;

  const wavePreviewSection =
    waveEnemyEntries.length > 0 && (!isOverlayMode || (!hasSelection && !isLandscapeCompact)) ? (
      <section
        className={`panel-card wave-preview-card ${isOverlayMode ? 'is-slim-wave-bar' : ''} ${isWavePreviewActive ? 'is-previewing' : ''}`}
        onMouseEnter={() => setPreviewWaveHover(true)}
        onMouseLeave={() => setPreviewWaveHover(false)}
        onClick={() => togglePreviewWavePinned()}
      >
        <div className="wave-preview-head">
          <h3 className="panel-subtitle">
            {hud.currentWave >= hud.totalWaves
              ? pickLang(
                  lang,
                  `最終波次（W${previewWaveNumber ?? previewWave?.wave ?? hud.totalWaves}）`,
                  `最终波次（W${previewWaveNumber ?? previewWave?.wave ?? hud.totalWaves}）`,
                  `Final Wave (W${previewWaveNumber ?? previewWave?.wave ?? hud.totalWaves})`,
                )
              : pickLang(
                  lang,
                  `下一波：W${previewWaveNumber ?? previewWave?.wave ?? hud.currentWave + 1}/${hud.totalWaves}`,
                  `下一波：W${previewWaveNumber ?? previewWave?.wave ?? hud.currentWave + 1}/${hud.totalWaves}`,
                  `Next: W${previewWaveNumber ?? previewWave?.wave ?? hud.currentWave + 1}/${hud.totalWaves}`,
                )}
          </h3>
          <div className="wave-preview-actions">
            {onOpenWaves && (
              <button
                type="button"
                className="wave-preview-toggle"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenWaves();
                }}
                title={pickLang(
                  lang,
                  '展開檢視本關卡所有波次與怪物明細',
                  '展开查看本关卡所有波次与怪物明细',
                  'View all waves and enemy breakdown for this map',
                )}
              >
                <ListOrdered size={13} aria-hidden="true" />
                <span>{pickLang(lang, '全波次', '全波次', 'All Waves')}</span>
              </button>
            )}
            <button
              type="button"
              className={`wave-preview-toggle ${previewWavePinned ? 'is-pinned' : ''}`}
              aria-pressed={previewWavePinned}
              onClick={(e) => {
                e.stopPropagation();
                togglePreviewWavePinned();
              }}
              title={pickLang(
                lang,
                '點擊切換鎖定預覽下一波進攻路徑與出怪口',
                '点击切换锁定预览下一波进攻路径与出怪口',
                'Click to toggle pinned next wave path preview',
              )}
            >
              <Eye size={13} aria-hidden="true" />
              <span>
                {previewWavePinned
                  ? pickLang(lang, '已鎖定路徑', '已锁定路径', 'Path Pinned')
                  : wavePathCount > 1
                    ? pickLang(lang, `${wavePathCount} 條路徑`, `${wavePathCount} 条路径`, `${wavePathCount} Paths`)
                    : pickLang(lang, '預覽路徑', '预览路径', 'Preview Path')}
              </span>
            </button>
          </div>
        </div>

        {waveThreatBadges.length > 0 && (
          <div
            className="wave-threat-summary"
            aria-label={pickLang(lang, '下一波威脅警示', '下一波威胁警示', 'Upcoming wave threat alerts')}
          >
            <AlertTriangle size={13} className="threat-summary-icon" aria-hidden="true" />
            {waveThreatBadges.map((badge) => (
              <span
                key={badge.id}
                className={`threat-badge threat-${badge.tone}`}
                title={badge.description}
              >
                <span aria-hidden="true">{badge.symbol}</span>{' '}
                {isOverlayMode ? badge.shortLabel : badge.label}
              </span>
            ))}
          </div>
        )}

        <div className="wave-enemy-list">
          {waveEnemyEntries.map(({ enemyId: eid, count }) => {
            const enemy = catalog.enemiesById.get(eid);
            if (!enemy) return null;
            const spriteUrl = spriteManifest?.mutants[String(eid)]?.[0];
            const enemyBadges = getEnemyThreatBadges(enemy, lang);
            const enemyName = getEnemyDisplayName(enemy, lang);
            return (
              <div key={eid} className="wave-enemy-chip">
                {spriteUrl ? (
                  <img src={spriteUrl} alt={enemyName} className="mini-mutant-icon" />
                ) : (
                  <span
                    className={`layer-shape layer-${enemy.layer}`}
                    aria-label={enemy.layer === 'air' ? 'Air' : 'Ground'}
                  >
                    {enemy.layer === 'air' ? '▲' : '■'}
                  </span>
                )}
                <div className="wave-enemy-main">
                  <span className="enemy-name">{enemyName}</span>
                  {!isOverlayMode && enemyBadges.length > 0 && (
                    <div className="enemy-threat-row">
                      {enemyBadges.map((badge) => (
                        <span
                          key={badge.id}
                          className={`threat-badge threat-${badge.tone}`}
                          title={badge.description}
                        >
                          <span aria-hidden="true">{badge.symbol}</span> {badge.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <span className="enemy-count">×{count}</span>
                <span className="enemy-hp">HP {enemy.hp}</span>
              </div>
            );
          })}
        </div>
      </section>
    ) : null;

  return (
    <aside
      className={panelClasses}
      aria-label={pickLang(lang, '戰場操作與資訊面板', '战场操作与信息面板', 'Battlefield controls and info panel')}
    >
      {localizedToast && (
        <div
          className={`toast-banner ${toastTone === 'info' ? 'is-info' : toastTone === 'success' ? 'is-success' : ''}`}
          role="status"
        >
          {toastTone === 'info' ? (
            <Info size={15} aria-hidden="true" />
          ) : (
            <ShieldAlert size={15} aria-hidden="true" />
          )}
          <span>{localizedToast}</span>
          <button
            type="button"
            className="toast-dismiss-btn"
            onClick={clearToast}
            aria-label={pickLang(lang, '關閉提示', '关闭提示', 'Dismiss notice')}
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      {!hasSelection && !isOverlayMode && (
        <>
          {upgradeableCount > 0 && onCycleUpgradeableTower && hud.phase === 'playing' && (
            <button
              type="button"
              className="upgrade-radar-card"
              onClick={onCycleUpgradeableTower}
            >
              <div className="upgrade-radar-main">
                <span className="upgrade-radar-icon" aria-hidden="true">
                  <ArrowUpCircle size={17} />
                </span>
                <div>
                  <div className="upgrade-radar-title">
                    {pickLang(
                      lang,
                      `${upgradeableCount} 座砲塔可立即升級`,
                      `${upgradeableCount} 座炮塔可立即升级`,
                      `${upgradeableCount} Tower${upgradeableCount > 1 ? 's' : ''} Ready to Upgrade`,
                    )}
                  </div>
                  <div className="upgrade-radar-sub">
                    {pickLang(
                      lang,
                      '點擊快速選取，或按 Tab 鍵依序巡檢',
                      '点击快速选取，或按 Tab 键依次巡检',
                      'Click to focus, or press Tab to cycle',
                    )}
                  </div>
                </div>
              </div>
              <kbd>Tab</kbd>
            </button>
          )}

          {wavePreviewSection}

          {missionDesc && (
            <details className="inspector-accordion" open>
              <summary className="inspector-accordion-summary">
                <span className="inspector-accordion-title">
                  <BookMarked size={14} aria-hidden="true" />
                  {pickLang(lang, '戰場劇情簡報', '战场剧情简报', 'Mission Briefing')}
                </span>
                <ChevronDown size={15} className="inspector-accordion-chevron" aria-hidden="true" />
              </summary>
              <div className="inspector-accordion-body">
                <p className="story-prose story-prose-compact">{missionDesc}</p>
              </div>
            </details>
          )}

          <details className="inspector-accordion">
            <summary className="inspector-accordion-summary">
              <span className="inspector-accordion-title">
                <Keyboard size={14} aria-hidden="true" />
                {pickLang(lang, '操作導引與快捷鍵', '操作导引与快捷键', 'Controls & Hotkeys')}
              </span>
              <ChevronDown size={15} className="inspector-accordion-chevron" aria-hidden="true" />
            </summary>
            <div className="inspector-accordion-body">
              <p className="panel-desc">
                {lang === 'zh-TW' ? (
                  <>
                    點擊戰場上的 <strong>32×32</strong> 建築基座即可建塔；怪物掉落的黃金／炸藥／冷凍方塊等道具請
                    <strong>直接點擊拾取</strong>！
                  </>
                ) : lang === 'zh-CN' ? (
                  <>
                    点击战场上的 <strong>32×32</strong> 建筑基座即可建塔；怪物掉落的黄金／炸药／冷冻方块等道具请
                    <strong>直接点击拾取</strong>！
                  </>
                ) : (
                  <>
                    Click any <strong>32×32</strong> build slot to deploy a tower. Click dropped Gold,
                    Dynamite, or Freezing Cubes on the map to <strong>collect them directly</strong>!
                  </>
                )}
              </p>
              <div className="shortcut-grid">
                <div>
                  <kbd>1</kbd>–<kbd>9</kbd> {pickLang(lang, '快速建塔', '快速建塔', 'Quick build')}
                </div>
                <div>
                  <kbd>Tab</kbd> {pickLang(lang, '輪選可升級塔', '轮选可升级塔', 'Cycle upgradeable')}
                </div>
                <div>
                  <kbd>U</kbd> {pickLang(lang, '升級砲塔', '升级炮塔', 'Upgrade tower')}
                </div>
                <div>
                  <kbd>S</kbd> {pickLang(lang, '出售砲塔', '出售炮塔', 'Sell tower')}
                </div>
                <div>
                  <kbd>N</kbd> {pickLang(lang, '提前下一波', '提前下一波', 'Next wave')}
                </div>
                <div>
                  <kbd>+</kbd>/<kbd>-</kbd> {pickLang(lang, '縮放與平移', '缩放与平移', 'Zoom & WASD pan')}
                </div>
                <div>
                  <kbd>F</kbd> {pickLang(lang, '切換全螢幕', '切换全屏', 'Fullscreen')}
                </div>
                <div>
                  <kbd>M</kbd> {pickLang(lang, '暫停選單', '暂停菜单', 'Pause menu')}
                </div>
              </div>
            </div>
          </details>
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
              {pickLang(
                lang,
                `建造砲塔（槽位 #${hud.selectedSlotIndex + 1}）`,
                `建造炮塔（槽位 #${hud.selectedSlotIndex + 1}）`,
                `Build Tower (Slot #${hud.selectedSlotIndex + 1})`,
              )}
            </h2>
            <button
              type="button"
              className="btn-ghost-sm btn-close-context"
              onClick={() => selectSlotAction(null)}
              aria-label={pickLang(lang, '關閉建塔面板', '关闭建塔面板', 'Close build panel')}
            >
              <X size={15} aria-hidden="true" />
              <span>{pickLang(lang, '關閉', '关闭', 'Close')}</span>
            </button>
          </div>
          <div className="slot-coord">
            {pickLang(
              lang,
              `座標：(${map.tower_slots[hud.selectedSlotIndex]?.[0]}, ${map.tower_slots[hud.selectedSlotIndex]?.[1]}) · 可建 ${availableTowerIds.length} 種 · 懸停預覽射程`,
              `坐标：(${map.tower_slots[hud.selectedSlotIndex]?.[0]}, ${map.tower_slots[hud.selectedSlotIndex]?.[1]}) · 可建 ${availableTowerIds.length} 种 · 悬停预览射程`,
              `Pos: (${map.tower_slots[hud.selectedSlotIndex]?.[0]}, ${map.tower_slots[hud.selectedSlotIndex]?.[1]}) · ${availableTowerIds.length} available · Hover to preview range`,
            )}
          </div>

          {previewSynergyHint && (
            <div className="preview-synergy-banner" role="status">
              <Sparkles size={14} aria-hidden="true" />
              <span>{previewSynergyHint}</span>
            </div>
          )}

          {showBuildFilters && filterCounts && (
            <div
              className="tower-filter-strip"
              role="group"
              aria-label={pickLang(lang, '依目標類型篩選砲塔', '按目标类型筛选炮塔', 'Filter towers by role')}
            >
              {(
                [
                  {
                    id: 'all' as const,
                    label: pickLang(lang, '全部', '全部', 'All'),
                    count: filterCounts.all,
                  },
                  {
                    id: 'ground' as const,
                    label: pickLang(lang, '■ 對地', '■ 对地', '■ Ground'),
                    count: filterCounts.ground,
                  },
                  {
                    id: 'air' as const,
                    label: pickLang(lang, '▲ 對空', '▲ 对空', '▲ Air'),
                    count: filterCounts.air,
                  },
                  {
                    id: 'support' as const,
                    label: pickLang(lang, '✦ 輔助', '✦ 辅助', '✦ Support'),
                    count: filterCounts.support,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`tower-filter-pill ${buildFilter === tab.id ? 'is-active' : ''}`}
                  aria-pressed={buildFilter === tab.id}
                  onClick={() => setBuildFilter(tab.id)}
                >
                  <span>{tab.label}</span>
                  <span className="tower-filter-count">{tab.count}</span>
                </button>
              ))}
            </div>
          )}

          <div
            className={`tower-build-list ${availableTowerIds.length > 4 || isOverlayMode ? 'is-compact-grid' : ''}`}
            onMouseLeave={() => setPreviewBuildTowerId(null)}
          >
            {visibleBuildEntries.map(({ tid, idx, tpl }) => {
              const lv1 = tpl.levels[0];
              const affordable = hud.cash >= lv1.cost;
              const shortfall = Math.max(0, lv1.cost - hud.cash);
              const dps = getTowerDps(lv1);
              const iconUrl = spriteManifest?.towers[String(tid)]?.icons[0];
              const isCompact = availableTowerIds.length > 4 || isOverlayMode;
              const isPreviewing = previewBuildTowerId === tid;
              const isTouchPreviewConfirm =
                isPreviewing &&
                lastPointerTypeRef.current === 'touch' &&
                affordable &&
                hud.phase === 'playing';
              const displayName = getTowerDisplayName(tpl, lang);
              const classLabel = getTowerClassLabel(tpl.tower_class, lang);
              const targetLabel = `${getTargetShapeSymbol(tpl.targeting)} ${formatTargetLayer(tpl.targeting, lang)}`;

              return (
                <button
                  key={tid}
                  type="button"
                  className={`tower-build-card ${isCompact ? 'is-compact' : ''} ${affordable ? '' : 'is-disabled'} ${isPreviewing ? 'is-previewing' : ''}`}
                  aria-disabled={!affordable || hud.phase !== 'playing'}
                  onPointerDown={(e) => {
                    lastPointerTypeRef.current = e.pointerType;
                  }}
                  onMouseEnter={() => setPreviewBuildTowerId(tid)}
                  onFocus={() => setPreviewBuildTowerId(tid)}
                  onBlur={() => {
                    if (useGameStore.getState().previewBuildTowerId === tid) {
                      setPreviewBuildTowerId(null);
                    }
                  }}
                  onClick={() => handleBuildCardClick(hud.selectedSlotIndex!, tid, affordable)}
                  title={`${displayName}${isZh ? ` (${tpl.name})` : ''} · ${classLabel} · ${targetLabel}`}
                >
                  <div className="tower-card-head">
                    <div className="tower-card-title-wrap">
                      {idx < 9 && <span className="hotkey-badge">{idx + 1}</span>}
                      {iconUrl && (
                        <img src={iconUrl} alt={displayName} className="build-tower-icon" />
                      )}
                      {!isCompact && (
                        <div className="tower-name-block">
                          <strong>{displayName}</strong>
                          {isZh && <span className="tower-en-name"> ({tpl.name})</span>}
                        </div>
                      )}
                    </div>
                    <span className={`cost-badge ${affordable ? '' : 'too-expensive'}`}>
                      {isTouchPreviewConfirm
                        ? pickLang(lang, `建造 $${lv1.cost}`, `建造 $${lv1.cost}`, `Build $${lv1.cost}`)
                        : `$${lv1.cost}`}
                      {!affordable && shortfall > 0 && !isCompact && (
                        <span className="card-shortfall">(-${shortfall})</span>
                      )}
                    </span>
                  </div>
                  {isCompact && (
                    <div className="tower-name-block">
                      <strong>{displayName}</strong>
                    </div>
                  )}
                  {!isCompact && (
                    <div className="tower-card-meta">
                      <span>{classLabel}</span>
                      <span>· {targetLabel}</span>
                      {lv1.splash_radius ? (
                        <span>
                          · {pickLang(lang, `濺射 ${lv1.splash_radius}px`, `溅射 ${lv1.splash_radius}px`, `Splash ${lv1.splash_radius}px`)}
                        </span>
                      ) : null}
                    </div>
                  )}
                  <div className="tower-card-stats">
                    <span>{pickLang(lang, `傷 ${lv1.damage}`, `伤 ${lv1.damage}`, `DMG ${lv1.damage}`)}</span>
                    <span>{pickLang(lang, `距 ${lv1.range}`, `距 ${lv1.range}`, `RNG ${lv1.range}`)}</span>
                    <span>DPS {dps.toFixed(0)}</span>
                    {isCompact && <span>{targetLabel}</span>}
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
                const icons =
                  spriteManifest?.towers[String(selectedDetails.template.numeric_id)]?.icons;
                const tier = getTowerVisualTier(selectedDetails.tower.levelIndex);
                const iconUrl = icons?.[tier] ?? icons?.[0];
                return iconUrl ? (
                  <img
                    src={iconUrl}
                    alt={getTowerDisplayName(selectedDetails.template, lang)}
                    className="inspector-tower-icon"
                  />
                ) : null;
              })()}
              <div>
                <h2 className="panel-title">
                  {getTowerDisplayName(selectedDetails.template, lang)}
                </h2>
                <div className="slot-coord">
                  {isZh ? `${selectedDetails.template.name} · ` : ''}
                  {getTowerClassLabel(selectedDetails.template.tower_class, lang)} ·{' '}
                  {getTargetShapeSymbol(selectedDetails.template.targeting)}{' '}
                  {formatTargetLayer(selectedDetails.template.targeting, lang)}
                </div>
              </div>
            </div>
            <div className="context-head-right">
              <span className="level-pill">Lv.{selectedDetails.tower.levelIndex + 1} / 5</span>
              {isOverlayMode && (
                <button
                  type="button"
                  className="btn-ghost-sm btn-close-context"
                  onClick={() => selectSlotAction(null)}
                  aria-label={pickLang(lang, '關閉砲塔操作面板', '关闭炮塔操作面板', 'Close tower inspector')}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div
            className="level-meter-row"
            aria-label={pickLang(
              lang,
              `砲塔等級 ${selectedDetails.tower.levelIndex + 1} / 5`,
              `炮塔等级 ${selectedDetails.tower.levelIndex + 1} / 5`,
              `Tower Level ${selectedDetails.tower.levelIndex + 1} of 5`,
            )}
          >
            <div className="level-pips" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((pipIdx) => {
                const isFilled = pipIdx <= selectedDetails.tower.levelIndex;
                const isNextReady =
                  pipIdx === selectedDetails.tower.levelIndex + 1 &&
                  selectedDetails.upgradeCost !== null &&
                  hud.cash >= selectedDetails.upgradeCost &&
                  selectedDetails.tower.buildState === 'active';
                return (
                  <span
                    key={pipIdx}
                    className={`level-pip ${isFilled ? 'is-filled' : isNextReady ? 'is-next-target' : ''}`}
                  />
                );
              })}
            </div>
          </div>

          {(selectedDetails.tower.buildState !== 'active' ||
            selectedDetails.tower.damageBoostPct > 100 ||
            selectedDetails.tower.rateBoostPct > 100) && (
            <div className="tower-status-row">
              {selectedDetails.tower.buildState === 'constructing' && (
                <span className="status-badge status-m2">
                  {pickLang(lang, '建造中', '建造中', 'Building')} (
                  {(getTowerBuildRemainingMs(selectedDetails.tower, hud.elapsedMs) / 1000).toFixed(
                    1,
                  )}
                  s)
                </span>
              )}
              {selectedDetails.tower.buildState === 'upgrading' && (
                <span className="status-badge status-m2">
                  {pickLang(lang, '升級中', '升级中', 'Upgrading')} (
                  {(getTowerBuildRemainingMs(selectedDetails.tower, hud.elapsedMs) / 1000).toFixed(
                    1,
                  )}
                  s)
                </span>
              )}
              {selectedDetails.tower.buildState === 'armed' && (
                <span className="status-badge status-danger">
                  {pickLang(lang, '引信啟動中！', '引信启动中！', 'Fuse Armed!')}
                </span>
              )}
              {(selectedDetails.tower.damageBoostPct > 100 ||
                selectedDetails.tower.rateBoostPct > 100) && (
                <span className="status-badge status-done">
                  {pickLang(
                    lang,
                    `助推器 +${selectedDetails.tower.damageBoostPct - 100}% 傷 / +${selectedDetails.tower.rateBoostPct - 100}% 攻速`,
                    `助推器 +${selectedDetails.tower.damageBoostPct - 100}% 伤 / +${selectedDetails.tower.rateBoostPct - 100}% 攻速`,
                    `Booster +${selectedDetails.tower.damageBoostPct - 100}% DMG / +${selectedDetails.tower.rateBoostPct - 100}% ROF`,
                  )}
                </span>
              )}
              {selectedDetails.tower.buildState === 'locked' &&
                selectedDetails.tower.lockedUntilMs > hud.elapsedMs && (
                  <span className="status-badge status-danger">
                    {pickLang(lang, '被冰凍鎖定暫停開火！', '被冰冻锁定暂停开火！', 'Frozen / Locked!')}
                  </span>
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
            const curEffCd = getBoostedCooldownMs(
              curLv.cooldown_ms,
              selectedDetails.tower.rateBoostPct,
            );
            const nextEffCd = nextLv
              ? getBoostedCooldownMs(nextLv.cooldown_ms, selectedDetails.tower.rateBoostPct)
              : null;

            return (
              <div className="stat-diff-table">
                <div className="stat-row">
                  <span>
                    <Flame size={13} /> {pickLang(lang, '單發傷害', '单发伤害', 'Damage')}
                  </span>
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
                  <span>
                    <Crosshair size={13} /> {pickLang(lang, '射程', '射程', 'Range')}
                  </span>
                  <span>
                    <strong>{curLv.range}px</strong>
                    {nextLv && nextLv.range !== curLv.range && (
                      <span className="stat-next"> → {nextLv.range}px</span>
                    )}
                  </span>
                </div>
                <div className="stat-row">
                  <span>
                    <Zap size={13} /> {pickLang(lang, '冷卻 / DPS', '冷却 / DPS', 'Cooldown / DPS')}
                  </span>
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
                        ? pickLang(lang, '攻速加成光環', '攻速加成光环', 'Fire Rate Aura')
                        : pickLang(
                            lang,
                            `次要傷害 (${getTowerEffectRadius(curLv)}px)`,
                            `次要伤害 (${getTowerEffectRadius(curLv)}px)`,
                            `Secondary DMG (${getTowerEffectRadius(curLv)}px)`,
                          )}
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
                  <span>
                    <DollarSign size={13} /> {pickLang(lang, '累計投入 / 戰績', '累计投入 / 战绩', 'Invested / Record')}
                  </span>
                  <span>
                    ${selectedDetails.tower.investedCost} · {selectedDetails.tower.kills}{' '}
                    {pickLang(lang, '殺', '杀', 'kills')} / {Math.round(selectedDetails.tower.totalDamage)}{' '}
                    {pickLang(lang, '傷', '伤', 'DMG')}
                  </span>
                </div>
              </div>
            );
          })()}

          <div className="tower-action-row">
            {selectedDetails.upgradeCost !== null ? (
              (() => {
                const shortfall = Math.max(0, selectedDetails.upgradeCost - hud.cash);
                return (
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
                      {pickLang(
                        lang,
                        `升級 Lv.${selectedDetails.tower.levelIndex + 2}（$${selectedDetails.upgradeCost}）`,
                        `升级 Lv.${selectedDetails.tower.levelIndex + 2}（$${selectedDetails.upgradeCost}）`,
                        `Upgrade Lv.${selectedDetails.tower.levelIndex + 2} ($${selectedDetails.upgradeCost})`,
                      )}
                    </span>
                    {shortfall > 0 && (
                      <span className="upgrade-shortfall-tag">
                        {pickLang(lang, `差 $${shortfall}`, `差 $${shortfall}`, `-$${shortfall}`)}
                      </span>
                    )}
                  </button>
                );
              })()
            ) : (
              <div className="max-level-badge">
                {pickLang(lang, '已達最高等級 Lv.5', '已达最高等级 Lv.5', 'Max Level (Lv.5)')}
              </div>
            )}

            <button
              type="button"
              className="btn-danger"
              disabled={hud.phase !== 'playing'}
              onClick={handleSellTower}
            >
              <Trash2 size={15} aria-hidden="true" />
              <span>
                {pickLang(
                  lang,
                  `出售 +$${selectedDetails.sellRefund}`,
                  `出售 +$${selectedDetails.sellRefund}`,
                  `Sell +$${selectedDetails.sellRefund}`,
                )}
              </span>
            </button>
          </div>
        </section>
      )}

      {(hasSelection || isOverlayMode) && wavePreviewSection}
    </aside>
  );
}
