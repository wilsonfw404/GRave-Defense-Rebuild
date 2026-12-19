import type {
  AudioSettings,
  GameDataCatalog,
  GameState,
  Language,
  MapCompletionRecord,
  PlayerProgress,
} from './types.ts';

const STORAGE_KEY = 'grave_defense_rebuild_save_v1';
const ACTIVE_MATCH_STORAGE_KEY = 'grave_defense_rebuild_active_match_v1';
const SAVE_BACKUP_FORMAT = 'grave-defense-hd-save';
const SAVE_BACKUP_PREFIX = 'GDHD1:';
const MATCH_SNAPSHOT_FORMAT = 'grave-defense-hd-match';

export interface PlayerProgressBackupEnvelope {
  format: typeof SAVE_BACKUP_FORMAT;
  version: 1;
  exportedAt: string;
  progress: PlayerProgress;
}

export type ImportProgressResult =
  | {
      ok: true;
      progress: PlayerProgress;
      summary: {
        totalPoints: number;
        clearedMaps: number;
        unlockedAllCampaigns: boolean;
        exportedAt: string | null;
      };
    }
  | {
      ok: false;
      reason: 'empty' | 'invalid_encoding' | 'invalid_json' | 'unsupported_version' | 'invalid_structure';
    };

export interface ActiveMatchSnapshot {
  format: typeof MATCH_SNAPSHOT_FORMAT;
  version: 1;
  savedAt: number;
  state: GameState;
}

export function createDefaultAudioSettings(): AudioSettings {
  return {
    masterVolume: 0.85,
    bgmVolume: 0.45,
    sfxVolume: 0.65,
    enemyVolume: 0.55,
    uiVolume: 0.75,
  };
}

function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function clampNonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function sanitizeMapId(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 999) {
    return fallback;
  }
  return value;
}

function sanitizeDifficultyIndex(value: unknown, fallback = 1): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(3, Math.floor(value)));
}

function sanitizeCompletedMaps(raw: unknown): Record<number, MapCompletionRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<number, MapCompletionRecord> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const mapId = Number(key);
    if (!Number.isInteger(mapId) || mapId < 0 || mapId > 999) continue;
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const rec = val as Partial<MapCompletionRecord>;
    result[mapId] = {
      bestScore: clampNonNegativeInt(rec.bestScore, 0),
      bestHpPct: Math.min(100, clampNonNegativeInt(rec.bestHpPct, 0)),
      bestDifficulty: Math.min(3, clampNonNegativeInt(rec.bestDifficulty, 0)),
      clears: Math.max(1, clampNonNegativeInt(rec.clears, 1)),
    };
  }
  return result;
}

export function createDefaultProgress(): PlayerProgress {
  return {
    totalPoints: 0,
    completedMaps: {},
    unlockedAllCampaigns: false,
    language: 'zh-TW',
    muted: false,
    audio: createDefaultAudioSettings(),
    lastMapId: 0,
    lastDifficultyIndex: 1,
    autoPauseOnHide: true,
    confirmDangerousActions: true,
    radialMenuEnabled: true,
    hapticsEnabled: true,
    autoPickupResources: true,
    hdEffectsEnabled: true,
    casSharpenEnabled: true,
    screenShakeEnabled: true,
    ambientParticlesEnabled: true,
  };
}

