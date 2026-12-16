import { RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioSettingsDialog } from './components/AudioSettingsDialog.tsx';
import { CampaignDialog } from './components/CampaignDialog.tsx';
import {
  ConfirmActionDialog,
  HelpDialog,
  InGameMenuDialog,
  OutcomeDialog,
  ResumeMatchDialog,
  SaveTransferDialog,
  type ConfirmActionRequest,
} from './components/GameDialogs.tsx';
import { InspectorPanel } from './components/InspectorPanel.tsx';
import { PixiBoard, type BoardCameraHandle } from './components/PixiBoard.tsx';
import { TopBar } from './components/TopBar.tsx';
import { WavesDialog } from './components/WavesDialog.tsx';
import { WikiDialog } from './components/WikiDialog.tsx';
import {
  canUpgradeTower,
  getAvailableTowerIdsForMap,
  getTowerSellRefund,
} from './engine/rules/sharedRules.ts';
import { useFullscreen } from './hooks/useFullscreen.ts';
import { useGameStore } from './store/useGameStore.ts';
import { getDifficultyShortLabel, getTowerDisplayName, pickLang } from './utils/i18n.ts';

export function App() {
  const loading = useGameStore((s) => s.loading);
  const error = useGameStore((s) => s.error);
  const hud = useGameStore((s) => s.hud);
  const catalog = useGameStore((s) => s.catalog);
  const engineState = useGameStore((s) => s.engineState);
  const language = useGameStore((s) => s.progress.language);
  const pendingResumeSnapshot = useGameStore((s) => s.pendingResumeSnapshot);
  const swUpdateAvailable = useGameStore((s) => s.swUpdateAvailable);
  const applySwUpdateAction = useGameStore((s) => s.applySwUpdateAction);
  const initData = useGameStore((s) => s.initData);
  const [helpOpen, setHelpOpen] = useState(false);
  const [wikiOpen, setWikiOpen] = useState(false);
  const [wavesOpen, setWavesOpen] = useState(false);
  const [campaignOpen, setCampaignOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [saveTransferOpen, setSaveTransferOpen] = useState(false);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmActionRequest | null>(null);
  const pausedBeforeConfirmRef = useRef(false);
  const cameraHandleRef = useRef<BoardCameraHandle | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const { isFullscreen, isTheaterMode, toggleFullscreen, exitFullscreen } = useFullscreen(shellRef);

  const openConfirmAction = useCallback((req: ConfirmActionRequest) => {
    const store = useGameStore.getState();
    pausedBeforeConfirmRef.current = Boolean(store.engineState?.paused);
    store.setPausedAction(true);
    setConfirmAction(req);
  }, []);

  const closeConfirmAction = useCallback((resumeIfNeeded: boolean) => {
    setConfirmAction(null);
    if (resumeIfNeeded && !pausedBeforeConfirmRef.current) {
      useGameStore.getState().setPausedAction(false);
    }
  }, []);

  const handleRequestRestart = useCallback(() => {
    const store = useGameStore.getState();
    const currentHud = store.hud;
    if (!currentHud) return;
    const lang = store.progress.language;
    const inProgress =
      currentHud.phase === 'playing' &&
      (currentHud.currentWave > 0 || currentHud.towerCount > 0 || currentHud.elapsedMs > 5000);
    if (store.progress.confirmDangerousActions && inProgress) {
      const hpPct =
        currentHud.maxLivesHp > 0
          ? Math.round((currentHud.livesHp / currentHud.maxLivesHp) * 100)
          : 0;
      openConfirmAction({
        title: pickLang(lang, '確認重新開始關卡', '确认重新开始关卡', 'Confirm Restart Map'),
        message: pickLang(
          lang,
          '目前戰局尚未結束，重新開始將清空所有已建砲塔與波次進度。',
          '当前战局尚未结束，重新开始将清空所有已建炮塔与波次进度。',
          'This match is still in progress. Restarting will clear all towers and wave progress.',
        ),
        detail: pickLang(
          lang,
          `目前進度：第 ${currentHud.currentWave}/${currentHud.totalWaves} 波 · 基地 HP ${Math.ceil(currentHud.livesHp)}/${currentHud.maxLivesHp}（${hpPct}%） · 已建 ${currentHud.towerCount} 座砲塔`,
          `当前进度：第 ${currentHud.currentWave}/${currentHud.totalWaves} 波 · 基地 HP ${Math.ceil(currentHud.livesHp)}/${currentHud.maxLivesHp}（${hpPct}%） · 已建 ${currentHud.towerCount} 座炮塔`,
          `Progress: Wave ${currentHud.currentWave}/${currentHud.totalWaves} · Vault HP ${Math.ceil(currentHud.livesHp)}/${currentHud.maxLivesHp} (${hpPct}%) · ${currentHud.towerCount} towers`,
        ),
        confirmLabel: pickLang(lang, '確定重新開始', '确定重新开始', 'Restart Map'),
        tone: 'danger',
        onConfirm: () => store.restartMatch(),
      });
      return;
    }
    store.restartMatch();
  }, [openConfirmAction]);

  const handleRequestChangeDifficulty = useCallback(
    (difficultyIndex: number) => {
      const store = useGameStore.getState();
      const currentHud = store.hud;
      const catalog = store.catalog;
      if (!currentHud || !catalog || currentHud.difficultyIndex === difficultyIndex) return;
      const lang = store.progress.language;
      const map = catalog.mapsById.get(currentHud.mapId);
      const rawDiffName =
        map?.difficulty_multipliers.levels[difficultyIndex] ?? `Difficulty ${difficultyIndex}`;
      const diffName = getDifficultyShortLabel(rawDiffName, lang);
      const inProgress =
        currentHud.phase === 'playing' &&
        (currentHud.currentWave > 0 || currentHud.towerCount > 0 || currentHud.elapsedMs > 5000);
      if (store.progress.confirmDangerousActions && inProgress) {
        openConfirmAction({
          title: pickLang(lang, '確認切換難度', '确认切换难度', 'Confirm Difficulty Change'),
          message: pickLang(
            lang,
            `切換難度至「${diffName}」將會重置目前戰局並重新開局，確定要切換嗎？`,
            `切换难度至“${diffName}”将会重置当前战局并重新开局，确定要切换吗？`,
            `Switching difficulty to "${diffName}" will reset the current match. Continue?`,
          ),
          detail: pickLang(
            lang,
            `目前進度：第 ${currentHud.currentWave}/${currentHud.totalWaves} 波 · 已建 ${currentHud.towerCount} 座砲塔`,
            `当前进度：第 ${currentHud.currentWave}/${currentHud.totalWaves} 波 · 已建 ${currentHud.towerCount} 座炮塔`,
            `Progress: Wave ${currentHud.currentWave}/${currentHud.totalWaves} · ${currentHud.towerCount} towers`,
          ),
          confirmLabel: pickLang(
            lang,
            `切換為 ${diffName}`,
            `切换为 ${diffName}`,
            `Switch to ${diffName}`,
          ),
          tone: 'warn',
          onConfirm: () => store.restartMatch({ difficultyIndex }),
        });
        return;
      }
      store.restartMatch({ difficultyIndex });
    },
    [openConfirmAction],
  );

  const handleRequestToggleMode = useCallback(() => {
    const store = useGameStore.getState();
    const currentHud = store.hud;
    if (!currentHud) return;
    const lang = store.progress.language;
    const nextMode = currentHud.mode === 'survival' ? 'campaign' : 'survival';
    const nextLabel =
      nextMode === 'survival'
        ? pickLang(lang, '無盡生存模式', '无尽生存模式', 'Survival Mode')
        : pickLang(lang, '戰役模式', '战役模式', 'Campaign Mode');
    const inProgress =
      currentHud.phase === 'playing' &&
      (currentHud.currentWave > 0 || currentHud.towerCount > 0 || currentHud.elapsedMs > 5000);
    if (store.progress.confirmDangerousActions && inProgress) {
      openConfirmAction({
        title: pickLang(lang, '確認切換遊戲模式', '确认切换游戏模式', 'Confirm Mode Switch'),
        message: pickLang(
          lang,
          `切換為「${nextLabel}」將會重置目前戰局並重新開局，確定要切換嗎？`,
          `切换为“${nextLabel}”将会重置当前战局并重新开局，确定要切换吗？`,
          `Switching to ${nextLabel} will reset the current match. Continue?`,
        ),
        detail: pickLang(
          lang,
          `目前進度：第 ${currentHud.currentWave}/${currentHud.totalWaves} 波 · 已建 ${currentHud.towerCount} 座砲塔`,
          `当前进度：第 ${currentHud.currentWave}/${currentHud.totalWaves} 波 · 已建 ${currentHud.towerCount} 座炮塔`,
          `Progress: Wave ${currentHud.currentWave}/${currentHud.totalWaves} · ${currentHud.towerCount} towers`,
        ),
        confirmLabel: pickLang(
          lang,
          `切換至${nextLabel}`,
          `切换至${nextLabel}`,
          `Switch to ${nextLabel}`,
        ),
        tone: 'warn',
        onConfirm: () => store.restartMatch({ mode: nextMode }),
      });
      return;
    }
    store.restartMatch({ mode: nextMode });
  }, [openConfirmAction]);

  const handleRequestCallNextWave = useCallback(() => {
    const store = useGameStore.getState();
    const currentHud = store.hud;
    if (!currentHud || currentHud.phase !== 'playing') return;
    const lang = store.progress.language;
    const hpRatio = currentHud.maxLivesHp > 0 ? currentHud.livesHp / currentHud.maxLivesHp : 1;
    if (store.progress.confirmDangerousActions && hpRatio < 0.35) {
      const hpPct = Math.round(hpRatio * 100);
      openConfirmAction({
        title: pickLang(
          lang,
          '低血量警示：確認提前下一波',
          '低血量警示：确认提前下一波',
          'Low HP Warning: Call Next Wave',
        ),
        message: pickLang(
          lang,
          `目前基地生命值偏低（僅剩 ${hpPct}%），提前呼叫下一波可能導致防線崩潰，確定要立即出怪嗎？`,
          `当前基地生命值偏低（仅剩 ${hpPct}%），提前呼叫下一波可能导致防线崩溃，确定要立即出怪吗？`,
          `Vault HP is low (${hpPct}%). Calling the next wave early may overwhelm your defense. Proceed?`,
        ),
        detail: pickLang(
          lang,
          `基地 HP：${Math.ceil(currentHud.livesHp)} / ${currentHud.maxLivesHp} · 即將來襲：W${currentHud.nextWaveNumber ?? currentHud.currentWave + 1}`,
          `基地 HP：${Math.ceil(currentHud.livesHp)} / ${currentHud.maxLivesHp} · 即将来袭：W${currentHud.nextWaveNumber ?? currentHud.currentWave + 1}`,
          `Vault HP: ${Math.ceil(currentHud.livesHp)} / ${currentHud.maxLivesHp} · Incoming: W${currentHud.nextWaveNumber ?? currentHud.currentWave + 1}`,
        ),
        confirmLabel: pickLang(lang, '仍要提前下一波', '仍要提前下一波', 'Call Wave Anyway'),
        tone: 'warn',
        onConfirm: () => {
          store.callNextWaveAction();
        },
      });
      return;
    }
    store.callNextWaveAction();
  }, [openConfirmAction]);

  const handleRequestSellTower = useCallback(() => {
    const store = useGameStore.getState();
    const currentHud = store.hud;
    const catalog = store.catalog;
    if (!currentHud || !catalog || !currentHud.selectedTower || currentHud.phase !== 'playing') {
      return;
    }
    const lang = store.progress.language;
    const hpRatio = currentHud.maxLivesHp > 0 ? currentHud.livesHp / currentHud.maxLivesHp : 1;
    if (store.progress.confirmDangerousActions && hpRatio < 0.35) {
      const tower = currentHud.selectedTower;
      const tpl = catalog.towersById.get(tower.templateId);
      const map = catalog.mapsById.get(currentHud.mapId);
      const ratio =
        map?.sell_refund_ratio ?? catalog.raw.economy_and_rules.sell_refund_ratio ?? 0.8;
      const refund = getTowerSellRefund(tower.investedCost, ratio);
      const hpPct = Math.round(hpRatio * 100);
      const towerName = tpl
        ? getTowerDisplayName(tpl, lang)
        : pickLang(lang, '砲塔', '炮塔', 'Tower');
      openConfirmAction({
        title: pickLang(
          lang,
          '低血量警示：確認出售砲塔',
          '低血量警示：确认出售炮塔',
          'Low HP Warning: Confirm Sell Tower',
        ),
        message: pickLang(
          lang,
          `目前基地生命值僅剩 ${hpPct}%，確定要出售「${towerName} Lv.${tower.levelIndex + 1}」嗎？`,
          `当前基地生命值仅剩 ${hpPct}%，确定要出售“${towerName} Lv.${tower.levelIndex + 1}”吗？`,
          `Vault HP is at ${hpPct}%. Are you sure you want to sell ${towerName} Lv.${tower.levelIndex + 1}?`,
        ),
        detail: pickLang(
          lang,
          `出售退費：+$${refund}（原投資 $${tower.investedCost}） · 戰績 ${tower.kills} 殺 / ${Math.round(tower.totalDamage)} 傷`,
          `出售退费：+$${refund}（原投资 $${tower.investedCost}） · 战绩 ${tower.kills} 杀 / ${Math.round(tower.totalDamage)} 伤`,
          `Refund: +$${refund} (Invested $${tower.investedCost}) · ${tower.kills} kills / ${Math.round(tower.totalDamage)} DMG`,
        ),
        confirmLabel: pickLang(
          lang,
          `確定出售 +$${refund}`,
          `确定出售 +$${refund}`,
          `Sell +$${refund}`,
        ),
        tone: 'danger',
        onConfirm: () => {
          store.sellSelectedTowerAction();
        },
      });
      return;
    }
    store.sellSelectedTowerAction();
  }, [openConfirmAction]);

  const handleCycleUpgradeableTower = useCallback((reverse = false) => {
    const store = useGameStore.getState();
    const currentHud = store.hud;
    const state = store.engineState;
    const cat = store.catalog;
    if (!currentHud || !cat || !state) return;

    const upgradeable = state.towers
      .filter((t) => {
        const tpl = cat.towersById.get(t.templateId);
        return tpl ? canUpgradeTower(t, tpl, state.cash, state.elapsedMs).ok : false;
      })
      .sort((a, b) => a.slotIndex - b.slotIndex);

    if (upgradeable.length === 0) {
      store.setToastAction(
        pickLang(
          store.progress.language,
          '目前沒有可立即升級的砲塔',
          '当前没有可立即升级的炮塔',
          'No towers are currently upgradeable',
        ),
      );
      return;
    }

    const curIdx = upgradeable.findIndex((t) => t.slotIndex === currentHud.selectedSlotIndex);
    const nextIdx = reverse
      ? curIdx <= 0
        ? upgradeable.length - 1
        : curIdx - 1
      : curIdx < 0 || curIdx >= upgradeable.length - 1
        ? 0
        : curIdx + 1;
    const chosen = upgradeable[nextIdx];
    store.selectSlotAction(chosen.slotIndex);
    const cam = cameraHandleRef.current;
    if ((cam?.getScale() ?? 1) > 1.01) {
      cam?.focusWorldPoint(chosen.x, chosen.y);
    }
  }, []);

  const openInGameMenu = () => {
    useGameStore.getState().setPausedAction(true);
    setMenuOpen(true);
  };

  const closeInGameMenu = (resumePlay = true) => {
    setMenuOpen(false);
    if (resumePlay) {
      useGameStore.getState().setPausedAction(false);
    }
  };

  useEffect(() => {
    void initData();
  }, [initData]);

  // Phase A4 + D3：切換瀏覽器分頁或手機鎖屏時自動暫停並儲存戰局快照；頁面卸載時同步自動存檔
  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden) return;
      const store = useGameStore.getState();
      store.saveActiveMatchNowAction();
      if (
        store.progress.autoPauseOnHide &&
        store.engineState &&
        store.engineState.phase === 'playing' &&
        !store.engineState.paused
      ) {
        store.setPausedAction(true);
        store.setToastAction(
          pickLang(
            store.progress.language,
            '已於切換分頁時自動暫停（按空白鍵或「繼續」恢復）',
            '已于切换标签页时自动暂停（按空格键或“继续”恢复）',
            'Auto-paused when switching tabs (press Space or Resume to continue)',
          ),
        );
      }
    };
    const onPageHideOrUnload = () => {
      useGameStore.getState().saveActiveMatchNowAction();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHideOrUnload);
    window.addEventListener('beforeunload', onPageHideOrUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHideOrUnload);
      window.removeEventListener('beforeunload', onPageHideOrUnload);
    };
  }, []);

  // Phase C3：完整鍵盤導覽（方向鍵 / WASD 縮放平移、Tab 輪選可升級砲塔、+/- / 0 縮放視野）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        helpOpen ||
        wikiOpen ||
        wavesOpen ||
        campaignOpen ||
        menuOpen ||
        audioOpen ||
        saveTransferOpen ||
        confirmAction ||
        pendingResumeSnapshot
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }

      const store = useGameStore.getState();
      const currentHud = store.hud;
      const engineState = store.engineState;
      const catalog = store.catalog;
      if (!currentHud || !catalog || !engineState) return;

      const cam = cameraHandleRef.current;
      const isZoomed = (cam?.getScale() ?? 1) > 1.01;
      const panStep = 48;

      if (e.key === 'Tab') {
        e.preventDefault();
        handleCycleUpgradeableTower(e.shiftKey);
        return;
      }

      // 視野縮放：+ / = / PageUp 放大、- / _ / PageDown 縮小、0 重置 1x
      if (e.key === '+' || e.key === '=' || e.key === 'PageUp') {
        e.preventDefault();
        cam?.zoomBy(0.35);
        return;
      }
      if (e.key === '-' || e.key === '_' || e.key === 'PageDown') {
        e.preventDefault();
        cam?.zoomBy(-0.35);
        return;
      }
      if (e.key === '0') {
        e.preventDefault();
        cam?.reset();
        return;
      }

      // 方向鍵平移視野
      if (e.key === 'ArrowUp') {
        if (isZoomed) {
          e.preventDefault();
          cam?.panBy(0, panStep);
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        if (isZoomed) {
          e.preventDefault();
          cam?.panBy(0, -panStep);
        }
        return;
      }
      if (e.key === 'ArrowLeft') {
        if (isZoomed) {
          e.preventDefault();
          cam?.panBy(panStep, 0);
        }
        return;
      }
      if (e.key === 'ArrowRight') {
        if (isZoomed) {
          e.preventDefault();
          cam?.panBy(-panStep, 0);
        }
        return;
      }

      // 縮放狀態下支援 WASD 平移視野（避免誤觸出售或圖鑑）
      const lowerKey = e.key.toLowerCase();
      if (isZoomed && (lowerKey === 'w' || lowerKey === 'a' || lowerKey === 's' || lowerKey === 'd')) {
        e.preventDefault();
        if (lowerKey === 'w') cam?.panBy(0, panStep);
        else if (lowerKey === 's') cam?.panBy(0, -panStep);
        else if (lowerKey === 'a') cam?.panBy(panStep, 0);
        else if (lowerKey === 'd') cam?.panBy(-panStep, 0);
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        store.togglePauseAction();
      } else if (lowerKey === 'w' || lowerKey === 'i') {
        setWikiOpen(true);
      } else if (lowerKey === 'c') {
        setCampaignOpen(true);
      } else if (lowerKey === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (lowerKey === 'm') {
        openInGameMenu();
      } else if (e.key === 'Escape') {
        if (store.previewWavePinned) {
          store.clearWavePreview();
        } else if (currentHud.selectedSlotIndex !== null) {
          store.selectSlotAction(null);
        } else if (isTheaterMode) {
          void exitFullscreen();
        } else {
          openInGameMenu();
        }
      } else if (lowerKey === 'n') {
        handleRequestCallNextWave();
      } else if (lowerKey === 'u') {
        if (currentHud.selectedTower) {
          store.upgradeSelectedTowerAction();
        }
      } else if (lowerKey === 's' || e.key === 'Delete' || e.key === 'Backspace') {
        if (currentHud.selectedTower) {
          handleRequestSellTower();
        }
      } else if (/^[1-9]$/.test(e.key)) {
        if (currentHud.selectedSlotIndex !== null && !currentHud.selectedTower) {
          const map = catalog.mapsById.get(currentHud.mapId);
          if (!map) return;
          const allowed = getAvailableTowerIdsForMap(map, currentHud.sandboxUnlockAllTowers);
          const tid = allowed[Number(e.key) - 1];
          if (tid !== undefined) {
            store.buildTowerAction(currentHud.selectedSlotIndex, tid);
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    helpOpen,
    wikiOpen,
    wavesOpen,
    campaignOpen,
    menuOpen,
    audioOpen,
    saveTransferOpen,
    confirmAction,
    pendingResumeSnapshot,
    isTheaterMode,
    toggleFullscreen,
    exitFullscreen,
    handleRequestCallNextWave,
    handleRequestSellTower,
    handleCycleUpgradeableTower,
  ]);

  if (loading || !hud) {
    return (
      <main className="loading-screen">
        {error ? (
          <div className="error-card">
            <div className="loading-brand-row">
              <div className="brand-badge" aria-hidden="true">
                GD
              </div>
              <div>
                <h1 className="loading-brand-title">
                  {pickLang(language, '資料載入失敗', '数据加载失败', 'Failed to Load Game Data')}
                </h1>
                <p className="loading-brand-sub">GRave Defense HD — Web Rebuild</p>
              </div>
            </div>
            <p className="loading-status-text">{error}</p>
          </div>
        ) : (
          <div className="loading-card" role="status" aria-live="polite">
            <div className="loading-brand-row">
              <div className="brand-badge" aria-hidden="true">
                GD
              </div>
              <div>
                <h1 className="loading-brand-title">GRave Defense HD</h1>
                <p className="loading-brand-sub">
                  {pickLang(
                    language,
                    '戰術防禦指揮系統啟動中',
                    '战术防御指挥系统启动中',
                    'Initializing Tactical Defense Command',
                  )}
                </p>
              </div>
            </div>
            <div className="loading-bar-track" aria-hidden="true">
              <div className="loading-bar-scan" />
            </div>
            <p className="loading-status-text">
              {pickLang(
                language,
                '正在載入全戰役地圖、精靈圖集與模擬資料…',
                '正在加载全战役地图、精灵图集与模拟数据…',
                'Loading campaign maps, sprite atlases, and simulation data…',
              )}
            </p>
          </div>
        )}
      </main>
    );
  }

  let upgradeableCount = 0;
  if (catalog && engineState && hud.phase === 'playing') {
    for (const tower of engineState.towers) {
      const tpl = catalog.towersById.get(tower.templateId);
      if (tpl && canUpgradeTower(tower, tpl, engineState.cash, engineState.elapsedMs).ok) {
        upgradeableCount += 1;
      }
    }
  }

  const shellClasses = [
    'app-shell',
    isFullscreen ? 'is-fullscreen' : '',
    isTheaterMode ? 'is-theater-mode' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={shellRef} className={shellClasses}>
      <TopBar
        isFullscreen={isFullscreen}
        upgradeableCount={upgradeableCount}
        onCycleUpgradeableTower={() => handleCycleUpgradeableTower(false)}
        onToggleFullscreen={() => void toggleFullscreen()}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenWiki={() => setWikiOpen(true)}
        onOpenWaves={() => setWavesOpen(true)}
        wavesOpen={wavesOpen}
        onOpenCampaign={() => setCampaignOpen(true)}
        onOpenMenu={openInGameMenu}
        onOpenAudio={() => setAudioOpen(true)}
        onRequestRestart={handleRequestRestart}
        onRequestChangeDifficulty={handleRequestChangeDifficulty}
        onRequestToggleMode={handleRequestToggleMode}
        onRequestCallNextWave={handleRequestCallNextWave}
      />
      <main className="main-workspace">
        <PixiBoard
          cameraHandleRef={cameraHandleRef}
          onRequestSellTower={handleRequestSellTower}
        />
        <InspectorPanel
          isFullscreen={isFullscreen}
          upgradeableCount={upgradeableCount}
          onCycleUpgradeableTower={() => handleCycleUpgradeableTower(false)}
          onRequestSellTower={handleRequestSellTower}
          onOpenWaves={() => setWavesOpen(true)}
        />
      </main>
      <ConfirmActionDialog
        request={confirmAction}
        onCancel={() => closeConfirmAction(true)}
        onConfirm={() => {
          const pending = confirmAction;
          const isLowHpGuard =
            pending?.title.includes('低血量警示') || pending?.title.includes('Low HP Warning');
          const shouldResumeAfterConfirm = Boolean(isLowHpGuard && !pausedBeforeConfirmRef.current);
          closeConfirmAction(shouldResumeAfterConfirm);
          pending?.onConfirm();
        }}
      />
      <InGameMenuDialog
        open={menuOpen}
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => void toggleFullscreen()}
        onClose={closeInGameMenu}
        onOpenCampaign={() => setCampaignOpen(true)}
        onOpenWiki={() => setWikiOpen(true)}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenAudio={() => setAudioOpen(true)}
        onOpenSaveTransfer={() => setSaveTransferOpen(true)}
      />
      <AudioSettingsDialog open={audioOpen} onClose={() => setAudioOpen(false)} />
      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <WikiDialog open={wikiOpen} onClose={() => setWikiOpen(false)} />
      <WavesDialog open={wavesOpen} onClose={() => setWavesOpen(false)} />
      <CampaignDialog
        open={campaignOpen}
        onClose={() => setCampaignOpen(false)}
        onOpenSaveTransfer={() => setSaveTransferOpen(true)}
      />
      <SaveTransferDialog open={saveTransferOpen} onClose={() => setSaveTransferOpen(false)} />
      <ResumeMatchDialog />
      <OutcomeDialog />
      {swUpdateAvailable && !updateBannerDismissed && (
        <div className="pwa-update-banner" role="status" aria-live="polite">
          <RefreshCw size={15} className="pwa-update-icon" aria-hidden="true" />
          <span className="pwa-update-text">
            {pickLang(
              language,
              '發現新版本，點擊立即更新並重新整理',
              '发现新版本，点击立即更新并刷新',
              'A new version is available — click to update',
            )}
          </span>
          <button
            type="button"
            className="btn-primary pwa-update-btn"
            onClick={() => {
              applySwUpdateAction();
            }}
          >
            {pickLang(language, '立即更新', '立即更新', 'Update Now')}
          </button>
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => setUpdateBannerDismissed(true)}
            aria-label={pickLang(language, '稍後再說', '稍后再说', 'Dismiss')}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
