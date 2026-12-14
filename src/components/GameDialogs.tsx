import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../store/useGameStore.ts';

function useLightDismissFallback(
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
        GRave Defense HD — 原版核心規則與系統總覽
      </h1>
      <div className="dialog-body">
        <ul>
          <li>
            <strong>生命值池（Health Pool）</strong>：怪物抵達終點時扣除<strong>該怪物剩餘的 HP</strong>（歸零即戰敗）。
          </li>
          <li>
            <strong>全 18 種砲塔機制</strong>：包含 <code>Simple</code>、<code>Pierce</code>、<code>SplashTarget</code>、<code>Net</code>、<code>Range</code>（特斯拉）、<code>RangeSlow</code>（冷凍機）、<code>Slow</code>、<code>SplashArc</code>（火焰噴射器）、<code>Chain</code>（閃電連鎖）、<code>Laser</code>、<code>Napalm</code>（燃燒 DOT）、<code>Mine/MineNet</code>（地雷）、<code>MoneyTower</code>（範圍增金）與 <code>PowerTower</code>（光環增傷）。
          </li>
          <li>
            <strong>特殊怪物與戰場掉落</strong>：小心 <code>Kamikaze</code>（自爆鎖塔）、<code>Death</code>（治療光環）、<code>Frost Spider</code>（鎖塔）、<code>Zputnik</code>（暫時降級）、<code>Carrier Dragon</code>（死亡放怪）與 <code>Queen/Santa</code>（召喚子怪）。點擊場上掉落道具可觸發黃金／補血／升級／炸藥／冰凍力場！
          </li>
          <li>
            <strong>快捷鍵與手勢</strong>：<code>1–9</code> 建塔、<code>U</code> 升級、<code>S</code> 出售、<code>N</code> 提前下一波、<code>F</code> 切換全螢幕、<code>C</code> 戰役地圖、<code>W</code> 全物件圖鑑、<code>M</code> 暫停選單、<code>Space</code> 暫停。觸控裝置支援<strong>雙指縮放與拖曳平移</strong>，雙擊空白處可重置 1x 視野；點擊出怪紅旗或敵人可顯示路徑脈衝指示。
          </li>
        </ul>
      </div>
      <form method="dialog" className="dialog-actions">
        <button value="close" className="btn-primary" autoFocus>
          了解，返回戰場
        </button>
      </form>
    </dialog>
  );
}

