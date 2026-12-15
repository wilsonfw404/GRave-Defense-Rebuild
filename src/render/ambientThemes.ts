/**
 * Phase B5：依關卡背景主題定義極低成本的環境氛圍粒子配置。
 * 覆蓋全部 44 張地圖背景，不涉及任何遊戲數值或模擬邏輯。
 */
export type AmbientThemeId =
  | 'snow'
  | 'embers'
  | 'mist'
  | 'fireflies'
  | 'sand'
  | 'cosmic'
  | 'neon'
  | 'uranium'
  | 'dust';

export interface AmbientThemeConfig {
  id: AmbientThemeId;
  /** 基礎粒子數（320px 寬度基準，寬幅地圖自動按比例微幅增加） */
  baseCount: number;
  /** 粒子調色盤 */
  colors: number[];
  /** 是否在 HD 模式下套用微弱 Additive 光暈 */
  glow: boolean;
  /** 粒子形狀：圓點、柔和霧團或風沙細絲 */
  shape: 'dot' | 'mist' | 'streak';
  minRadius: number;
  maxRadius: number;
  minAlpha: number;
  maxAlpha: number;
  vxMin: number;
  vxMax: number;
  vyMin: number;
  vyMax: number;
  swayAmp: number;
  swayFreq: number;
  pulseFreq: number;
}

const AMBIENT_THEMES: Record<AmbientThemeId, AmbientThemeConfig> = {
  snow: {
    id: 'snow',
    baseCount: 36,
    colors: [0xffffff, 0xe0f2fe, 0xbae6fd],
    glow: false,
    shape: 'dot',
    minRadius: 0.9,
    maxRadius: 2.3,
    minAlpha: 0.28,
    maxAlpha: 0.68,
    vxMin: -8,
    vxMax: 10,
    vyMin: 14,
    vyMax: 32,
    swayAmp: 12,
    swayFreq: 1.4,
    pulseFreq: 0.8,
  },
  embers: {
    id: 'embers',
    baseCount: 30,
    colors: [0xf97316, 0xfbbf24, 0xfef08a, 0xef4444],
    glow: true,
    shape: 'dot',
    minRadius: 0.9,
    maxRadius: 2.1,
    minAlpha: 0.25,
    maxAlpha: 0.68,
    vxMin: -10,
    vxMax: 12,
    vyMin: -28,
    vyMax: -10,
    swayAmp: 10,
    swayFreq: 2.1,
    pulseFreq: 3.4,
  },
  mist: {
    id: 'mist',
    baseCount: 22,
    colors: [0x94a3b8, 0xcbd5e1, 0x67e8f9],
    glow: false,
    shape: 'mist',
    minRadius: 10,
    maxRadius: 24,
    minAlpha: 0.045,
    maxAlpha: 0.11,
    vxMin: 4,
    vxMax: 12,
    vyMin: -3,
    vyMax: 3,
    swayAmp: 5,
    swayFreq: 0.5,
    pulseFreq: 0.6,
  },
  fireflies: {
    id: 'fireflies',
    baseCount: 26,
    colors: [0xfef08a, 0xbef264, 0x86efac],
    glow: true,
    shape: 'dot',
    minRadius: 1.0,
    maxRadius: 2.1,
    minAlpha: 0.14,
    maxAlpha: 0.58,
    vxMin: -7,
    vxMax: 7,
    vyMin: -8,
    vyMax: 6,
    swayAmp: 11,
    swayFreq: 1.3,
    pulseFreq: 2.6,
  },
  sand: {
    id: 'sand',
    baseCount: 30,
    colors: [0xfde68a, 0xd6d3d1, 0xfdba74],
    glow: false,
    shape: 'streak',
    minRadius: 1.0,
    maxRadius: 1.8,
    minAlpha: 0.14,
    maxAlpha: 0.36,
    vxMin: 26,
    vxMax: 52,
    vyMin: 4,
    vyMax: 14,
    swayAmp: 3,
    swayFreq: 1.1,
    pulseFreq: 0.5,
  },
  cosmic: {
    id: 'cosmic',
    baseCount: 34,
    colors: [0x38bdf8, 0xc084fc, 0xe0f2fe, 0x818cf8],
    glow: true,
    shape: 'dot',
    minRadius: 0.8,
    maxRadius: 1.9,
    minAlpha: 0.18,
    maxAlpha: 0.65,
    vxMin: -5,
    vxMax: 5,
    vyMin: -6,
    vyMax: 6,
    swayAmp: 6,
    swayFreq: 0.9,
    pulseFreq: 3.1,
  },
  neon: {
    id: 'neon',
    baseCount: 26,
    colors: [0xf472b6, 0x38bdf8, 0xfacc15, 0xa855f7],
    glow: true,
    shape: 'dot',
    minRadius: 1.3,
    maxRadius: 2.8,
    minAlpha: 0.15,
    maxAlpha: 0.48,
    vxMin: -6,
    vxMax: 6,
    vyMin: -10,
    vyMax: -3,
    swayAmp: 8,
    swayFreq: 1.2,
    pulseFreq: 2.8,
  },
  uranium: {
    id: 'uranium',
    baseCount: 26,
    colors: [0x84cc16, 0x4ade80, 0xd9f99d],
    glow: true,
    shape: 'dot',
    minRadius: 1.0,
    maxRadius: 2.2,
    minAlpha: 0.16,
    maxAlpha: 0.5,
    vxMin: -6,
    vxMax: 8,
    vyMin: -14,
    vyMax: -4,
    swayAmp: 9,
    swayFreq: 1.5,
    pulseFreq: 2.2,
  },
  dust: {
    id: 'dust',
    baseCount: 24,
    colors: [0xe2e8f0, 0xcbd5e1, 0xfde68a],
    glow: false,
    shape: 'dot',
    minRadius: 0.9,
    maxRadius: 1.9,
    minAlpha: 0.12,
    maxAlpha: 0.34,
    vxMin: 3,
    vxMax: 12,
    vyMin: -6,
    vyMax: 6,
    swayAmp: 7,
    swayFreq: 0.9,
    pulseFreq: 1.1,
  },
};

