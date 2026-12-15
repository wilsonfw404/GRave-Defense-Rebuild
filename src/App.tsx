import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioSettingsDialog } from './components/AudioSettingsDialog.tsx';
import { CampaignDialog } from './components/CampaignDialog.tsx';
import {
  ConfirmActionDialog,
  HelpDialog,
  InGameMenuDialog,
  OutcomeDialog,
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
import { getTowerDisplayName } from './utils/i18n.ts';

export function App() {
  const loading = useGameStore((s) => s.loading);
  const error = useGameStore((s) => s.error);
  const hud = useGameStore((s) => s.hud);
  const language = useGameStore((s) => s.progress.language);
  const initData = useGameStore((s) => s.initData);
  const [helpOpen, setHelpOpen] = useState(false);
  const [wikiOpen, setWikiOpen] = useState(false);
  const [wavesOpen, setWavesOpen] = useState(false);
  const [campaignOpen, setCampaignOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmActionRequest | null>(null);
  const pausedBeforeConfirmRef = useRef(false);
  const cameraHandleRef = useRef<BoardCameraHandle | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const { isFullscreen, isTheaterMode, toggleFullscreen, exitFullscreen } = useFullscreen(shellRef);

  const isZh = language === 'zh';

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
    const zh = store.progress.language === 'zh';
    const inProgress =
      currentHud.phase === 'playing' &&
      (currentHud.currentWave > 0 || currentHud.towerCount > 0 || currentHud.elapsedMs > 5000);
    if (store.progress.confirmDangerousActions && inProgress) {
      const hpPct =
        currentHud.maxLivesHp > 0
          ? Math.round((currentHud.livesHp / currentHud.maxLivesHp) * 100)
          : 0;
      openConfirmAction({
        title: zh ? '確認重新開始關卡' : 'Confirm Restart Map',
        message: zh
          ? '目前戰局尚未結束，重新開始將清空所有已建砲塔與波次進度。'
          : 'This match is still in progress. Restarting will clear all towers and wave progress.',
        detail: zh
          ? `目前進度：第 ${currentHud.currentWave}/${currentHud.totalWaves} 波 · 基地 HP ${Math.ceil(currentHud.livesHp)}/${currentHud.maxLivesHp}（${hpPct}%） · 已建 ${currentHud.towerCount} 座砲塔`
          : `Progress: Wave ${currentHud.currentWave}/${currentHud.totalWaves} · Vault HP ${Math.ceil(currentHud.livesHp)}/${currentHud.maxLivesHp} (${hpPct}%) · ${currentHud.towerCount} towers`,
        confirmLabel: zh ? '確定重新開始' : 'Restart Map',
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
      const zh = store.progress.language === 'zh';
      const map = catalog.mapsById.get(currentHud.mapId);
      const diffName =
        map?.difficulty_multipliers.levels[difficultyIndex] ?? `Difficulty ${difficultyIndex}`;
      const inProgress =
        currentHud.phase === 'playing' &&
        (currentHud.currentWave > 0 || currentHud.towerCount > 0 || currentHud.elapsedMs > 5000);
      if (store.progress.confirmDangerousActions && inProgress) {
        openConfirmAction({
          title: zh ? '確認切換難度' : 'Confirm Difficulty Change',
          message: zh
            ? `切換難度至「${diffName}」將會重置目前戰局並重新開局，確定要切換嗎？`
            : `Switching difficulty to "${diffName}" will reset the current match. Continue?`,
          detail: zh
            ? `目前進度：第 ${currentHud.currentWave}/${currentHud.totalWaves} 波 · 已建 ${currentHud.towerCount} 座砲塔`
            : `Progress: Wave ${currentHud.currentWave}/${currentHud.totalWaves} · ${currentHud.towerCount} towers`,
          confirmLabel: zh ? `切換為 ${diffName}` : `Switch to ${diffName}`,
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
    const zh = store.progress.language === 'zh';
    const nextMode = currentHud.mode === 'survival' ? 'campaign' : 'survival';
    const nextLabel =
      nextMode === 'survival'
        ? zh
          ? '無盡生存模式'
          : 'Survival Mode'
        : zh
          ? '戰役模式'
          : 'Campaign Mode';
    const inProgress =
      currentHud.phase === 'playing' &&
      (currentHud.currentWave > 0 || currentHud.towerCount > 0 || currentHud.elapsedMs > 5000);
    if (store.progress.confirmDangerousActions && inProgress) {
      openConfirmAction({
        title: zh ? '確認切換遊戲模式' : 'Confirm Mode Switch',
        message: zh
          ? `切換為「${nextLabel}」將會重置目前戰局並重新開局，確定要切換嗎？`
          : `Switching to ${nextLabel} will reset the current match. Continue?`,
        detail: zh
          ? `目前進度：第 ${currentHud.currentWave}/${currentHud.totalWaves} 波 · 已建 ${currentHud.towerCount} 座砲塔`
          : `Progress: Wave ${currentHud.currentWave}/${currentHud.totalWaves} · ${currentHud.towerCount} towers`,
        confirmLabel: zh ? `切換至${nextLabel}` : `Switch to ${nextLabel}`,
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
    const zh = store.progress.language === 'zh';
    const hpRatio = currentHud.maxLivesHp > 0 ? currentHud.livesHp / currentHud.maxLivesHp : 1;
    if (store.progress.confirmDangerousActions && hpRatio < 0.35) {
      const hpPct = Math.round(hpRatio * 100);
      openConfirmAction({
        title: zh ? '低血量警示：確認提前下一波' : 'Low HP Warning: Call Next Wave',
        message: zh
          ? `目前基地生命值偏低（僅剩 ${hpPct}%），提前呼叫下一波可能導致防線崩潰，確定要立即出怪嗎？`
          : `Vault HP is low (${hpPct}%). Calling the next wave early may overwhelm your defense. Proceed?`,
        detail: zh
          ? `基地 HP：${Math.ceil(currentHud.livesHp)} / ${currentHud.maxLivesHp} · 即將來襲：W${currentHud.nextWaveNumber ?? currentHud.currentWave + 1}`
          : `Vault HP: ${Math.ceil(currentHud.livesHp)} / ${currentHud.maxLivesHp} · Incoming: W${currentHud.nextWaveNumber ?? currentHud.currentWave + 1}`,
        confirmLabel: zh ? '仍要提前下一波' : 'Call Wave Anyway',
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
    const zh = lang === 'zh';
    const hpRatio = currentHud.maxLivesHp > 0 ? currentHud.livesHp / currentHud.maxLivesHp : 1;
    if (store.progress.confirmDangerousActions && hpRatio < 0.35) {
      const tower = currentHud.selectedTower;
      const tpl = catalog.towersById.get(tower.templateId);
      const map = catalog.mapsById.get(currentHud.mapId);
      const ratio =
        map?.sell_refund_ratio ?? catalog.raw.economy_and_rules.sell_refund_ratio ?? 0.8;
      const refund = getTowerSellRefund(tower.investedCost, ratio);
      const hpPct = Math.round(hpRatio * 100);
      const towerName = tpl ? getTowerDisplayName(tpl, lang) : zh ? '砲塔' : 'Tower';
      openConfirmAction({
        title: zh ? '低血量警示：確認出售砲塔' : 'Low HP Warning: Confirm Sell Tower',
        message: zh
          ? `目前基地生命值僅剩 ${hpPct}%，確定要出售「${towerName} Lv.${tower.levelIndex + 1}」嗎？`
          : `Vault HP is at ${hpPct}%. Are you sure you want to sell ${towerName} Lv.${tower.levelIndex + 1}?`,
        detail: zh
          ? `出售退費：+$${refund}（原投資 $${tower.investedCost}） · 戰績 ${tower.kills} 殺 / ${Math.round(tower.totalDamage)} 傷`
          : `Refund: +$${refund} (Invested $${tower.investedCost}) · ${tower.kills} kills / ${Math.round(tower.totalDamage)} DMG`,
        confirmLabel: zh ? `確定出售 +$${refund}` : `Sell +$${refund}`,
        tone: 'danger',
        onConfirm: () => {
          store.sellSelectedTowerAction();
        },
      });
      return;
    }
    store.sellSelectedTowerAction();
  }, [openConfirmAction]);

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

  // Phase A4：切換瀏覽器分頁或手機鎖屏時自動暫停
  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden) return;
      const store = useGameStore.getState();
      if (
        store.progress.autoPauseOnHide &&
        store.engineState &&
        store.engineState.phase === 'playing' &&
        !store.engineState.paused
      ) {
        store.setPausedAction(true);
        store.setToastAction(
          store.progress.language === 'zh'
            ? '已於切換分頁時自動暫停（按空白鍵或「繼續」恢復）'
            : 'Auto-paused when switching tabs (press Space or Resume to continue)',
        );
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Phase C3：完整鍵盤導覽（方向鍵 / WASD 縮放平移、Tab 輪選可升級砲塔、+/- / 0 縮放視野）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (helpOpen || wikiOpen || wavesOpen || campaignOpen || menuOpen || audioOpen || confirmAction) return;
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
        const upgradeable = engineState.towers
          .filter((t) => {
            const tpl = catalog.towersById.get(t.templateId);
            return tpl
              ? canUpgradeTower(t, tpl, engineState.cash, engineState.elapsedMs).ok
              : false;
          })
          .sort((a, b) => a.slotIndex - b.slotIndex);

        if (upgradeable.length === 0) {
          store.setToastAction(
            store.progress.language === 'zh'
              ? '目前沒有可立即升級的砲塔'
              : 'No towers are currently upgradeable',
          );
          return;
        }

        const curIdx = upgradeable.findIndex((t) => t.slotIndex === currentHud.selectedSlotIndex);
        const nextIdx = e.shiftKey
          ? curIdx <= 0
            ? upgradeable.length - 1
            : curIdx - 1
          : curIdx < 0 || curIdx >= upgradeable.length - 1
            ? 0
            : curIdx + 1;
        const chosen = upgradeable[nextIdx];
        store.selectSlotAction(chosen.slotIndex);
        if (isZoomed) {
          cam?.focusWorldPoint(chosen.x, chosen.y);
        }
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
    confirmAction,
    isTheaterMode,
    toggleFullscreen,
    exitFullscreen,
    handleRequestCallNextWave,
    handleRequestSellTower,
  ]);

  if (loading || !hud) {
    return (
      <main className="loading-screen">
        {error ? (
          <div className="error-card">
            <h1>{isZh ? '資料載入失敗' : 'Failed to Load Game Data'}</h1>
            <p>{error}</p>
          </div>
        ) : (
          <div className="loading-card">
            {isZh
              ? '正在載入 GRave Defense HD 全戰役、精靈與遊戲資料…'
              : 'Loading GRave Defense HD campaigns, sprites, and game data…'}
          </div>
        )}
      </main>
    );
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
      />
      <AudioSettingsDialog open={audioOpen} onClose={() => setAudioOpen(false)} />
      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <WikiDialog open={wikiOpen} onClose={() => setWikiOpen(false)} />
      <WavesDialog open={wavesOpen} onClose={() => setWavesOpen(false)} />
      <CampaignDialog open={campaignOpen} onClose={() => setCampaignOpen(false)} />
      <OutcomeDialog />
    </div>
  );
}
