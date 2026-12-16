import {
  Award,
  CheckCircle2,
  HardDriveDownload,
  Lock,
  MapPin,
  Play,
  RotateCcw,
  Unlock,
  X,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getPlayerRankProgress } from '../engine/rules/sharedRules.ts';
import { useGameStore } from '../store/useGameStore.ts';
import {
  getCampaignDisplayName,
  getDifficultyShortLabel,
  getMapDescription,
  getMapDisplayName,
  getRankDescription,
  getRankDisplayName,
  getTowerDisplayName,
  isChineseLang,
  pickLang,
} from '../utils/i18n.ts';
import { MapThumbnail } from './MapThumbnail.tsx';

export function CampaignDialog({
  open,
  onClose,
  onOpenSaveTransfer,
}: {
  open: boolean;
  onClose: () => void;
  onOpenSaveTransfer?: () => void;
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

  const lang = progress.language;
  const isZh = isChineseLang(lang);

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
        title: getCampaignDisplayName(idx, st, lang),
        mapIds: seq.map_ids,
      };
    });
    const specialIds = catalog.raw.maps
      .filter((m) => m.is_test_or_special)
      .map((m) => m.numeric_id);
    if (specialIds.length > 0) {
      seqs.push({
        id: 99,
        title: pickLang(lang, '特殊 / 測試地圖', '特殊 / 测试地图', 'Special / Test Maps'),
        mapIds: specialIds,
      });
    }
    return seqs;
  }, [catalog, storyData, lang]);

  if (!catalog || !hud) return null;

  const rankInfo = getPlayerRankProgress(catalog, progress.totalPoints);
  const curRankLabel = getRankDisplayName(rankInfo.current, lang);
  const nextRankLabel = rankInfo.next ? getRankDisplayName(rankInfo.next, lang) : null;
  const activeGroup =
    campaignGroups.find((g) => g.id === selectedCampaignTab) ?? campaignGroups[0];
  const previewMap = catalog.mapsById.get(previewMapId) ?? catalog.mapsById.get(0)!;
  const mapStory = storyData?.maps[String(previewMap.numeric_id)];
  const storyText = getMapDescription(previewMap, mapStory, lang);
  const rankStory = storyData?.ranks[String(rankInfo.current.id)];
  const rankQuote = getRankDescription(rankStory, lang);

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
              {pickLang(
                lang,
                '戰役地圖與故事劇情（Campaign & Story）',
                '战役地图与故事剧情（Campaign & Story）',
                'Campaign Maps & Mission Briefings',
              )}
            </h1>
            <p className="wiki-subtitle">
              {isZh ? (
                <>
                  {pickLang(lang, '軍銜：', '军衔：', 'Rank: ')}
                  <strong>
                    {curRankLabel} ({rankInfo.current.name})
                  </strong>{' '}
                  · {pickLang(lang, '積分', '积分', 'Points')} <strong>{progress.totalPoints}</strong>
                  {rankInfo.next && nextRankLabel
                    ? pickLang(
                        lang,
                        ` · 距離 ${nextRankLabel} 還差 ${Math.max(0, rankInfo.next.required_points - progress.totalPoints)} 分`,
                        ` · 距离 ${nextRankLabel} 还差 ${Math.max(0, rankInfo.next.required_points - progress.totalPoints)} 分`,
                        '',
                      )
                    : pickLang(lang, ' · 已達最高軍銜！', ' · 已达最高军衔！', '')}
                </>
              ) : (
                <>
                  Rank: <strong>{curRankLabel}</strong> · Points{' '}
                  <strong>{progress.totalPoints}</strong>
                  {rankInfo.next && nextRankLabel
                    ? ` · ${Math.max(0, rankInfo.next.required_points - progress.totalPoints)} pt to ${nextRankLabel}`
                    : ' · Max Rank Achieved!'}
                </>
              )}
            </p>
          </div>
        </div>

        <div className="top-bar-controls">
          <button
            type="button"
            className={`btn-control ${progress.unlockedAllCampaigns ? 'is-active' : ''}`}
            onClick={toggleUnlockAllCampaignsAction}
            title={pickLang(
              lang,
              '切換自由挑戰所有 44 張地圖或依戰役順序解鎖',
              '切换自由挑战所有 44 张地图或按战役顺序解锁',
              'Toggle free access to all 44 maps or campaign unlock progression',
            )}
          >
            {progress.unlockedAllCampaigns ? <Unlock size={14} /> : <Lock size={14} />}
            <span>
              {progress.unlockedAllCampaigns
                ? pickLang(lang, '已自由解鎖全部', '已自由解锁全部', 'All Unlocked')
                : pickLang(lang, '解鎖全部關卡', '解锁全部关卡', 'Unlock All')}
            </span>
          </button>
          {onOpenSaveTransfer && (
            <button
              type="button"
              className="btn-control"
              onClick={onOpenSaveTransfer}
              title={pickLang(
                lang,
                '匯出或匯入跨裝置存檔備份碼（Base64 / JSON）',
                '导出或导入跨设备存档备份码（Base64 / JSON）',
                'Export or import cross-device save backup (Base64 / JSON)',
              )}
            >
              <HardDriveDownload size={14} />
              <span>{pickLang(lang, '備份 / 還原', '备份 / 还原', 'Backup')}</span>
            </button>
          )}
          <button
            type="button"
            className="btn-control"
            onClick={resetProgressAction}
            title={pickLang(
              lang,
              '重置戰役通關紀錄與軍銜積分',
              '重置战役通关记录与军衔积分',
              'Reset campaign progress and rank points',
            )}
          >
            <RotateCcw size={14} />
            <span>{pickLang(lang, '重置存檔', '重置存档', 'Reset Save')}</span>
          </button>
          <button
            type="button"
            className="btn-control"
            onClick={() => dialogRef.current?.close()}
          >
            <X size={16} />
            <span>{pickLang(lang, '關閉', '关闭', 'Close')}</span>
          </button>
        </div>
      </header>

      <div className="wiki-toolbar">
        <div
          className="wiki-tablist"
          role="tablist"
          aria-label={pickLang(lang, '戰役章節', '战役章节', 'Campaign chapters')}
        >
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
            {pickLang(
              lang,
              `已通關 ${Object.keys(progress.completedMaps).length} / 41 戰役關卡`,
              `已通关 ${Object.keys(progress.completedMaps).length} / 41 战役关卡`,
              `Cleared ${Object.keys(progress.completedMaps).length} / 41 Campaign Maps`,
            )}
          </span>
        </div>
      </div>

      <div className="wiki-body campaign-split">
        <div
          className="campaign-map-list"
          role="listbox"
          aria-label={pickLang(lang, '關卡列表', '关卡列表', 'Map list')}
        >
          {activeGroup?.mapIds.map((mid, idx) => {
            const m = catalog.mapsById.get(mid);
            if (!m) return null;
            const st = storyData?.maps[String(mid)];
            const displayName = getMapDisplayName(m, st, lang);
            const displayEn = getMapDisplayName(m, st, 'en');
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
                    #{idx + 1} Map {mid}: {displayName}
                  </strong>
                  {rec ? (
                    <span className="status-badge status-done">
                      <CheckCircle2 size={11} /> {rec.bestHpPct}% HP
                    </span>
                  ) : unlocked ? (
                    <span className="status-badge status-m2">
                      {pickLang(lang, '可挑戰', '可挑战', 'Open')}
                    </span>
                  ) : (
                    <span className="status-badge status-m3">
                      <Lock size={11} /> {pickLang(lang, '未解鎖', '未解锁', 'Locked')}
                    </span>
                  )}
                </div>
                <div className="wiki-item-sub">
                  <span>{isZh ? displayEn : `${m.grid_size.width_px}×${m.grid_size.height_px}`}</span>
                  <span>
                    {m.waves.length} {pickLang(lang, '波', '波', 'waves')} · ${m.starting_cash} ·{' '}
                    {m.starting_lives_hp} HP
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
              alt={getMapDisplayName(previewMap, mapStory, lang)}
              className="campaign-preview-img"
            />
            <div className="campaign-meta-col">
              <h2 className="panel-title">
                Map {previewMap.numeric_id}: {getMapDisplayName(previewMap, mapStory, lang)}
              </h2>
              <div className="slot-coord">
                {previewMap.grid_size.width_px}×{previewMap.grid_size.height_px} px ·{' '}
                {previewMap.waves.length} {pickLang(lang, '波', '波', 'waves')} ·{' '}
                {Object.keys(previewMap.paths).length} {pickLang(lang, '條路徑', '条路径', 'paths')} ·{' '}
                {previewMap.tower_slots.length} {pickLang(lang, '個建築槽位', '个建筑槽位', 'slots')}
              </div>
              <div className="wiki-map-stats">
                <span>
                  {pickLang(
                    lang,
                    `起始金幣 $${previewMap.starting_cash}`,
                    `起始金币 $${previewMap.starting_cash}`,
                    `Starting Cash $${previewMap.starting_cash}`,
                  )}
                </span>
                <span>
                  {pickLang(
                    lang,
                    `基地生命池 ${previewMap.starting_lives_hp} HP`,
                    `基地生命池 ${previewMap.starting_lives_hp} HP`,
                    `Vault Pool ${previewMap.starting_lives_hp} HP`,
                  )}
                </span>
              </div>

              <div className="enabled-towers-strip">
                {previewMap.towers_enabled.map((tid) => {
                  const tpl = catalog.towersById.get(tid);
                  const iconUrl = spriteManifest?.towers[String(tid)]?.icons[0];
                  if (!tpl) return null;
                  const tName = getTowerDisplayName(tpl, lang);
                  return (
                    <div key={tid} className="mini-tower-chip" title={tpl.name}>
                      {iconUrl && <img src={iconUrl} alt={tName} className="mini-tower-icon" />}
                      <span>{tName}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="story-scroll-box">
            <h3 className="panel-subtitle">
              {pickLang(
                lang,
                '戰役劇情簡報（Mission Story）',
                '战役剧情简报（Mission Story）',
                'Mission Briefing',
              )}
            </h3>
            <p className="story-prose">
              {storyText || pickLang(lang, '（無劇情文字）', '（无剧情文字）', '(No briefing text)')}
            </p>
            {rankQuote && (
              <blockquote className="rank-blockquote">
                <strong>
                  {isZh ? `${curRankLabel} (${rankInfo.current.name})` : curRankLabel}
                </strong>
                ：{rankQuote}
              </blockquote>
            )}
          </div>

          <div className="campaign-launch-row">
            <label className="difficulty-select-wrap">
              <span>{pickLang(lang, '選擇難度：', '选择难度：', 'Difficulty: ')}</span>
              <select
                className="difficulty-select"
                value={chosenDifficulty}
                onChange={(e) => setChosenDifficulty(Number(e.target.value))}
              >
                {previewMap.difficulty_multipliers.levels.map((lvl, i) => (
                  <option key={lvl} value={i}>
                    {getDifficultyShortLabel(lvl, lang)} (HP{' '}
                    {previewMap.difficulty_multipliers.creeps_hp_pct[i]}% /{' '}
                    {pickLang(lang, '速度', '速度', 'Speed')}{' '}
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
              <span>{pickLang(lang, '出擊此關卡', '出击此关卡', 'Deploy to Map')}</span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
