import { create } from 'zustand';
import { soundEngine } from '../audio/soundEngine.ts';
import { buildGameDataCatalog } from '../engine/loader.ts';
import {
  FIXED_STEP_MS,
  calculateMatchScorePoints,
  getPlayerRankProgress,
  getTowerSellRefund,
  getTowerUpgradeCost,
} from '../engine/rules/sharedRules.ts';
import {
  buildTower,
  callNextWaveEarly,
  collectMapDrop,
  createMatchState,
  selectSlot,
  sellTower,
  setGameSpeed,
  setPaused,
  setSandboxUnlockAllTowers,
  stepSimulation,
  triggerPathHint,
  upgradeTower,
} from '../engine/simulation.ts';
import {
  clearActiveMatchSnapshot,
  createDefaultAudioSettings,
  createDefaultProgress,
  exportPlayerProgressCode,
  importPlayerProgressCode,
  loadActiveMatchSnapshot,
  loadPlayerProgress,
  saveActiveMatchSnapshot,
  savePlayerProgress,
  type ActiveMatchSnapshot,
  type ImportProgressResult,
} from '../engine/storage.ts';
import { normalizeSpriteManifest, resolveAssetUrl } from '../utils/assetUrl.ts';
import { triggerHaptic } from '../utils/haptics.ts';
import {
  applyServiceWorkerUpdate,
  requestWarmOfflineCache,
  type OfflineCacheProgress,
} from '../utils/pwa.ts';
import {
  buildMatchBattleReport,
  isBossEnemyId,
  type MatchBattleReport,
} from '../utils/tacticalMeta.ts';
import type {
  AudioSettings,
  GameActionResult,
  GameDataCatalog,
  GamePhase,
  GameSpeed,
  GameState,
  Language,
  MapTemplate,
  PlayerProgress,
  RawGameData,
  SpriteManifest,
  StoryData,
  TowerInstance,
  TowerTemplate,
} from '../engine/types.ts';

export interface ActiveBossSnapshot {
  uid: number;
  templateId: number;
  hp: number;
  maxHp: number;
  count: number;
  isAir: boolean;
  slowPct: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  paused: boolean;
  gameSpeed: GameSpeed;
  mapId: number;
  difficultyIndex: number;
  mode: 'campaign' | 'survival';
  survivalCycle: number;
  sandboxUnlockAllTowers: boolean;
  elapsedMs: number;
  cash: number;
  livesHp: number;
  maxLivesHp: number;
  score: number;
  kills: number;
  leaks: number;
  currentWave: number;
  totalWaves: number;
  nextWaveTimeMs: number | null;
  selectedSlotIndex: number | null;
  selectedTower: TowerInstance | null;
  towerCount: number;
  dropCount: number;
  nextWaveNumber: number | null;
  nextWavePathIds: string[];
  nextWaveEnemyCounts: Array<{ enemyId: number; count: number }>;
  activeBosses: ActiveBossSnapshot[];
}

export interface LastVictorySummary {
  earnedPoints: number;
  promotedToRankId: number | null;
  completedCampaignId: number | null;
}

function toHudSnapshot(state: GameState): HudSnapshot {
  const selectedTower =
    state.selectedSlotIndex !== null
      ? state.towers.find((t) => t.slotIndex === state.selectedSlotIndex) ?? null
      : null;

  const previewWaveNumber =
    state.totalWaves > 0
      ? state.currentWave < state.totalWaves
        ? state.currentWave + 1
        : state.totalWaves
      : null;

  const pathSet = new Set<string>();
  const enemyCountsMap = new Map<number, number>();
  if (previewWaveNumber !== null) {
    for (const item of state.spawnQueue) {
      if (item.waveNumber !== previewWaveNumber) continue;
      pathSet.add(item.pathId);
      enemyCountsMap.set(item.enemyId, (enemyCountsMap.get(item.enemyId) ?? 0) + 1);
    }
  }

  const bossByTemplate = new Map<number, ActiveBossSnapshot>();
  for (const creep of state.creeps) {
    if (creep.hp <= 0 || !isBossEnemyId(creep.templateId)) continue;
    const existing = bossByTemplate.get(creep.templateId);
    if (existing) {
      existing.hp += creep.hp;
      existing.maxHp += creep.maxHp;
      existing.count += 1;
      existing.slowPct = Math.max(existing.slowPct, creep.slowPct);
    } else {
      bossByTemplate.set(creep.templateId, {
        uid: creep.uid,
        templateId: creep.templateId,
        hp: creep.hp,
        maxHp: creep.maxHp,
        count: 1,
        isAir: creep.layer === 'air',
        slowPct: creep.slowPct,
      });
    }
  }
  const activeBosses = Array.from(bossByTemplate.values())
    .sort((a, b) => b.maxHp - a.maxHp || a.uid - b.uid)
    .slice(0, 2);

  return {
    phase: state.phase,
    paused: state.paused,
    gameSpeed: state.gameSpeed,
    mapId: state.mapId,
    difficultyIndex: state.difficultyIndex,
    mode: state.mode,
    survivalCycle: state.survivalCycle,
    sandboxUnlockAllTowers: state.sandboxUnlockAllTowers,
    elapsedMs: state.elapsedMs,
    cash: state.cash,
    livesHp: state.livesHp,
    maxLivesHp: state.maxLivesHp,
    score: state.score,
    kills: state.kills,
    leaks: state.leaks,
    currentWave: state.currentWave,
    totalWaves: state.totalWaves,
    nextWaveTimeMs: state.nextWaveTimeMs,
    selectedSlotIndex: state.selectedSlotIndex,
    selectedTower: selectedTower ? { ...selectedTower } : null,
    towerCount: state.towers.length,
    dropCount: state.drops.length,
    nextWaveNumber: previewWaveNumber,
    nextWavePathIds: Array.from(pathSet),
    nextWaveEnemyCounts: Array.from(enemyCountsMap.entries()).map(([enemyId, count]) => ({
      enemyId,
      count,
    })),
    activeBosses,
  };
}

