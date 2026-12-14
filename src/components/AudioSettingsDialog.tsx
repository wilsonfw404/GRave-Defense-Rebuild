import { RotateCcw, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { soundEngine } from '../audio/soundEngine.ts';
import type { AudioSettings } from '../engine/types.ts';
import { useGameStore } from '../store/useGameStore.ts';

interface SliderConfig {
  key: keyof AudioSettings;
  labelZh: string;
  labelEn: string;
  descZh: string;
  descEn: string;
  previewChannel?: 'sfx' | 'enemy' | 'ui';
}

const SLIDERS: SliderConfig[] = [
  {
    key: 'masterVolume',
    labelZh: '主音量',
    labelEn: 'Master Volume',
    descZh: '控制所有音樂與音效的總輸出音量',
    descEn: 'Overall output gain for all music and sound effects',
  },
  {
    key: 'bgmVolume',
    labelZh: '背景音樂 (BGM)',
    labelEn: 'Background Music',
    descZh: '戰場音樂 (level_bg) 與選單音樂 (menu_sound)',
    descEn: 'Battleground and menu looping background music',
  },
  {
    key: 'sfxVolume',
    labelZh: '砲塔與戰鬥音效',
    labelEn: 'Tower & Combat SFX',
    descZh: '砲塔開火、雷射、電擊、冰凍、火箭與地雷爆炸',
    descEn: 'Turret shots, lasers, lightning, frost, rockets, and explosions',
    previewChannel: 'sfx',
  },
  {
    key: 'enemyVolume',
    labelZh: '怪物音效',
    labelEn: 'Enemy SFX',
    descZh: '各類怪物擊殺、自爆與特殊敵人音效',
    descEn: 'Creep defeat, kamikaze, and special enemy audio cues',
    previewChannel: 'enemy',
  },
  {
    key: 'uiVolume',
    labelZh: '介面與事件音效',
    labelEn: 'UI & Event SFX',
    descZh: '選取點擊、建塔升級、出售、掉落道具與波次提示',
    descEn: 'Clicks, build/upgrade, sell, bonus pickups, and wave alerts',
    previewChannel: 'ui',
  },
];

export function AudioMixerPanel() {
  const progress = useGameStore((s) => s.progress);
  const toggleMuteAction = useGameStore((s) => s.toggleMuteAction);
  const updateAudioSettingsAction = useGameStore((s) => s.updateAudioSettingsAction);
  const resetAudioSettingsAction = useGameStore((s) => s.resetAudioSettingsAction);
  const isZh = progress.language === 'zh';

  return (
    <div className="audio-mixer-panel">
      <div className="audio-mixer-top">
        <button
          type="button"
          className={`btn-control ${!progress.muted ? 'is-active' : ''}`}
          onClick={toggleMuteAction}
        >
          {progress.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          <span>
            {progress.muted
              ? isZh
                ? '目前狀態：全部靜音'
                : 'Audio: Muted'
              : isZh
                ? '目前狀態：聲音開啟'
                : 'Audio: Enabled'}
          </span>
        </button>

        <button
          type="button"
          className="btn-ghost-sm"
          onClick={() => {
            resetAudioSettingsAction();
            soundEngine.playUi('select');
          }}
          title={isZh ? '恢復預設音量設定' : 'Reset audio volumes to defaults'}
        >
          <RotateCcw size={13} />
          <span>{isZh ? '恢復預設' : 'Reset'}</span>
        </button>
      </div>

      <div className="audio-slider-list">
        {SLIDERS.map((item) => {
          const val = progress.audio[item.key];
          const pct = Math.round(val * 100);
          return (
            <div key={item.key} className="audio-slider-row">
              <div className="audio-slider-head">
                <label htmlFor={`audio-slider-${item.key}`} className="audio-slider-label">
                  <strong>{isZh ? item.labelZh : item.labelEn}</strong>
                  <span className="audio-slider-desc">{isZh ? item.descZh : item.descEn}</span>
                </label>
                <div className="audio-slider-actions">
                  {item.previewChannel && (
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      disabled={progress.muted || pct === 0 || Math.round(progress.audio.masterVolume * 100) === 0}
                      onClick={() => soundEngine.playPreview(item.previewChannel!)}
                    >
                      {isZh ? '試聽' : 'Test'}
                    </button>
                  )}
                  <span className="audio-pct-badge">{pct}%</span>
                </div>
              </div>
              <input
                id={`audio-slider-${item.key}`}
                type="range"
                min={0}
                max={100}
                step={5}
                value={pct}
                disabled={progress.muted}
                className="audio-range-input"
                onChange={(e) => {
                  const nextVal = Number(e.target.value) / 100;
                  updateAudioSettingsAction({ [item.key]: nextVal });
                }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AudioSettingsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const language = useGameStore((s) => s.progress.language);
  const isZh = language === 'zh';

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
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
        if (pressedOutside && outside(e)) dialog.close();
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
  }, [onClose]);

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
      className="game-dialog audio-settings-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="panel-header-row">
        <div className="tower-card-title-wrap">
          <SlidersHorizontal size={18} />
          <h1 id={titleId} className="dialog-title">
            {isZh ? '音量與音效設定（Audio Config）' : 'Audio Volume Configuration'}
          </h1>
        </div>
      </div>

      <div className="dialog-body">
        <AudioMixerPanel />
      </div>

      <form method="dialog" className="dialog-actions">
        <button value="close" className="btn-primary" autoFocus>
          {isZh ? '完成' : 'Done'}
        </button>
      </form>
    </dialog>
  );
}