export function resolveAmbientTheme(background: string): AmbientThemeConfig {
  const key = background.toLowerCase();
  if (
    key.includes('ice') ||
    key.includes('christmas') ||
    key.includes('tibet') ||
    key.includes('norway')
  ) {
    return AMBIENT_THEMES.snow;
  }
  if (
    key.includes('finalbattle') ||
    key.includes('helloween') ||
    key.includes('preroads') ||
    key.includes('ammo') ||
    key.includes('airfield')
  ) {
    return AMBIENT_THEMES.embers;
  }
  if (
    key.includes('graveyard') ||
    key.includes('castle') ||
    key.includes('garbage') ||
    key.includes('vault') ||
    key.includes('ship') ||
    key.includes('seabase')
  ) {
    return AMBIENT_THEMES.mist;
  }
  if (key.includes('space') || key.includes('portal')) {
    return AMBIENT_THEMES.cosmic;
  }
  if (key.includes('disco') || key.includes('casino') || key.includes('amusement')) {
    return AMBIENT_THEMES.neon;
  }
  if (
    key.includes('western') ||
    key.includes('zone51') ||
    key.includes('beach') ||
    key.includes('wall')
  ) {
    return AMBIENT_THEMES.sand;
  }
  if (key.includes('trains')) {
    return AMBIENT_THEMES.uranium;
  }
  if (
    key.includes('forest') ||
    key.includes('amazon') ||
    key.includes('park') ||
    key.includes('village') ||
    key.includes('countryside') ||
    key.includes('river') ||
    key.includes('easter')
  ) {
    return AMBIENT_THEMES.fireflies;
  }
  return AMBIENT_THEMES.dust;
}

export interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseAlpha: number;
  color: number;
  phase: number;
  swayOffset: number;
}

/** 輕量確定性種子偽隨機（僅用於氛圍粒子初始化，不影響引擎 RNG） */
function hashSeed(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createAmbientParticles(
  theme: AmbientThemeConfig,
  mapWidth: number,
  mapHeight: number,
  mapId: number,
): AmbientParticle[] {
  const widthFactor = mapWidth > 420 ? 1.45 : 1;
  const count = Math.round(theme.baseCount * widthFactor);
  const rand = hashSeed((mapId + 1) * 7919 + count * 31);
  const out: AmbientParticle[] = [];

  for (let i = 0; i < count; i++) {
    out.push({
      x: rand() * mapWidth,
      y: rand() * mapHeight,
      vx: theme.vxMin + rand() * (theme.vxMax - theme.vxMin),
      vy: theme.vyMin + rand() * (theme.vyMax - theme.vyMin),
      radius: theme.minRadius + rand() * (theme.maxRadius - theme.minRadius),
      baseAlpha: theme.minAlpha + rand() * (theme.maxAlpha - theme.minAlpha),
      color: theme.colors[Math.floor(rand() * theme.colors.length)] ?? 0xffffff,
      phase: rand() * Math.PI * 2,
      swayOffset: rand() * Math.PI * 2,
    });
  }
  return out;
}
