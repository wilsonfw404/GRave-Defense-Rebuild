import { useEffect, useRef, useState } from 'react';
import { AudioSettingsDialog } from './components/AudioSettingsDialog.tsx';
import { CampaignDialog } from './components/CampaignDialog.tsx';
import { HelpDialog, InGameMenuDialog, OutcomeDialog } from './components/GameDialogs.tsx';
import { InspectorPanel } from './components/InspectorPanel.tsx';
import { PixiBoard } from './components/PixiBoard.tsx';
import { TopBar } from './components/TopBar.tsx';
import { WikiDialog } from './components/WikiDialog.tsx';
import { getAvailableTowerIdsForMap } from './engine/rules/sharedRules.ts';
import { useFullscreen } from './hooks/useFullscreen.ts';
import { useGameStore } from './store/useGameStore.ts';

export function App() {
  const loading = useGameStore((s) => s.loading);
  const error = useGameStore((s) => s.error);
  const hud = useGameStore((s) => s.hud);
  const initData = useGameStore((s) => s.initData);
  const [helpOpen, setHelpOpen] = useState(false);
  const [wikiOpen, setWikiOpen] = useState(false);
  const [campaignOpen, setCampaignOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const { isFullscreen, isTheaterMode, toggleFullscreen, exitFullscreen } = useFullscreen(shellRef);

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (helpOpen || wikiOpen || campaignOpen || menuOpen || audioOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }

      const store = useGameStore.getState();
      const currentHud = store.hud;
      const catalog = store.catalog;
      if (!currentHud || !catalog) return;

      if (e.key === ' ') {
        e.preventDefault();
        store.togglePauseAction();
      } else if (e.key === 'w' || e.key === 'W') {
        setWikiOpen(true);
      } else if (e.key === 'c' || e.key === 'C') {
        setCampaignOpen(true);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        openInGameMenu();
      } else if (e.key === 'Escape') {
        if (currentHud.selectedSlotIndex !== null) {
          store.selectSlotAction(null);
        } else if (isTheaterMode) {
          void exitFullscreen();
        } else {
          openInGameMenu();
        }
      } else if (e.key === 'n' || e.key === 'N') {
        store.callNextWaveAction();
      } else if (e.key === 'u' || e.key === 'U') {
        if (currentHud.selectedTower) {
          store.upgradeSelectedTowerAction();
        }
      } else if (e.key === 's' || e.key === 'S') {
        if (currentHud.selectedTower) {
          store.sellSelectedTowerAction();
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
  }, [helpOpen, wikiOpen, campaignOpen, menuOpen, audioOpen, isTheaterMode, toggleFullscreen, exitFullscreen]);

  if (loading || !hud) {
    return (
      <main className="loading-screen">
        {error ? (
          <div className="error-card">
            <h1>資料載入失敗</h1>
            <p>{error}</p>
          </div>
        ) : (
          <div className="loading-card">正在載入 GRave Defense HD 全戰役、精靈與遊戲資料…</div>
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
        onOpenCampaign={() => setCampaignOpen(true)}
        onOpenMenu={openInGameMenu}
        onOpenAudio={() => setAudioOpen(true)}
      />
      <main className="main-workspace">
        <PixiBoard />
        <InspectorPanel isFullscreen={isFullscreen} />
      </main>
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
      <CampaignDialog open={campaignOpen} onClose={() => setCampaignOpen(false)} />
      <OutcomeDialog />
    </div>
  );
}
