import { AlertTriangle, Award, BarChart3, Coins, Sparkles, Trophy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getTowerVisualTier } from '../engine/rules/sharedRules.ts';
import { useGameStore } from '../store/useGameStore.ts';
import {
  getCampaignDisplayName,
  getMapDisplayName,
  getRankDisplayNameById,
  getTowerDisplayName,
} from '../utils/i18n.ts';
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
  const language = useGameStore((s) => s.progress.language);
  const isZh = language === 'zh';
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
        {isZh
          ? 'GRave Defense HD — 核心規則與操作總覽'
          : 'GRave Defense HD — Core Rules & Controls'}
      </h1>
      <div className="dialog-body">
        {isZh ? (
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
          {isZh ? '了解，返回戰場' : 'Got it, Back to Battle'}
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
  const language = useGameStore((s) => s.progress.language);
  const isZh = language === 'zh';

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
          {isZh ? '取消，返回戰場' : 'Cancel'}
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
  const isZh = lang === 'zh';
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
        {isWin
          ? isZh
            ? storyData?.outcome.win_caption_zh || '任務完成！'
            : storyData?.outcome.win_caption_en || 'Mission Accomplished!'
          : isZh
            ? storyData?.outcome.lose_caption_zh || '任務失敗！'
            : storyData?.outcome.lose_caption_en || 'Mission Failed!'}
      </h1>
      <div className="dialog-body outcome-scroll-body">
        <p className="outcome-lead">
          {isWin
            ? isZh
              ? `恭喜！您已成功守住 Map ${hud.mapId} 全部 ${hud.totalWaves} 波進攻！`
              : `Victory! You defended Map ${hud.mapId} through all ${hud.totalWaves} waves!`
            : isZh
              ? storyData?.outcome.lose_desc_zh ||
                '基地生命值池已歸零。調整砲塔配置或升級節奏再挑戰一次！'
              : storyData?.outcome.lose_desc_en || 'Your Vault has fallen.'}
        </p>

        {isWin && lastVictorySummary && (
          <div className="outcome-story-stack">
            <div className="wiki-rule-box">
              <strong>
                {isZh
                  ? `獲得軍銜積分：+${lastVictorySummary.earnedPoints} pt`
                  : `Rank Points Earned: +${lastVictorySummary.earnedPoints} pt`}
              </strong>
              <span className="slot-coord">
                {isZh ? `總積分：${progress.totalPoints} pt` : `Total Points: ${progress.totalPoints} pt`}
              </span>
            </div>
            {promotedRank && promotedRankId !== null && promotedRankId !== undefined && (
              <div className="wiki-rule-box">
                <strong>
                  {isZh
                    ? `軍銜晉升：${getRankDisplayNameById(promotedRankId, promotedRank.name_en, promotedRank.name_zh, 'zh')} (${promotedRank.name_en})`
                    : `Rank Promoted: ${promotedRank.name_en}`}
                </strong>
                <p className="story-prose story-prose-compact">
                  {isZh ? promotedRank.desc_zh || promotedRank.desc_en : promotedRank.desc_en}
                </p>
              </div>
            )}
            {completedCampaign &&
              completedCampaignId !== null &&
              completedCampaignId !== undefined && (
                <div className="wiki-rule-box">
                  <strong>
                    {isZh
                      ? `戰役破關：${getCampaignDisplayName(completedCampaignId, completedCampaign, 'zh')}`
                      : `Campaign Cleared: ${getCampaignDisplayName(completedCampaignId, completedCampaign, 'en')}`}
                  </strong>
                  <p className="story-prose story-prose-compact">
                    {isZh
                      ? completedCampaign.win_zh || completedCampaign.win_en
                      : completedCampaign.win_en}
                  </p>
                </div>
              )}
          </div>
        )}

        <div className="outcome-stats">
          <div>
            {isZh ? '通關波數：' : 'Waves: '}
            <strong>
              {hud.currentWave} / {hud.totalWaves}
            </strong>
          </div>
          <div>
            {isZh ? '剩餘基地 HP：' : 'Vault HP: '}
            <strong>
              {Math.ceil(hud.livesHp)} / {hud.maxLivesHp}
            </strong>
          </div>
          <div>
            {isZh ? '總擊殺 / 漏怪：' : 'Kills / Leaks: '}
            <strong>
              {hud.kills} / {hud.leaks}
            </strong>
          </div>
          <div>
            {isZh ? '累計得分：' : 'Score: '}
            <strong>{hud.score}</strong>
          </div>
        </div>

        {lastMatchReport && (
          <section
            className="mvp-report-section"
            aria-label={isZh ? '結算 MVP 戰報與輸出分析' : 'MVP Battle Report & Damage Analysis'}
          >
            <div className="mvp-section-title">
              <Coins size={15} aria-hidden="true" />
              <span>{isZh ? '經濟效率摘要' : 'Economy & Efficiency'}</span>
            </div>
            <div className="mvp-economy-grid">
              <div className="mvp-econ-cell">
                <span className="mvp-econ-label">{isZh ? '場上總輸出' : 'Total Damage'}</span>
                <strong className="mvp-econ-value">
                  {formatCompactNumber(lastMatchReport.totalDamage)}
                </strong>
              </div>
              <div className="mvp-econ-cell">
                <span className="mvp-econ-label">{isZh ? '砲塔總投資' : 'Gold Invested'}</span>
                <strong className="mvp-econ-value">
                  ${lastMatchReport.totalInvestedGold.toLocaleString('en-US')}
                  <span className="mvp-econ-sub">
                    {' '}
                    ({lastMatchReport.towerCount}
                    {isZh ? '座' : ' towers'})
                  </span>
                </strong>
              </div>
              <div className="mvp-econ-cell">
                <span className="mvp-econ-label">{isZh ? '經濟輸出效率' : 'Efficiency'}</span>
                <strong className="mvp-econ-value is-highlight">
                  {lastMatchReport.damagePerGold.toFixed(1)} {isZh ? '傷/$' : 'DMG/$'}
                </strong>
              </div>
              <div className="mvp-econ-cell">
                <span className="mvp-econ-label">{isZh ? '戰鬥耗時 / 餘金' : 'Time / Cash'}</span>
                <strong className="mvp-econ-value">
                  {formatDurationClock(lastMatchReport.elapsedMs)} · ${lastMatchReport.remainingCash}
                </strong>
              </div>
            </div>

            <div className="mvp-section-title">
              <Trophy size={15} aria-hidden="true" />
              <span>{isZh ? '本局輸出排行 Top 5（MVP）' : 'Top 5 Damage Dealers (MVP)'}</span>
            </div>
            {lastMatchReport.mvpTowers.length === 0 ? (
              <div className="mvp-empty-note">
                {isZh
                  ? '結算時場上無存活砲塔可統計輸出。'
                  : 'No surviving towers on the map to report.'}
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
                            Lv.{entry.levelIndex + 1} · {isZh ? `槽位 #${entry.slotIndex + 1}` : `Slot #${entry.slotIndex + 1}`}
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
                          {formatCompactNumber(entry.totalDamage)} {isZh ? '傷' : 'DMG'}
                        </strong>
                        <span>
                          {entry.kills} {isZh ? '殺' : 'kills'} · {entry.damagePerGold.toFixed(1)}{' '}
                          {isZh ? '傷/$' : 'DMG/$'}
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
                  <span>{isZh ? '各砲塔類型傷害佔比' : 'Damage Share by Tower Type'}</span>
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
                            {formatCompactNumber(item.totalDamage)} {isZh ? '傷' : 'DMG'} (
                            {item.damagePct.toFixed(1)}%)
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
          {isZh ? '重玩此關' : 'Replay Map'}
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
            {isZh ? `前往下一關（Map ${nextMapId}）` : `Next Map (Map ${nextMapId})`}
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
}: {
  open: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onClose: (resumePlay?: boolean) => void;
  onOpenCampaign: () => void;
  onOpenWiki: () => void;
  onOpenHelp: () => void;
  onOpenAudio: () => void;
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
  const toggleLanguageAction = useGameStore((s) => s.toggleLanguageAction);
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
  const isZh = lang === 'zh';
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
        {isZh ? '暫停選單（Game Menu）' : 'Game Menu (Paused)'}
      </h1>

      <div className="dialog-body">
        <div className="menu-status-line">
          <span>{mapLabel}</span>
          <span>
            {isZh
              ? `第 ${hud.currentWave} / ${hud.totalWaves} 波`
              : `Wave ${hud.currentWave} / ${hud.totalWaves}`}
          </span>
        </div>

        <div className="in-game-menu-actions">
          <button
            type="button"
            className="btn-primary"
            autoFocus
            onClick={() => onClose(true)}
          >
            {isZh ? '繼續遊戲（Resume）' : 'Resume Game'}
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
              {isZh ? '重新開始關卡（Restart）' : 'Restart Map'}
            </button>
          ) : (
            <div className="restart-confirm-box" role="alert">
              <span>
                {pendingAction.kind === 'restart'
                  ? isZh
                    ? '確定要重置目前波次與砲塔，重新開始此關卡嗎？'
                    : 'Reset all towers and wave progress and restart this map?'
                  : pendingAction.kind === 'mode'
                    ? isZh
                      ? `確定要切換至「${pendingAction.nextMode === 'survival' ? '無盡生存' : '戰役模式'}」並重新開局嗎？`
                      : `Switch to ${pendingAction.nextMode === 'survival' ? 'Survival' : 'Campaign'} mode and restart?`
                    : isZh
                      ? `確定要將難度切換為「${pendingAction.label}」並重新開局嗎？`
                      : `Switch difficulty to "${pendingAction.label}" and restart?`}
              </span>
              <div className="restart-confirm-btns">
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => executePendingAction(pendingAction)}
                >
                  {isZh ? '確定重置' : 'Confirm Reset'}
                </button>
                <button
                  type="button"
                  className="btn-control"
                  onClick={() => setPendingAction(null)}
                >
                  {isZh ? '取消' : 'Cancel'}
                </button>
              </div>
            </div>
          )}

          <div className="menu-settings-grid">
            <button
              type="button"
              className={`btn-control ${!progress.muted ? 'is-active' : ''}`}
              onClick={toggleMuteAction}
            >
              {isZh
                ? `音效：${progress.muted ? '靜音' : '開啟'}`
                : `Audio: ${progress.muted ? 'Muted' : 'On'}`}
            </button>
            <button type="button" className="btn-control" onClick={toggleLanguageAction}>
              {isZh ? '語言：正體中文' : 'Language: English'}
            </button>
            <button
              type="button"
              className={`btn-control ${showTacticalOverlay ? 'is-active' : ''}`}
              onClick={toggleTacticalOverlayAction}
            >
              {isZh
                ? `戰術導引：${showTacticalOverlay ? '顯示' : '隱藏'}`
                : `Overlay: ${showTacticalOverlay ? 'Shown' : 'Hidden'}`}
            </button>
            <button
              type="button"
              className={`btn-control ${hud.gameSpeed > 1 ? 'is-active' : ''}`}
              onClick={() =>
                setSpeedAction(hud.gameSpeed === 1 ? 2 : hud.gameSpeed === 2 ? 3 : 1)
              }
            >
              {isZh ? `遊戲倍速：${hud.gameSpeed}x` : `Speed: ${hud.gameSpeed}x`}
            </button>
            <button
              type="button"
              className={`btn-control ${progress.autoPauseOnHide ? 'is-active' : ''}`}
              onClick={toggleAutoPauseOnHideAction}
              title={
                isZh
                  ? '切換瀏覽器分頁或手機鎖屏時自動暫停戰局'
                  : 'Auto-pause when switching tabs or locking screen'
              }
            >
              {isZh
                ? `切分頁暫停：${progress.autoPauseOnHide ? '開啟' : '關閉'}`
                : `Auto-Pause: ${progress.autoPauseOnHide ? 'On' : 'Off'}`}
            </button>
            <button
              type="button"
              className={`btn-control ${progress.confirmDangerousActions ? 'is-active' : ''}`}
              onClick={toggleConfirmDangerousActionsAction}
              title={
                isZh
                  ? '重開關卡、切換難度／模式或低血量敏感操作時顯示防誤觸確認'
                  : 'Require confirmation on restarts or low-HP sensitive actions'
              }
            >
              {isZh
                ? `防誤觸確認：${progress.confirmDangerousActions ? '開啟' : '關閉'}`
                : `Safety Guard: ${progress.confirmDangerousActions ? 'On' : 'Off'}`}
            </button>
            <button
              type="button"
              className={`btn-control ${progress.radialMenuEnabled ? 'is-active' : ''}`}
              onClick={toggleRadialMenuAction}
              title={
                isZh
                  ? '選取槽位時在戰場上展開半透明環形快捷操作輪盤'
                  : 'Show quick radial action ring around selected map slots'
              }
            >
              {isZh
                ? `環形輪盤：${progress.radialMenuEnabled ? '開啟' : '關閉'}`
                : `Radial Menu: ${progress.radialMenuEnabled ? 'On' : 'Off'}`}
            </button>
            <button
              type="button"
              className={`btn-control ${progress.hapticsEnabled ? 'is-active' : ''}`}
              onClick={toggleHapticsAction}
              title={
                isZh
                  ? '行動裝置操作時提供輕微震動觸覺回饋'
                  : 'Subtle vibration feedback on supported mobile devices'
              }
            >
              {isZh
                ? `觸覺震動：${progress.hapticsEnabled ? '開啟' : '關閉'}`
                : `Haptics: ${progress.hapticsEnabled ? 'On' : 'Off'}`}
            </button>
            <button
              type="button"
              className={`btn-control ${progress.autoPickupResources ? 'is-active' : ''}`}
              onClick={toggleAutoPickupResourcesAction}
              title={
                isZh
                  ? '自動拾取場上掉落的黃金與生命值道具（炸藥、冷凍方塊與升級套件維持手動點擊）'
                  : 'Automatically collect dropped Gold & Life pickups (Dynamite, Freeze Cube & Upgrade Kit stay manual)'
              }
            >
              {isZh
                ? `自動拾取金/血：${progress.autoPickupResources ? '開啟' : '關閉'}`
                : `Auto-Pickup $/HP: ${progress.autoPickupResources ? 'On' : 'Off'}`}
            </button>
            <button
              type="button"
              className={`btn-control ${hud.sandboxUnlockAllTowers ? 'is-active' : ''}`}
              onClick={toggleSandboxTowersAction}
            >
              {isZh
                ? `全塔沙盒：${hud.sandboxUnlockAllTowers ? '開啟' : '關閉'}`
                : `All Towers: ${hud.sandboxUnlockAllTowers ? 'On' : 'Off'}`}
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
              {isZh ? '音量與音效設定' : 'Audio Mixer'}
            </button>
            <button
              type="button"
              className={`btn-control ${isFullscreen ? 'is-active' : ''}`}
              onClick={onToggleFullscreen}
            >
              {isZh
                ? `全螢幕：${isFullscreen ? '開啟' : '關閉'}`
                : `Fullscreen: ${isFullscreen ? 'On' : 'Off'}`}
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
              {isZh
                ? `模式：${hud.mode === 'survival' ? '無盡生存' : '戰役模式'}`
                : `Mode: ${hud.mode === 'survival' ? 'Survival' : 'Campaign'}`}
            </button>
          </div>

          <div className="menu-visual-section">
            <div className="menu-visual-header">
              <span className="menu-visual-title">
                <Sparkles size={14} aria-hidden="true" />
                {isZh ? '視覺表現與打擊感' : 'Visuals & Polish'}
              </span>
              <button
                type="button"
                className={`btn-ghost-sm ${isClassicVisualMode ? 'is-active' : ''}`}
                onClick={() => setClassicVisualModeAction(!isClassicVisualMode)}
                title={
                  isZh
                    ? '一鍵切換純原味復古呈現（關閉所有現代視覺特效）或現代 HD 模式'
                    : 'Toggle between pure classic 2011 presentation and modern HD effects'
                }
              >
                {isClassicVisualMode
                  ? isZh
                    ? '切換現代 HD'
                    : 'Enable Modern HD'
                  : isZh
                    ? '純原味模式'
                    : 'Pure Classic'}
              </button>
            </div>
            <div className="menu-settings-grid">
              <button
                type="button"
                className={`btn-control ${progress.hdEffectsEnabled ? 'is-active' : ''}`}
                onClick={toggleHdEffectsAction}
                title={
                  isZh
                    ? '以 Additive 光暈強化雷射、雷電、火焰與爆炸火光，並啟用火花／煙霧粒子'
                    : 'Additive glow for lasers, lightning, flames, explosions, and pooled spark/smoke particles'
                }
              >
                {isZh
                  ? `HD 光影特效：${progress.hdEffectsEnabled ? '開啟' : '關閉'}`
                  : `HD Glow FX: ${progress.hdEffectsEnabled ? 'On' : 'Off'}`}
              </button>
              <button
                type="button"
                className={`btn-control ${progress.casSharpenEnabled ? 'is-active' : ''}`}
                onClick={toggleCasSharpenAction}
                title={
                  isZh
                    ? '套用輕量對比自適應銳化濾鏡（CAS），提升底圖與精靈邊緣清晰度'
                    : 'Apply lightweight Contrast Adaptive Sharpening (CAS) filter for crisp edges'
                }
              >
                {isZh
                  ? `CAS 銳化：${progress.casSharpenEnabled ? '開啟' : '關閉'}`
                  : `CAS Sharpen: ${progress.casSharpenEnabled ? 'On' : 'Off'}`}
              </button>
              <button
                type="button"
                className={`btn-control ${progress.screenShakeEnabled ? 'is-active' : ''}`}
                onClick={toggleScreenShakeAction}
                title={
                  isZh
                    ? '大型爆炸與漏怪時觸發輕微鏡頭震動（遵循系統減少動態設定）'
                    : 'Subtle camera shake on heavy explosions & leaks (respects reduced-motion)'
                }
              >
                {isZh
                  ? `鏡頭震動：${progress.screenShakeEnabled ? '開啟' : '關閉'}`
                  : `Screen Shake: ${progress.screenShakeEnabled ? 'On' : 'Off'}`}
              </button>
              <button
                type="button"
                className={`btn-control ${progress.ambientParticlesEnabled ? 'is-active' : ''}`}
                onClick={toggleAmbientParticlesAction}
                title={
                  isZh
                    ? '依地圖背景疊加低耗能環境氛圍微粒子（飄雪、灰燼、螢火、薄霧等）'
                    : 'Lightweight map-themed atmosphere particles (snow, embers, mist, fireflies)'
                }
              >
                {isZh
                  ? `環境氛圍：${progress.ambientParticlesEnabled ? '開啟' : '關閉'}`
                  : `Atmosphere: ${progress.ambientParticlesEnabled ? 'On' : 'Off'}`}
              </button>
            </div>
          </div>

          <label className="menu-difficulty-row">
            <span>{isZh ? '切換難度（將重新開局）' : 'Difficulty (restarts match)'}</span>
            <select
              className="difficulty-select"
              value={hud.difficultyIndex}
              onChange={(e) => {
                const nextIdx = Number(e.target.value);
                const label = difficultyNames[nextIdx] ?? `Difficulty ${nextIdx}`;
                if (needsConfirm) {
                  setPendingAction({ kind: 'difficulty', difficultyIndex: nextIdx, label });
                } else {
                  executePendingAction({ kind: 'difficulty', difficultyIndex: nextIdx, label });
                }
              }}
            >
              {difficultyNames.map((name, idx) => (
                <option key={name} value={idx}>
                  {name}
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
              {isZh ? '切換關卡地圖' : 'Campaign'}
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
              {isZh ? '圖鑑與軍銜' : 'Wiki & Ranks'}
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
              {isZh ? '規則與熱鍵' : 'Rules & Keys'}
            </button>
          </div>

          <a
            href="./legacy/"
            className="btn-control menu-legacy-link"
            title={
              isZh
                ? '前往經典原版（main 分支），保留早期介面與視覺呈現'
                : 'Switch to Legacy Classic edition (main branch)'
            }
          >
            {isZh ? '切換至經典原版（Legacy Edition）' : 'Switch to Legacy Edition (Classic)'}
          </a>
        </div>
      </div>
    </dialog>
  );
}
