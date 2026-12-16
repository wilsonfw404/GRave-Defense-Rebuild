import {
  AlertTriangle,
  BookOpen,
  Coins,
  FastForward,
  HelpCircle,
  Languages,
  Layers,
  ListOrdered,
  Map as MapIcon,
  Maximize2,
  Menu,
  Minimize2,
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
import type { EnemyTemplate } from '../engine/types.ts';
import { useGameStore } from '../store/useGameStore.ts';
import { getMapDisplayName, getRankDisplayName } from '../utils/i18n.ts';
import { collectWaveThreatBadges } from '../utils/tacticalMeta.ts';

function formatSec(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${sec}s`;
}

export function TopBar({
  isFullscreen,
  onToggleFullscreen,
  onOpenHelp,
  onOpenWiki,
  onOpenWaves,
  wavesOpen = false,
  onOpenCampaign,
  onOpenMenu,
  onOpenAudio,
  onRequestRestart,
  onRequestChangeDifficulty,
  onRequestToggleMode,
  onRequestCallNextWave,
}: {
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenHelp: () => void;
  onOpenWiki: () => void;
  onOpenWaves: () => void;
  wavesOpen?: boolean;
  onOpenCampaign: () => void;
  onOpenMenu: () => void;
  onOpenAudio: () => void;
  onRequestRestart: () => void;
  onRequestChangeDifficulty: (difficultyIndex: number) => void;
  onRequestToggleMode: () => void;
  onRequestCallNextWave: () => void;
}) {
  const catalog = useGameStore((s) => s.catalog);
  const storyData = useGameStore((s) => s.storyData);
  const progress = useGameStore((s) => s.progress);
  const hud = useGameStore((s) => s.hud);
  const showTacticalOverlay = useGameStore((s) => s.showTacticalOverlay);
  const previewWavePinned = useGameStore((s) => s.previewWavePinned);
  const togglePauseAction = useGameStore((s) => s.togglePauseAction);
  const setSpeedAction = useGameStore((s) => s.setSpeedAction);
  const toggleTacticalOverlayAction = useGameStore((s) => s.toggleTacticalOverlayAction);
  const toggleSandboxTowersAction = useGameStore((s) => s.toggleSandboxTowersAction);
  const toggleMuteAction = useGameStore((s) => s.toggleMuteAction);
  const toggleLanguageAction = useGameStore((s) => s.toggleLanguageAction);
  const setPreviewWaveHover = useGameStore((s) => s.setPreviewWaveHover);
  const togglePreviewWavePinned = useGameStore((s) => s.togglePreviewWavePinned);

  if (!catalog || !hud) return null;

  const lang = progress.language;
  const isZh = lang === 'zh';
  const map = catalog.mapsById.get(hud.mapId);
  const mapStory = storyData?.maps[String(hud.mapId)];
  const rankInfo = getPlayerRankProgress(catalog, progress.totalPoints);
  const rankLabel = getRankDisplayName(rankInfo.current, lang);
  const hpPct = hud.maxLivesHp > 0 ? Math.max(0, (hud.livesHp / hud.maxLivesHp) * 100) : 0;
  const nextWaveEtaMs =
    hud.nextWaveTimeMs !== null ? Math.max(0, hud.nextWaveTimeMs - hud.elapsedMs) : null;
  const difficultyNames = map?.difficulty_multipliers.levels ?? [
    'Casual',
    'Normal',
    'Hard',
    'Insane',
  ];

  const nextWaveEnemies = hud.nextWaveEnemyCounts
    .map((e) => catalog.enemiesById.get(e.enemyId))
    .filter((e): e is EnemyTemplate => Boolean(e));
  const nextWaveThreats = collectWaveThreatBadges(nextWaveEnemies, lang);
  const topThreatBadges = nextWaveThreats.slice(0, 2);
  const extraThreatCount = Math.max(0, nextWaveThreats.length - topThreatBadges.length);

  const mapTitle = map ? getMapDisplayName(map, mapStory, lang) : `Map ${hud.mapId}`;

  return (
    <header className="top-bar">
      <div className="top-bar-brand">
        <div className="brand-badge">GD</div>
        <div>
          <div className="brand-title">
            GRave Defense HD
            <span className="milestone-tag">
              {rankLabel} · {progress.totalPoints}pt
            </span>
          </div>
          <div className="brand-subtitle">
            Map {hud.mapId}: {mapTitle} · {map?.grid_size.width_px}×{map?.grid_size.height_px}
          </div>
        </div>
      </div>

      <div className="hud-metrics">
        <div
          className="metric-pill metric-hp"
          title={
            isZh
              ? '基地總血量池（漏怪將扣除怪物剩餘 HP）'
              : 'Vault Health Pool (leaked creeps subtract their remaining HP)'
          }
        >
          <Shield size={16} aria-hidden="true" />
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

        <div className="metric-pill metric-cash" title={isZh ? '可用金幣' : 'Available Gold'}>
          <Coins size={16} aria-hidden="true" />
          <span className="metric-value">${hud.cash}</span>
        </div>

        <div
          className={`metric-pill metric-wave ${previewWavePinned ? 'is-wave-pinned' : ''}`}
          title={
            nextWaveThreats.length > 0
              ? isZh
                ? `懸停預覽下一波路徑 · 威脅：${nextWaveThreats.map((t) => t.label).join('、')}`
                : `Hover to preview next wave path · Threats: ${nextWaveThreats.map((t) => t.label).join(', ')}`
              : isZh
                ? '目前波次與下一波倒數（懸停預覽下一波進攻路徑）'
                : 'Current wave & next wave countdown (hover to preview path)'
          }
          onMouseEnter={() => setPreviewWaveHover(true)}
          onMouseLeave={() => setPreviewWaveHover(false)}
        >
          <Waves size={16} aria-hidden="true" />
          <span className="metric-value">
            {hud.mode === 'survival'
              ? `S#${hud.survivalCycle + 1} · W${hud.currentWave}`
              : `W${hud.currentWave}/${hud.totalWaves}`}
          </span>
          <button
            type="button"
            className={`btn-inline-waves ${wavesOpen ? 'is-active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onOpenWaves();
            }}
            aria-haspopup="dialog"
            aria-expanded={wavesOpen}
            title={
              isZh
                ? '點擊查看本關卡所有波次的敵人種類與數量'
                : 'View all waves and enemy breakdown for this map'
            }
          >
            <ListOrdered size={12} aria-hidden="true" />
            <span>{isZh ? '全波次' : 'Waves'}</span>
          </button>
          {topThreatBadges.length > 0 && (
            <button
              type="button"
              className="topbar-threat-strip"
              onClick={() => togglePreviewWavePinned()}
              aria-pressed={previewWavePinned}
              title={
                isZh
                  ? `點擊切換鎖定預覽下一波路徑（${nextWaveThreats.map((t) => t.label).join('、')}）`
                  : `Click to pin next wave path preview (${nextWaveThreats.map((t) => t.label).join(', ')})`
              }
            >
              <AlertTriangle size={12} aria-hidden="true" />
              {topThreatBadges.map((badge) => (
                <span key={badge.id} className={`threat-badge threat-${badge.tone}`}>
                  <span aria-hidden="true">{badge.symbol}</span> {badge.shortLabel}
                </span>
              ))}
              {extraThreatCount > 0 && (
                <span className="threat-badge threat-warn">+{extraThreatCount}</span>
              )}
            </button>
          )}
          {nextWaveEtaMs !== null && nextWaveEtaMs > 0 && hud.phase === 'playing' && (
            <button
              type="button"
              className="btn-inline-wave"
              onClick={onRequestCallNextWave}
              title={
                isZh
                  ? '提前呼叫下一波（快捷鍵 N；懸停可預覽進攻路徑）'
                  : 'Call next wave early (hotkey N; hover to preview path)'
              }
            >
              <span>{isZh ? '下一波' : 'Next'}</span>
              <span className="inline-wave-time">{formatSec(nextWaveEtaMs)}</span>
            </button>
          )}
        </div>

        <div
          className="metric-pill metric-kills"
          title={isZh ? '擊殺數 / 漏怪數' : 'Kills / Leaks'}
        >
          <Skull size={16} aria-hidden="true" />
          <span className="metric-value">
            {hud.kills}{' '}
            <span className="muted-sep">
              {isZh ? `/ 漏 ${hud.leaks}` : `/ ${hud.leaks} leaked`}
            </span>
          </span>
        </div>
      </div>

      <div className="top-bar-controls">
        <button
          type="button"
          className="btn-control is-accent control-secondary"
          onClick={onOpenCampaign}
          title={
            isZh
              ? '選擇全部 44 張戰役地圖與閱讀劇情簡報（快捷鍵 C）'
              : 'Browse all 44 campaign maps and mission briefings (hotkey C)'
          }
        >
          <MapIcon size={15} aria-hidden="true" />
          <span>{isZh ? '戰役地圖' : 'Campaign'}</span>
        </button>

        <label className="difficulty-select-wrap control-secondary">
          <span className="sr-only">{isZh ? '難度' : 'Difficulty'}</span>
          <select
            className="difficulty-select"
            value={hud.difficultyIndex}
            onChange={(e) => onRequestChangeDifficulty(Number(e.target.value))}
            title={isZh ? '切換難度並重新開局' : 'Change difficulty and restart match'}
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
          className={`btn-control control-secondary ${hud.mode === 'survival' ? 'is-active' : ''}`}
          onClick={onRequestToggleMode}
          title={
            isZh
              ? '切換戰役（Campaign）／無盡生存（Survival）模式並重新開局'
              : 'Toggle Campaign / Survival mode and restart match'
          }
        >
          <span>
            {hud.mode === 'survival'
              ? isZh
                ? '無盡模式'
                : 'Survival'
              : isZh
                ? '戰役模式'
                : 'Campaign'}
          </span>
        </button>

        <button
          type="button"
          className={`btn-control control-core ${hud.paused ? 'is-active' : ''}`}
          onClick={togglePauseAction}
          title={isZh ? '暫停／繼續（空白鍵）' : 'Pause / Resume (Space)'}
          aria-label={
            hud.paused
              ? isZh
                ? '繼續遊戲'
                : 'Resume game'
              : isZh
                ? '暫停遊戲'
                : 'Pause game'
          }
        >
          {hud.paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
          <span className="control-label">
            {hud.paused ? (isZh ? '繼續' : 'Resume') : isZh ? '暫停' : 'Pause'}
          </span>
        </button>

        <button
          type="button"
          className={`btn-control control-core ${hud.gameSpeed > 1 ? 'is-active' : ''}`}
          onClick={() =>
            setSpeedAction(hud.gameSpeed === 1 ? 2 : hud.gameSpeed === 2 ? 3 : 1)
          }
          title={isZh ? '切換 1x / 2x / 3x 模擬速度' : 'Cycle simulation speed (1x / 2x / 3x)'}
          aria-label={
            isZh
              ? `模擬速度 ${hud.gameSpeed}x，點擊切換`
              : `Simulation speed ${hud.gameSpeed}x, click to cycle`
          }
        >
          <FastForward size={15} aria-hidden="true" />
          <span>{hud.gameSpeed}x</span>
        </button>

        <button
          type="button"
          className={`btn-control control-secondary ${showTacticalOverlay ? 'is-active' : ''}`}
          onClick={toggleTacticalOverlayAction}
          title={isZh ? '顯示／隱藏路徑與建築格導引' : 'Toggle tactical path & slot overlay'}
        >
          <Layers size={15} aria-hidden="true" />
          <span>{isZh ? '導引' : 'Overlay'}</span>
        </button>

        <button
          type="button"
          className={`btn-control control-secondary ${hud.sandboxUnlockAllTowers ? 'is-active' : ''}`}
          onClick={toggleSandboxTowersAction}
          title={
            isZh
              ? '開啟後可於目前關卡自由建造全部 18 種砲塔'
              : 'Unlock all 18 towers in the current map'
          }
        >
          <Sparkles size={15} aria-hidden="true" />
          <span>
            {hud.sandboxUnlockAllTowers
              ? isZh
                ? '全塔已開'
                : 'All Towers'
              : isZh
                ? '全塔沙盒'
                : 'Sandbox'}
          </span>
        </button>

        <button
          type="button"
          className="btn-control control-secondary"
          onClick={onRequestRestart}
          title={isZh ? '重新開始此關卡' : 'Restart current map'}
          aria-label={isZh ? '重新開始此關卡' : 'Restart current map'}
        >
          <RotateCcw size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="btn-control control-audio"
          onClick={toggleMuteAction}
          title={
            progress.muted
              ? isZh
                ? '開啟音效'
                : 'Unmute audio'
              : isZh
                ? '靜音'
                : 'Mute audio'
          }
          aria-label={
            progress.muted
              ? isZh
                ? '開啟音效'
                : 'Unmute audio'
              : isZh
                ? '靜音'
                : 'Mute audio'
          }
        >
          {progress.muted ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
        </button>

        <button
          type="button"
          className="btn-control control-audio-settings"
          onClick={onOpenAudio}
          title={
            isZh
              ? '調整背景音樂、砲塔、怪物與介面音量'
              : 'Adjust BGM, tower, enemy, and UI audio volumes'
          }
          aria-label={isZh ? '音量設定' : 'Audio settings'}
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span className="control-label">{isZh ? '音量' : 'Audio'}</span>
        </button>

        <button
          type="button"
          className="btn-control control-secondary"
          onClick={toggleLanguageAction}
          title={isZh ? '切換介面與劇情語言（正體中文 / English）' : 'Switch language (繁體中文 / English)'}
          aria-label={isZh ? '切換顯示語言' : 'Switch language'}
        >
          <Languages size={15} aria-hidden="true" />
          <span>{isZh ? '繁中' : 'EN'}</span>
        </button>

        <button
          type="button"
          className="btn-control control-secondary"
          onClick={onOpenWiki}
          title={isZh ? '開啟全物件百科圖鑑（快捷鍵 W / I）' : 'Open Encyclopedia Wiki (hotkey W / I)'}
        >
          <BookOpen size={15} aria-hidden="true" />
          <span>{isZh ? '圖鑑 Wiki' : 'Wiki'}</span>
        </button>

        <button
          type="button"
          className="btn-control control-secondary"
          onClick={onOpenHelp}
          title={isZh ? '檢視遊戲規則與快捷鍵' : 'View rules & hotkeys'}
          aria-label={isZh ? '遊戲規則與快捷鍵' : 'Rules and hotkeys'}
        >
          <HelpCircle size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={`btn-control control-core ${isFullscreen ? 'is-active' : ''}`}
          onClick={onToggleFullscreen}
          title={
            isFullscreen
              ? isZh
                ? '退出全螢幕（快捷鍵 F）'
                : 'Exit fullscreen (hotkey F)'
              : isZh
                ? '進入全螢幕模式（快捷鍵 F）'
                : 'Enter fullscreen (hotkey F)'
          }
          aria-label={
            isFullscreen
              ? isZh
                ? '退出全螢幕'
                : 'Exit fullscreen'
              : isZh
                ? '進入全螢幕'
                : 'Enter fullscreen'
          }
        >
          {isFullscreen ? (
            <Minimize2 size={15} aria-hidden="true" />
          ) : (
            <Maximize2 size={15} aria-hidden="true" />
          )}
          <span className="control-label">
            {isFullscreen ? (isZh ? '退出全螢幕' : 'Exit Full') : isZh ? '全螢幕' : 'Fullscreen'}
          </span>
        </button>

        <button
          type="button"
          className="btn-control control-core"
          onClick={onOpenMenu}
          title={isZh ? '開啟遊戲內暫停選單（快捷鍵 M / Esc）' : 'Open pause menu (hotkey M / Esc)'}
          aria-label={isZh ? '開啟選單' : 'Open menu'}
        >
          <Menu size={15} aria-hidden="true" />
          <span className="control-label">{isZh ? '選單' : 'Menu'}</span>
        </button>
      </div>
    </header>
  );
}