export function normalizePlayerProgress(raw: unknown): PlayerProgress {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultProgress();
  }
  const parsed = raw as Partial<PlayerProgress>;
  const defaults = createDefaultAudioSettings();
  const parsedAudio =
    parsed.audio && typeof parsed.audio === 'object' ? parsed.audio : ({} as Partial<AudioSettings>);
  const rawLang = parsed.language as string | undefined;
  const language: Language =
    rawLang === 'en' ? 'en' : rawLang === 'zh-CN' ? 'zh-CN' : 'zh-TW';

  return {
    totalPoints: clampNonNegativeInt(parsed.totalPoints, 0),
    completedMaps: sanitizeCompletedMaps(parsed.completedMaps),
    unlockedAllCampaigns: Boolean(parsed.unlockedAllCampaigns),
    language,
    muted: Boolean(parsed.muted),
    audio: {
      masterVolume: clampVolume(parsedAudio.masterVolume, defaults.masterVolume),
      bgmVolume: clampVolume(parsedAudio.bgmVolume, defaults.bgmVolume),
      sfxVolume: clampVolume(parsedAudio.sfxVolume, defaults.sfxVolume),
      enemyVolume: clampVolume(parsedAudio.enemyVolume, defaults.enemyVolume),
      uiVolume: clampVolume(parsedAudio.uiVolume, defaults.uiVolume),
    },
    lastMapId: sanitizeMapId(parsed.lastMapId, 0),
    lastDifficultyIndex: sanitizeDifficultyIndex(parsed.lastDifficultyIndex, 1),
    autoPauseOnHide:
      parsed.autoPauseOnHide !== undefined ? Boolean(parsed.autoPauseOnHide) : true,
    confirmDangerousActions:
      parsed.confirmDangerousActions !== undefined ? Boolean(parsed.confirmDangerousActions) : true,
    radialMenuEnabled:
      parsed.radialMenuEnabled !== undefined ? Boolean(parsed.radialMenuEnabled) : true,
    hapticsEnabled:
      parsed.hapticsEnabled !== undefined ? Boolean(parsed.hapticsEnabled) : true,
    autoPickupResources:
      parsed.autoPickupResources !== undefined ? Boolean(parsed.autoPickupResources) : true,
    hdEffectsEnabled:
      parsed.hdEffectsEnabled !== undefined ? Boolean(parsed.hdEffectsEnabled) : true,
    casSharpenEnabled:
      parsed.casSharpenEnabled !== undefined ? Boolean(parsed.casSharpenEnabled) : true,
    screenShakeEnabled:
      parsed.screenShakeEnabled !== undefined ? Boolean(parsed.screenShakeEnabled) : true,
    ambientParticlesEnabled:
      parsed.ambientParticlesEnabled !== undefined ? Boolean(parsed.ambientParticlesEnabled) : true,
  };
}

export function loadPlayerProgress(): PlayerProgress {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultProgress();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    return normalizePlayerProgress(JSON.parse(raw));
  } catch {
    return createDefaultProgress();
  }
}

export function savePlayerProgress(progress: PlayerProgress): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // 忽略隱私模式或配額限制錯誤
  }
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decodeUtf8Base64(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/**
 * 將 PlayerProgress 匯出為跨裝置 Base64 備份碼或格式化 JSON。
 */
export function exportPlayerProgressCode(
  progress: PlayerProgress,
  format: 'base64' | 'json' = 'base64',
): string {
  const envelope: PlayerProgressBackupEnvelope = {
    format: SAVE_BACKUP_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    progress: normalizePlayerProgress(progress),
  };
  if (format === 'json') {
    return JSON.stringify(envelope, null, 2);
  }
  return `${SAVE_BACKUP_PREFIX}${encodeUtf8Base64(JSON.stringify(envelope))}`;
}

/**
 * 解析並驗證 Base64 備份碼（支援 `GDHD1:` 前綴或純 Base64）或原始 JSON 字串。
 */
export function importPlayerProgressCode(input: string): ImportProgressResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, reason: 'empty' };
  }

  let jsonText = trimmed;
  if (!trimmed.startsWith('{')) {
    const stripped = trimmed.toUpperCase().startsWith(SAVE_BACKUP_PREFIX)
      ? trimmed.slice(SAVE_BACKUP_PREFIX.length).trim()
      : trimmed;
    const compact = stripped.replace(/\s+/g, '');
    if (!compact) {
      return { ok: false, reason: 'empty' };
    }
    try {
      jsonText = decodeUtf8Base64(compact);
    } catch {
      return { ok: false, reason: 'invalid_encoding' };
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'invalid_structure' };
  }

  const record = parsed as Record<string, unknown>;
  let progressSource: unknown = record;
  let exportedAt: string | null = null;

  if ('format' in record || 'progress' in record) {
    if (record.format !== SAVE_BACKUP_FORMAT) {
      return { ok: false, reason: 'invalid_structure' };
    }
    if (record.version !== 1) {
      return { ok: false, reason: 'unsupported_version' };
    }
    if (!record.progress || typeof record.progress !== 'object' || Array.isArray(record.progress)) {
      return { ok: false, reason: 'invalid_structure' };
    }
    progressSource = record.progress;
    exportedAt = typeof record.exportedAt === 'string' ? record.exportedAt : null;
  } else {
    const hasCompletedMaps =
      'completedMaps' in record &&
      record.completedMaps !== null &&
      typeof record.completedMaps === 'object' &&
      !Array.isArray(record.completedMaps);
    const hasTotalPoints =
      'totalPoints' in record &&
      typeof record.totalPoints === 'number' &&
      Number.isFinite(record.totalPoints);
    if (!hasCompletedMaps && !hasTotalPoints) {
      return { ok: false, reason: 'invalid_structure' };
    }
  }

  const normalized = normalizePlayerProgress(progressSource);
  return {
    ok: true,
    progress: normalized,
    summary: {
      totalPoints: normalized.totalPoints,
      clearedMaps: Object.keys(normalized.completedMaps).length,
      unlockedAllCampaigns: normalized.unlockedAllCampaigns,
      exportedAt,
    },
  };
}

function cloneJsonValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * 將進行中的 GameState 封裝為可序列化的戰局快照（剔除單幀瞬態緩衝區）。
 */
export function createActiveMatchSnapshot(
  state: GameState,
  nowMs = Date.now(),
): ActiveMatchSnapshot {
  const cloned = cloneJsonValue(state);
  cloned.paused = true;
  cloned.fxEvents = [];
  cloned.soundQueue = [];
  cloned.diedThisTick = [];
  return {
    format: MATCH_SNAPSHOT_FORMAT,
    version: 1,
    savedAt: nowMs,
    state: cloned,
  };
}

/**
 * 驗證並還原戰局快照（可供瀏覽器與無頭 Node 測試共用）。
 */
export function parseActiveMatchSnapshot(
  raw: unknown,
  catalog?: GameDataCatalog,
): ActiveMatchSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Partial<ActiveMatchSnapshot>;
  if (candidate.format !== MATCH_SNAPSHOT_FORMAT || candidate.version !== 1) return null;
  if (typeof candidate.savedAt !== 'number' || !Number.isFinite(candidate.savedAt)) return null;
  const s = candidate.state;
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;

  if (s.phase !== 'playing') return null;
  if (s.mode !== 'campaign' && s.mode !== 'survival') return null;
  if (s.gameSpeed !== 1 && s.gameSpeed !== 2 && s.gameSpeed !== 3) return null;

  const numericChecks = [
    s.mapId,
    s.difficultyIndex,
    s.survivalCycle,
    s.elapsedMs,
    s.cash,
    s.livesHp,
    s.maxLivesHp,
    s.score,
    s.kills,
    s.leaks,
    s.currentWave,
    s.totalWaves,
    s.rngState,
    s.nextUid,
  ];
  if (numericChecks.some((v) => typeof v !== 'number' || !Number.isFinite(v))) return null;
  if (s.livesHp <= 0 || s.maxLivesHp <= 0) return null;
  if (catalog && !catalog.mapsById.has(s.mapId)) return null;

  const arrayChecks = [
    s.towers,
    s.creeps,
    s.projectiles,
    s.firePatches,
    s.deferredSpawns,
    s.drops,
    s.freezeFields,
    s.spawnQueue,
    s.pathHints,
  ];
  if (arrayChecks.some((arr) => !Array.isArray(arr))) return null;

  const restoredState = cloneJsonValue(s);
  restoredState.paused = true;
  restoredState.fxEvents = [];
  restoredState.soundQueue = [];
  restoredState.diedThisTick = [];

  return {
    format: MATCH_SNAPSHOT_FORMAT,
    version: 1,
    savedAt: candidate.savedAt,
    state: restoredState,
  };
}

export function saveActiveMatchSnapshot(state: GameState, nowMs = Date.now()): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  if (state.phase !== 'playing' || state.livesHp <= 0) return false;
  try {
    const snapshot = createActiveMatchSnapshot(state, nowMs);
    window.localStorage.setItem(ACTIVE_MATCH_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveMatchSnapshot(catalog?: GameDataCatalog): ActiveMatchSnapshot | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_MATCH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parseActiveMatchSnapshot(parsed, catalog);
  } catch {
    return null;
  }
}

export function clearActiveMatchSnapshot(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(ACTIVE_MATCH_STORAGE_KEY);
  } catch {
    // 忽略隱私模式錯誤
  }
}
