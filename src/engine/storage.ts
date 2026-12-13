import type { PlayerProgress } from './types.ts';

const STORAGE_KEY = 'grave_defense_rebuild_save_v1';

export function createDefaultProgress(): PlayerProgress {
  return {
    totalPoints: 0,
    completedMaps: {},
    unlockedAllCampaigns: false,
    language: 'zh',
    muted: false,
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
    return {
      totalPoints: typeof parsed.totalPoints === 'number' ? parsed.totalPoints : 0,
      completedMaps:
        parsed.completedMaps && typeof parsed.completedMaps === 'object'
          ? parsed.completedMaps
          : {},
      unlockedAllCampaigns: Boolean(parsed.unlockedAllCampaigns),
      language: parsed.language === 'en' ? 'en' : 'zh',
      muted: Boolean(parsed.muted),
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
