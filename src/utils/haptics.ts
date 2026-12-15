export type HapticPattern =
  | 'select'
  | 'build'
  | 'upgrade'
  | 'sell'
  | 'bonus'
  | 'wave'
  | 'error';

const PATTERNS: Record<HapticPattern, number | number[]> = {
  select: 8,
  build: [12, 22, 14],
  upgrade: [10, 18, 16],
  sell: 15,
  bonus: [12, 18, 12],
  wave: 18,
  error: [20, 28, 20],
};

/**
 * 行動裝置輕微操作觸覺回饋（僅於支援 navigator.vibrate 且設定啟用時觸發）。
 */
export function triggerHaptic(pattern: HapticPattern, enabled: boolean): void {
  if (!enabled) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(PATTERNS[pattern]);
  } catch {
    // 忽略部分瀏覽器或權限限制錯誤
  }
}
