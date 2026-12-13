import { Award, CheckCircle2, Lock, MapPin, Play, RotateCcw, Unlock, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getPlayerRankProgress } from '../engine/rules/sharedRules.ts';
import { useGameStore } from '../store/useGameStore.ts';
import { MapThumbnail } from './MapThumbnail.tsx';

export function CampaignDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const catalog = useGameStore((s) => s.catalog);
  const storyData = useGameStore((s) => s.storyData);
  const spriteManifest = useGameStore((s) => s.spriteManifest);
  const progress = useGameStore((s) => s.progress);
  const hud = useGameStore((s) => s.hud);
  const restartMatch = useGameStore((s) => s.restartMatch);
  const toggleUnlockAllCampaignsAction = useGameStore((s) => s.toggleUnlockAllCampaignsAction);
  const resetProgressAction = useGameStore((s) => s.resetProgressAction);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [selectedCampaignTab, setSelectedCampaignTab] = useState<number>(0);
  const [previewMapId, setPreviewMapId] = useState<number>(hud?.mapId ?? 0);
  const [chosenDifficulty, setChosenDifficulty] = useState<number>(hud?.difficultyIndex ?? 1);

  useEffect(() => {
    if (open) {
      const currentHud = useGameStore.getState().hud;
      if (currentHud) {
        setPreviewMapId(currentHud.mapId);
        setChosenDifficulty(currentHud.difficultyIndex);
      }
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  const campaignGroups = useMemo(() => {
    if (!catalog) return [];
    const seqs = catalog.raw.economy_and_rules.campaign_sequences.map((seq, idx) => {
      const st = storyData?.campaigns[idx];
      return {
        id: idx,
        title:
          progress.language === 'zh'
            ? st?.name_zh || st?.name_en || `戰役 ${idx + 1}`
            : st?.name_en || `Campaign ${idx + 1}`,
        mapIds: seq.map_ids,
      };
    });
    const specialIds = catalog.raw.maps
      .filter((m) => m.is_test_or_special)
      .map((m) => m.numeric_id);
    if (specialIds.length > 0) {
      seqs.push({
        id: 99,
        title: progress.language === 'zh' ? '特殊 / 測試地圖' : 'Special / Test Maps',
        mapIds: specialIds,
      });
    }
    return seqs;
  }, [catalog, storyData, progress.language]);

  if (!catalog || !hud) return null;

  const rankInfo = getPlayerRankProgress(catalog, progress.totalPoints);
  const activeGroup =
    campaignGroups.find((g) => g.id === selectedCampaignTab) ?? campaignGroups[0];
  const previewMap = catalog.mapsById.get(previewMapId) ?? catalog.mapsById.get(0)!;
  const mapStory = storyData?.maps[String(previewMap.numeric_id)];
  const storyText =
    progress.language === 'zh'
      ? mapStory?.desc_zh || mapStory?.desc_en || previewMap.description
      : mapStory?.desc_en || previewMap.description;
  const rankStory = storyData?.ranks[String(rankInfo.current.id)];

  const isMapUnlocked = (mapId: number, idxInSeq: number, seqMapIds: number[]): boolean => {
    if (progress.unlockedAllCampaigns || idxInSeq === 0 || selectedCampaignTab === 99) {
      return true;
    }
    if (progress.completedMaps[mapId]) return true;
    const prevId = seqMapIds[idxInSeq - 1];
    return Boolean(progress.completedMaps[prevId]);
  };

  return (
    <dialog
      ref={dialogRef}
      className="wiki-dialog campaign-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <header className="wiki-header">
        <div className="wiki-title-group">
          <MapPin size={20} />
          <div>
            <h1 id={titleId} className="dialog-title">
              戰役地圖與故事劇情（Campaign & Story）
            </h1>
            <p className="wiki-subtitle">
              軍銜：<strong>{rankInfo.current.name_zh} ({rankInfo.current.name})</strong> ·{' '}
              積分 <strong>{progress.totalPoints}</strong>
              {rankInfo.next
                ? ` · 距離 ${rankInfo.next.name_zh} 還差 ${Math.max(0, rankInfo.next.required_points - progress.totalPoints)} 分`
                : ' · 已達最高軍銜！'}
            </p>
          </div>
        </div>

        <div className="top-bar-controls">
          <button
            type="button"
            className={`btn-control ${progress.unlockedAllCampaigns ? 'is-active' : ''}`}
            onClick={toggleUnlockAllCampaignsAction}
            title="切換自由挑戰所有 44 張地圖或依戰役順序解鎖"
          >
            {progress.unlockedAllCampaigns ? <Unlock size={14} /> : <Lock size={14} />}
            <span>{progress.unlockedAllCampaigns ? '已自由解鎖全部' : '解鎖全部關卡'}</span>
          </button>
          <button
            type="button"
            className="btn-control"
            onClick={resetProgressAction}
            title="重置戰役通關紀錄與軍銜積分"
          >
            <RotateCcw size={14} />
            <span>重置存檔</span>
          </button>
          <button
            type="button"
            className="btn-control"
            onClick={() => dialogRef.current?.close()}
          >
            <X size={16} />
            <span>關閉</span>
          </button>
        </div>
      </header>

      <div className="wiki-toolbar">
        <div className="wiki-tablist" role="tablist" aria-label="戰役章節">
          {campaignGroups.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={selectedCampaignTab === g.id}
              className="wiki-tab"
              onClick={() => {
                setSelectedCampaignTab(g.id);
                if (g.mapIds.length > 0) setPreviewMapId(g.mapIds[0]);
              }}
            >
              <span>{g.title}</span>
              <span className="wiki-tab-count">{g.mapIds.length}</span>
            </button>
          ))}
        </div>

        <div className="rank-quote-pill">
          <Award size={14} />
          <span>
            已通關 {Object.keys(progress.completedMaps).length} / 41 戰役關卡
          </span>
        </div>
      </div>

      <div className="wiki-body campaign-split">
        <div className="campaign-map-list" role="listbox" aria-label="關卡列表">
          {activeGroup?.mapIds.map((mid, idx) => {
            const m = catalog.mapsById.get(mid);
            if (!m) return null;
            const st = storyData?.maps[String(mid)];
            const displayZh = st?.name_zh || m.name_zh || m.name;
            const displayEn = st?.name_en || m.name;
            const unlocked = isMapUnlocked(mid, idx, activeGroup.mapIds);
            const rec = progress.completedMaps[mid];
            const isSelected = previewMap.numeric_id === mid;

            return (
              <button
                key={mid}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`wiki-list-item ${isSelected ? 'is-selected' : ''} ${unlocked ? '' : 'is-locked'}`}
                onClick={() => setPreviewMapId(mid)}
              >
                <div className="wiki-item-top">
                  <strong>
                    #{idx + 1} Map {mid}: {progress.language === 'zh' ? displayZh : displayEn}
                  </strong>
                  {rec ? (
                    <span className="status-badge status-done">
                      <CheckCircle2 size={11} /> {rec.bestHpPct}% HP
                    </span>
                  ) : unlocked ? (
                    <span className="status-badge status-m2">可挑戰</span>
                  ) : (
                    <span className="status-badge status-m3">
                      <Lock size={11} /> 未解鎖
                    </span>
                  )}
                </div>
                <div className="wiki-item-sub">
                  <span>{displayEn}</span>
                  <span>
                    {m.waves.length} 波 · ${m.starting_cash} · {m.starting_lives_hp} HP
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="campaign-briefing-card">
          <div className="campaign-briefing-head">
            <MapThumbnail
              background={previewMap.background}
              alt={previewMap.name}
              className="campaign-preview-img"
            />
            <div className="campaign-meta-col">
              <h2 className="panel-title">
                Map {previewMap.numeric_id}:{' '}
                {progress.language === 'zh'
                  ? mapStory?.name_zh || previewMap.name_zh || previewMap.name
                  : mapStory?.name_en || previewMap.name}
              </h2>
              <div className="slot-coord">
                {previewMap.grid_size.width_px}×{previewMap.grid_size.height_px} px ·{' '}
                {previewMap.waves.length} 波 · {Object.keys(previewMap.paths).length} 條路徑 ·{' '}
                {previewMap.tower_slots.length} 個建築槽位
              </div>
              <div className="wiki-map-stats">
                <span>起始金幣 ${previewMap.starting_cash}</span>
                <span>基地生命池 {previewMap.starting_lives_hp} HP</span>
              </div>

              <div className="enabled-towers-strip">
                {previewMap.towers_enabled.map((tid) => {
                  const tpl = catalog.towersById.get(tid);
                  const iconUrl = spriteManifest?.towers[String(tid)]?.icons[0];
                  if (!tpl) return null;
                  return (
                    <div key={tid} className="mini-tower-chip" title={tpl.name}>
                      {iconUrl && <img src={iconUrl} alt={tpl.name} className="mini-tower-icon" />}
                      <span>{tpl.name_zh || tpl.name}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="story-scroll-box">
            <h3 className="panel-subtitle">戰役劇情簡報（Mission Story）</h3>
            <p className="story-prose">{storyText || '（無劇情文字）'}</p>
            {rankStory && (
              <blockquote className="rank-blockquote">
                <strong>
                  {rankInfo.current.name_zh} ({rankInfo.current.name})
                </strong>
                ：{progress.language === 'zh' ? rankStory.desc_zh || rankStory.desc_en : rankStory.desc_en}
              </blockquote>
            )}
          </div>

          <div className="campaign-launch-row">
            <label className="difficulty-select-wrap">
              <span>選擇難度：</span>
              <select
                className="difficulty-select"
                value={chosenDifficulty}
                onChange={(e) => setChosenDifficulty(Number(e.target.value))}
              >
                {previewMap.difficulty_multipliers.levels.map((lvl, i) => (
                  <option key={lvl} value={i}>
                    {lvl} (HP {previewMap.difficulty_multipliers.creeps_hp_pct[i]}% / 速度{' '}
                    {previewMap.difficulty_multipliers.creeps_speed_pct[i]}%)
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              className="btn-primary"
              disabled={
                !isMapUnlocked(
                  previewMap.numeric_id,
                  activeGroup?.mapIds.indexOf(previewMap.numeric_id) ?? 0,
                  activeGroup?.mapIds ?? [],
                )
              }
              onClick={() => {
                restartMatch({
                  mapId: previewMap.numeric_id,
                  difficultyIndex: chosenDifficulty,
                });
                dialogRef.current?.close();
              }}
            >
              <Play size={16} />
              <span>出擊此關卡</span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