interface GameStore {
  loading: boolean;
  error: string | null;
  catalog: GameDataCatalog | null;
  storyData: StoryData | null;
  spriteManifest: SpriteManifest | null;
  progress: PlayerProgress;
  engineState: GameState | null;
  hud: HudSnapshot | null;
  showTacticalOverlay: boolean;
  previewBuildTowerId: number | null;
  previewWaveHover: boolean;
  previewWavePinned: boolean;
  lastToast: string | null;
  lastVictorySummary: LastVictorySummary | null;
  lastMatchReport: MatchBattleReport | null;
  pendingResumeSnapshot: ActiveMatchSnapshot | null;
  isOnline: boolean;
  swUpdateAvailable: boolean;
  offlineCacheProgress: OfflineCacheProgress | null;
  initData: () => Promise<void>;
  restartMatch: (options?: {
    mapId?: number;
    difficultyIndex?: number;
    mode?: 'campaign' | 'survival';
    sandboxUnlockAllTowers?: boolean;
  }) => void;
  tickFrame: (deltaMs: number) => void;
  selectSlotAction: (slotIndex: number | null) => void;
  setPreviewBuildTowerId: (templateId: number | null) => void;
  setPreviewWaveHover: (hover: boolean) => void;
  togglePreviewWavePinned: () => void;
  clearWavePreview: () => void;
  buildTowerAction: (slotIndex: number, templateId: number) => GameActionResult;
  upgradeSelectedTowerAction: () => GameActionResult;
  sellSelectedTowerAction: () => GameActionResult;
  collectDropAction: (dropUid: number) => GameActionResult;
  triggerPathHintAction: (
    pathId: string,
    startWaypointIndex?: number,
    startSegmentProgress?: number,
  ) => void;
  togglePauseAction: () => void;
  setPausedAction: (paused: boolean) => void;
  setSpeedAction: (speed: GameSpeed) => void;
  callNextWaveAction: () => GameActionResult;
  toggleSandboxTowersAction: () => void;
  toggleTacticalOverlayAction: () => void;
  toggleMuteAction: () => void;
  updateAudioSettingsAction: (patch: Partial<AudioSettings>) => void;
  resetAudioSettingsAction: () => void;
  setLanguageAction: (language: Language) => void;
  toggleLanguageAction: () => void;
  toggleAutoPauseOnHideAction: () => void;
  toggleConfirmDangerousActionsAction: () => void;
  toggleRadialMenuAction: () => void;
  toggleHapticsAction: () => void;
  toggleAutoPickupResourcesAction: () => void;
  toggleHdEffectsAction: () => void;
  toggleCasSharpenAction: () => void;
  toggleScreenShakeAction: () => void;
  toggleAmbientParticlesAction: () => void;
  setClassicVisualModeAction: (classic: boolean) => void;
  toggleUnlockAllCampaignsAction: () => void;
  resetProgressAction: () => void;
  exportProgressAction: (format?: 'base64' | 'json') => string;
  importProgressAction: (rawCode: string) => ImportProgressResult;
  resumePendingMatchAction: () => void;
  discardPendingMatchAction: () => void;
  saveActiveMatchNowAction: () => void;
  setOnlineStatusAction: (online: boolean) => void;
  setSwUpdateAvailableAction: (available: boolean) => void;
  setOfflineCacheProgressAction: (progress: OfflineCacheProgress | null) => void;
  applySwUpdateAction: () => boolean;
  warmOfflineCacheAction: (includeMaps?: boolean) => boolean;
  setToastAction: (message: string | null) => void;
  clearToast: () => void;
}

