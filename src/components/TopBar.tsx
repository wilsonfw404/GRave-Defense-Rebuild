import {
  BookOpen,
  Coins,
  FastForward,
  HelpCircle,
  Languages,
  Layers,
  Map as MapIcon,
  Menu,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Skull,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { getPlayerRankProgress } from '../engine/rules/sharedRules.ts';
import { useGameStore } from '../store/useGameStore.ts';

function formatSec(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${sec}s`;
}

export function TopBar({
  onOpenHelp,
  onOpenWiki,
  onOpenCampaign,
  onOpenMenu,
  onOpenAudio,
}: {
  onOpenHelp: () => void;
  onOpenWiki: () => void;
  onOpenCampaign: () => void;
  onOpenMenu: () => void;
  onOpenAudio: () => void;
}) {
  const catalog = useGameStore((s) => s.catalog);
  const storyData = useGameStore((s) => s.storyData);
  const progress = useGameStore((s) => s.progress);
  const hud = useGameStore((s) => s.hud);
  const showTacticalOverlay = useGameStore((s) => s.showTacticalOverlay);
  const togglePauseAction = useGameStore((s) => s.togglePauseAction);
  const setSpeedAction = useGameStore((s) => s.setSpeedAction);
  const callNextWaveAction = useGameStore((s) => s.callNextWaveAction);
  const restartMatch = useGameStore((s) => s.restartMatch);
  const toggleTacticalOverlayAction = useGameStore((s) => s.toggleTacticalOverlayAction);
  const toggleSandboxTowersAction = useGameStore((s) => s.toggleSandboxTowersAction);
  const toggleMuteAction = useGameStore((s) => s.toggleMuteAction);
  const toggleLanguageAction = useGameStore((s) => s.toggleLanguageAction);

  if (!catalog || !hud) return null;

  const map = catalog.mapsById.get(hud.mapId);
  const mapStory = storyData?.maps[String(hud.mapId)];
  const rankInfo = getPlayerRankProgress(catalog, progress.totalPoints);
  const hpPct = hud.maxLivesHp > 0 ? Math.max(0, (hud.livesHp / hud.maxLivesHp) * 100) : 0;
  const nextWaveEtaMs =
    hud.nextWaveTimeMs !== null ? Math.max(0, hud.nextWaveTimeMs - hud.elapsedMs) : null;
  const difficultyNames = map?.difficulty_multipliers.levels ?? [
    'Casual',
    'Normal',
    'Hard',
    'Insane',
  ];

  const mapTitle =
    progress.language === 'zh'
      ? mapStory?.name_zh || map?.name_zh || map?.name
      : mapStory?.name_en || map?.name;

  return (
    <header className="top-bar">
      <div className="top-bar-brand">
        <div className="brand-badge">GD</div>
        <div>
          <div className="brand-title">
            GRave Defense HD
            <span className="milestone-tag">
              {rankInfo.current.name_zh} · {progress.totalPoints}pt
            </span>
          </div>
          <div className="brand-subtitle">
            Map {hud.mapId}: {mapTitle} · {map?.grid_size.width_px}×{map?.grid_size.height_px}
          </div>
        </div>
      </div>

      <div className="hud-metrics">
        <div className="metric-pill metric-hp" title="基地總血量池（漏怪將扣除怪物剩餘 HP）">
          <Shield size={16} />
          <div className="metric-hp-col">
            <span className="metric-value">
              {Math.ceil(hud.livesHp)} / {hud.maxLivesHp}
            </span>
            <div className="hp-bar-track">
              <div
                className="hp-bar-fill"
                style={{
                  width: `${hpPct}%`,
                  backgroundColor:
                    hpPct > 50 ? '#22c55e' : hpPct > 25 ? '#facc15' : '#ef4444',
                }}
              />
            </div>
          </div>
        </div>

        <div className="metric-pill metric-cash" title="可用金幣">
          <Coins size={16} />
          <span className="metric-value">${hud.cash}</span>
        </div>

        <div className="metric-pill" title="目前波次與下一波倒數">
          <Waves size={16} />
          <span className="metric-value">
            {hud.mode === 'survival'
              ? `Survival #${hud.survivalCycle + 1} · W${hud.currentWave}`
              : `Wave ${hud.currentWave}/${hud.totalWaves}`}
          </span>
          {nextWaveEtaMs !== null && nextWaveEtaMs > 100 && hud.phase === 'playing' && (
            <button
              type="button"
              className="btn-inline-wave"
              onClick={() => callNextWaveAction()}
              title="提前呼叫下一波（快捷鍵 N）"
            >
              下一波 {formatSec(nextWaveEtaMs)}
            </button>
          )}
        </div>

        <div className="metric-pill" title="擊殺數 / 漏怪數">
          <Skull size={16} />
          <span className="metric-value">
            {hud.kills} <span className="muted-sep">/ 漏 {hud.leaks}</span>
          </span>
        </div>
      </div>

      <div className="top-bar-controls">
        <button
          type="button"
          className="btn-control is-accent"
          onClick={onOpenCampaign}
          title="選擇全部 44 張戰役地圖與閱讀劇情簡報（快捷鍵 C）"
        >
          <MapIcon size={15} />
          <span>戰役地圖</span>
        </button>

        <label className="difficulty-select-wrap">
          <span className="sr-only">難度</span>
          <select
            className="difficulty-select"
            value={hud.difficultyIndex}
            onChange={(e) => restartMatch({ difficultyIndex: Number(e.target.value) })}
            title="切換難度並重新開局"
          >
            {difficultyNames.map((name, idx) => (
              <option key={name} value={idx}>
                {name}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className={`btn-control ${hud.mode === 'survival' ? 'is-active' : ''}`}
          onClick={() =>
            restartMatch({ mode: hud.mode === 'survival' ? 'campaign' : 'survival' })
          }
          title="切換 戰役(Campaign) / 無盡生存(Survival) 模式並重新開局"
        >
          <span>{hud.mode === 'survival' ? '無盡模式' : '戰役模式'}</span>
        </button>

        <button
          type="button"
          className={`btn-control ${hud.paused ? 'is-active' : ''}`}
          onClick={togglePauseAction}
          title="暫停 / 繼續（空白鍵）"
        >
          {hud.paused ? <Play size={15} /> : <Pause size={15} />}
          <span>{hud.paused ? '繼續' : '暫停'}</span>
        </button>

        <button
          type="button"
          className={`btn-control ${hud.gameSpeed > 1 ? 'is-active' : ''}`}
          onClick={() =>
            setSpeedAction(hud.gameSpeed === 1 ? 2 : hud.gameSpeed === 2 ? 3 : 1)
          }
          title="切換 1x / 2x / 3x 模擬速度"
        >
          <FastForward size={15} />
          <span>{hud.gameSpeed}x</span>
        </button>

        <button
          type="button"
          className={`btn-control ${showTacticalOverlay ? 'is-active' : ''}`}
          onClick={toggleTacticalOverlayAction}
          title="顯示 / 隱藏路徑與建築格導引"
        >
          <Layers size={15} />
          <span>導引</span>
        </button>

        <button
          type="button"
          className={`btn-control ${hud.sandboxUnlockAllTowers ? 'is-active' : ''}`}
          onClick={toggleSandboxTowersAction}
          title="開啟後可於目前關卡自由建造全部 18 種砲塔"
        >
          <Sparkles size={15} />
          <span>{hud.sandboxUnlockAllTowers ? '全塔已開' : '全塔沙盒'}</span>
        </button>

        <button
          type="button"
          className="btn-control"
          onClick={() => restartMatch()}
          title="重新開始此關卡"
        >
          <RotateCcw size={15} />
        </button>

        <button
          type="button"
          className="btn-control"
          onClick={toggleMuteAction}
          title={progress.muted ? '開啟音效' : '靜音'}
        >
          {progress.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>

        <button
          type="button"
          className="btn-control"
          onClick={onOpenAudio}
          title="調整背景音樂、砲塔、怪物與介面音量"
          aria-label="音量設定"
        >
          <SlidersHorizontal size={15} />
          <span>音量</span>
        </button>

        <button
          type="button"
          className="btn-control"
          onClick={toggleLanguageAction}
          title="切換劇情顯示語言（繁簡中文 / English）"
        >
          <Languages size={15} />
          <span>{progress.language === 'zh' ? '中' : 'EN'}</span>
        </button>

        <button
          type="button"
          className="btn-control"
          onClick={onOpenWiki}
          title="開啟全物件百科圖鑑（快捷鍵 W）"
        >
          <BookOpen size={15} />
          <span>圖鑑 Wiki</span>
        </button>

        <button
          type="button"
          className="btn-control"
          onClick={onOpenHelp}
          title="檢視遊戲規則與快捷鍵"
        >
          <HelpCircle size={15} />
        </button>

        <button
          type="button"
          className="btn-control"
          onClick={onOpenMenu}
          title="開啟遊戲內暫停選單（快捷鍵 M / Esc）"
        >
          <Menu size={15} />
          <span>選單</span>
        </button>
      </div>
    </header>
  );
}
