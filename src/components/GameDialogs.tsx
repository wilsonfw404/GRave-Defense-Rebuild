import {
  AlertTriangle,
  Award,
  BarChart3,
  Check,
  Coins,
  Copy,
  Download,
  HardDriveDownload,
  History,
  Sparkles,
  Trophy,
  Upload,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getPlayerRankProgress,
} from '../engine/rules/sharedRules.ts';
import {
  exportPlayerProgressCode,
  importPlayerProgressCode,
} from '../engine/storage.ts';
import type { Language } from '../engine/types.ts';
import { getTowerVisualTier } from '../engine/rules/sharedRules.ts';
import { useGameStore } from '../store/useGameStore.ts';
import {
  LANGUAGE_OPTIONS,
  getCampaignDisplayName,
  getCampaignWinText,
  getDifficultyShortLabel,
  getMapDisplayName,
  getOutcomeCaption,
  getOutcomeLoseDesc,
  getRankDescription,
  getRankDisplayName,
  getRankDisplayNameById,
  getTowerDisplayName,
  pickLang,
} from '../utils/i18n.ts';
import { isServiceWorkerSupported } from '../utils/pwa.ts';
import { formatCompactNumber, formatDurationClock } from '../utils/tacticalMeta.ts';

const DAMAGE_SHARE_COLORS = [
  '#38bdf8',
  '#f59e0b',
  '#a855f7',
  '#22c55e',
  '#f43f5e',
  '#14b8a6',
  '#fb923c',
  '#818cf8',
];

export interface ConfirmActionRequest {
  title: string;
  message: string;
  detail?: string;
  confirmLabel: string;
  tone?: 'danger' | 'warn';
  onConfirm: () => void;
}

export function useLightDismissFallback(
  dialogRef: React.RefObject<HTMLDialogElement | null>,
  onClose?: () => void,
) {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose?.();
    };
    dialog.addEventListener('close', handleClose);

    let cleanupOutside: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const onDown = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e)) {
          dialog.close();
        }
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupOutside = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupOutside?.();
    };
  }, [dialogRef, onClose]);
}

export function HelpDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const lang = useGameStore((s) => s.progress.language);
  useLightDismissFallback(ref, onClose);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="game-dialog"
      aria-labelledby="help-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <h1 id="help-dialog-title" className="dialog-title">
        {pickLang(
          lang,
          'GRave Defense HD — 核心規則與操作總覽',
          'GRave Defense HD — 核心规则与操作总览',
          'GRave Defense HD — Core Rules & Controls',
        )}
      </h1>
      <div className="dialog-body">
        {lang === 'zh-TW' ? (
          <ul>
            <li>
              <strong>生命值池（Health Pool）</strong>：怪物抵達終點時扣除<strong>該怪物剩餘的 HP</strong>（歸零即戰敗）。
            </li>
            <li>
              <strong>全 18 種砲塔機制</strong>：包含 <code>Simple</code>、<code>Pierce</code>、<code>SplashTarget</code>、<code>Net</code>、<code>Range</code>（特斯拉）、<code>RangeSlow</code>（冰凍器）、<code>Slow</code>、<code>SplashArc</code>（噴火器）、<code>Chain</code>（霹靂雷電塔）、<code>Laser</code>、<code>Napalm</code>（燃燒地面）、<code>Mine/MineNet</code>（地雷）、<code>MoneyTower</code>（範圍增金）與 <code>PowerTower</code>（光環增傷加速）。
            </li>
            <li>
              <strong>特殊怪物與戰場掉落</strong>：小心 <code>神風敢死隊</code>（自爆毀塔）、<code>死神</code>（治療光環）、<code>霜凍蜘蛛</code>（冰凍鎖塔）、<code>暗影技師</code>（降級干擾）、<code>載人龍</code>（亡語放怪）與 <code>外星女王／殭屍聖誕老人</code>（召喚子怪）。點擊場上掉落道具可觸發黃金／補血／升級／炸藥／冷凍方塊！
            </li>
            <li>
              <strong>快捷鍵與手勢</strong>：<code>1–9</code> 建塔、<code>Tab</code>（<code>Shift+Tab</code>）輪選可升級砲塔、<code>U</code> 升級、<code>S</code>／<code>Delete</code> 出售、<code>N</code> 提前下一波、<code>+</code>/<code>-</code>/<code>0</code> 縮放視野、方向鍵或縮放後 <code>WASD</code> 平移視野、<code>F</code> 全螢幕、<code>C</code> 戰役地圖、<code>W</code>/<code>I</code> 圖鑑、<code>M</code> 暫停選單、<code>Space</code> 暫停。觸控裝置支援<strong>雙指縮放、拖曳平移、環形快捷輪盤與震動回饋</strong>。
            </li>
          </ul>
        ) : lang === 'zh-CN' ? (
          <ul>
            <li>
              <strong>生命值池（Health Pool）</strong>：怪物抵达终点时扣除<strong>该怪物剩余的 HP</strong>（归零即战败）。
            </li>
            <li>
              <strong>全 18 种炮塔机制</strong>：包含 <code>Simple</code>、<code>Pierce</code>、<code>SplashTarget</code>、<code>Net</code>、<code>Range</code>（特斯拉）、<code>RangeSlow</code>（冰冻器）、<code>Slow</code>、<code>SplashArc</code>（喷火器）、<code>Chain</code>（霹雳雷电塔）、<code>Laser</code>、<code>Napalm</code>（燃烧地面）、<code>Mine/MineNet</code>（地雷）、<code>MoneyTower</code>（范围增金）与 <code>PowerTower</code>（光环增伤加速）。
            </li>
            <li>
              <strong>特殊怪物与战场掉落</strong>：小心 <code>神风敢死队</code>（自爆毁塔）、<code>死神</code>（治疗光环）、<code>霜冻蜘蛛</code>（冰冻锁塔）、<code>暗影技师</code>（降级干扰）、<code>载人龙</code>（亡语放怪）与 <code>外星女王／僵尸圣诞老人</code>（召唤子怪）。点击场上掉落道具可触发黄金／回血／升级／炸药／冷冻方块！
            </li>
            <li>
              <strong>快捷键与手势</strong>：<code>1–9</code> 建塔、<code>Tab</code>（<code>Shift+Tab</code>）轮选可升级炮塔、<code>U</code> 升级、<code>S</code>／<code>Delete</code> 出售、<code>N</code> 提前下一波、<code>+</code>/<code>-</code>/<code>0</code> 缩放视野、方向键或缩放后 <code>WASD</code> 平移视野、<code>F</code> 全屏、<code>C</code> 战役地图、<code>W</code>/<code>I</code> 图鉴、<code>M</code> 暂停菜单、<code>Space</code> 暂停。触控设备支持<strong>双指缩放、拖拽平移、环形快捷轮盘与振动反馈</strong>。
            </li>
          </ul>
        ) : (
          <ul>
            <li>
              <strong>Health Pool</strong>: Leaked enemies subtract their <strong>remaining HP</strong> from your Vault health pool (0 HP = defeat).
            </li>
            <li>
              <strong>All 18 Tower Classes</strong>: Includes <code>Simple</code>, <code>Pierce</code>, <code>SplashTarget</code>, <code>Net</code>, <code>Range</code> (Tesla), <code>RangeSlow</code> (Freezer), <code>Slow</code>, <code>SplashArc</code> (Flamethrower), <code>Chain</code> (Thunderbolt), <code>Laser</code>, <code>Napalm</code> (burning patch), <code>Mine/MineNet</code>, <code>MoneyTower</code> (bounty aura), and <code>PowerTower</code> (damage &amp; fire-rate aura).
            </li>
            <li>
              <strong>Special Creeps &amp; Drops</strong>: Watch for <code>Kamikaze</code> (destroys towers), <code>Death</code> (heal aura), <code>Frost Spider</code> (freezes towers), <code>Zputnik</code> (downgrades towers), <code>Carrier Dragon</code> (drops creeps), and <code>Alien Queen / Zombie Santa</code> (summoners). Click dropped Gold, Life, Upgrade Kit, Dynamite, or Freezing Cubes directly!
            </li>
            <li>
              <strong>Hotkeys &amp; Gestures</strong>: <code>1–9</code> build, <code>Tab</code> (<code>Shift+Tab</code>) cycle upgradeable towers, <code>U</code> upgrade, <code>S</code>/<code>Delete</code> sell, <code>N</code> next wave, <code>+</code>/<code>-</code>/<code>0</code> zoom, Arrow keys or <code>WASD</code> (when zoomed) pan, <code>F</code> fullscreen, <code>C</code> campaign, <code>W</code>/<code>I</code> wiki, <code>M</code> menu, <code>Space</code> pause. Touch supports <strong>pinch-zoom, pan, radial menu, and haptics</strong>.
            </li>
          </ul>
        )}
      </div>
      <form method="dialog" className="dialog-actions">
        <button value="close" className="btn-primary" autoFocus>
          {pickLang(lang, '了解，返回戰場', '了解，返回战场', 'Got it, Back to Battle')}
        </button>
      </form>
    </dialog>
  );
}