let accumulatorMs = 0;
let lastHudSyncElapsed = -1;
let lastAutoSaveElapsedMs = 0;
let matchOutcomeRecorded = false;
const autoPickupFirstSeenMs = new Map<number, number>();
const AUTO_PICKUP_DELAY_MS = 280;

function isMeaningfulMatchInProgress(state: GameState): boolean {
  return (
    state.phase === 'playing' &&
    state.livesHp > 0 &&
    (state.currentWave > 0 || state.towers.length > 0 || state.elapsedMs >= 3000)
  );
}

function persistActiveMatchIfMeaningful(state: GameState): boolean {
  if (!isMeaningfulMatchInProgress(state)) return false;
  return saveActiveMatchSnapshot(state);
}

function syncDocumentLanguage(lang: Language): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang =
    lang === 'en' ? 'en' : lang === 'zh-CN' ? 'zh-Hans' : 'zh-Hant';
}

function clampDifficultyIndex(index: number): number {
  if (!Number.isFinite(index)) return 1;
  return Math.max(0, Math.min(3, Math.floor(index)));
}

function resolveValidMapId(catalog: GameDataCatalog, mapId: number): number {
  if (catalog.mapsById.has(mapId)) return mapId;
  return catalog.raw.maps[0]?.numeric_id ?? 0;
}