export function OutcomeDialog() {
  const catalog = useGameStore((s) => s.catalog);
  const storyData = useGameStore((s) => s.storyData);
  const progress = useGameStore((s) => s.progress);
  const hud = useGameStore((s) => s.hud);
  const lastVictorySummary = useGameStore((s) => s.lastVictorySummary);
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

  const promotedRank =
    lastVictorySummary?.promotedToRankId !== null &&
    lastVictorySummary?.promotedToRankId !== undefined
      ? storyData?.ranks[String(lastVictorySummary.promotedToRankId)]
      : null;

  const completedCampaign =
    lastVictorySummary?.completedCampaignId !== null &&
    lastVictorySummary?.completedCampaignId !== undefined
      ? storyData?.campaigns[lastVictorySummary.completedCampaignId]
      : null;

  return (
    <dialog
      ref={ref}
      className="game-dialog"
      aria-labelledby="outcome-dialog-title"
      {...({ closedby: 'none' } as Record<string, string>)}
    >
      <h1 id="outcome-dialog-title" className="dialog-title">
        {isWin
          ? progress.language === 'zh'
            ? storyData?.outcome.win_caption_zh || '任務完成！'
            : storyData?.outcome.win_caption_en || 'Mission accomplished!'
          : progress.language === 'zh'
            ? storyData?.outcome.lose_caption_zh || '任務失敗！'
            : storyData?.outcome.lose_caption_en || 'Mission Failed!'}
      </h1>
      <div className="dialog-body">
        <p>
          {isWin
            ? `恭喜！您已成功守住 Map ${hud.mapId} 全部 ${hud.totalWaves} 波進攻！`
            : progress.language === 'zh'
              ? storyData?.outcome.lose_desc_zh ||
                '基地生命值池已歸零。調整砲塔配置或升級節奏再挑戰一次！'
              : storyData?.outcome.lose_desc_en || 'Your Vault has fallen.'}
        </p>

        {isWin && lastVictorySummary && (
          <div className="outcome-story-stack">
            <div className="wiki-rule-box">
              <strong>獲得軍銜積分：+{lastVictorySummary.earnedPoints} pt</strong>
              <span className="slot-coord">總積分：{progress.totalPoints} pt</span>
            </div>
            {promotedRank && (
              <div className="wiki-rule-box">
                <strong>
                  軍銜晉升：{promotedRank.name_zh} ({promotedRank.name_en})
                </strong>
                <p className="story-prose story-prose-compact">
                  {progress.language === 'zh'
                    ? promotedRank.desc_zh || promotedRank.desc_en
                    : promotedRank.desc_en}
                </p>
              </div>
            )}
            {completedCampaign && (
              <div className="wiki-rule-box">
                <strong>
                  戰役破關：{progress.language === 'zh' ? completedCampaign.name_zh : completedCampaign.name_en}
                </strong>
                <p className="story-prose story-prose-compact">
                  {progress.language === 'zh'
                    ? completedCampaign.win_zh || completedCampaign.win_en
                    : completedCampaign.win_en}
                </p>
              </div>
            )}
          </div>
        )}

        <div className="outcome-stats">
          <div>通關波數：<strong>{hud.currentWave} / {hud.totalWaves}</strong></div>
          <div>剩餘基地 HP：<strong>{Math.ceil(hud.livesHp)} / {hud.maxLivesHp}</strong></div>
          <div>總擊殺 / 漏怪：<strong>{hud.kills} / {hud.leaks}</strong></div>
          <div>累計得分：<strong>{hud.score}</strong></div>
        </div>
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
          重玩此關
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
            前往下一關（Map {nextMapId}）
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
  const [confirmRestart, setConfirmRestart] = useState(false);

  const hud = useGameStore((s) => s.hud);
  const catalog = useGameStore((s) => s.catalog);
  const progress = useGameStore((s) => s.progress);
  const showTacticalOverlay = useGameStore((s) => s.showTacticalOverlay);
  const restartMatch = useGameStore((s) => s.restartMatch);
  const setSpeedAction = useGameStore((s) => s.setSpeedAction);
  const toggleTacticalOverlayAction = useGameStore((s) => s.toggleTacticalOverlayAction);
  const toggleSandboxTowersAction = useGameStore((s) => s.toggleSandboxTowersAction);
  const toggleMuteAction = useGameStore((s) => s.toggleMuteAction);
  const toggleLanguageAction = useGameStore((s) => s.toggleLanguageAction);

  useLightDismissFallback(ref, () => {
    const shouldResume = !suppressResumeOnClose.current;
    suppressResumeOnClose.current = false;
    setConfirmRestart(false);
    onClose(shouldResume);
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      suppressResumeOnClose.current = false;
      setConfirmRestart(false);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!hud || !catalog) return null;
  const map = catalog.mapsById.get(hud.mapId);
  const mapLabel = map
    ? `Map ${map.numeric_id} — ${map.name_zh || map.name}`
    : `Map ${hud.mapId}`;
  const difficultyNames = map?.difficulty_multipliers.levels ?? [
    'Casual',
    'Normal',
    'Hard',
    'Insane',
  ];

  return (
    <dialog
      ref={ref}
      className="game-dialog in-game-menu-dialog"
      aria-labelledby="in-game-menu-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <h1 id="in-game-menu-title" className="dialog-title">
        暫停選單（Game Menu）
      </h1>

      <div className="dialog-body">
        <div className="menu-status-line">
          <span>{mapLabel}</span>
          <span>第 {hud.currentWave} / {hud.totalWaves} 波</span>
        </div>

        <div className="in-game-menu-actions">
          <button
            type="button"
            className="btn-primary"
            autoFocus
            onClick={() => onClose(true)}
          >
            繼續遊戲（Resume）
          </button>

          {!confirmRestart ? (
            <button
              type="button"
              className="btn-control"
              onClick={() => setConfirmRestart(true)}
            >
              重新開始關卡（Restart）
            </button>
          ) : (
            <div className="restart-confirm-box">
              <span>確定要重置目前波次與砲塔，重新開始嗎？</span>
              <div className="restart-confirm-btns">
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => {
                    setConfirmRestart(false);
                    suppressResumeOnClose.current = true;
                    onClose(false);
                    restartMatch({ mapId: hud.mapId });
                  }}
                >
                  確定重開
                </button>
                <button
                  type="button"
                  className="btn-control"
                  onClick={() => setConfirmRestart(false)}
                >
                  取消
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
              音效：{progress.muted ? '靜音' : '開啟'}
            </button>
            <button
              type="button"
              className="btn-control"
              onClick={toggleLanguageAction}
            >
              語言：{progress.language === 'zh' ? '中文' : 'English'}
            </button>
            <button
              type="button"
              className={`btn-control ${showTacticalOverlay ? 'is-active' : ''}`}
              onClick={toggleTacticalOverlayAction}
            >
              戰術導引：{showTacticalOverlay ? '顯示' : '隱藏'}
            </button>
            <button
              type="button"
              className={`btn-control ${hud.gameSpeed > 1 ? 'is-active' : ''}`}
              onClick={() =>
                setSpeedAction(hud.gameSpeed === 1 ? 2 : hud.gameSpeed === 2 ? 3 : 1)
              }
            >
              遊戲倍速：{hud.gameSpeed}x
            </button>
            <button
              type="button"
              className={`btn-control ${hud.sandboxUnlockAllTowers ? 'is-active' : ''}`}
              onClick={toggleSandboxTowersAction}
            >
              全塔沙盒：{hud.sandboxUnlockAllTowers ? '開啟' : '關閉'}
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
              音量與音效設定
            </button>
            <button
              type="button"
              className={`btn-control ${isFullscreen ? 'is-active' : ''}`}
              onClick={onToggleFullscreen}
            >
              全螢幕：{isFullscreen ? '開啟' : '關閉'}
            </button>
            <button
              type="button"
              className={`btn-control ${hud.mode === 'survival' ? 'is-active' : ''}`}
              onClick={() => {
                suppressResumeOnClose.current = true;
                onClose(false);
                restartMatch({ mode: hud.mode === 'survival' ? 'campaign' : 'survival' });
              }}
            >
              模式：{hud.mode === 'survival' ? '無盡生存' : '戰役模式'}
            </button>
          </div>

          <label className="menu-difficulty-row">
            <span>切換難度（將重新開局）</span>
            <select
              className="difficulty-select"
              value={hud.difficultyIndex}
              onChange={(e) => {
                suppressResumeOnClose.current = true;
                onClose(false);
                restartMatch({ difficultyIndex: Number(e.target.value) });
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
              切換關卡地圖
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
              圖鑑與軍銜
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
              規則與熱鍵
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
