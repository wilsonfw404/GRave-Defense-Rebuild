import type { AudioSettings, Language, PlayerProgress } from './types.ts';

const STORAGE_KEY = 'grave_defense_rebuild_save_v1';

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

export function createDefaultProgress(): PlayerProgress {
  return {
    totalPoints: 0,
    completedMaps: {},
    unlockedAllCampaigns: false,
    language: 'zh-TW',
    muted: false,
    audio: createDefaultAudioSettings(),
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

export function loadPlayerProgress(): PlayerProgress {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultProgress();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    const defaults = createDefaultAudioSettings();
    const parsedAudio =
      parsed.audio && typeof parsed.audio === 'object' ? parsed.audio : ({} as Partial<AudioSettings>);
    const rawLang = parsed.language as string | undefined;
    const language: Language =
      rawLang === 'en' ? 'en' : rawLang === 'zh-CN' ? 'zh-CN' : 'zh-TW';
    return {
      totalPoints: typeof parsed.totalPoints === 'number' ? parsed.totalPoints : 0,
      completedMaps:
        parsed.completedMaps && typeof parsed.completedMaps === 'object'
          ? parsed.completedMaps
          : {},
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
      autoPauseOnHide:
        parsed.autoPauseOnHide !== undefined ? Boolean(parsed.autoPauseOnHide) : true,
      confirmDangerousActions:
        parsed.confirmDangerousActions !== undefined
          ? Boolean(parsed.confirmDangerousActions)
          : true,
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
        parsed.ambientParticlesEnabled !== undefined
          ? Boolean(parsed.ambientParticlesEnabled)
          : true,
    };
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