export function ConfirmActionDialog({
  request,
  onCancel,
  onConfirm,
}: {
  request: ConfirmActionRequest | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const confirmedRef = useRef(false);
  const lang = useGameStore((s) => s.progress.language);

  useLightDismissFallback(ref, () => {
    if (confirmedRef.current) {
      confirmedRef.current = false;
      return;
    }
    onCancel();
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (request && !dialog.open) {
      confirmedRef.current = false;
      dialog.showModal();
    } else if (!request && dialog.open) {
      dialog.close();
    }
  }, [request]);

  if (!request) return null;

  return (
    <dialog
      ref={ref}
      className={`game-dialog confirm-action-dialog ${request.tone === 'danger' ? 'is-danger' : 'is-warn'}`}
      aria-labelledby="confirm-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="confirm-dialog-head">
        <AlertTriangle size={20} className="confirm-dialog-icon" aria-hidden="true" />
        <h1 id="confirm-dialog-title" className="dialog-title">
          {request.title}
        </h1>
      </div>
      <div className="dialog-body">
        <p className="confirm-message">{request.message}</p>
        {request.detail && <div className="confirm-detail-box">{request.detail}</div>}
      </div>
      <div className="dialog-actions">
        <button
          type="button"
          className="btn-control"
          autoFocus
          onClick={() => {
            ref.current?.close();
          }}
        >
          {pickLang(lang, '取消，返回戰場', '取消，返回战场', 'Cancel')}
        </button>
        <button
          type="button"
          className={request.tone === 'danger' ? 'btn-danger' : 'btn-primary'}
          onClick={() => {
            confirmedRef.current = true;
            ref.current?.close();
            onConfirm();
          }}
        >
          {request.confirmLabel}
        </button>
      </div>
    </dialog>
  );
}

export function OutcomeDialog() {
  const catalog = useGameStore((s) => s.catalog);
  const storyData = useGameStore((s) => s.storyData);
  const spriteManifest = useGameStore((s) => s.spriteManifest);
  const progress = useGameStore((s) => s.progress);
  const hud = useGameStore((s) => s.hud);
  const lastVictorySummary = useGameStore((s) => s.lastVictorySummary);
  const lastMatchReport = useGameStore((s) => s.lastMatchReport);
  const restartMatch = useGameStore((s) => s.restartMatch);
  const ref = useRef<HTMLDialogElement>(null);

  useLightDismissFallback(ref);

  const isFinished = hud?.phase === 'won' || hud?.phase === 'lost';

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (isFinished && !dialog.open) {
      dialog.showModal();
    } else if (!isFinished && dialog.open) {
      dialog.close();
    }
  }, [isFinished]);

  if (!hud || !catalog) return null;

  const lang = progress.language;
  const isWin = hud.phase === 'won';

  // 尋找同戰役序列的下一關
  let nextMapId: number | null = null;
  for (const seq of catalog.raw.economy_and_rules.campaign_sequences) {
    const idx = seq.map_ids.indexOf(hud.mapId);
    if (idx !== -1 && idx + 1 < seq.map_ids.length) {
      nextMapId = seq.map_ids[idx + 1];
      break;
    }
  }

  const promotedRankId = lastVictorySummary?.promotedToRankId;
  const promotedRank =
    promotedRankId !== null && promotedRankId !== undefined
      ? storyData?.ranks[String(promotedRankId)]
      : null;

  const completedCampaignId = lastVictorySummary?.completedCampaignId;
  const completedCampaign =
    completedCampaignId !== null && completedCampaignId !== undefined
      ? storyData?.campaigns[completedCampaignId]
      : null;

  const topMvpDamage = lastMatchReport?.mvpTowers[0]?.totalDamage ?? 0;

  return (
    <dialog
      ref={ref}
      className="game-dialog outcome-dialog"
      aria-labelledby="outcome-dialog-title"
      {...({ closedby: 'none' } as Record<string, string>)}
    >
      <h1 id="outcome-dialog-title" className="dialog-title">
        {getOutcomeCaption(storyData?.outcome, isWin, lang)}
      </h1>
      <div className="dialog-body outcome-scroll-body">
        <p className="outcome-lead">
          {isWin
            ? pickLang(
                lang,
                `恭喜！您已成功守住 Map ${hud.mapId} 全部 ${hud.totalWaves} 波進攻！`,
                `恭喜！您已成功守住 Map ${hud.mapId} 全部 ${hud.totalWaves} 波进攻！`,
                `Victory! You defended Map ${hud.mapId} through all ${hud.totalWaves} waves!`,
              )
            : getOutcomeLoseDesc(storyData?.outcome, lang)}
        </p>

        {isWin && lastVictorySummary && (
          <div className="outcome-story-stack">
            <div className="wiki-rule-box">
              <strong>
                {pickLang(
                  lang,
                  `獲得軍銜積分：+${lastVictorySummary.earnedPoints} pt`,
                  `获得军衔积分：+${lastVictorySummary.earnedPoints} pt`,
                  `Rank Points Earned: +${lastVictorySummary.earnedPoints} pt`,
                )}
              </strong>
              <span className="slot-coord">
                {pickLang(
                  lang,
                  `總積分：${progress.totalPoints} pt`,
                  `总积分：${progress.totalPoints} pt`,
                  `Total Points: ${progress.totalPoints} pt`,
                )}
              </span>
            </div>
            {promotedRank && promotedRankId !== null && promotedRankId !== undefined && (
              <div className="wiki-rule-box">
                <strong>
                  {pickLang(
                    lang,
                    `軍銜晉升：${getRankDisplayNameById(promotedRankId, promotedRank.name_en, promotedRank.name_zh, lang, promotedRank.name_zh_cn)} (${promotedRank.name_en})`,
                    `军衔晋升：${getRankDisplayNameById(promotedRankId, promotedRank.name_en, promotedRank.name_zh, lang, promotedRank.name_zh_cn)} (${promotedRank.name_en})`,
                    `Rank Promoted: ${promotedRank.name_en}`,
                  )}
                </strong>
                <p className="story-prose story-prose-compact">
                  {getRankDescription(promotedRank, lang)}
                </p>
              </div>
            )}
            {completedCampaign &&
              completedCampaignId !== null &&
              completedCampaignId !== undefined && (
                <div className="wiki-rule-box">
                  <strong>
                    {pickLang(
                      lang,
                      `戰役破關：${getCampaignDisplayName(completedCampaignId, completedCampaign, lang)}`,
                      `战役通关：${getCampaignDisplayName(completedCampaignId, completedCampaign, lang)}`,
                      `Campaign Cleared: ${getCampaignDisplayName(completedCampaignId, completedCampaign, lang)}`,
                    )}
                  </strong>
                  <p className="story-prose story-prose-compact">
                    {getCampaignWinText(completedCampaign, lang)}
                  </p>
                </div>
              )}
          </div>
        )}

        <div className="outcome-stats">
          <div>
            {pickLang(lang, '通關波數：', '通关波数：', 'Waves: ')}
            <strong>
              {hud.currentWave} / {hud.totalWaves}
            </strong>
          </div>
          <div>
            {pickLang(lang, '剩餘基地 HP：', '剩余基地 HP：', 'Vault HP: ')}
            <strong>
              {Math.ceil(hud.livesHp)} / {hud.maxLivesHp}
            </strong>
          </div>
          <div>
            {pickLang(lang, '總擊殺 / 漏怪：', '总击杀 / 漏怪：', 'Kills / Leaks: ')}
            <strong>
              {hud.kills} / {hud.leaks}
            </strong>
          </div>
          <div>
            {pickLang(lang, '累計得分：', '累计得分：', 'Score: ')}
            <strong>{hud.score}</strong>
          </div>
        </div>

        {lastMatchReport && (
          <section
            className="mvp-report-section"
            aria-label={pickLang(
              lang,
              '結算 MVP 戰報與輸出分析',
              '结算 MVP 战报与输出分析',
              'MVP Battle Report & Damage Analysis',
            )}
          >
            <div className="mvp-section-title">
              <Coins size={15} aria-hidden="true" />
              <span>{pickLang(lang, '經濟效率摘要', '经济效率摘要', 'Economy & Efficiency')}</span>
            </div>
            <div className="mvp-economy-grid">
              <div className="mvp-econ-cell">
                <span className="mvp-econ-label">
                  {pickLang(lang, '場上總輸出', '场上总输出', 'Total Damage')}
                </span>
                <strong className="mvp-econ-value">
                  {formatCompactNumber(lastMatchReport.totalDamage)}
                </strong>
              </div>
              <div className="mvp-econ-cell">
                <span className="mvp-econ-label">
                  {pickLang(lang, '砲塔總投資', '炮塔总投资', 'Gold Invested')}
                </span>
                <strong className="mvp-econ-value">
                  ${lastMatchReport.totalInvestedGold.toLocaleString('en-US')}
                  <span className="mvp-econ-sub">
                    {' '}
                    ({lastMatchReport.towerCount}
                    {pickLang(lang, '座', '座', ' towers')})
                  </span>
                </strong>
              </div>
              <div className="mvp-econ-cell">
                <span className="mvp-econ-label">
                  {pickLang(lang, '經濟輸出效率', '经济输出效率', 'Efficiency')}
                </span>
                <strong className="mvp-econ-value is-highlight">
                  {lastMatchReport.damagePerGold.toFixed(1)}{' '}
                  {pickLang(lang, '傷/$', '伤/$', 'DMG/$')}
                </strong>
              </div>
              <div className="mvp-econ-cell">
                <span className="mvp-econ-label">
                  {pickLang(lang, '戰鬥耗時 / 餘金', '战斗耗时 / 余金', 'Time / Cash')}
                </span>
                <strong className="mvp-econ-value">
                  {formatDurationClock(lastMatchReport.elapsedMs)} · ${lastMatchReport.remainingCash}
                </strong>
              </div>
            </div>

            <div className="mvp-section-title">
              <Trophy size={15} aria-hidden="true" />
              <span>
                {pickLang(
                  lang,
                  '本局輸出排行 Top 5（MVP）',
                  '本局输出排行 Top 5（MVP）',
                  'Top 5 Damage Dealers (MVP)',
                )}
              </span>
            </div>
            {lastMatchReport.mvpTowers.length === 0 ? (
              <div className="mvp-empty-note">
                {pickLang(
                  lang,
                  '結算時場上無存活砲塔可統計輸出。',
                  '结算时场上无存活炮塔可统计输出。',
                  'No surviving towers on the map to report.',
                )}
              </div>
            ) : (
              <div className="mvp-ranking-list">
                {lastMatchReport.mvpTowers.map((entry, idx) => {
                  const tpl = catalog.towersById.get(entry.templateId);
                  const icons = spriteManifest?.towers[String(entry.templateId)]?.icons;
                  const iconUrl = icons?.[getTowerVisualTier(entry.levelIndex)] ?? icons?.[0];
                  const relPct = topMvpDamage > 0 ? (entry.totalDamage / topMvpDamage) * 100 : 0;
                  const towerName = tpl
                    ? getTowerDisplayName(tpl, lang)
                    : `Tower #${entry.templateId}`;
                  return (
                    <div
                      key={entry.uid}
                      className={`mvp-rank-row ${idx === 0 ? 'is-mvp-first' : ''}`}
                    >
                      <span className={`mvp-rank-badge rank-${idx + 1}`}>
                        {idx === 0 ? (
                          <>
                            <Award size={12} aria-hidden="true" />
                            <span>MVP</span>
                          </>
                        ) : (
                          `#${idx + 1}`
                        )}
                      </span>
                      {iconUrl && (
                        <img src={iconUrl} alt={towerName} className="mini-tower-icon" />
                      )}
                      <div className="mvp-rank-info">
                        <div className="mvp-rank-top">
                          <strong>{towerName}</strong>
                          <span className="mvp-rank-meta">
                            Lv.{entry.levelIndex + 1} ·{' '}
                            {pickLang(
                              lang,
                              `槽位 #${entry.slotIndex + 1}`,
                              `槽位 #${entry.slotIndex + 1}`,
                              `Slot #${entry.slotIndex + 1}`,
                            )}
                          </span>
                        </div>
                        <div className="mvp-mini-bar-track">
                          <div
                            className="mvp-mini-bar-fill"
                            style={{ width: `${Math.max(entry.totalDamage > 0 ? 4 : 0, relPct)}%` }}
                          />
                        </div>
                      </div>
                      <div className="mvp-rank-numbers">
                        <strong>
                          {formatCompactNumber(entry.totalDamage)}{' '}
                          {pickLang(lang, '傷', '伤', 'DMG')}
                        </strong>
                        <span>
                          {entry.kills} {pickLang(lang, '殺', '杀', 'kills')} ·{' '}
                          {entry.damagePerGold.toFixed(1)}{' '}
                          {pickLang(lang, '傷/$', '伤/$', 'DMG/$')}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {lastMatchReport.damageByType.length > 0 && (
              <>
                <div className="mvp-section-title">
                  <BarChart3 size={15} aria-hidden="true" />
                  <span>
                    {pickLang(lang, '各砲塔類型傷害佔比', '各炮塔类型伤害占比', 'Damage Share by Tower Type')}
                  </span>
                </div>
                <div className="damage-share-list">
                  {lastMatchReport.damageByType.map((item, idx) => {
                    const tpl = catalog.towersById.get(item.templateId);
                    const iconUrl = spriteManifest?.towers[String(item.templateId)]?.icons[0];
                    const barColor = DAMAGE_SHARE_COLORS[idx % DAMAGE_SHARE_COLORS.length];
                    const towerName = tpl
                      ? getTowerDisplayName(tpl, lang)
                      : `Tower #${item.templateId}`;
                    return (
                      <div key={item.templateId} className="damage-share-row">
                        <div className="damage-share-head">
                          <div className="damage-share-label">
                            {iconUrl && (
                              <img src={iconUrl} alt={towerName} className="mini-tower-icon" />
                            )}
                            <span>
                              <strong>{towerName}</strong>
                              <span className="mvp-rank-meta"> ×{item.count}</span>
                            </span>
                          </div>
                          <span className="damage-share-nums">
                            {formatCompactNumber(item.totalDamage)}{' '}
                            {pickLang(lang, '傷', '伤', 'DMG')} ({item.damagePct.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="damage-share-bar-track">
                          <div
                            className="damage-share-bar-fill"
                            style={{
                              width: `${Math.max(item.totalDamage > 0 ? 2 : 0, item.damagePct)}%`,
                              backgroundColor: barColor,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        )}
      </div>
      <form method="dialog" className="dialog-actions">
        <button
          type="button"
          className="btn-control"
          onClick={() => {
            ref.current?.close();
            restartMatch({ mapId: hud.mapId });
          }}
        >
          {pickLang(lang, '重玩此關', '重玩此关', 'Replay Map')}
        </button>
        {isWin && nextMapId !== null && (
          <button
            type="button"
            className="btn-primary"
            autoFocus
            onClick={() => {
              ref.current?.close();
              restartMatch({ mapId: nextMapId! });
            }}
          >
            {pickLang(
              lang,
              `前往下一關（Map ${nextMapId}）`,
              `前往下一关（Map ${nextMapId}）`,
              `Next Map (Map ${nextMapId})`,
            )}
          </button>
        )}
      </form>
    </dialog>
  );
}

export function InGameMenuDialog({
  open,
  isFullscreen,
  onToggleFullscreen,
  onClose,
  onOpenCampaign,
  onOpenWiki,
  onOpenHelp,
  onOpenAudio,
  onOpenSaveTransfer,
}: {
  open: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onClose: (resumePlay?: boolean) => void;
  onOpenCampaign: () => void;
  onOpenWiki: () => void;
  onOpenHelp: () => void;
  onOpenAudio: () => void;
  onOpenSaveTransfer: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const suppressResumeOnClose = useRef(false);
  const [pendingAction, setPendingAction] = useState<
    | null
    | { kind: 'restart' }
    | { kind: 'mode'; nextMode: 'campaign' | 'survival' }
    | { kind: 'difficulty'; difficultyIndex: number; label: string }
  >(null);

  const hud = useGameStore((s) => s.hud);
  const catalog = useGameStore((s) => s.catalog);
  const storyData = useGameStore((s) => s.storyData);
  const progress = useGameStore((s) => s.progress);
  const showTacticalOverlay = useGameStore((s) => s.showTacticalOverlay);
  const restartMatch = useGameStore((s) => s.restartMatch);
  const setSpeedAction = useGameStore((s) => s.setSpeedAction);
  const toggleTacticalOverlayAction = useGameStore((s) => s.toggleTacticalOverlayAction);
  const toggleSandboxTowersAction = useGameStore((s) => s.toggleSandboxTowersAction);
  const toggleMuteAction = useGameStore((s) => s.toggleMuteAction);
  const setLanguageAction = useGameStore((s) => s.setLanguageAction);
  const toggleAutoPauseOnHideAction = useGameStore((s) => s.toggleAutoPauseOnHideAction);
  const toggleConfirmDangerousActionsAction = useGameStore(
    (s) => s.toggleConfirmDangerousActionsAction,
  );
  const toggleRadialMenuAction = useGameStore((s) => s.toggleRadialMenuAction);
  const toggleHapticsAction = useGameStore((s) => s.toggleHapticsAction);
  const toggleAutoPickupResourcesAction = useGameStore((s) => s.toggleAutoPickupResourcesAction);
  const toggleHdEffectsAction = useGameStore((s) => s.toggleHdEffectsAction);
  const toggleCasSharpenAction = useGameStore((s) => s.toggleCasSharpenAction);
  const toggleScreenShakeAction = useGameStore((s) => s.toggleScreenShakeAction);
  const toggleAmbientParticlesAction = useGameStore((s) => s.toggleAmbientParticlesAction);
  const setClassicVisualModeAction = useGameStore((s) => s.setClassicVisualModeAction);

  useLightDismissFallback(ref, () => {
    const shouldResume = !suppressResumeOnClose.current;
    suppressResumeOnClose.current = false;
    setPendingAction(null);
    onClose(shouldResume);
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      suppressResumeOnClose.current = false;
      setPendingAction(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!hud || !catalog) return null;
  const lang = progress.language;
  const map = catalog.mapsById.get(hud.mapId);
  const mapStory = storyData?.maps[String(hud.mapId)];
  const mapLabel = map
    ? `Map ${map.numeric_id} — ${getMapDisplayName(map, mapStory, lang)}`
    : `Map ${hud.mapId}`;
  const difficultyNames = map?.difficulty_multipliers.levels ?? [
    'Casual',
    'Normal',
    'Hard',
    'Insane',
  ];
  const needsConfirm =
    progress.confirmDangerousActions &&
    hud.phase === 'playing' &&
    (hud.currentWave > 0 || hud.towerCount > 0 || hud.elapsedMs > 5000);
  const isClassicVisualMode =
    !progress.hdEffectsEnabled &&
    !progress.casSharpenEnabled &&
    !progress.screenShakeEnabled &&
    !progress.ambientParticlesEnabled;

  const executePendingAction = (
    action:
      | { kind: 'restart' }
      | { kind: 'mode'; nextMode: 'campaign' | 'survival' }
      | { kind: 'difficulty'; difficultyIndex: number; label: string },
  ) => {
    setPendingAction(null);
    suppressResumeOnClose.current = true;
    onClose(false);
    if (action.kind === 'restart') {
      restartMatch({ mapId: hud.mapId });
    } else if (action.kind === 'mode') {
      restartMatch({ mode: action.nextMode });
    } else {
      restartMatch({ difficultyIndex: action.difficultyIndex });
    }
  };

  return (
    <dialog
      ref={ref}
      className="game-dialog in-game-menu-dialog"
      aria-labelledby="in-game-menu-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <h1 id="in-game-menu-title" className="dialog-title">
        {pickLang(lang, '暫停選單（Game Menu）', '暂停菜单（Game Menu）', 'Game Menu (Paused)')}
      </h1>

      <div className="dialog-body">
        <div className="menu-status-line">
          <span>{mapLabel}</span>
          <span>
            {pickLang(
              lang,
              `第 ${hud.currentWave} / ${hud.totalWaves} 波`,
              `第 ${hud.currentWave} / ${hud.totalWaves} 波`,
              `Wave ${hud.currentWave} / ${hud.totalWaves}`,
            )}
          </span>
        </div>

        <div className="in-game-menu-actions">
          <button
            type="button"
            className="btn-primary"
            autoFocus
            onClick={() => onClose(true)}
          >
            {pickLang(lang, '繼續遊戲（Resume）', '继续游戏（Resume）', 'Resume Game')}
          </button>

          {!pendingAction ? (
            <button
              type="button"
              className="btn-control"
              onClick={() => {
                if (needsConfirm) {
                  setPendingAction({ kind: 'restart' });
                } else {
                  executePendingAction({ kind: 'restart' });
                }
              }}
            >
              {pickLang(lang, '重新開始關卡（Restart）', '重新开始关卡（Restart）', 'Restart Map')}
            </button>
          ) : (
            <div className="restart-confirm-box" role="alert">
              <span>
                {pendingAction.kind === 'restart'
                  ? pickLang(
                      lang,
                      '確定要重置目前波次與砲塔，重新開始此關卡嗎？',
                      '确定要重置当前波次与炮塔，重新开始此关卡吗？',
                      'Reset all towers and wave progress and restart this map?',
                    )
                  : pendingAction.kind === 'mode'
                    ? pickLang(
                        lang,
                        `確定要切換至「${pendingAction.nextMode === 'survival' ? '無盡生存' : '戰役模式'}」並重新開局嗎？`,
                        `确定要切换至“${pendingAction.nextMode === 'survival' ? '无尽生存' : '战役模式'}”并重新开局吗？`,
                        `Switch to ${pendingAction.nextMode === 'survival' ? 'Survival' : 'Campaign'} mode and restart?`,
                      )
                    : pickLang(
                        lang,
                        `確定要將難度切換為「${pendingAction.label}」並重新開局嗎？`,
                        `确定要将难度切换为“${pendingAction.label}”并重新开局吗？`,
                        `Switch difficulty to "${pendingAction.label}" and restart?`,
                      )}
              </span>
              <div className="restart-confirm-btns">
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => executePendingAction(pendingAction)}
                >
                  {pickLang(lang, '確定重置', '确定重置', 'Confirm Reset')}
                </button>
                <button
                  type="button"
                  className="btn-control"
                  onClick={() => setPendingAction(null)}
                >
                  {pickLang(lang, '取消', '取消', 'Cancel')}
                </button>
              </div>
            </div>
          )}

          <div className="menu-section-group">
            <span className="menu-section-label">
              {pickLang(lang, '戰局與操作輔助', '战局与操作辅助', 'Battle & Tactical Assists')}
            </span>
            <div className="menu-settings-grid">
              <button
                type="button"
                className={`btn-control ${hud.gameSpeed > 1 ? 'is-active' : ''}`}
                onClick={() =>
                  setSpeedAction(hud.gameSpeed === 1 ? 2 : hud.gameSpeed === 2 ? 3 : 1)
                }
              >
                {pickLang(
                  lang,
                  `遊戲倍速：${hud.gameSpeed}x`,
                  `游戏倍速：${hud.gameSpeed}x`,
                  `Speed: ${hud.gameSpeed}x`,
                )}
              </button>
              <button
                type="button"
                className={`btn-control ${showTacticalOverlay ? 'is-active' : ''}`}
                onClick={toggleTacticalOverlayAction}
              >
                {pickLang(
                  lang,
                  `戰術導引：${showTacticalOverlay ? '顯示' : '隱藏'}`,
                  `战术导引：${showTacticalOverlay ? '显示' : '隐藏'}`,
                  `Overlay: ${showTacticalOverlay ? 'Shown' : 'Hidden'}`,
                )}
              </button>
              <button
                type="button"
                className={`btn-control ${progress.radialMenuEnabled ? 'is-active' : ''}`}
                onClick={toggleRadialMenuAction}
                title={pickLang(
                  lang,
                  '選取槽位時在戰場上展開半透明環形快捷操作輪盤',
                  '选取槽位时在战场上展开半透明环形快捷操作轮盘',
                  'Show quick radial action ring around selected map slots',
                )}
              >
                {pickLang(
                  lang,
                  `環形輪盤：${progress.radialMenuEnabled ? '開啟' : '關閉'}`,
                  `环形轮盘：${progress.radialMenuEnabled ? '开启' : '关闭'}`,
                  `Radial Menu: ${progress.radialMenuEnabled ? 'On' : 'Off'}`,
                )}
              </button>
              <button
                type="button"
                className={`btn-control ${progress.autoPickupResources ? 'is-active' : ''}`}
                onClick={toggleAutoPickupResourcesAction}
                title={pickLang(
                  lang,
                  '自動拾取場上掉落的黃金與生命值道具（炸藥、冷凍方塊與升級套件維持手動點擊）',
                  '自动拾取场上掉落的黄金与生命值道具（炸药、冷冻方块与升级套件维持手动点击）',
                  'Automatically collect dropped Gold & Life pickups (Dynamite, Freeze Cube & Upgrade Kit stay manual)',
                )}
              >
                {pickLang(
                  lang,
                  `自動拾取金/血：${progress.autoPickupResources ? '開啟' : '關閉'}`,
                  `自动拾取金/血：${progress.autoPickupResources ? '开启' : '关闭'}`,
                  `Auto-Pickup $/HP: ${progress.autoPickupResources ? 'On' : 'Off'}`,
                )}
              </button>
              <button
                type="button"
                className={`btn-control ${progress.autoPauseOnHide ? 'is-active' : ''}`}
                onClick={toggleAutoPauseOnHideAction}
                title={pickLang(
                  lang,
                  '切換瀏覽器分頁或手機鎖屏時自動暫停戰局',
                  '切换浏览器标签页或手机锁屏时自动暂停战局',
                  'Auto-pause when switching tabs or locking screen',
                )}
              >
                {pickLang(
                  lang,
                  `切分頁暫停：${progress.autoPauseOnHide ? '開啟' : '關閉'}`,
                  `切标签页暂停：${progress.autoPauseOnHide ? '开启' : '关闭'}`,
                  `Auto-Pause: ${progress.autoPauseOnHide ? 'On' : 'Off'}`,
                )}
              </button>
              <button
                type="button"
                className={`btn-control ${progress.confirmDangerousActions ? 'is-active' : ''}`}
                onClick={toggleConfirmDangerousActionsAction}
                title={pickLang(
                  lang,
                  '重開關卡、切換難度／模式或低血量敏感操作時顯示防誤觸確認',
                  '重开关卡、切换难度／模式或低血量敏感操作时显示防误触确认',
                  'Require confirmation on restarts or low-HP sensitive actions',
                )}
              >
                {pickLang(
                  lang,
                  `防誤觸確認：${progress.confirmDangerousActions ? '開啟' : '關閉'}`,
                  `防误触确认：${progress.confirmDangerousActions ? '开启' : '关闭'}`,
                  `Safety Guard: ${progress.confirmDangerousActions ? 'On' : 'Off'}`,
                )}
              </button>
              <button
                type="button"
                className={`btn-control ${hud.sandboxUnlockAllTowers ? 'is-active' : ''}`}
                onClick={toggleSandboxTowersAction}
              >
                {pickLang(
                  lang,
                  `全塔沙盒：${hud.sandboxUnlockAllTowers ? '開啟' : '關閉'}`,
                  `全塔沙盒：${hud.sandboxUnlockAllTowers ? '开启' : '关闭'}`,
                  `All Towers: ${hud.sandboxUnlockAllTowers ? 'On' : 'Off'}`,
                )}
              </button>
              <button
                type="button"
                className={`btn-control ${hud.mode === 'survival' ? 'is-active' : ''}`}
                onClick={() => {
                  const nextMode = hud.mode === 'survival' ? 'campaign' : 'survival';
                  if (needsConfirm) {
                    setPendingAction({ kind: 'mode', nextMode });
                  } else {
                    executePendingAction({ kind: 'mode', nextMode });
                  }
                }}
              >
                {pickLang(
                  lang,
                  `模式：${hud.mode === 'survival' ? '無盡生存' : '戰役模式'}`,
                  `模式：${hud.mode === 'survival' ? '无尽生存' : '战役模式'}`,
                  `Mode: ${hud.mode === 'survival' ? 'Survival' : 'Campaign'}`,
                )}
              </button>
            </div>
          </div>

          <div className="menu-section-group">
            <span className="menu-section-label">
              {pickLang(lang, '音效與裝置體驗', '音效与设备体验', 'Audio & Display')}
            </span>
            <div className="menu-settings-grid">
              <button
                type="button"
                className={`btn-control ${!progress.muted ? 'is-active' : ''}`}
                onClick={toggleMuteAction}
              >
                {pickLang(
                  lang,
                  `音效：${progress.muted ? '靜音' : '開啟'}`,
                  `音效：${progress.muted ? '静音' : '开启'}`,
                  `Audio: ${progress.muted ? 'Muted' : 'On'}`,
                )}
              </button>
              <button
                type="button"
                className="btn-control"
                onClick={() => {
                  suppressResumeOnClose.current = true;
                  onClose(false);
                  onOpenAudio();
                }}
              >
                {pickLang(lang, '音量與音效設定', '音量与音效设置', 'Audio Mixer')}
              </button>
              <button
                type="button"
                className={`btn-control ${isFullscreen ? 'is-active' : ''}`}
                onClick={onToggleFullscreen}
              >
                {pickLang(
                  lang,
                  `全螢幕：${isFullscreen ? '開啟' : '關閉'}`,
                  `全屏：${isFullscreen ? '开启' : '关闭'}`,
                  `Fullscreen: ${isFullscreen ? 'On' : 'Off'}`,
                )}
              </button>
              <button
                type="button"
                className={`btn-control ${progress.hapticsEnabled ? 'is-active' : ''}`}
                onClick={toggleHapticsAction}
                title={pickLang(
                  lang,
                  '行動裝置操作時提供輕微震動觸覺回饋',
                  '移动设备操作时提供轻微振动触觉反馈',
                  'Subtle vibration feedback on supported mobile devices',
                )}
              >
                {pickLang(
                  lang,
                  `觸覺震動：${progress.hapticsEnabled ? '開啟' : '關閉'}`,
                  `触觉振动：${progress.hapticsEnabled ? '开启' : '关闭'}`,
                  `Haptics: ${progress.hapticsEnabled ? 'On' : 'Off'}`,
                )}
              </button>
            </div>
          </div>

          <div className="menu-visual-section">
            <div className="menu-visual-header">
              <span className="menu-visual-title">
                <Sparkles size={14} aria-hidden="true" />
                {pickLang(lang, '視覺表現與打擊感', '视觉表现与打击感', 'Visuals & Polish')}
              </span>
              <button
                type="button"
                className={`btn-ghost-sm ${isClassicVisualMode ? 'is-active' : ''}`}
                onClick={() => setClassicVisualModeAction(!isClassicVisualMode)}
                title={pickLang(
                  lang,
                  '一鍵切換純原味復古呈現（關閉所有現代視覺特效）或現代 HD 模式',
                  '一键切换纯原味复古呈现（关闭所有现代视觉特效）或现代 HD 模式',
                  'Toggle between pure classic 2011 presentation and modern HD effects',
                )}
              >
                {isClassicVisualMode
                  ? pickLang(lang, '切換現代 HD', '切换现代 HD', 'Enable Modern HD')
                  : pickLang(lang, '純原味模式', '纯原味模式', 'Pure Classic')}
              </button>
            </div>
            <div className="menu-settings-grid">
              <button
                type="button"
                className={`btn-control ${progress.hdEffectsEnabled ? 'is-active' : ''}`}
                onClick={toggleHdEffectsAction}
                title={pickLang(
                  lang,
                  '以 Additive 光暈強化雷射、雷電、火焰與爆炸火光，並啟用火花／煙霧粒子',
                  '以 Additive 光晕强化激光、雷电、火焰与爆炸火光，并启用火花／烟雾粒子',
                  'Additive glow for lasers, lightning, flames, explosions, and pooled spark/smoke particles',
                )}
              >
                {pickLang(
                  lang,
                  `HD 光影特效：${progress.hdEffectsEnabled ? '開啟' : '關閉'}`,
                  `HD 光影特效：${progress.hdEffectsEnabled ? '开启' : '关闭'}`,
                  `HD Glow FX: ${progress.hdEffectsEnabled ? 'On' : 'Off'}`,
                )}
              </button>
              <button
                type="button"
                className={`btn-control ${progress.casSharpenEnabled ? 'is-active' : ''}`}
                onClick={toggleCasSharpenAction}
                title={pickLang(
                  lang,
                  '套用輕量對比自適應銳化濾鏡（CAS），提升底圖與精靈邊緣清晰度',
                  '应用轻量对比自适应锐化滤镜（CAS），提升底图与精灵边缘清晰度',
                  'Apply lightweight Contrast Adaptive Sharpening (CAS) filter for crisp edges',
                )}
              >
                {pickLang(
                  lang,
                  `CAS 銳化：${progress.casSharpenEnabled ? '開啟' : '關閉'}`,
                  `CAS 锐化：${progress.casSharpenEnabled ? '开启' : '关闭'}`,
                  `CAS Sharpen: ${progress.casSharpenEnabled ? 'On' : 'Off'}`,
                )}
              </button>
              <button
                type="button"
                className={`btn-control ${progress.screenShakeEnabled ? 'is-active' : ''}`}
                onClick={toggleScreenShakeAction}
                title={pickLang(
                  lang,
                  '地雷爆炸與漏怪時觸發輕微鏡頭震動（遵循系統減少動態設定）',
                  '地雷爆炸与漏怪时触发轻微镜头震动（遵循系统减少动态设置）',
                  'Subtle camera shake on mine explosions & leaks (respects reduced-motion)',
                )}
              >
                {pickLang(
                  lang,
                  `鏡頭震動：${progress.screenShakeEnabled ? '開啟' : '關閉'}`,
                  `镜头震动：${progress.screenShakeEnabled ? '开启' : '关闭'}`,
                  `Screen Shake: ${progress.screenShakeEnabled ? 'On' : 'Off'}`,
                )}
              </button>
              <button
                type="button"
                className={`btn-control ${progress.ambientParticlesEnabled ? 'is-active' : ''}`}
                onClick={toggleAmbientParticlesAction}
                title={pickLang(
                  lang,
                  '依地圖背景疊加低耗能環境氛圍微粒子（飄雪、灰燼、螢火、薄霧等）',
                  '按地图背景叠加低耗能环境氛围微粒子（飘雪、灰烬、萤火、薄雾等）',
                  'Lightweight map-themed atmosphere particles (snow, embers, mist, fireflies)',
                )}
              >
                {pickLang(
                  lang,
                  `環境氛圍：${progress.ambientParticlesEnabled ? '開啟' : '關閉'}`,
                  `环境氛围：${progress.ambientParticlesEnabled ? '开启' : '关闭'}`,
                  `Atmosphere: ${progress.ambientParticlesEnabled ? 'On' : 'Off'}`,
                )}
              </button>
            </div>
          </div>

          <label className="menu-difficulty-row">
            <span>{pickLang(lang, '顯示語言（Language）', '显示语言（Language）', 'Language')}</span>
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

          <label className="menu-difficulty-row">
            <span>
              {pickLang(
                lang,
                '切換難度（將重新開局）',
                '切换难度（将重新开局）',
                'Difficulty (restarts match)',
              )}
            </span>
            <select
              className="difficulty-select"
              value={hud.difficultyIndex}
              onChange={(e) => {
                const nextIdx = Number(e.target.value);
                const rawLabel = difficultyNames[nextIdx] ?? `Difficulty ${nextIdx}`;
                const label = getDifficultyShortLabel(rawLabel, lang);
                if (needsConfirm) {
                  setPendingAction({ kind: 'difficulty', difficultyIndex: nextIdx, label });
                } else {
                  executePendingAction({ kind: 'difficulty', difficultyIndex: nextIdx, label });
                }
              }}
            >
              {difficultyNames.map((name, idx) => (
                <option key={name} value={idx}>
                  {getDifficultyShortLabel(name, lang)}
                </option>
              ))}
            </select>
          </label>

          <div className="menu-nav-row">
            <button
              type="button"
              className="btn-control"
              onClick={() => {
                suppressResumeOnClose.current = true;
                onClose(false);
                onOpenCampaign();
              }}
            >
              {pickLang(lang, '切換關卡地圖', '切换关卡地图', 'Campaign')}
            </button>
            <button
              type="button"
              className="btn-control"
              onClick={() => {
                suppressResumeOnClose.current = true;
                onClose(false);
                onOpenWiki();
              }}
            >
              {pickLang(lang, '圖鑑與軍銜', '图鉴与军衔', 'Wiki & Ranks')}
            </button>
            <button
              type="button"
              className="btn-control"
              onClick={() => {
                suppressResumeOnClose.current = true;
                onClose(false);
                onOpenHelp();
              }}
            >
              {pickLang(lang, '規則與熱鍵', '规则与热键', 'Rules & Keys')}
            </button>
          </div>

          <button
            type="button"
            className="btn-control"
            onClick={() => {
              suppressResumeOnClose.current = true;
              onClose(false);
              onOpenSaveTransfer();
            }}
          >
            <HardDriveDownload size={15} aria-hidden="true" />
            <span>
              {pickLang(
                lang,
                '跨裝置存檔備份與離線資源（Export / Import / PWA）',
                '跨设备存档备份与离线资源（Export / Import / PWA）',
                'Save Backup & Offline Cache (Export / Import / PWA)',
              )}
            </span>
          </button>

          <a
            href="./legacy/"
            className="btn-control menu-legacy-link"
            title={pickLang(
              lang,
              '前往經典原版（legacy 分支），保留早期介面與視覺呈現',
              '前往经典原版（legacy 分支），保留早期界面与视觉呈现',
              'Switch to Legacy Classic edition (legacy branch)',
            )}
          >
            {pickLang(
              lang,
              '切換至經典原版（Legacy Edition）',
              '切换至经典原版（Legacy Edition）',
              'Switch to Legacy Edition (Classic)',
            )}
          </a>
        </div>
      </div>
    </dialog>
  );
}

function formatImportErrorMessage(
  reason: 'empty' | 'invalid_encoding' | 'invalid_json' | 'unsupported_version' | 'invalid_structure',
  lang: Language,
): string {
  switch (reason) {
    case 'empty':
      return pickLang(lang, '請先貼上備份碼或選擇備份檔案。', '请先粘贴备份码或选择备份文件。', 'Please paste a backup code or select a file.');
    case 'invalid_encoding':
      return pickLang(lang, 'Base64 備份碼編碼格式無效，請確認是否完整複製。', 'Base64 备份码编码格式无效，请确认是否完整复制。', 'Invalid Base64 backup code encoding.');
    case 'invalid_json':
      return pickLang(lang, 'JSON 格式解析失敗，請確認內容未被截斷。', 'JSON 格式解析失败，请确认内容未被截断。', 'Invalid JSON format.');
    case 'unsupported_version':
      return pickLang(lang, '不支援的存檔備份版本。', '不支持的存档备份版本。', 'Unsupported save backup version.');
    default:
      return pickLang(lang, '存檔資料結構不正確，無法識別為《GRave Defense HD》存檔。', '存档数据结构不正确，无法识别为《GRave Defense HD》存档。', 'Unrecognized GRave Defense HD save structure.');
  }
}

export function SaveTransferDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const catalog = useGameStore((s) => s.catalog);
  const progress = useGameStore((s) => s.progress);
  const isOnline = useGameStore((s) => s.isOnline);
  const offlineCacheProgress = useGameStore((s) => s.offlineCacheProgress);
  const importProgressAction = useGameStore((s) => s.importProgressAction);
  const warmOfflineCacheAction = useGameStore((s) => s.warmOfflineCacheAction);

  const [exportFormat, setExportFormat] = useState<'base64' | 'json'>('base64');
  const [copied, setCopied] = useState(false);
  const [importText, setImportText] = useState('');
  const [statusFeedback, setStatusFeedback] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);

  useLightDismissFallback(ref, onClose);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setCopied(false);
      setStatusFeedback(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const lang = progress.language;
  const exportCode = useMemo(
    () => (open ? exportPlayerProgressCode(progress, exportFormat) : ''),
    [open, progress, exportFormat],
  );
  const parsedPreview = useMemo(() => {
    if (!importText.trim()) return null;
    return importPlayerProgressCode(importText);
  }, [importText]);

  const rankInfo = catalog ? getPlayerRankProgress(catalog, progress.totalPoints) : null;
  const rankLabel = rankInfo ? getRankDisplayName(rankInfo.current, lang) : '';
  const clearedCount = Object.keys(progress.completedMaps).length;
  const swSupported = isServiceWorkerSupported();
  const isProdBuild = import.meta.env.PROD;

  const handleCopy = async () => {
    if (!exportCode) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(exportCode);
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = exportCode;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const handleDownloadJson = () => {
    const json = exportPlayerProgressCode(progress, 'json');
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `grave-defense-hd-save-${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result);
        setStatusFeedback(null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleApplyImport = () => {
    const res = importProgressAction(importText);
    if (!res.ok) {
      setStatusFeedback({
        tone: 'err',
        text: formatImportErrorMessage(res.reason, lang),
      });
      return;
    }
    setImportText('');
    setStatusFeedback({
      tone: 'ok',
      text: pickLang(
        res.progress.language,
        `已成功還原存檔：已通關 ${res.summary.clearedMaps} 關 · 總積分 ${res.summary.totalPoints} pt！`,
        `已成功还原存档：已通关 ${res.summary.clearedMaps} 关 · 总积分 ${res.summary.totalPoints} pt！`,
        `Save restored: ${res.summary.clearedMaps} cleared maps · ${res.summary.totalPoints} pt!`,
      ),
    });
  };

  return (
    <dialog
      ref={ref}
      className="game-dialog save-transfer-dialog"
      aria-labelledby="save-transfer-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="save-dialog-head">
        <h1 id="save-transfer-title" className="dialog-title">
          <HardDriveDownload size={18} aria-hidden="true" />
          <span>
            {pickLang(
              lang,
              '跨裝置存檔備份與離線支援',
              '跨设备存档备份与离线支持',
              'Save Backup & Offline Support',
            )}
          </span>
        </h1>
        <button
          type="button"
          className="btn-control"
          onClick={() => ref.current?.close()}
          aria-label={pickLang(lang, '關閉', '关闭', 'Close')}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-body save-transfer-body">
        <div className="save-summary-strip">
          <span>
            {pickLang(lang, '目前軍銜：', '当前军衔：', 'Rank: ')}
            <strong>{rankLabel || '—'}</strong>
          </span>
          <span>
            {pickLang(lang, '已通關：', '已通关：', 'Cleared: ')}
            <strong>{clearedCount} / 41</strong>
          </span>
          <span>
            {pickLang(lang, '總積分：', '总积分：', 'Points: ')}
            <strong>{progress.totalPoints} pt</strong>
          </span>
        </div>

        <section className="save-section-box">
          <div className="save-section-head">
            <strong>
              {pickLang(lang, '匯出存檔備份碼（Export）', '导出存档备份码（Export）', 'Export Save Backup')}
            </strong>
            <div className="save-format-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={exportFormat === 'base64'}
                className={`btn-ghost-sm ${exportFormat === 'base64' ? 'is-active' : ''}`}
                onClick={() => setExportFormat('base64')}
              >
                Base64
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={exportFormat === 'json'}
                className={`btn-ghost-sm ${exportFormat === 'json' ? 'is-active' : ''}`}
                onClick={() => setExportFormat('json')}
              >
                JSON
              </button>
            </div>
          </div>

          <textarea
            className="save-code-textarea"
            readOnly
            value={exportCode}
            rows={3}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={pickLang(lang, '存檔備份碼', '存档备份码', 'Save backup code')}
          />

          <div className="save-action-row">
            <button type="button" className="btn-primary" onClick={() => void handleCopy()}>
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>
                {copied
                  ? pickLang(lang, '已複製備份碼！', '已复制备份码！', 'Copied!')
                  : pickLang(lang, '一鍵複製備份碼', '一键复制备份码', 'Copy Backup Code')}
              </span>
            </button>
            <button type="button" className="btn-control" onClick={handleDownloadJson}>
              <Download size={14} aria-hidden="true" />
              <span>{pickLang(lang, '下載 .json 備份檔', '下载 .json 备份档', 'Download .json')}</span>
            </button>
          </div>
        </section>

        <section className="save-section-box">
          <div className="save-section-head">
            <strong>
              {pickLang(lang, '匯入還原存檔（Import）', '导入还原存档（Import）', 'Import & Restore Save')}
            </strong>
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={13} aria-hidden="true" />
              <span>{pickLang(lang, '讀取備份檔案', '读取备份文件', 'Load File')}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.txt,application/json,text/plain"
              hidden
              onChange={handleFileChange}
            />
          </div>

          <textarea
            className="save-code-textarea"
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              setStatusFeedback(null);
            }}
            rows={3}
            placeholder={pickLang(
              lang,
              '在此貼上 GDHD1:... 備份碼或 JSON 內容…',
              '在此粘贴 GDHD1:... 备份码或 JSON 内容…',
              'Paste GDHD1:... backup code or JSON here…',
            )}
            aria-label={pickLang(lang, '貼上匯入存檔碼', '粘贴导入存档码', 'Paste import save code')}
          />

          {parsedPreview && (
            <div className={`save-preview-banner ${parsedPreview.ok ? 'is-valid' : 'is-invalid'}`}>
              {parsedPreview.ok
                ? pickLang(
                    lang,
                    `偵測到有效存檔：已通關 ${parsedPreview.summary.clearedMaps} 關 · 總積分 ${parsedPreview.summary.totalPoints} pt`,
                    `检测到有效存档：已通关 ${parsedPreview.summary.clearedMaps} 关 · 总积分 ${parsedPreview.summary.totalPoints} pt`,
                    `Valid backup detected: ${parsedPreview.summary.clearedMaps} cleared maps · ${parsedPreview.summary.totalPoints} pt`,
                  )
                : formatImportErrorMessage(parsedPreview.reason, lang)}
            </div>
          )}

          {statusFeedback && (
            <div className={`save-preview-banner ${statusFeedback.tone === 'ok' ? 'is-valid' : 'is-invalid'}`}>
              {statusFeedback.text}
            </div>
          )}

          <div className="save-action-row">
            <button
              type="button"
              className="btn-primary"
              disabled={!parsedPreview?.ok}
              onClick={handleApplyImport}
            >
              <Upload size={14} aria-hidden="true" />
              <span>
                {pickLang(lang, '套用並覆蓋目前存檔', '应用并覆盖当前存档', 'Apply & Overwrite Save')}
              </span>
            </button>
            {importText && (
              <button
                type="button"
                className="btn-control"
                onClick={() => {
                  setImportText('');
                  setStatusFeedback(null);
                }}
              >
                {pickLang(lang, '清除', '清除', 'Clear')}
              </button>
            )}
          </div>
        </section>

        <section className="save-section-box">
          <div className="save-section-head">
            <strong>
              {pickLang(lang, 'PWA 離線快取狀態', 'PWA 离线缓存状态', 'PWA Offline Cache')}
            </strong>
            <span className={`offline-status-pill ${isOnline ? 'is-online' : 'is-offline'}`}>
              {isOnline ? <Wifi size={12} aria-hidden="true" /> : <WifiOff size={12} aria-hidden="true" />}
              <span>
                {isOnline
                  ? pickLang(lang, '連線正常', '连线正常', 'Online')
                  : pickLang(lang, '離線模式', '离线模式', 'Offline')}
              </span>
            </span>
          </div>
          <p className="save-offline-desc">
            {pickLang(
              lang,
              'Service Worker 會自動以 Stale-While-Revalidate 快取核心程式與遊玩過的資源；亦可預先下載全 44 張地圖、精靈與音檔以便無網路時隨時開戰。',
              'Service Worker 会自动以 Stale-While-Revalidate 缓存核心程序与游玩过的资源；亦可预先下载全 44 张地图、精灵与音档以便无网络时随时开战。',
              'Service Worker caches core assets via Stale-While-Revalidate. You can also pre-download all 44 maps, sprites, and audio for full offline play.',
            )}
          </p>
          <div className="save-action-row">
            <button
              type="button"
              className="btn-control"
              disabled={!swSupported || !isProdBuild || !isOnline}
              onClick={() => {
                const ok = warmOfflineCacheAction(true);
                if (!ok) {
                  setStatusFeedback({
                    tone: 'err',
                    text: pickLang(
                      lang,
                      'Service Worker 尚未啟用完成，請於正式建置環境重新整理後再試。',
                      'Service Worker 尚未启用完成，请于正式构建环境刷新后再试。',
                      'Service Worker is not active yet. Reload in a production build and try again.',
                    ),
                  });
                }
              }}
            >
              <HardDriveDownload size={14} aria-hidden="true" />
              <span>
                {offlineCacheProgress && !offlineCacheProgress.done
                  ? pickLang(
                      lang,
                      `快取中 ${offlineCacheProgress.cached} / ${offlineCacheProgress.total}…`,
                      `缓存中 ${offlineCacheProgress.cached} / ${offlineCacheProgress.total}…`,
                      `Caching ${offlineCacheProgress.cached} / ${offlineCacheProgress.total}…`,
                    )
                  : offlineCacheProgress?.done
                    ? pickLang(
                        lang,
                        `已完成全離線快取（${offlineCacheProgress.total} 項）`,
                        `已完成全离线缓存（${offlineCacheProgress.total} 项）`,
                        `Offline Pack Ready (${offlineCacheProgress.total} files)`,
                      )
                    : pickLang(
                        lang,
                        '預先下載全離線資源包（約 14 MB）',
                        '预先下载全离线资源包（约 14 MB）',
                        'Download Full Offline Pack (~14 MB)',
                      )}
              </span>
            </button>
          </div>
        </section>
      </div>
    </dialog>
  );
}

export function ResumeMatchDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const catalog = useGameStore((s) => s.catalog);
  const storyData = useGameStore((s) => s.storyData);
  const progress = useGameStore((s) => s.progress);
  const pendingResumeSnapshot = useGameStore((s) => s.pendingResumeSnapshot);
  const resumePendingMatchAction = useGameStore((s) => s.resumePendingMatchAction);
  const discardPendingMatchAction = useGameStore((s) => s.discardPendingMatchAction);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (pendingResumeSnapshot && !dialog.open) {
      dialog.showModal();
    } else if (!pendingResumeSnapshot && dialog.open) {
      dialog.close();
    }
  }, [pendingResumeSnapshot]);

  if (!pendingResumeSnapshot || !catalog) return null;

  const lang = progress.language;
  const st = pendingResumeSnapshot.state;
  const map = catalog.mapsById.get(st.mapId);
  const mapStory = storyData?.maps[String(st.mapId)];
  const mapTitle = map ? getMapDisplayName(map, mapStory, lang) : `Map ${st.mapId}`;
  const diffRaw = map?.difficulty_multipliers.levels[st.difficultyIndex] ?? 'Normal';
  const diffLabel = getDifficultyShortLabel(diffRaw, lang);
  const savedTimeText = new Date(pendingResumeSnapshot.savedAt).toLocaleString();

  return (
    <dialog
      ref={ref}
      className="game-dialog resume-match-dialog"
      aria-labelledby="resume-match-title"
      {...({ closedby: 'none' } as Record<string, string>)}
    >
      <div className="confirm-dialog-head">
        <History size={20} className="confirm-dialog-icon" aria-hidden="true" />
        <h1 id="resume-match-title" className="dialog-title">
          {pickLang(lang, '繼續上次未完成的戰局？', '继续上次未完成的战局？', 'Resume Previous Battle?')}
        </h1>
      </div>

      <div className="dialog-body">
        <p className="confirm-message">
          {pickLang(
            lang,
            '系統偵測到自動儲存的對戰進度，您可以直接從中斷點繼續防禦，或放棄紀錄展開新戰局。',
            '系统检测到自动保存的对战进度，您可以直接从中断点继续防御，或放弃记录展开新战局。',
            'An auto-saved match was found. You can resume right where you left off or discard it to start fresh.',
          )}
        </p>

        <div className="resume-snapshot-card">
          <div className="resume-snapshot-title">
            <strong>
              Map {st.mapId}: {mapTitle}
            </strong>
            <span className="status-badge status-m2">
              {diffLabel} ·{' '}
              {st.mode === 'survival'
                ? pickLang(lang, '無盡生存', '无尽生存', 'Survival')
                : pickLang(lang, '戰役模式', '战役模式', 'Campaign')}
            </span>
          </div>
          <div className="resume-snapshot-grid">
            <div>
              <span>{pickLang(lang, '波次進度', '波次进度', 'Wave')}</span>
              <strong>
                {st.currentWave} / {st.totalWaves}
              </strong>
            </div>
            <div>
              <span>{pickLang(lang, '基地 HP', '基地 HP', 'Vault HP')}</span>
              <strong>
                {Math.ceil(st.livesHp)} / {st.maxLivesHp}
              </strong>
            </div>
            <div>
              <span>{pickLang(lang, '剩餘金幣', '剩余金币', 'Cash')}</span>
              <strong>${st.cash}</strong>
            </div>
            <div>
              <span>{pickLang(lang, '場上砲塔 / 耗時', '场上炮塔 / 耗时', 'Towers / Time')}</span>
              <strong>
                {st.towers.length} · {formatDurationClock(st.elapsedMs)}
              </strong>
            </div>
          </div>
          <div className="resume-snapshot-time">
            {pickLang(lang, `自動存檔時間：${savedTimeText}`, `自动存档时间：${savedTimeText}`, `Saved: ${savedTimeText}`)}
          </div>
        </div>
      </div>

      <div className="dialog-actions">
        <button
          type="button"
          className="btn-control"
          onClick={discardPendingMatchAction}
        >
          {pickLang(lang, '放棄存檔，開新戰局', '放弃存档，开新战局', 'Discard & New Match')}
        </button>
        <button
          type="button"
          className="btn-primary"
          autoFocus
          onClick={resumePendingMatchAction}
        >
          {pickLang(lang, '繼續上次對戰', '继续上次对战', 'Resume Battle')}
        </button>
      </div>
    </dialog>
  );
}