export const useGameStore = create<GameStore>((set, get) => ({
  loading: false,
  error: null,
  catalog: null,
  storyData: null,
  spriteManifest: null,
  progress: loadPlayerProgress(),
  engineState: null,
  hud: null,
  showTacticalOverlay: false,
  previewBuildTowerId: null,
  previewWaveHover: false,
  previewWavePinned: false,
  lastToast: null,
  lastVictorySummary: null,
  lastMatchReport: null,
  pendingResumeSnapshot: null,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  swUpdateAvailable: false,
  offlineCacheProgress: null,

  initData: async () => {
    if (get().catalog || get().loading) return;
    set({ loading: true, error: null });
    try {
      const [rawRes, storyRes, spriteRes] = await Promise.all([
        fetch(resolveAssetUrl('/data/game_data.json')),
        fetch(resolveAssetUrl('/data/story_data.json')),
        fetch(resolveAssetUrl('/assets/sprites/manifest.json')),
      ]);
      if (!rawRes.ok) throw new Error(`無法載入遊戲資料（HTTP ${rawRes.status}）`);

      const raw = (await rawRes.json()) as RawGameData;
      const storyData = storyRes.ok ? ((await storyRes.json()) as StoryData) : null;
      const rawSpriteManifest = spriteRes.ok
        ? ((await spriteRes.json()) as SpriteManifest)
        : null;
      const spriteManifest = rawSpriteManifest ? normalizeSpriteManifest(rawSpriteManifest) : null;
      const catalog = buildGameDataCatalog(raw);
      const saved = loadPlayerProgress();
      syncDocumentLanguage(saved.language);
      soundEngine.setMuted(saved.muted);
      soundEngine.setAudioSettings(saved.audio);

      const savedSnapshot = loadActiveMatchSnapshot(catalog);
      const engineState = savedSnapshot
        ? savedSnapshot.state
        : createMatchState(catalog, {
            mapId: resolveValidMapId(catalog, saved.lastMapId),
            difficultyIndex: clampDifficultyIndex(saved.lastDifficultyIndex),
            sandboxUnlockAllTowers: false,
          });
      accumulatorMs = 0;
      lastHudSyncElapsed = engineState.elapsedMs;
      lastAutoSaveElapsedMs = engineState.elapsedMs;
      matchOutcomeRecorded = false;
      autoPickupFirstSeenMs.clear();

      set({
        loading: false,
        catalog,
        storyData,
        spriteManifest,
        progress: saved,
        engineState,
        hud: toHudSnapshot(engineState),
        pendingResumeSnapshot: savedSnapshot,
      });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : '未知載入錯誤',
      });
    }
  },

  restartMatch: (options) => {
    const { catalog, engineState, progress } = get();
    if (!catalog) return;
    const nextMapId = resolveValidMapId(
      catalog,
      options?.mapId ?? engineState?.mapId ?? progress.lastMapId,
    );
    const nextDifficultyIndex = clampDifficultyIndex(
      options?.difficultyIndex ?? engineState?.difficultyIndex ?? progress.lastDifficultyIndex,
    );
    const nextState = createMatchState(catalog, {
      mapId: nextMapId,
      difficultyIndex: nextDifficultyIndex,
      mode: options?.mode ?? engineState?.mode ?? 'campaign',
      sandboxUnlockAllTowers:
        options?.sandboxUnlockAllTowers ?? engineState?.sandboxUnlockAllTowers ?? false,
    });
    const shouldPersistSelection =
      progress.lastMapId !== nextState.mapId ||
      progress.lastDifficultyIndex !== nextState.difficultyIndex;
    const updatedProgress = shouldPersistSelection
      ? {
          ...progress,
          lastMapId: nextState.mapId,
          lastDifficultyIndex: nextState.difficultyIndex,
        }
      : progress;
    if (shouldPersistSelection) {
      savePlayerProgress(updatedProgress);
    }
    accumulatorMs = 0;
    lastHudSyncElapsed = 0;
    lastAutoSaveElapsedMs = 0;
    matchOutcomeRecorded = false;
    autoPickupFirstSeenMs.clear();
    clearActiveMatchSnapshot();
    soundEngine.stopCombatVoices();
    set({
      engineState: nextState,
      hud: toHudSnapshot(nextState),
      ...(shouldPersistSelection ? { progress: updatedProgress } : {}),
      pendingResumeSnapshot: null,
      previewBuildTowerId: null,
      previewWaveHover: false,
      previewWavePinned: false,
      lastToast: null,
      lastVictorySummary: null,
      lastMatchReport: null,
    });
  },

  tickFrame: (deltaMs) => {
    const { catalog, engineState, progress } = get();
    if (!catalog || !engineState || engineState.phase !== 'playing' || engineState.paused) {
      return;
    }

    const clampedDelta = Math.min(deltaMs, 100);
    accumulatorMs += clampedDelta;

    let stepped = false;
    while (accumulatorMs >= FIXED_STEP_MS) {
      stepSimulation(engineState, catalog, FIXED_STEP_MS);
      accumulatorMs -= FIXED_STEP_MS;
      stepped = true;
      if (engineState.phase !== 'playing') {
        accumulatorMs = 0;
        break;
      }
    }

    // 自動拾取場上掉落的黃金（bonusId=0）與生命值（bonusId=1）道具，保留短暫現身視覺回饋
    let autoPickedAny = false;
    if (progress.autoPickupResources && engineState.phase === 'playing') {
      if (engineState.drops.length > 0) {
        const activeDropUids = new Set<number>();
        const readyToCollect: number[] = [];
        for (const drop of engineState.drops) {
          activeDropUids.add(drop.uid);
          if (drop.bonusId !== 0 && drop.bonusId !== 1) continue;
          let seenAt = autoPickupFirstSeenMs.get(drop.uid);
          if (seenAt === undefined) {
            seenAt = engineState.elapsedMs;
            autoPickupFirstSeenMs.set(drop.uid, seenAt);
          }
          const visibleForMs = engineState.elapsedMs - seenAt;
          const timeLeftMs = drop.expiresAtMs - engineState.elapsedMs;
          if (visibleForMs >= AUTO_PICKUP_DELAY_MS || timeLeftMs <= 200) {
            readyToCollect.push(drop.uid);
          }
        }
        for (const uid of autoPickupFirstSeenMs.keys()) {
          if (!activeDropUids.has(uid)) {
            autoPickupFirstSeenMs.delete(uid);
          }
        }
        for (const uid of readyToCollect) {
          const res = collectMapDrop(engineState, catalog, uid);
          autoPickupFirstSeenMs.delete(uid);
          if (res.ok) {
            autoPickedAny = true;
          }
        }
      } else if (autoPickupFirstSeenMs.size > 0) {
        autoPickupFirstSeenMs.clear();
      }
    }

    // 批次播放積累的音效事件（依優先度去重並套用倍速節拍與多聲道柔化）
    if (engineState.soundQueue.length > 0) {
      const batch = engineState.soundQueue.splice(0, engineState.soundQueue.length);
      soundEngine.playBatch(batch, engineState.gameSpeed);
    }

    // 結束時（勝利或戰敗）產出結算 MVP 戰報；勝利時額外結算軍銜積分、戰役通關與存檔
    let updatedProgress: PlayerProgress | null = null;
    let victorySummary: LastVictorySummary | null = null;
    let matchReport: MatchBattleReport | null = null;
    const prevHudWave = get().hud?.currentWave ?? engineState.currentWave;
    if ((engineState.phase as GamePhase) !== 'playing' && !matchOutcomeRecorded) {
      matchOutcomeRecorded = true;
      clearActiveMatchSnapshot();
      matchReport = buildMatchBattleReport(engineState);
      if ((engineState.phase as GamePhase) === 'won') {
        const map = catalog.mapsById.get(engineState.mapId);
        if (map) {
          const earnedPoints = calculateMatchScorePoints(
            map,
            engineState.difficultyIndex,
            engineState.livesHp,
            engineState.maxLivesHp,
            engineState.kills,
          );
          const prevRank = getPlayerRankProgress(catalog, progress.totalPoints).current;
          const nextTotal = progress.totalPoints + earnedPoints;
          const nextRank = getPlayerRankProgress(catalog, nextTotal).current;

          const prevRec = progress.completedMaps[map.numeric_id];
          const hpPct =
            engineState.maxLivesHp > 0
              ? Math.round((engineState.livesHp / engineState.maxLivesHp) * 100)
              : 0;

          const nextCompleted = {
            ...progress.completedMaps,
            [map.numeric_id]: {
              bestScore: Math.max(prevRec?.bestScore ?? 0, engineState.score),
              bestHpPct: Math.max(prevRec?.bestHpPct ?? 0, hpPct),
              bestDifficulty: Math.max(prevRec?.bestDifficulty ?? 0, engineState.difficultyIndex),
              clears: (prevRec?.clears ?? 0) + 1,
            },
          };

          let completedCampaignId: number | null = null;
          catalog.raw.economy_and_rules.campaign_sequences.forEach((seq, idx) => {
            const lastMapId = seq.map_ids[seq.map_ids.length - 1];
            if (lastMapId === map.numeric_id) {
              completedCampaignId = idx;
            }
          });

          updatedProgress = {
            ...progress,
            totalPoints: nextTotal,
            completedMaps: nextCompleted,
          };
          savePlayerProgress(updatedProgress);

          victorySummary = {
            earnedPoints,
            promotedToRankId: nextRank.id > prevRank.id ? nextRank.id : null,
            completedCampaignId,
          };
        }
      }
    }

    if (
      stepped &&
      (autoPickedAny ||
        engineState.phase !== 'playing' ||
        engineState.elapsedMs - lastHudSyncElapsed >= 100)
    ) {
      lastHudSyncElapsed = engineState.elapsedMs;
      const waveAdvanced = engineState.currentWave !== prevHudWave;
      if (
        engineState.phase === 'playing' &&
        (waveAdvanced || engineState.elapsedMs - lastAutoSaveElapsedMs >= 5000)
      ) {
        if (persistActiveMatchIfMeaningful(engineState)) {
          lastAutoSaveElapsedMs = engineState.elapsedMs;
        }
      }
      set({
        hud: toHudSnapshot(engineState),
        ...(waveAdvanced ? { previewWavePinned: false } : {}),
        ...(updatedProgress ? { progress: updatedProgress } : {}),
        ...(victorySummary ? { lastVictorySummary: victorySummary } : {}),
        ...(matchReport ? { lastMatchReport: matchReport } : {}),
      });
    }
  },

  selectSlotAction: (slotIndex) => {
    const { engineState, progress } = get();
    if (!engineState) return;
    if (slotIndex !== null && engineState.selectedSlotIndex !== slotIndex) {
      soundEngine.playUi('select');
      triggerHaptic('select', progress.hapticsEnabled);
    }
    selectSlot(engineState, slotIndex);
    set({ hud: toHudSnapshot(engineState), previewBuildTowerId: null });
  },

  setPreviewBuildTowerId: (templateId) => {
    if (get().previewBuildTowerId === templateId) return;
    set({ previewBuildTowerId: templateId });
  },

  setPreviewWaveHover: (hover) => {
    if (get().previewWaveHover === hover) return;
    set({ previewWaveHover: hover });
  },

  togglePreviewWavePinned: () => {
    const { previewWavePinned, hud, engineState } = get();
    const nextPinned = !previewWavePinned;
    if (nextPinned && engineState && hud?.nextWavePathIds) {
      for (const pid of hud.nextWavePathIds) {
        triggerPathHint(engineState, pid, 0, 0, 3200);
      }
    }
    set({ previewWavePinned: nextPinned });
  },

  clearWavePreview: () => {
    if (!get().previewWaveHover && !get().previewWavePinned) return;
    set({ previewWaveHover: false, previewWavePinned: false });
  },

  buildTowerAction: (slotIndex, templateId) => {
    const { catalog, engineState, progress } = get();
    if (!catalog || !engineState) return { ok: false, reason: '引擎尚未就緒' };
    const res = buildTower(engineState, catalog, slotIndex, templateId);
    while (engineState.soundQueue.length > 0) {
      const snd = engineState.soundQueue.shift();
      if (snd) soundEngine.play(snd);
    }
    triggerHaptic(res.ok ? 'build' : 'error', progress.hapticsEnabled);
    if (res.ok && !get().pendingResumeSnapshot) {
      persistActiveMatchIfMeaningful(engineState);
    }
    set({
      hud: toHudSnapshot(engineState),
      previewBuildTowerId: res.ok ? null : get().previewBuildTowerId,
      lastToast: res.ok ? null : res.reason,
    });
    return res;
  },

  upgradeSelectedTowerAction: () => {
    const { catalog, engineState, progress } = get();
    if (!catalog || !engineState || engineState.selectedSlotIndex === null) {
      return { ok: false, reason: '請先選擇一座砲塔' };
    }
    const res = upgradeTower(engineState, catalog, engineState.selectedSlotIndex);
    while (engineState.soundQueue.length > 0) {
      const snd = engineState.soundQueue.shift();
      if (snd) soundEngine.play(snd);
    }
    triggerHaptic(res.ok ? 'upgrade' : 'error', progress.hapticsEnabled);
    if (res.ok && !get().pendingResumeSnapshot) {
      persistActiveMatchIfMeaningful(engineState);
    }
    set({
      hud: toHudSnapshot(engineState),
      lastToast: res.ok ? null : res.reason,
    });
    return res;
  },

  sellSelectedTowerAction: () => {
    const { catalog, engineState, progress } = get();
    if (!catalog || !engineState || engineState.selectedSlotIndex === null) {
      return { ok: false, reason: '請先選擇一座砲塔' };
    }
    const res = sellTower(engineState, catalog, engineState.selectedSlotIndex);
    while (engineState.soundQueue.length > 0) {
      const snd = engineState.soundQueue.shift();
      if (snd) soundEngine.play(snd);
    }
    triggerHaptic(res.ok ? 'sell' : 'error', progress.hapticsEnabled);
    if (res.ok && !get().pendingResumeSnapshot) {
      persistActiveMatchIfMeaningful(engineState);
    }
    set({
      hud: toHudSnapshot(engineState),
      lastToast: res.ok ? null : res.reason,
    });
    return res;
  },

  collectDropAction: (dropUid) => {
    const { catalog, engineState, progress } = get();
    if (!catalog || !engineState) return { ok: false, reason: '引擎尚未就緒' };
    const res = collectMapDrop(engineState, catalog, dropUid);
    while (engineState.soundQueue.length > 0) {
      const snd = engineState.soundQueue.shift();
      if (snd) soundEngine.play(snd);
    }
    triggerHaptic(res.ok ? 'bonus' : 'error', progress.hapticsEnabled);
    if (res.ok && !get().pendingResumeSnapshot) {
      persistActiveMatchIfMeaningful(engineState);
    }
    set({
      hud: toHudSnapshot(engineState),
      lastToast: res.ok ? res.message ?? null : res.reason,
    });
    return res;
  },

  triggerPathHintAction: (pathId, startWaypointIndex = 0, startSegmentProgress = 0) => {
    const { engineState } = get();
    if (!engineState) return;
    triggerPathHint(engineState, pathId, startWaypointIndex, startSegmentProgress);
  },

  togglePauseAction: () => {
    const { engineState, lastToast } = get();
    if (!engineState) return;
    const nextPaused = !engineState.paused;
    setPaused(engineState, nextPaused);
    if (nextPaused) {
      soundEngine.stopCombatVoices();
    }
    set({
      hud: toHudSnapshot(engineState),
      ...(!nextPaused &&
      (lastToast?.includes('自動暫停') ||
        lastToast?.includes('自动暂停') ||
        lastToast?.includes('Auto-paused'))
        ? { lastToast: null }
        : {}),
    });
  },

  setPausedAction: (paused) => {
    const { engineState, lastToast } = get();
    if (!engineState || engineState.paused === paused) return;
    setPaused(engineState, paused);
    if (paused) {
      soundEngine.stopCombatVoices();
    }
    set({
      hud: toHudSnapshot(engineState),
      ...(!paused &&
      (lastToast?.includes('自動暫停') ||
        lastToast?.includes('自动暂停') ||
        lastToast?.includes('Auto-paused'))
        ? { lastToast: null }
        : {}),
    });
  },

  setSpeedAction: (speed) => {
    const { engineState } = get();
    if (!engineState) return;
    setGameSpeed(engineState, speed);
    if (!get().pendingResumeSnapshot) {
      persistActiveMatchIfMeaningful(engineState);
    }
    set({ hud: toHudSnapshot(engineState) });
  },

  callNextWaveAction: () => {
    const { engineState, progress } = get();
    if (!engineState) return { ok: false, reason: '引擎尚未就緒' };
    const res = callNextWaveEarly(engineState);
    triggerHaptic(res.ok ? 'wave' : 'error', progress.hapticsEnabled);
    if (res.ok && !get().pendingResumeSnapshot) {
      persistActiveMatchIfMeaningful(engineState);
    }
    set({
      hud: toHudSnapshot(engineState),
      lastToast: res.ok ? null : res.reason,
    });
    return res;
  },

  toggleSandboxTowersAction: () => {
    const { engineState } = get();
    if (!engineState) return;
    setSandboxUnlockAllTowers(engineState, !engineState.sandboxUnlockAllTowers);
    if (!get().pendingResumeSnapshot) {
      persistActiveMatchIfMeaningful(engineState);
    }
    set({ hud: toHudSnapshot(engineState) });
  },

  toggleTacticalOverlayAction: () => {
    set((s) => ({ showTacticalOverlay: !s.showTacticalOverlay }));
  },

  toggleMuteAction: () => {
    const next = { ...get().progress, muted: !get().progress.muted };
    soundEngine.setMuted(next.muted);
    savePlayerProgress(next);
    set({ progress: next });
  },

  updateAudioSettingsAction: (patch) => {
    const prev = get().progress;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const nextAudio: AudioSettings = {
      masterVolume: clamp(patch.masterVolume ?? prev.audio.masterVolume),
      bgmVolume: clamp(patch.bgmVolume ?? prev.audio.bgmVolume),
      sfxVolume: clamp(patch.sfxVolume ?? prev.audio.sfxVolume),
      enemyVolume: clamp(patch.enemyVolume ?? prev.audio.enemyVolume),
      uiVolume: clamp(patch.uiVolume ?? prev.audio.uiVolume),
    };
    const next: PlayerProgress = { ...prev, audio: nextAudio };
    soundEngine.setAudioSettings(nextAudio);
    savePlayerProgress(next);
    set({ progress: next });
  },

  resetAudioSettingsAction: () => {
    const prev = get().progress;
    const freshAudio = createDefaultAudioSettings();
    const next: PlayerProgress = { ...prev, muted: false, audio: freshAudio };
    soundEngine.setMuted(false);
    soundEngine.setAudioSettings(freshAudio);
    savePlayerProgress(next);
    set({ progress: next });
  },

  setLanguageAction: (language) => {
    const next: PlayerProgress = { ...get().progress, language };
    syncDocumentLanguage(language);
    savePlayerProgress(next);
    set({ progress: next });
  },

  toggleLanguageAction: () => {
    const cur = get().progress.language;
    const nextLang: Language = cur === 'zh-TW' ? 'zh-CN' : cur === 'zh-CN' ? 'en' : 'zh-TW';
    const next: PlayerProgress = { ...get().progress, language: nextLang };
    syncDocumentLanguage(nextLang);
    savePlayerProgress(next);
    set({ progress: next });
  },

  toggleAutoPauseOnHideAction: () => {
    const next: PlayerProgress = {
      ...get().progress,
      autoPauseOnHide: !get().progress.autoPauseOnHide,
    };
    savePlayerProgress(next);
    set({ progress: next });
  },

  toggleConfirmDangerousActionsAction: () => {
    const next: PlayerProgress = {
      ...get().progress,
      confirmDangerousActions: !get().progress.confirmDangerousActions,
    };
    savePlayerProgress(next);
    set({ progress: next });
  },

  toggleRadialMenuAction: () => {
    const next: PlayerProgress = {
      ...get().progress,
      radialMenuEnabled: !get().progress.radialMenuEnabled,
    };
    savePlayerProgress(next);
    set({ progress: next });
  },

  toggleHapticsAction: () => {
    const nextEnabled = !get().progress.hapticsEnabled;
    const next: PlayerProgress = {
      ...get().progress,
      hapticsEnabled: nextEnabled,
    };
    if (nextEnabled) triggerHaptic('select', true);
    savePlayerProgress(next);
    set({ progress: next });
  },

  toggleAutoPickupResourcesAction: () => {
    const next: PlayerProgress = {
      ...get().progress,
      autoPickupResources: !get().progress.autoPickupResources,
    };
    savePlayerProgress(next);
    set({ progress: next });
  },

  toggleHdEffectsAction: () => {
    const next: PlayerProgress = {
      ...get().progress,
      hdEffectsEnabled: !get().progress.hdEffectsEnabled,
    };
    savePlayerProgress(next);
    set({ progress: next });
  },

  toggleCasSharpenAction: () => {
    const next: PlayerProgress = {
      ...get().progress,
      casSharpenEnabled: !get().progress.casSharpenEnabled,
    };
    savePlayerProgress(next);
    set({ progress: next });
  },

  toggleScreenShakeAction: () => {
    const next: PlayerProgress = {
      ...get().progress,
      screenShakeEnabled: !get().progress.screenShakeEnabled,
    };
    savePlayerProgress(next);
    set({ progress: next });
  },

  toggleAmbientParticlesAction: () => {
    const next: PlayerProgress = {
      ...get().progress,
      ambientParticlesEnabled: !get().progress.ambientParticlesEnabled,
    };
    savePlayerProgress(next);
    set({ progress: next });
  },

  setClassicVisualModeAction: (classic) => {
    const enabled = !classic;
    const next: PlayerProgress = {
      ...get().progress,
      hdEffectsEnabled: enabled,
      casSharpenEnabled: enabled,
      screenShakeEnabled: enabled,
      ambientParticlesEnabled: enabled,
    };
    savePlayerProgress(next);
    set({ progress: next });
  },

  toggleUnlockAllCampaignsAction: () => {
    const next = {
      ...get().progress,
      unlockedAllCampaigns: !get().progress.unlockedAllCampaigns,
    };
    savePlayerProgress(next);
    set({ progress: next });
  },

  resetProgressAction: () => {
    const fresh = createDefaultProgress();
    syncDocumentLanguage(fresh.language);
    soundEngine.setMuted(fresh.muted);
    soundEngine.setAudioSettings(fresh.audio);
    savePlayerProgress(fresh);
    set({ progress: fresh });
  },

  exportProgressAction: (format = 'base64') => {
    return exportPlayerProgressCode(get().progress, format);
  },

  importProgressAction: (rawCode) => {
    const result = importPlayerProgressCode(rawCode);
    if (!result.ok) return result;
    syncDocumentLanguage(result.progress.language);
    soundEngine.setMuted(result.progress.muted);
    soundEngine.setAudioSettings(result.progress.audio);
    savePlayerProgress(result.progress);
    set({ progress: result.progress });
    return result;
  },

  resumePendingMatchAction: () => {
    const { catalog, engineState, pendingResumeSnapshot, progress } = get();
    if (!engineState || !pendingResumeSnapshot) return;
    const nextMapId = catalog
      ? resolveValidMapId(catalog, engineState.mapId)
      : engineState.mapId;
    const nextDifficultyIndex = clampDifficultyIndex(engineState.difficultyIndex);
    const shouldPersistSelection =
      progress.lastMapId !== nextMapId || progress.lastDifficultyIndex !== nextDifficultyIndex;
    const updatedProgress = shouldPersistSelection
      ? {
          ...progress,
          lastMapId: nextMapId,
          lastDifficultyIndex: nextDifficultyIndex,
        }
      : progress;
    if (shouldPersistSelection) {
      savePlayerProgress(updatedProgress);
    }
    setPaused(engineState, false);
    set({
      pendingResumeSnapshot: null,
      ...(shouldPersistSelection ? { progress: updatedProgress } : {}),
      hud: toHudSnapshot(engineState),
    });
  },

  discardPendingMatchAction: () => {
    const { catalog, pendingResumeSnapshot, progress } = get();
    const rawMapId = pendingResumeSnapshot?.state.mapId ?? progress.lastMapId;
    const mapId = catalog ? resolveValidMapId(catalog, rawMapId) : rawMapId;
    const difficultyIndex = clampDifficultyIndex(
      pendingResumeSnapshot?.state.difficultyIndex ?? progress.lastDifficultyIndex,
    );
    clearActiveMatchSnapshot();
    set({ pendingResumeSnapshot: null });
    get().restartMatch({
      mapId,
      difficultyIndex,
      mode: 'campaign',
      sandboxUnlockAllTowers: false,
    });
  },

  saveActiveMatchNowAction: () => {
    const { engineState, pendingResumeSnapshot } = get();
    if (!engineState || pendingResumeSnapshot) return;
    persistActiveMatchIfMeaningful(engineState);
  },

  setOnlineStatusAction: (online) => set({ isOnline: online }),

  setSwUpdateAvailableAction: (available) => set({ swUpdateAvailable: available }),

  setOfflineCacheProgressAction: (offlineCacheProgress) => set({ offlineCacheProgress }),

  applySwUpdateAction: () => applyServiceWorkerUpdate(),

  warmOfflineCacheAction: (includeMaps = true) => requestWarmOfflineCache(includeMaps),

  setToastAction: (message) => set({ lastToast: message }),

  clearToast: () => set({ lastToast: null }),
}));

export function getSelectedTowerDetails(
  catalog: GameDataCatalog | null,
  map: MapTemplate | undefined,
  hud: HudSnapshot | null,
): {
  tower: TowerInstance;
  template: TowerTemplate;
  upgradeCost: number | null;
  sellRefund: number;
} | null {
  if (!catalog || !hud?.selectedTower) return null;
  const template = catalog.towersById.get(hud.selectedTower.templateId);
  if (!template) return null;
  const ratio = map?.sell_refund_ratio ?? catalog.raw.economy_and_rules.sell_refund_ratio ?? 0.8;
  return {
    tower: hud.selectedTower,
    template,
    upgradeCost: getTowerUpgradeCost(template, hud.selectedTower.levelIndex),
    sellRefund: getTowerSellRefund(hud.selectedTower.investedCost, ratio),
  };
}
