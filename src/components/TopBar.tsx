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
import {
  LANGUAGE_OPTIONS,
  getDifficultyShortLabel,
  getMapDisplayName,
  getRankDisplayName,
  pickLang,
} from '../utils/i18n.ts';
import type { Language } from '../engine/types.ts';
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
  const setLanguageAction = useGameStore((s) => s.setLanguageAction);
  const setPreviewWaveHover = useGameStore((s) => s.setPreviewWaveHover);
  const togglePreviewWavePinned = useGameStore((s) => s.togglePreviewWavePinned);

  if (!catalog || !hud) return null;

  const lang = progress.language;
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
          title={pickLang(
            lang,
            '基地總血量池（漏怪將扣除怪物剩餘 HP）',
            '基地总血量池（漏怪将扣除怪物剩余 HP）',
            'Vault Health Pool (leaked creeps subtract their remaining HP)',
          )}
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

        <div
          className="metric-pill metric-cash"
          title={pickLang(lang, '可用金幣', '可用金币', 'Available Gold')}
        >
          <Coins size={16} aria-hidden="true" />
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
          <Skull size={16} aria-hidden="true" />
          <span className="metric-value">
            {hud.kills}{' '}
            <span className="muted-sep">
              {pickLang(lang, `/ 漏 ${hud.leaks}`, `/ 漏 ${hud.leaks}`, `/ ${hud.leaks} leaked`)}
            </span>
          </span>
        </div>
      </div>

      <div className="top-bar-controls">
        <button
          type="button"
          className="btn-control is-accent control-secondary"
          onClick={onOpenCampaign}
          title={pickLang(
            lang,
            '選擇全部 44 張戰役地圖與閱讀劇情簡報（快捷鍵 C）',
            '选择全部 44 张战役地图与阅读剧情简报（快捷键 C）',
            'Browse all 44 campaign maps and mission briefings (hotkey C)',
          )}
        >
          <MapIcon size={15} aria-hidden="true" />
          <span>{pickLang(lang, '戰役地圖', '战役地图', 'Campaign')}</span>
        </button>

        <label className="difficulty-select-wrap control-secondary">
          <span className="sr-only">{pickLang(lang, '難度', '难度', 'Difficulty')}</span>
          <select
            className="difficulty-select"
            value={hud.difficultyIndex}
            onChange={(e) => onRequestChangeDifficulty(Number(e.target.value))}
            title={pickLang(lang, '切換難度並重新開局', '切换难度并重新开局', 'Change difficulty and restart match')}
          >
            {difficultyNames.map((name, idx) => (
              <option key={name} value={idx}>
                {getDifficultyShortLabel(name, lang)}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className={`btn-control control-secondary ${hud.mode === 'survival' ? 'is-active' : ''}`}
          onClick={onRequestToggleMode}
          title={pickLang(
            lang,
            '切換戰役（Campaign）／無盡生存（Survival）模式並重新開局',
            '切换战役（Campaign）／无尽生存（Survival）模式并重新开局',
            'Toggle Campaign / Survival mode and restart match',
          )}
        >
          <span>
            {hud.mode === 'survival'
              ? pickLang(lang, '無盡模式', '无尽模式', 'Survival')
              : pickLang(lang, '戰役模式', '战役模式', 'Campaign')}
          </span>
        </button>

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

        <button
          type="button"
          className={`btn-control control-secondary ${showTacticalOverlay ? 'is-active' : ''}`}
          onClick={toggleTacticalOverlayAction}
          title={pickLang(
            lang,
            '顯示／隱藏路徑與建築格導引',
            '显示／隐藏路径与建筑格导引',
            'Toggle tactical path & slot overlay',
          )}
        >
          <Layers size={15} aria-hidden="true" />
          <span>{pickLang(lang, '導引', '导引', 'Overlay')}</span>
        </button>

        <button
          type="button"
          className={`btn-control control-secondary ${hud.sandboxUnlockAllTowers ? 'is-active' : ''}`}
          onClick={toggleSandboxTowersAction}
          title={pickLang(
            lang,
            '開啟後可於目前關卡自由建造全部 18 種砲塔',
            '开启后可于当前关卡自由建造全部 18 种炮塔',
            'Unlock all 18 towers in the current map',
          )}
        >
          <Sparkles size={15} aria-hidden="true" />
          <span>
            {hud.sandboxUnlockAllTowers
              ? pickLang(lang, '全塔已開', '全塔已开', 'All Towers')
              : pickLang(lang, '全塔沙盒', '全塔沙盒', 'Sandbox')}
          </span>
        </button>

        <button
          type="button"
          className="btn-control control-secondary"
          onClick={onRequestRestart}
          title={pickLang(lang, '重新開始此關卡', '重新开始此关卡', 'Restart current map')}
          aria-label={pickLang(lang, '重新開始此關卡', '重新开始此关卡', 'Restart current map')}
        >
          <RotateCcw size={15} aria-hidden="true" />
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

        <button
          type="button"
          className="btn-control control-audio-settings"
          onClick={onOpenAudio}
          title={pickLang(
            lang,
            '調整背景音樂、砲塔、怪物與介面音量',
            '调整背景音乐、炮塔、怪物与界面音量',
            'Adjust BGM, tower, enemy, and UI audio volumes',
          )}
          aria-label={pickLang(lang, '音量設定', '音量设置', 'Audio settings')}
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span className="control-label">{pickLang(lang, '音量', '音量', 'Audio')}</span>
        </button>

        <label
          className="language-select-wrap control-secondary"
          title={pickLang(
            lang,
            '選擇顯示語言（正體中文 / 简体中文 / English）',
            '选择显示语言（正體中文 / 简体中文 / English）',
            'Select language (正體中文 / 简体中文 / English)',
          )}
        >
          <Languages size={15} aria-hidden="true" />
          <span className="sr-only">
            {pickLang(lang, '切換顯示語言', '切换显示语言', 'Switch language')}
          </span>
          <select
            className="difficulty-select language-select"
            value={lang}
            onChange={(e) => setLanguageAction(e.target.value as Language)}
            aria-label={pickLang(lang, '切換顯示語言', '切换显示语言', 'Switch language')}
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.shortLabel}
              </option>
            ))}
          </select>
        </label>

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
          <span>{pickLang(lang, '圖鑑 Wiki', '图鉴 Wiki', 'Wiki')}</span>
        </button>

        <button
          type="button"
          className="btn-control control-secondary"
          onClick={onOpenHelp}
          title={pickLang(lang, '檢視遊戲規則與快捷鍵', '查看游戏规则与快捷键', 'View rules & hotkeys')}
          aria-label={pickLang(lang, '遊戲規則與快捷鍵', '游戏规则与快捷键', 'Rules and hotkeys')}
        >
          <HelpCircle size={15} aria-hidden="true" />
        </button>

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
          <span className="control-label">
            {isFullscreen
              ? pickLang(lang, '退出全螢幕', '退出全屏', 'Exit Full')
              : pickLang(lang, '全螢幕', '全屏', 'Fullscreen')}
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
