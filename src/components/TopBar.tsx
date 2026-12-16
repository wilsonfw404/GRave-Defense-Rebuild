import {
  AlertTriangle,
  ArrowUpCircle,
  BookOpen,
  ChevronRight,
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
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getPlayerRankProgress } from '../engine/rules/sharedRules.ts';
import type { EnemyTemplate, Language } from '../engine/types.ts';
import { useGameStore } from '../store/useGameStore.ts';
import {
  LANGUAGE_OPTIONS,
  getDifficultyShortLabel,
  getMapDisplayName,
  getRankDisplayName,
  pickLang,
} from '../utils/i18n.ts';
import { collectWaveThreatBadges } from '../utils/tacticalMeta.ts';

function formatSec(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${sec}s`;
}

export function TopBar({
  isFullscreen,
  upgradeableCount = 0,
  onCycleUpgradeableTower,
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
  upgradeableCount?: number;
  onCycleUpgradeableTower?: () => void;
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
  const isOnline = useGameStore((s) => s.isOnline);
  const showTacticalOverlay = useGameStore((s) => s.showTacticalOverlay);
  const previewWavePinned = useGameStore((s) => s.previewWavePinned);
  const togglePauseAction = useGameStore((s) => s.togglePauseAction);
  const setSpeedAction = useGameStore((s) => s.setSpeedAction);
  const toggleTacticalOverlayAction = useGameStore((s) => s.toggleTacticalOverlayAction);
  const toggleSandboxTowersAction = useGameStore((s) => s.toggleSandboxTowersAction);
  const toggleMuteAction = useGameStore((s) => s.toggleMuteAction);
  const setLanguageAction = useGameStore((s) => s.setLanguageAction);
  const setPreviewWaveHover = useGameStore((s) => s.setPreviewWaveHover);
  const togglePreviewWavePinned = useGameStore((s) => s.togglePreviewWavePinned);

  const [quickOpen, setQuickOpen] = useState(false);
  const quickWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!quickOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (quickWrapRef.current && !quickWrapRef.current.contains(e.target as Node)) {
        setQuickOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuickOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [quickOpen]);

  if (!catalog || !hud) return null;

  const lang = progress.language;
  const map = catalog.mapsById.get(hud.mapId);
  const mapStory = storyData?.maps[String(hud.mapId)];
  const rankInfo = getPlayerRankProgress(catalog, progress.totalPoints);
  const rankLabel = getRankDisplayName(rankInfo.current, lang);
  const hpPct = hud.maxLivesHp > 0 ? Math.max(0, (hud.livesHp / hud.maxLivesHp) * 100) : 0;
  const hpToneClass = hpPct <= 25 ? 'is-danger' : hpPct <= 50 ? 'is-warn' : '';
  const waveProgressPct =
    hud.totalWaves > 0 ? Math.min(100, Math.max(0, (hud.currentWave / hud.totalWaves) * 100)) : 0;
  const nextWaveEtaMs =
    hud.nextWaveTimeMs !== null ? Math.max(0, hud.nextWaveTimeMs - hud.elapsedMs) : null;
  const difficultyNames = map?.difficulty_multipliers.levels ?? [
    'Casual',
    'Normal',
    'Hard',
    'Insane',
  ];
  const currentDiffLabel = getDifficultyShortLabel(
    difficultyNames[hud.difficultyIndex] ?? `Difficulty ${hud.difficultyIndex}`,
    lang,
  );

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
        <button
          type="button"
          className="brand-campaign-btn"
          onClick={onOpenCampaign}
          title={pickLang(
            lang,
            '點擊開啟全部 44 張戰役地圖與劇情簡報（快捷鍵 C）',
            '点击开启全部 44 张战役地图与剧情简报（快捷键 C）',
            'Browse all 44 campaign maps & mission briefings (hotkey C)',
          )}
        >
          <div className="brand-badge" aria-hidden="true">
            GD
          </div>
          <div className="brand-meta">
            <div className="brand-title">
              <span>GRave Defense HD</span>
              <span className="milestone-tag">
                {rankLabel} · {progress.totalPoints}pt
              </span>
            </div>
            <div className="brand-subtitle">
              <MapIcon size={12} className="brand-subtitle-chevron" aria-hidden="true" />
              <span className="brand-subtitle-map">
                Map {hud.mapId}: {mapTitle}
              </span>
              <span>
                · {currentDiffLabel}
                {hud.mode === 'survival'
                  ? pickLang(lang, ' · 無盡', ' · 无尽', ' · Survival')
                  : ''}
              </span>
              <ChevronRight size={13} className="brand-subtitle-chevron" aria-hidden="true" />
            </div>
          </div>
        </button>
      </div>

      <div className="hud-metrics">
        <div
          className={`metric-pill metric-hp ${hpToneClass}`}
          title={pickLang(
            lang,
            '基地總血量池（漏怪將扣除怪物剩餘 HP）',
            '基地总血量池（漏怪将扣除怪物剩余 HP）',
            'Vault Health Pool (leaked creeps subtract their remaining HP)',
          )}
        >
          <Shield size={15} aria-hidden="true" />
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
                    hpPct > 50 ? '#34d399' : hpPct > 25 ? '#fbbf24' : '#ef4444',
                }}
              />
            </div>
          </div>
        </div>

        <div
          className="metric-pill metric-cash"
          title={pickLang(lang, '可用金幣', '可用金币', 'Available Gold')}
        >
          <Coins size={15} aria-hidden="true" />
          <span className="metric-value">${hud.cash}</span>
        </div>

        <div
          className={`metric-pill metric-wave ${previewWavePinned ? 'is-wave-pinned' : ''}`}
          title={
            nextWaveThreats.length > 0
              ? pickLang(
                  lang,
                  `懸停預覽下一波路徑 · 威脅：${nextWaveThreats.map((t) => t.label).join('、')}`,
                  `悬停预览下一波路径 · 威胁：${nextWaveThreats.map((t) => t.label).join('、')}`,
                  `Hover to preview next wave path · Threats: ${nextWaveThreats.map((t) => t.label).join(', ')}`,
                )
              : pickLang(
                  lang,
                  '目前波次與下一波倒數（懸停預覽下一波進攻路徑）',
                  '当前波次与下一波倒数（悬停预览下一波进攻路径）',
                  'Current wave & next wave countdown (hover to preview path)',
                )
          }
          onMouseEnter={() => setPreviewWaveHover(true)}
          onMouseLeave={() => setPreviewWaveHover(false)}
        >
          <Waves size={15} aria-hidden="true" />
          <div className="metric-wave-col">
            <span className="metric-value">
              {hud.mode === 'survival'
                ? `S#${hud.survivalCycle + 1} · W${hud.currentWave}`
                : `W${hud.currentWave}/${hud.totalWaves}`}
            </span>
            {hud.mode !== 'survival' && hud.totalWaves > 0 && (
              <div className="wave-mini-track" aria-hidden="true">
                <div className="wave-mini-fill" style={{ width: `${waveProgressPct}%` }} />
              </div>
            )}
          </div>
          <button
            type="button"
            className={`btn-inline-waves ${wavesOpen ? 'is-active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onOpenWaves();
            }}
            aria-haspopup="dialog"
            aria-expanded={wavesOpen}
            title={pickLang(
              lang,
              '點擊查看本關卡所有波次的敵人種類與數量',
              '点击查看本关卡所有波次的敌人种类与数量',
              'View all waves and enemy breakdown for this map',
            )}
          >
            <ListOrdered size={12} aria-hidden="true" />
            <span>{pickLang(lang, '全波次', '全波次', 'Waves')}</span>
          </button>
          {topThreatBadges.length > 0 && (
            <button
              type="button"
              className="topbar-threat-strip"
              onClick={() => togglePreviewWavePinned()}
              aria-pressed={previewWavePinned}
              title={pickLang(
                lang,
                `點擊切換鎖定預覽下一波路徑（${nextWaveThreats.map((t) => t.label).join('、')}）`,
                `点击切换锁定预览下一波路径（${nextWaveThreats.map((t) => t.label).join('、')}）`,
                `Click to pin next wave path preview (${nextWaveThreats.map((t) => t.label).join(', ')})`,
              )}
            >
              <AlertTriangle size={12} aria-hidden="true" />
              {topThreatBadges.map((badge) => (
                <span key={badge.id} className={`threat-badge threat-${badge.tone}`}>
                  <span aria-hidden="true">{badge.symbol}</span>
                  <span className="threat-badge-label">{badge.shortLabel}</span>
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
              title={pickLang(
                lang,
                '提前呼叫下一波（快捷鍵 N；懸停可預覽進攻路徑）',
                '提前呼叫下一波（快捷键 N；悬停可预览进攻路径）',
                'Call next wave early (hotkey N; hover to preview path)',
              )}
            >
              <span>{pickLang(lang, '下一波', '下一波', 'Next')}</span>
              <span className="inline-wave-time">{formatSec(nextWaveEtaMs)}</span>
            </button>
          )}
        </div>

        <div
          className="metric-pill metric-kills"
          title={pickLang(lang, '擊殺數 / 漏怪數', '击杀数 / 漏怪数', 'Kills / Leaks')}
        >
          <Skull size={15} aria-hidden="true" />
          <span className="metric-value">
            {hud.kills}{' '}
            <span className="muted-sep">
              {pickLang(lang, `/ 漏 ${hud.leaks}`, `/ 漏 ${hud.leaks}`, `/ ${hud.leaks} leaked`)}
            </span>
          </span>
        </div>

        {!isOnline && (
          <div
            className="metric-pill metric-offline"
            title={pickLang(
              lang,
              '目前已切換至 PWA 離線快取模式，可繼續離線遊玩',
              '目前已切换至 PWA 离线缓存模式，可继续离线游玩',
              'Playing in PWA offline cache mode',
            )}
          >
            <WifiOff size={14} aria-hidden="true" />
            <span className="control-label">
              {pickLang(lang, '離線', '离线', 'Offline')}
            </span>
          </div>
        )}
      </div>

      <div className="top-bar-controls">
        {onCycleUpgradeableTower && (
          <button
            type="button"
            className={`btn-control control-core btn-upgrade-jump ${
              upgradeableCount > 0 && hud.phase === 'playing' ? 'has-upgradeable' : 'is-empty'
            }`}
            disabled={upgradeableCount === 0 || hud.phase !== 'playing'}
            onClick={onCycleUpgradeableTower}
            title={
              upgradeableCount > 0 && hud.phase === 'playing'
                ? pickLang(
                    lang,
                    `有 ${upgradeableCount} 座砲塔可立即升級，點擊快速定位（快捷鍵 Tab）`,
                    `有 ${upgradeableCount} 座炮塔可立即升级，点击快速定位（快捷键 Tab）`,
                    `${upgradeableCount} tower(s) ready to upgrade — click to focus (hotkey Tab)`,
                  )
                : pickLang(
                    lang,
                    '目前沒有可立即升級的砲塔（快捷鍵 Tab）',
                    '当前没有可立即升级的炮塔（快捷键 Tab）',
                    'No towers currently ready to upgrade (hotkey Tab)',
                  )
            }
            aria-label={pickLang(
              lang,
              `可升級砲塔 ${upgradeableCount} 座`,
              `可升级炮塔 ${upgradeableCount} 座`,
              `${upgradeableCount} upgradeable towers`,
            )}
          >
            <ArrowUpCircle size={15} aria-hidden="true" />
            <span className="control-label control-label-xl">
              {pickLang(lang, '可升級', '可升级', 'Upgrade')}
            </span>
            <span className="upgrade-jump-badge">{upgradeableCount}</span>
          </button>
        )}

        <button
          type="button"
          className={`btn-control control-core ${hud.paused ? 'is-active' : ''}`}
          onClick={togglePauseAction}
          title={pickLang(lang, '暫停／繼續（空白鍵）', '暂停／继续（空格键）', 'Pause / Resume (Space)')}
          aria-label={
            hud.paused
              ? pickLang(lang, '繼續遊戲', '继续游戏', 'Resume game')
              : pickLang(lang, '暫停遊戲', '暂停游戏', 'Pause game')
          }
        >
          {hud.paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
          <span className="control-label">
            {hud.paused
              ? pickLang(lang, '繼續', '继续', 'Resume')
              : pickLang(lang, '暫停', '暂停', 'Pause')}
          </span>
        </button>

        <button
          type="button"
          className={`btn-control control-core ${hud.gameSpeed > 1 ? 'is-active' : ''}`}
          onClick={() =>
            setSpeedAction(hud.gameSpeed === 1 ? 2 : hud.gameSpeed === 2 ? 3 : 1)
          }
          title={pickLang(
            lang,
            '切換 1x / 2x / 3x 模擬速度',
            '切换 1x / 2x / 3x 模拟速度',
            'Cycle simulation speed (1x / 2x / 3x)',
          )}
          aria-label={pickLang(
            lang,
            `模擬速度 ${hud.gameSpeed}x，點擊切換`,
            `模拟速度 ${hud.gameSpeed}x，点击切换`,
            `Simulation speed ${hud.gameSpeed}x, click to cycle`,
          )}
        >
          <FastForward size={15} aria-hidden="true" />
          <span>{hud.gameSpeed}x</span>
        </button>

        <span className="topbar-divider" aria-hidden="true" />

        <button
          type="button"
          className={`btn-control control-secondary ${showTacticalOverlay ? 'is-tech-active' : ''}`}
          onClick={toggleTacticalOverlayAction}
          title={pickLang(
            lang,
            '顯示／隱藏路徑與建築格導引',
            '显示／隐藏路径与建筑格导引',
            'Toggle tactical path & slot overlay',
          )}
        >
          <Layers size={15} aria-hidden="true" />
          <span className="control-label-xl">{pickLang(lang, '導引', '导引', 'Overlay')}</span>
        </button>

        <button
          type="button"
          className="btn-control control-secondary"
          onClick={onOpenWiki}
          title={pickLang(
            lang,
            '開啟全物件百科圖鑑（快捷鍵 W / I）',
            '开启全物件百科图鉴（快捷键 W / I）',
            'Open Encyclopedia Wiki (hotkey W / I)',
          )}
        >
          <BookOpen size={15} aria-hidden="true" />
          <span className="control-label-xl">{pickLang(lang, '圖鑑', '图鉴', 'Wiki')}</span>
        </button>

        <button
          type="button"
          className="btn-control control-audio"
          onClick={toggleMuteAction}
          title={
            progress.muted
              ? pickLang(lang, '開啟音效', '开启音效', 'Unmute audio')
              : pickLang(lang, '靜音', '静音', 'Mute audio')
          }
          aria-label={
            progress.muted
              ? pickLang(lang, '開啟音效', '开启音效', 'Unmute audio')
              : pickLang(lang, '靜音', '静音', 'Mute audio')
          }
        >
          {progress.muted ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
        </button>

        <div ref={quickWrapRef} className="quick-settings-wrap control-secondary">
          <button
            type="button"
            className={`btn-control ${quickOpen || hud.sandboxUnlockAllTowers ? 'is-active' : ''}`}
            onClick={() => setQuickOpen((v) => !v)}
            aria-expanded={quickOpen}
            aria-haspopup="true"
            title={pickLang(
              lang,
              '戰局快捷設定：難度、模式、全塔沙盒、音量、語言與重開',
              '战局快捷设置：难度、模式、全塔沙盒、音量、语言与重开',
              'Quick match settings: difficulty, mode, sandbox, audio, language & restart',
            )}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>{pickLang(lang, '設定', '设置', 'Setup')}</span>
          </button>

          {quickOpen && (
            <div
              className="quick-settings-popover"
              role="dialog"
              aria-label={pickLang(lang, '戰局快捷設定', '战局快捷设置', 'Quick Match Settings')}
            >
              <div className="quick-settings-title">
                <span>{pickLang(lang, '戰局快捷設定', '战局快捷设置', 'Match Setup')}</span>
                <button
                  type="button"
                  className="toast-dismiss-btn"
                  onClick={() => setQuickOpen(false)}
                  aria-label={pickLang(lang, '關閉設定', '关闭设置', 'Close settings')}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>

              <label className="quick-settings-row">
                <span>{pickLang(lang, '戰役難度', '战役难度', 'Difficulty')}</span>
                <select
                  className="difficulty-select"
                  value={hud.difficultyIndex}
                  onChange={(e) => {
                    setQuickOpen(false);
                    onRequestChangeDifficulty(Number(e.target.value));
                  }}
                >
                  {difficultyNames.map((name, idx) => (
                    <option key={name} value={idx}>
                      {getDifficultyShortLabel(name, lang)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="quick-settings-row">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Languages size={14} aria-hidden="true" />
                  {pickLang(lang, '介面語言', '界面语言', 'Language')}
                </span>
                <select
                  className="difficulty-select"
                  value={lang}
                  onChange={(e) => setLanguageAction(e.target.value as Language)}
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="quick-settings-divider" />

              <div className="quick-settings-grid">
                <button
                  type="button"
                  className={`btn-control ${hud.mode === 'survival' ? 'is-active' : ''}`}
                  onClick={() => {
                    setQuickOpen(false);
                    onRequestToggleMode();
                  }}
                >
                  <Waves size={14} aria-hidden="true" />
                  <span>
                    {hud.mode === 'survival'
                      ? pickLang(lang, '無盡生存', '无尽生存', 'Survival')
                      : pickLang(lang, '戰役模式', '战役模式', 'Campaign')}
                  </span>
                </button>

                <button
                  type="button"
                  className={`btn-control ${hud.sandboxUnlockAllTowers ? 'is-active' : ''}`}
                  onClick={toggleSandboxTowersAction}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  <span>
                    {hud.sandboxUnlockAllTowers
                      ? pickLang(lang, '全塔已開', '全塔已开', 'All Towers')
                      : pickLang(lang, '全塔沙盒', '全塔沙盒', 'Sandbox')}
                  </span>
                </button>

                <button
                  type="button"
                  className="btn-control"
                  onClick={() => {
                    setQuickOpen(false);
                    onOpenAudio();
                  }}
                >
                  <Volume2 size={14} aria-hidden="true" />
                  <span>{pickLang(lang, '音量混音', '音量混音', 'Audio Mixer')}</span>
                </button>

                <button
                  type="button"
                  className="btn-control"
                  onClick={() => {
                    setQuickOpen(false);
                    onOpenHelp();
                  }}
                >
                  <HelpCircle size={14} aria-hidden="true" />
                  <span>{pickLang(lang, '規則熱鍵', '规则热键', 'Rules & Keys')}</span>
                </button>
              </div>

              <button
                type="button"
                className="btn-control"
                onClick={() => {
                  setQuickOpen(false);
                  onRequestRestart();
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>{pickLang(lang, '重新開始本關卡', '重新开始本关卡', 'Restart Current Map')}</span>
              </button>
            </div>
          )}
        </div>

        <span className="topbar-divider" aria-hidden="true" />

        <button
          type="button"
          className={`btn-control control-core ${isFullscreen ? 'is-active' : ''}`}
          onClick={onToggleFullscreen}
          title={
            isFullscreen
              ? pickLang(lang, '退出全螢幕（快捷鍵 F）', '退出全屏（快捷键 F）', 'Exit fullscreen (hotkey F)')
              : pickLang(lang, '進入全螢幕模式（快捷鍵 F）', '进入全屏模式（快捷键 F）', 'Enter fullscreen (hotkey F)')
          }
          aria-label={
            isFullscreen
              ? pickLang(lang, '退出全螢幕', '退出全屏', 'Exit fullscreen')
              : pickLang(lang, '進入全螢幕', '进入全屏', 'Enter fullscreen')
          }
        >
          {isFullscreen ? (
            <Minimize2 size={15} aria-hidden="true" />
          ) : (
            <Maximize2 size={15} aria-hidden="true" />
          )}
          <span className="control-label control-label-xl">
            {isFullscreen
              ? pickLang(lang, '退出全螢幕', '退出全屏', 'Exit')
              : pickLang(lang, '全螢幕', '全屏', 'Full')}
          </span>
        </button>

        <button
          type="button"
          className="btn-control control-core"
          onClick={onOpenMenu}
          title={pickLang(
            lang,
            '開啟遊戲內暫停選單（快捷鍵 M / Esc）',
            '开启游戏内暂停菜单（快捷键 M / Esc）',
            'Open pause menu (hotkey M / Esc)',
          )}
          aria-label={pickLang(lang, '開啟選單', '开启菜单', 'Open menu')}
        >
          <Menu size={15} aria-hidden="true" />
          <span className="control-label">{pickLang(lang, '選單', '菜单', 'Menu')}</span>
        </button>
      </div>
    </header>
  );
}
