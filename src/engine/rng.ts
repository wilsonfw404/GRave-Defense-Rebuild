/**
 * 確定性 Mulberry32 偽隨機數產生器（引擎內禁止使用 Math.random()）。
 */
export function nextRandomFloat(state: number): { value: number; nextState: number } {
  let t = (state + 0x6d2b79f5) | 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

export function nextRandomInt(
  state: number,
  maxExclusive: number,
): { value: number; nextState: number } {
  if (maxExclusive <= 1) {
    const { nextState } = nextRandomFloat(state);
    return { value: 0, nextState };
  }
  const { value, nextState } = nextRandomFloat(state);
  return { value: Math.floor(value * maxExclusive), nextState };
}
