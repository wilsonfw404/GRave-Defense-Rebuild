import {
  Assets,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  TextStyle,
  type BLEND_MODES,
  type Texture,
} from 'pixi.js';
import { distanceSq, getTowerLevelData, getTowerVisualTier } from '../engine/rules/sharedRules.ts';
import { resolveAssetUrl } from '../utils/assetUrl.ts';
import { localizeEngineMessage } from '../utils/i18n.ts';
import { isBossEnemyId } from '../utils/tacticalMeta.ts';
import {
  createAmbientParticles,
  resolveAmbientTheme,
  type AmbientParticle,
  type AmbientThemeConfig,
} from './ambientThemes.ts';
import { createCasSharpenFilter, type CasSharpenFilter } from './casFilter.ts';
import type {
  CreepInstance,
  GameDataCatalog,
  GameState,
  Language,
  MapTemplate,
  Point2D,
  SpriteAnimationDef,
  SpriteManifest,
  TowerInstance,
} from '../engine/types.ts';

function samplePathStepsFrom(
  pts: Point2D[],
  startWaypointIndex: number,
  startSegmentProgress: number,
  stepPx = 16,
): Array<{ x: number; y: number; angleRad: number }> {
  if (pts.length < 2) return [];
  const startIdx = Math.max(0, Math.min(pts.length - 2, startWaypointIndex));
  const out: Array<{ x: number; y: number; angleRad: number }> = [];

  let sx = pts[startIdx][0] + (pts[startIdx + 1][0] - pts[startIdx][0]) * startSegmentProgress;
  let sy = pts[startIdx][1] + (pts[startIdx + 1][1] - pts[startIdx][1]) * startSegmentProgress;
  let nextCarry = 0;

  for (let i = startIdx; i < pts.length - 1; i++) {
    const p0x = i === startIdx ? sx : pts[i][0];
    const p0y = i === startIdx ? sy : pts[i][1];
    const p1x = pts[i + 1][0];
    const p1y = pts[i + 1][1];
    const dx = p1x - p0x;
    const dy = p1y - p0y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.001) continue;
    const angleRad = Math.atan2(dy, dx);

    let d = nextCarry;
    while (d <= segLen) {
      const t = d / segLen;
      out.push({
        x: p0x + dx * t,
        y: p0y + dy * t,
        angleRad,
      });
      d += stepPx;
    }
    nextCarry = d - segLen;
  }
  return out;
}

export function clampFlagPos(x: number, y: number, w: number, h: number): [number, number] {
  return [
    Math.max(20, Math.min(w - 20, x)),
    Math.max(20, Math.min(h - 20, y)),
  ];
}

export interface CameraTransform {
  scale: number;
  x: number;
  y: number;
}

export interface BattlefieldRenderOverlays {
  previewBuildTowerId?: number | null;
  previewWavePathIds?: string[] | null;
  deltaMs?: number;
  language?: Language;
  hdEffectsEnabled?: boolean;
  casSharpenEnabled?: boolean;
  screenShakeEnabled?: boolean;
  ambientParticlesEnabled?: boolean;
  prefersReducedMotion?: boolean;
}

interface CombatParticle {
  active: boolean;
  kind: 'spark' | 'smoke';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: number;
  ageMs: number;
  maxLifeMs: number;
  drag: number;
  gravityY: number;
}

interface CreepTrailEntry {
  trailRatio: number;
  lastHpRatio: number;
  holdMs: number;
}

const MAX_COMBAT_PARTICLES = 180;
/**
 * 原版 commondesc.bin 所有砲塔精靈與槍口特效皆共用同一組 HD 像素密度（約 2:1 對應 320×480 邏輯座標）。
 * 使用統一縮放倍率而非逐張依外框 fit-to-34px，避免 Lv.5 雷射瞄準線（Minigun / Cannon）或大型升級外觀被等比壓縮變小。
 */
const TOWER_SPRITE_SCALE = 0.5;
/**
 * 原版 commondesc.bin 所有怪物精靈亦共用同一組 HD 像素密度（2:1 對應 320×480 邏輯座標）。
 * 使用統一縮放倍率而非 fit-to-24px，避免含火焰拖尾（地獄殭屍）、長翼／長尾（石像鬼／載人龍／幽靈）或大型 Boss（殭屍聖誕老人／德古拉）被等比壓扁變小。
 */
const MUTANT_SPRITE_SCALE = 0.5;

/**
 * 負責將純引擎狀態與原版精靈素材渲染至 PixiJS 畫布。
 * 所有遊戲數值皆來自 src/engine/，此類別僅負責視覺呈現。
 */
export class BattlefieldRenderer {
  static readonly MIN_ZOOM = 1;
  static readonly MAX_ZOOM = 2.5;

  /** 外層攝影機容器（提供 1.0x~2.5x 縮放與邊界限制平移） */
  readonly camera = new Container();
  readonly root = new Container();
  private readonly bgLayer = new Container();
  private readonly overlayLayer = new Container();
  private readonly flagAndPathLayer = new Container();
  private readonly slotLayer = new Container();
  private readonly rangeLayer = new Container();
  private readonly groundCreepLayer = new Container();
  private readonly towerLayer = new Container();
  private readonly airCreepLayer = new Container();
  private readonly ambientLayer = new Container();
  private readonly dropLayer = new Container();
  private readonly projectileLayer = new Container();
  private readonly fxLayer = new Container();

  private readonly bgGraphics = new Graphics();
  private readonly bgSpriteContainer = new Container();
  private readonly pathGraphics = new Graphics();
  private readonly pathHintGraphics = new Graphics();
  private readonly slotGraphics = new Graphics();
  private readonly rangeGraphics = new Graphics();
  private readonly previewGhostSprite = new Sprite();
  private readonly ambientGraphics = new Graphics();
  private readonly ambientGlowGraphics = new Graphics();
  private readonly smokeGraphics = new Graphics();
  private readonly dynamicGraphics = new Graphics();
  private readonly additiveGlowGraphics = new Graphics();

  private readonly slotSprites: Sprite[] = [];
  private readonly flagSpritePool: Sprite[] = [];
  private readonly pathHintSpritePool: Sprite[] = [];
  private readonly firePatchSpritePool: Sprite[] = [];
  private readonly towerSpritePool: Sprite[] = [];
  private readonly towerOverlaySpritePool: Sprite[] = [];
  private readonly creepSpritePool: Sprite[] = [];
  private readonly dropSpritePool: Sprite[] = [];
  private readonly projSpritePool: Sprite[] = [];
  private readonly fxSpritePool: Sprite[] = [];
  private readonly fxTextPool: Text[] = [];

  private textureCache = new Map<string, Texture>();
  private loadingTextures = new Set<string>();
  private manifest: SpriteManifest | null = null;
  private currentMapId: number | null = null;
  private currentBgKey: string | null = null;
  private hoveredSlotIndex: number | null = null;
  private cameraScale = 1;
  private cameraX = 0;
  private cameraY = 0;
  private viewportWidth = 320;
  private viewportHeight = 480;

  // Phase B：CAS 銳化濾鏡、物件池粒子、延遲血條、螢幕震動與地圖環境粒子
  private casFilter: CasSharpenFilter | null = null;
  private casActive = false;
  private readonly combatParticles: CombatParticle[] = Array.from(
    { length: MAX_COMBAT_PARTICLES },
    () => ({
      active: false,
      kind: 'spark',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 1.5,
      color: 0xfde047,
      ageMs: 0,
      maxLifeMs: 250,
      drag: 0.94,
      gravityY: 0,
    }),
  );
  private particleCursor = 0;
  private readonly seenFxUids = new Set<number>();
  private readonly creepTrailHp = new Map<number, CreepTrailEntry>();
  private lastSimElapsedMs = -1;
  private shakeIntensity = 0;
  private shakeClock = 0;
  private ambientTheme: AmbientThemeConfig | null = null;
  private ambientParticles: AmbientParticle[] = [];
  private ambientClockSec = 0;
  private fxRandSeed = 0x51f15e;

  private readonly fxStyle = new TextStyle({
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    fontSize: 10,
    fontWeight: '700',
    fill: 0xffffff,
    stroke: { color: 0x090d16, width: 2.5 },
  });

  constructor(manifest: SpriteManifest | null) {
    this.manifest = manifest;
    this.camera.addChild(this.root);
    this.root.addChild(
      this.bgLayer,
      this.overlayLayer,
      this.flagAndPathLayer,
      this.slotLayer,
      this.rangeLayer,
      this.groundCreepLayer,
      this.towerLayer,
      this.airCreepLayer,
      this.ambientLayer,
      this.dropLayer,
      this.projectileLayer,
      this.fxLayer,
    );

    this.bgLayer.addChild(this.bgGraphics, this.bgSpriteContainer);
    this.overlayLayer.addChild(this.pathGraphics);
    this.flagAndPathLayer.addChild(this.pathHintGraphics);
    this.slotLayer.addChild(this.slotGraphics);
    this.previewGhostSprite.anchor.set(0.5);
    this.previewGhostSprite.visible = false;
    this.rangeLayer.addChild(this.rangeGraphics, this.previewGhostSprite);
    this.ambientGlowGraphics.blendMode = 'add';
    this.ambientLayer.addChild(this.ambientGraphics, this.ambientGlowGraphics);
    this.additiveGlowGraphics.blendMode = 'add';
    this.fxLayer.addChild(this.smokeGraphics, this.dynamicGraphics, this.additiveGlowGraphics);
    this.preloadOriginalAssets();
  }

  private preloadOriginalAssets(): void {
    if (!this.manifest) return;
    const urls = new Set<string>();
    if (this.manifest.beamSprites) {
      urls.add(this.manifest.beamSprites.laser);
      urls.add(this.manifest.beamSprites.chain);
      urls.add(this.manifest.beamSprites.pierce);
    }
    if (this.manifest.animations) {
      for (const anim of Object.values(this.manifest.animations)) {
        for (const frame of anim.frames) {
          for (const layer of frame) {
            urls.add(layer.url);
          }
        }
      }
    }
    for (const url of urls) {
      this.getTexture(url);
    }
  }

  private getAnim(animId: number | undefined): SpriteAnimationDef | undefined {
    if (animId === undefined) return undefined;
    return this.manifest?.animations?.[String(animId)];
  }

  private allocSprite(pool: Sprite[], layer: Container, idxRef: { count: number }): Sprite {
    let sp = pool[idxRef.count];
    if (!sp) {
      sp = new Sprite();
      sp.anchor.set(0.5);
      pool[idxRef.count] = sp;
      layer.addChild(sp);
    }
    idxRef.count += 1;
    return sp;
  }

  private drawAnimFrame(
    pool: Sprite[],
    layer: Container,
    idxRef: { count: number },
    animId: number,
    frameIdx: number,
    originX: number,
    originY: number,
    angleRad: number,
    scale: number,
    alpha = 1,
    tint = 0xffffff,
    ignoreOffset = false,
    blendMode: BLEND_MODES = 'normal',
  ): boolean {
    const anim = this.getAnim(animId);
    if (!anim || anim.frames.length === 0) return false;
    const safeIdx = Math.max(0, Math.min(anim.frames.length - 1, frameIdx));
    const layers = anim.frames[safeIdx];
    if (!layers || layers.length === 0) return true;

    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    let anyDrawn = false;

    for (const l of layers) {
      const tex = this.getTexture(l.url);
      if (!tex) continue;
      const sp = this.allocSprite(pool, layer, idxRef);
      sp.texture = tex;
      sp.anchor.set(0.5);
      if (ignoreOffset) {
        sp.x = originX;
        sp.y = originY;
      } else {
        const localCx = l.dx + l.w / 2;
        const localCy = l.dy + l.h / 2;
        sp.x = originX + (localCx * cos - localCy * sin) * scale;
        sp.y = originY + (localCx * sin + localCy * cos) * scale;
      }
      sp.rotation = angleRad;
      sp.scale.set(scale);
      sp.alpha = alpha;
      sp.tint = tint;
      sp.blendMode = blendMode;
      sp.visible = true;
      anyDrawn = true;
    }
    return anyDrawn;
  }

  private drawStretchedBeam(
    pool: Sprite[],
    layer: Container,
    idxRef: { count: number },
    url: string | undefined,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thicknessPx: number,
    alpha = 1,
    tint = 0xffffff,
    blendMode: BLEND_MODES = 'normal',
  ): boolean {
    const tex = this.getTexture(url);
    if (!tex) return false;
    const dist = Math.hypot(x2 - x1, y2 - y1);
    if (dist < 1) return false;
    const sp = this.allocSprite(pool, layer, idxRef);
    sp.texture = tex;
    sp.anchor.set(0, 0.5);
    sp.x = x1;
    sp.y = y1;
    sp.rotation = Math.atan2(y2 - y1, x2 - x1);
    sp.width = dist;
    sp.height = thicknessPx;
    sp.alpha = alpha;
    sp.tint = tint;
    sp.blendMode = blendMode;
    sp.visible = true;
    return true;
  }

  private getProjectileSpriteUrl(templateId: number | undefined, elapsedMs: number): string | undefined {
    switch (templateId) {
      case 1:
      case 2:
        return '/assets/extracted/common/r_099.png';
      case 4:
        return '/assets/extracted/common/r_276.png';
      case 5:
        return Math.floor(elapsedMs / 90) % 2 === 0
          ? '/assets/extracted/common/r_281.png'
          : '/assets/extracted/common/r_282.png';
      case 9:
        return '/assets/extracted/common/r_272.png';
      case 11:
        return '/assets/extracted/common/r_240.png';
      case 13:
        return '/assets/extracted/common/r_235.png';
      case 15:
        return '/assets/extracted/common/r_398.png';
      default:
        return undefined;
    }
  }

  setHoveredSlot(slotIndex: number | null): void {
    this.hoveredSlotIndex = slotIndex;
  }

  setViewportSize(widthPx: number, heightPx: number): void {
    this.viewportWidth = Math.max(1, widthPx);
    this.viewportHeight = Math.max(1, heightPx);
    if (this.casActive && this.casFilter) {
      this.camera.filterArea = new Rectangle(0, 0, this.viewportWidth, this.viewportHeight);
    }
    this.setCameraTransform(this.cameraScale, this.cameraX, this.cameraY);
  }

  destroy(): void {
    this.camera.filters = null;
    this.camera.filterArea = undefined;
    if (this.casFilter) {
      this.casFilter.destroy();
      this.casFilter = null;
    }
    this.casActive = false;
  }

  private nextVisualRand(): number {
    this.fxRandSeed = (Math.imul(this.fxRandSeed, 1664525) + 1013904223) >>> 0;
    return this.fxRandSeed / 4294967296;
  }

  private resetTransientVisualState(): void {
    this.seenFxUids.clear();
    this.creepTrailHp.clear();
    this.shakeIntensity = 0;
    this.shakeClock = 0;
    this.root.position.set(0, 0);
    for (let i = 0; i < this.combatParticles.length; i++) {
      this.combatParticles[i].active = false;
    }
  }

  private syncCasFilter(enabled: boolean): void {
    if (enabled === this.casActive) return;
    this.casActive = enabled;
    if (enabled) {
      if (!this.casFilter) {
        this.casFilter = createCasSharpenFilter(0.52);
      }
      if (this.casFilter) {
        this.camera.filterArea = new Rectangle(0, 0, this.viewportWidth, this.viewportHeight);
        this.camera.filters = [this.casFilter];
      }
    } else {
      this.camera.filters = null;
      this.camera.filterArea = undefined;
    }
  }

  private addScreenShake(impulse: number): void {
    this.shakeIntensity = Math.min(5.5, Math.max(this.shakeIntensity, impulse));
  }

  private spawnCombatParticle(
    kind: 'spark' | 'smoke',
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    color: number,
    maxLifeMs: number,
    drag = 0.92,
    gravityY = 0,
  ): void {
    const p = this.combatParticles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_COMBAT_PARTICLES;
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.radius = radius;
    p.color = color;
    p.ageMs = 0;
    p.maxLifeMs = maxLifeMs;
    p.drag = drag;
    p.gravityY = gravityY;
  }

  private spawnExplosionBurst(x: number, y: number, radius: number, color: number, isCryo: boolean): void {
    const sparkCount = radius >= 55 ? 12 : radius >= 30 ? 8 : 5;
    const smokeCount = radius >= 55 ? 5 : 3;
    const sparkPalette = isCryo
      ? [0xe0f2fe, 0x7dd3fc, 0x38bdf8]
      : [0xfef08a, 0xfbbf24, 0xf97316, color];

    for (let i = 0; i < sparkCount; i++) {
      const ang = this.nextVisualRand() * Math.PI * 2;
      const spd = (28 + this.nextVisualRand() * 68) * Math.min(1.4, Math.max(0.65, radius / 38));
      const c = sparkPalette[Math.floor(this.nextVisualRand() * sparkPalette.length)] ?? color;
      this.spawnCombatParticle(
        'spark',
        x + Math.cos(ang) * 2,
        y + Math.sin(ang) * 2,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        1.1 + this.nextVisualRand() * 1.4,
        c,
        180 + this.nextVisualRand() * 200,
        0.9,
        isCryo ? 6 : -8,
      );
    }

    for (let i = 0; i < smokeCount; i++) {
      const ang = this.nextVisualRand() * Math.PI * 2;
      const spd = 8 + this.nextVisualRand() * 18;
      this.spawnCombatParticle(
        'smoke',
        x + Math.cos(ang) * 4,
        y + Math.sin(ang) * 4,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 10,
        3.5 + this.nextVisualRand() * 3.5,
        isCryo ? 0xbae6fd : 0x475569,
        320 + this.nextVisualRand() * 260,
        0.94,
        -12,
      );
    }
  }

  private updateAndDrawCombatParticles(dtMs: number, paused: boolean, hdEnabled: boolean): void {
    this.smokeGraphics.clear();
    if (!hdEnabled) {
      for (let i = 0; i < this.combatParticles.length; i++) {
        this.combatParticles[i].active = false;
      }
      return;
    }

    const dtSec = paused ? 0 : dtMs / 1000;
    const frameDragPow = dtSec > 0 ? dtSec * 60 : 0;

    for (let i = 0; i < this.combatParticles.length; i++) {
      const p = this.combatParticles[i];
      if (!p.active) continue;
      if (!paused) {
        p.ageMs += dtMs;
        if (p.ageMs >= p.maxLifeMs) {
          p.active = false;
          continue;
        }
        const damp = frameDragPow > 0 ? Math.pow(p.drag, frameDragPow) : 1;
        p.vx *= damp;
        p.vy = p.vy * damp + p.gravityY * dtSec;
        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
      }

      const lifeT = Math.max(0, Math.min(1, p.ageMs / p.maxLifeMs));
      const invT = 1 - lifeT;

      if (p.kind === 'smoke') {
        const r = p.radius * (0.85 + lifeT * 1.15);
        this.smokeGraphics.circle(p.x, p.y, r).fill({
          color: p.color,
          alpha: 0.24 * invT * invT,
        });
      } else {
        const r = Math.max(0.55, p.radius * (0.45 + 0.55 * invT));
        this.additiveGlowGraphics.circle(p.x, p.y, r * 1.8).fill({
          color: p.color,
          alpha: 0.28 * invT,
        });
        this.additiveGlowGraphics.circle(p.x, p.y, r).fill({
          color: 0xffffff,
          alpha: 0.72 * invT,
        });
      }
    }
  }

  private updateAndDrawAmbientParticles(
    map: MapTemplate,
    dtMs: number,
    paused: boolean,
    enabled: boolean,
    hdEnabled: boolean,
    reducedMotion: boolean,
  ): void {
    this.ambientGraphics.clear();
    this.ambientGlowGraphics.clear();

    if (!enabled || !this.ambientTheme || this.ambientParticles.length === 0) {
      this.ambientLayer.visible = false;
      return;
    }

    this.ambientLayer.visible = true;
    const theme = this.ambientTheme;
    const { width_px: w, height_px: h } = map.grid_size;
    const margin = theme.shape === 'mist' ? 28 : 8;
    const motionScale = reducedMotion ? 0.3 : 1;
    const dtSec = paused ? 0 : (dtMs / 1000) * motionScale;
    this.ambientClockSec += dtSec;

    for (let i = 0; i < this.ambientParticles.length; i++) {
      const p = this.ambientParticles[i];
      if (dtSec > 0) {
        const swayX = Math.sin(this.ambientClockSec * theme.swayFreq + p.swayOffset) * theme.swayAmp;
        p.x += (p.vx + swayX) * dtSec;
        p.y += p.vy * dtSec;

        if (p.x < -margin) p.x = w + margin;
        else if (p.x > w + margin) p.x = -margin;
        if (p.y < -margin) p.y = h + margin;
        else if (p.y > h + margin) p.y = -margin;
      }

      const pulse = 0.65 + 0.35 * Math.sin(this.ambientClockSec * theme.pulseFreq + p.phase);
      const alpha = p.baseAlpha * pulse;

      if (theme.shape === 'mist') {
        this.ambientGraphics.circle(p.x, p.y, p.radius).fill({
          color: p.color,
          alpha,
        });
      } else if (theme.shape === 'streak') {
        const len = 4.5 + p.radius * 3;
        this.ambientGraphics
          .moveTo(p.x, p.y)
          .lineTo(p.x - len, p.y - len * 0.22)
          .stroke({ color: p.color, width: Math.max(0.8, p.radius * 0.7), alpha, cap: 'round' });
      } else {
        this.ambientGraphics.circle(p.x, p.y, p.radius).fill({
          color: p.color,
          alpha,
        });
        if (theme.glow && hdEnabled) {
          this.ambientGlowGraphics.circle(p.x, p.y, p.radius * 2.4).fill({
            color: p.color,
            alpha: alpha * 0.38,
          });
        }
      }
    }
  }

  getCameraTransform(): CameraTransform {
    return { scale: this.cameraScale, x: this.cameraX, y: this.cameraY };
  }

  setCameraTransform(scale: number, x: number, y: number): CameraTransform {
    const clampedScale = Math.max(
      BattlefieldRenderer.MIN_ZOOM,
      Math.min(BattlefieldRenderer.MAX_ZOOM, scale),
    );
    const minX = this.viewportWidth * (1 - clampedScale);
    const minY = this.viewportHeight * (1 - clampedScale);
    const clampedX = Math.max(minX, Math.min(0, x));
    const clampedY = Math.max(minY, Math.min(0, y));

    this.cameraScale = clampedScale;
    this.cameraX = clampedX;
    this.cameraY = clampedY;
    this.camera.scale.set(clampedScale);
    this.camera.position.set(clampedX, clampedY);

    return this.getCameraTransform();
  }

  zoomAt(targetScale: number, anchorCanvasX: number, anchorCanvasY: number): CameraTransform {
    const [worldX, worldY] = this.canvasToWorld(anchorCanvasX, anchorCanvasY);
    const clampedScale = Math.max(
      BattlefieldRenderer.MIN_ZOOM,
      Math.min(BattlefieldRenderer.MAX_ZOOM, targetScale),
    );
    const nextX = anchorCanvasX - worldX * clampedScale;
    const nextY = anchorCanvasY - worldY * clampedScale;
    return this.setCameraTransform(clampedScale, nextX, nextY);
  }

  panBy(deltaCanvasX: number, deltaCanvasY: number): CameraTransform {
    return this.setCameraTransform(
      this.cameraScale,
      this.cameraX + deltaCanvasX,
      this.cameraY + deltaCanvasY,
    );
  }

  resetCamera(): CameraTransform {
    return this.setCameraTransform(1, 0, 0);
  }

  centerOnWorldPoint(worldX: number, worldY: number): CameraTransform {
    const nextX = this.viewportWidth / 2 - worldX * this.cameraScale;
    const nextY = this.viewportHeight / 2 - worldY * this.cameraScale;
    return this.setCameraTransform(this.cameraScale, nextX, nextY);
  }

  canvasToWorld(canvasX: number, canvasY: number): [number, number] {
    return [
      (canvasX - this.cameraX) / this.cameraScale,
      (canvasY - this.cameraY) / this.cameraScale,
    ];
  }

  private getTexture(rawUrl: string | undefined): Texture | null {
    if (!rawUrl) return null;
    const url = resolveAssetUrl(rawUrl);
    const cached = this.textureCache.get(url);
    if (cached) return cached;
    if (!this.loadingTextures.has(url)) {
      this.loadingTextures.add(url);
      void Assets.load(url)
        .then((tex) => {
          this.textureCache.set(url, tex as Texture);
        })
        .catch(() => {
          // 忽略單一貼圖載入失敗，維持幾何備援
        });
    }
    return null;
  }

  private async loadMapTexture(map: MapTemplate): Promise<void> {
    const key = `${map.numeric_id}:${map.background}`;
    if (this.currentBgKey === key) return;
    this.currentBgKey = key;
    this.bgSpriteContainer.removeChildren();

    const parts = map.background
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length === 0) return;

    const loaded: Texture[] = [];
    for (const part of parts) {
      let tex: Texture | null = null;
      for (const url of [
        resolveAssetUrl(`/assets/maps/${part}.jpg`),
        resolveAssetUrl(`/assets/maps/${part}.png`),
      ]) {
        try {
          tex = (await Assets.load(url)) as Texture;
          break;
        } catch {
          // 嘗試下一副檔名
        }
      }
      if (this.currentBgKey !== key) return;
      if (tex) loaded.push(tex);
    }

    if (loaded.length === 0) return;

    const totalRawW = loaded.reduce((sum, t) => sum + Math.max(1, t.width), 0);
    let xCursor = 0;
    this.bgSpriteContainer.removeChildren();

    for (const tex of loaded) {
      const sprite = new Sprite(tex);
      const sliceW = (Math.max(1, tex.width) / totalRawW) * map.grid_size.width_px;
      sprite.x = xCursor;
      sprite.y = 0;
      sprite.width = sliceW;
      sprite.height = map.grid_size.height_px;
      this.bgSpriteContainer.addChild(sprite);
      xCursor += sliceW;
    }
  }

  private drawSpawnTriangleMarker(
    g: Graphics,
    x: number,
    y: number,
    angleRad: number,
    radius: number,
    fillColor: number,
    strokeColor: number,
    alpha = 0.9,
  ): void {
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const tipX = x + cos * radius * 1.15;
    const tipY = y + sin * radius * 1.15;
    const backLX = x - cos * radius * 0.85 - sin * radius * 0.9;
    const backLY = y - sin * radius * 0.85 + cos * radius * 0.9;
    const backRX = x - cos * radius * 0.85 + sin * radius * 0.9;
    const backRY = y - sin * radius * 0.85 - cos * radius * 0.9;
    g.poly([tipX, tipY, backLX, backLY, backRX, backRY])
      .fill({ color: fillColor, alpha })
      .stroke({ color: strokeColor, width: 1.5, alpha: Math.min(1, alpha + 0.1) });
  }

  private drawExitShieldMarker(
    g: Graphics,
    x: number,
    y: number,
    halfSize: number,
    fillColor: number,
    strokeColor: number,
    alpha = 0.9,
  ): void {
    g.roundRect(x - halfSize, y - halfSize, halfSize * 2, halfSize * 2, 3)
      .fill({ color: fillColor, alpha })
      .stroke({ color: strokeColor, width: 1.5, alpha: Math.min(1, alpha + 0.1) });
    // 內嵌十字盾徽形狀（色盲友善區分入口三角形與終點堡壘）
    const arm = halfSize * 0.52;
    g.moveTo(x - arm, y)
      .lineTo(x + arm, y)
      .moveTo(x, y - arm)
      .lineTo(x, y + arm)
      .stroke({ color: 0xffffff, width: 1.6, alpha: Math.min(1, alpha + 0.05) });
  }

  private drawStaticBackdropAndPaths(map: MapTemplate): void {
    const { width_px: w, height_px: h, tile_size_px: tile } = map.grid_size;

    this.bgGraphics.clear();
    this.bgGraphics.rect(0, 0, w, h).fill(0x16221b);

    for (let x = 0; x <= w; x += tile) {
      this.bgGraphics.moveTo(x, 0).lineTo(x, h);
    }
    for (let y = 0; y <= h; y += tile) {
      this.bgGraphics.moveTo(0, y).lineTo(w, y);
    }
    this.bgGraphics.stroke({ color: 0x22362a, width: 1, alpha: 0.45 });

    for (const pts of Object.values(map.paths)) {
      if (pts.length < 2) continue;
      this.bgGraphics.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        this.bgGraphics.lineTo(pts[i][0], pts[i][1]);
      }
      this.bgGraphics.stroke({
        color: 0x3b352c,
        width: 22,
        cap: 'round',
        join: 'round',
      });
    }

    this.pathGraphics.clear();
    for (const pts of Object.values(map.paths)) {
      if (pts.length < 2) continue;
      this.pathGraphics.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        this.pathGraphics.lineTo(pts[i][0], pts[i][1]);
      }
      this.pathGraphics.stroke({
        color: 0xfbbf24,
        width: 2,
        alpha: 0.55,
        cap: 'round',
        join: 'round',
      });

      const [sx, sy] = pts[0];
      const [ex, ey] = pts[pts.length - 1];
      const entryAngle = Math.atan2(pts[1][1] - sy, pts[1][0] - sx);
      this.drawSpawnTriangleMarker(this.pathGraphics, sx, sy, entryAngle, 8.5, 0xef4444, 0xfca5a5, 0.88);
      this.drawExitShieldMarker(this.pathGraphics, ex, ey, 9, 0x2563eb, 0x93c5fd, 0.9);
    }

    // 隧道/橋下 area 區域標示
    if (map.areas && map.areas.length > 0) {
      for (const area of map.areas) {
        this.pathGraphics
          .rect(area.x, area.y, area.width, area.height)
          .stroke({ color: 0x38bdf8, width: 1.2, alpha: 0.45 });
      }
    }
  }

  private getTowerSpriteInfo(
    templateId: number,
    levelIndex: number,
  ): { url: string | undefined; pivot: [number, number] | undefined } {
    const entry = this.manifest?.towers[String(templateId)];
    if (!entry) return { url: undefined, pivot: undefined };
    const tierIdx = getTowerVisualTier(levelIndex);
    const hasTier = entry.turrets[tierIdx] !== undefined;
    const idx = hasTier ? tierIdx : 0;
    return {
      url: entry.turrets[idx],
      pivot: entry.turretPivots?.[idx],
    };
  }

  private applyTowerSpriteTransform(
    sp: Sprite,
    tex: Texture,
    pivot: [number, number] | undefined,
  ): void {
    if (pivot) {
      sp.anchor.set(pivot[0] / Math.max(tex.width, 1), pivot[1] / Math.max(tex.height, 1));
    } else {
      sp.anchor.set(0.5);
    }
    sp.scale.set(TOWER_SPRITE_SCALE);
  }

  private isStaticOmniTowerClass(towerClass: string | undefined): boolean {
    return (
      towerClass === 'MoneyTower' ||
      towerClass === 'RangeTower' ||
      towerClass === 'RangeSlowTower' ||
      towerClass === 'MineTower' ||
      towerClass === 'MineNetTower' ||
      towerClass === 'PowerTower' ||
      towerClass === 'LaserTower'
    );
  }

  private getMutantSpriteUrl(templateId: number, elapsedMs: number): string | undefined {
    const frames = this.manifest?.mutants[String(templateId)];
    if (!frames || frames.length === 0) return undefined;
    const idx = Math.floor(elapsedMs / 135) % frames.length;
    return frames[idx];
  }

  private drawAuraLink(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    glowColor: number,
    coreColor: number,
    pulse: number,
  ): void {
    this.rangeGraphics
      .moveTo(fromX, fromY)
      .lineTo(toX, toY)
      .stroke({ color: glowColor, width: 4.4, alpha: 0.22 + pulse * 0.14, cap: 'round' });
    this.rangeGraphics
      .moveTo(fromX, fromY)
      .lineTo(toX, toY)
      .stroke({ color: coreColor, width: 1.5, alpha: 0.78 + pulse * 0.2, cap: 'round' });
    this.rangeGraphics
      .circle(toX, toY, 15.5)
      .stroke({ color: glowColor, width: 1.8, alpha: 0.75 + pulse * 0.2 });
    this.rangeGraphics
      .circle(toX, toY, 3)
      .fill({ color: coreColor, alpha: 0.92 });
  }

  render(
    state: GameState,
    catalog: GameDataCatalog,
    showTacticalOverlay: boolean,
    overlays?: BattlefieldRenderOverlays,
  ): void {
    const map = catalog.mapsById.get(state.mapId);
    if (!map) return;

    const frameDtMs = Math.max(0, Math.min(100, overlays?.deltaMs ?? 16.67));
    const hdEnabled = overlays?.hdEffectsEnabled ?? true;
    const casEnabled = overlays?.casSharpenEnabled ?? true;
    const shakeEnabled = overlays?.screenShakeEnabled ?? true;
    const ambientEnabled = overlays?.ambientParticlesEnabled ?? true;
    const reducedMotion = overlays?.prefersReducedMotion ?? false;
    const isPaused = state.paused || state.phase !== 'playing';

    if (this.currentMapId !== map.numeric_id) {
      this.currentMapId = map.numeric_id;
      this.resetTransientVisualState();
      this.ambientTheme = resolveAmbientTheme(map.background);
      this.ambientParticles = createAmbientParticles(
        this.ambientTheme,
        map.grid_size.width_px,
        map.grid_size.height_px,
        map.numeric_id,
      );
      this.ambientClockSec = 0;
      this.drawStaticBackdropAndPaths(map);
      void this.loadMapTexture(map);
    } else if (state.elapsedMs < this.lastSimElapsedMs) {
      this.resetTransientVisualState();
    }
    this.lastSimElapsedMs = state.elapsedMs;

    this.syncCasFilter(casEnabled);
    this.overlayLayer.visible = showTacticalOverlay;
    this.additiveGlowGraphics.clear();

    const flagPoolIdx = { count: 0 };
    const pathHintPoolIdx = { count: 0 };
    const firePatchPoolIdx = { count: 0 };
    const towerOverlayIdx = { count: 0 };
    const projPoolIdx = { count: 0 };
    const fxPoolIdx = { count: 0 };

    // 0. 原版波次來襲動態紅旗 (anim[68])、防守終點綠旗 (anim[67]) 與路徑脈衝 (anim[73])
    // 僅於波次即將來襲或玩家點擊路徑提示時顯示該波實際路徑，並依距離去重、結束後自動淡出
    const { width_px: mapW, height_px: mapH } = map.grid_size;
    const drawnSpawns: Array<[number, number]> = [];
    const drawnExits: Array<[number, number]> = [];
    const hasNearbyPoint = (list: Array<[number, number]>, x: number, y: number) =>
      list.some(([px, py]) => Math.hypot(px - x, py - y) < 18);
    const nowUiMs = typeof performance !== 'undefined' ? performance.now() : state.elapsedMs;
    const flagFrame = Math.floor(nowUiMs / 160) % 4;
    const uiPulse = 0.5 + 0.5 * Math.sin(nowUiMs / 240);

    this.pathHintGraphics.clear();
    for (const hint of state.pathHints) {
      const pts = map.paths[hint.pathId];
      if (!pts || pts.length < 2) continue;

      const ageMs = Math.max(0, state.elapsedMs - hint.startedAtMs);
      const remainingMs = Math.max(0, hint.durationMs - ageMs);
      const flagAlpha = remainingMs < 500 ? Math.max(0, remainingMs / 500) : 1;

      if (hint.startWaypointIndex === 0 && hint.startSegmentProgress === 0) {
        const [fx0, fy0] = clampFlagPos(pts[0][0], pts[0][1], mapW, mapH);
        if (!hasNearbyPoint(drawnSpawns, fx0, fy0)) {
          drawnSpawns.push([fx0, fy0]);
          this.drawAnimFrame(
            this.flagSpritePool,
            this.flagAndPathLayer,
            flagPoolIdx,
            68,
            flagFrame,
            fx0,
            fy0,
            0,
            0.42,
            flagAlpha,
          );
        }
      }

      const last = pts[pts.length - 1];
      const [ex0, ey0] = clampFlagPos(last[0], last[1], mapW, mapH);
      if (!hasNearbyPoint(drawnExits, ex0, ey0)) {
        drawnExits.push([ex0, ey0]);
        this.drawAnimFrame(
          this.flagSpritePool,
          this.flagAndPathLayer,
          flagPoolIdx,
          67,
          flagFrame,
          ex0,
          ey0,
          0,
          0.42,
          flagAlpha,
        );
      }

      const steps = samplePathStepsFrom(
        pts,
        hint.startWaypointIndex,
        hint.startSegmentProgress,
        16,
      );
      if (steps.length === 0) continue;

      const nodeLifeMs = 700;
      const travelWindowMs = Math.max(400, hint.durationMs - nodeLifeMs);
      const stepStaggerMs = Math.min(75, travelWindowMs / Math.max(1, steps.length));

      for (let i = 0; i < steps.length; i++) {
        const localAge = ageMs - i * stepStaggerMs;
        if (localAge < 0 || localAge > nodeLifeMs) continue;
        const p = localAge / nodeLifeMs;
        const frameIdx = Math.min(3, Math.floor(p * 4));
        const alpha = p < 0.2 ? 0.95 : Math.max(0.15, 1 - (p - 0.2) / 0.8);
        const st = steps[i];

        this.drawAnimFrame(
          this.pathHintSpritePool,
          this.flagAndPathLayer,
          pathHintPoolIdx,
          73,
          frameIdx,
          st.x,
          st.y,
          0,
          0.44,
          alpha,
          0xffffff,
          true,
        );

        // 方向箭頭 Chevron（與原版發光路徑點同步呈現行進方向）
        if (i % 2 === 0) {
          const cos = Math.cos(st.angleRad);
          const sin = Math.sin(st.angleRad);
          const tipX = st.x + cos * 5.5;
          const tipY = st.y + sin * 5.5;
          const backL = {
            x: st.x - cos * 3 - sin * 4,
            y: st.y - sin * 3 + cos * 4,
          };
          const backR = {
            x: st.x - cos * 3 + sin * 4,
            y: st.y - sin * 3 - cos * 4,
          };
          this.pathHintGraphics
            .moveTo(backL.x, backL.y)
            .lineTo(tipX, tipY)
            .lineTo(backR.x, backR.y)
            .stroke({ color: 0xfef08a, width: 2, alpha: alpha * 0.9, cap: 'round', join: 'round' });
        }
      }
    }

    // 0.5 Phase A2：懸停／釘選下一波預告時，在畫布上高亮下一波進攻路徑與出怪口
    const previewWavePathIds = overlays?.previewWavePathIds;
    if (previewWavePathIds && previewWavePathIds.length > 0) {
      const seenPreviewPaths = new Set<string>();
      for (const pathId of previewWavePathIds) {
        if (seenPreviewPaths.has(pathId)) continue;
        seenPreviewPaths.add(pathId);
        const pts = map.paths[pathId];
        if (!pts || pts.length < 2) continue;

        // 路徑外光暈與核心路線
        this.pathHintGraphics.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) {
          this.pathHintGraphics.lineTo(pts[i][0], pts[i][1]);
        }
        this.pathHintGraphics.stroke({
          color: 0xf97316,
          width: 7.5,
          alpha: 0.2 + uiPulse * 0.1,
          cap: 'round',
          join: 'round',
        });

        this.pathHintGraphics.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) {
          this.pathHintGraphics.lineTo(pts[i][0], pts[i][1]);
        }
        this.pathHintGraphics.stroke({
          color: 0xfbbf24,
          width: 2.2,
          alpha: 0.85,
          cap: 'round',
          join: 'round',
        });

        // 動態行進箭頭（暫停時亦可流暢運作）
        const steps = samplePathStepsFrom(pts, 0, 0, 20);
        const wavePhase = (nowUiMs / 170) % 4;
        for (let i = 0; i < steps.length; i++) {
          const st = steps[i];
          const phaseDist = ((i - wavePhase) % 4 + 4) % 4;
          const chevronAlpha = phaseDist < 1.3 ? 0.98 : 0.35;
          const cos = Math.cos(st.angleRad);
          const sin = Math.sin(st.angleRad);
          const tipX = st.x + cos * 5.2;
          const tipY = st.y + sin * 5.2;
          const backL = {
            x: st.x - cos * 3.2 - sin * 4.2,
            y: st.y - sin * 3.2 + cos * 4.2,
          };
          const backR = {
            x: st.x - cos * 3.2 + sin * 4.2,
            y: st.y - sin * 3.2 - cos * 4.2,
          };
          this.pathHintGraphics
            .moveTo(backL.x, backL.y)
            .lineTo(tipX, tipY)
            .lineTo(backR.x, backR.y)
            .stroke({
              color: 0xfef08a,
              width: 2,
              alpha: chevronAlpha,
              cap: 'round',
              join: 'round',
            });
        }

        // 出怪口脈衝警示環、方向三角形（色盲友善）與紅旗
        const [fx0, fy0] = clampFlagPos(pts[0][0], pts[0][1], mapW, mapH);
        const entryAngle = Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]);
        const radarR = 11 + uiPulse * 7;
        this.pathHintGraphics
          .circle(fx0, fy0, radarR)
          .stroke({ color: 0xef4444, width: 2, alpha: 0.9 - uiPulse * 0.45 });
        this.drawSpawnTriangleMarker(
          this.pathHintGraphics,
          fx0,
          fy0,
          entryAngle,
          8,
          0xef4444,
          0xfef08a,
          0.35,
        );
        if (!hasNearbyPoint(drawnSpawns, fx0, fy0)) {
          drawnSpawns.push([fx0, fy0]);
          this.drawAnimFrame(
            this.flagSpritePool,
            this.flagAndPathLayer,
            flagPoolIdx,
            68,
            flagFrame,
            fx0,
            fy0,
            0,
            0.46,
            0.98,
          );
        }

        // 終點目標盾徽標記與綠旗
        const last = pts[pts.length - 1];
        const [ex0, ey0] = clampFlagPos(last[0], last[1], mapW, mapH);
        this.drawExitShieldMarker(this.pathHintGraphics, ex0, ey0, 10, 0x2563eb, 0x7dd3fc, 0.34);
        if (!hasNearbyPoint(drawnExits, ex0, ey0)) {
          drawnExits.push([ex0, ey0]);
          this.drawAnimFrame(
            this.flagSpritePool,
            this.flagAndPathLayer,
            flagPoolIdx,
            67,
            flagFrame,
            ex0,
            ey0,
            0,
            0.44,
            0.95,
          );
        }
      }
    }

    for (let i = flagPoolIdx.count; i < this.flagSpritePool.length; i++) {
      this.flagSpritePool[i].visible = false;
    }
    for (let i = pathHintPoolIdx.count; i < this.pathHintSpritePool.length; i++) {
      this.pathHintSpritePool[i].visible = false;
    }

    // 1. 建築槽位（使用原版 slot.png 搭配外框高亮）
    this.slotGraphics.clear();
    const occupiedSet = new Set(state.towers.map((t) => t.slotIndex));
    const slotTex = this.getTexture(this.manifest?.slot);

    for (let i = 0; i < map.tower_slots.length; i++) {
      const [sx, sy] = map.tower_slots[i];
      const isSelected = state.selectedSlotIndex === i;
      const isHovered = this.hoveredSlotIndex === i;
      const isOccupied = occupiedSet.has(i);

      let slotSp = this.slotSprites[i];
      if (!slotSp) {
        slotSp = new Sprite();
        slotSp.anchor.set(0.5);
        this.slotSprites[i] = slotSp;
        this.slotLayer.addChild(slotSp);
      }

      if (slotTex) {
        slotSp.texture = slotTex;
        slotSp.visible = true;
        slotSp.x = sx;
        slotSp.y = sy;
        slotSp.width = 28;
        slotSp.height = 28;
        slotSp.alpha = isOccupied ? 0.92 : isSelected || isHovered ? 0.95 : 0.72;
      } else {
        slotSp.visible = false;
      }

      if (!isOccupied && (isSelected || isHovered || showTacticalOverlay || !slotTex)) {
        this.slotGraphics
          .roundRect(sx - 14, sy - 14, 28, 28, 4)
          .stroke({
            color: isSelected ? 0x38bdf8 : isHovered ? 0x86efac : 0x4ade80,
            width: isSelected ? 2 : 1.2,
            alpha: isSelected || isHovered ? 0.98 : 0.45,
          });
      } else if (isOccupied && (isSelected || isHovered)) {
        this.slotGraphics
          .roundRect(sx - 15, sy - 15, 30, 30, 5)
          .stroke({
            color: isSelected ? 0x38bdf8 : 0xe2e8f0,
            width: isSelected ? 2 : 1.25,
            alpha: 0.95,
          });
      }
    }
    for (let i = map.tower_slots.length; i < this.slotSprites.length; i++) {
      this.slotSprites[i].visible = false;
    }

    // 2. 射程預覽圈、光環覆蓋連線、冰凍力場與燃燒區域 (FirePatch)
    this.rangeGraphics.clear();
    this.previewGhostSprite.visible = false;
    for (const patch of state.firePatches) {
      const pulse = 0.88 + Math.sin(state.elapsedMs / 90 + patch.uid) * 0.12;
      this.rangeGraphics
        .circle(patch.x, patch.y, patch.radius * pulse)
        .fill({ color: 0xef4444, alpha: 0.24 });
      this.rangeGraphics
        .circle(patch.x, patch.y, patch.radius * 0.65 * pulse)
        .fill({ color: 0xf97316, alpha: 0.28 });
      this.rangeGraphics
        .circle(patch.x, patch.y, patch.radius)
        .stroke({ color: 0xfbbf24, width: 1.3, alpha: 0.72 });
    }
    for (const field of state.freezeFields) {
      this.rangeGraphics
        .circle(field.x, field.y, field.radius)
        .fill({ color: 0x38bdf8, alpha: 0.16 });
      this.rangeGraphics
        .circle(field.x, field.y, field.radius)
        .stroke({ color: 0x7dd3fc, width: 1.5, alpha: 0.65 });
    }

    if (state.selectedSlotIndex !== null) {
      const selectedTower = state.towers.find((t) => t.slotIndex === state.selectedSlotIndex);
      if (selectedTower) {
        const tpl = catalog.towersById.get(selectedTower.templateId);
        if (tpl) {
          const lv = getTowerLevelData(tpl, selectedTower.levelIndex);
          const ringColor =
            tpl.tower_class === 'MoneyTower'
              ? 0xfacc15
              : tpl.tower_class === 'PowerTower'
                ? 0xa855f7
                : 0x38bdf8;
          this.rangeGraphics
            .circle(selectedTower.x, selectedTower.y, lv.range)
            .fill({ color: ringColor, alpha: 0.12 });
          this.rangeGraphics
            .circle(selectedTower.x, selectedTower.y, lv.range)
            .stroke({ color: ringColor, width: 1.5, alpha: 0.8 });

          if (selectedTower.levelIndex < tpl.levels.length - 1) {
            const nextLv = getTowerLevelData(tpl, selectedTower.levelIndex + 1);
            if (nextLv.range > lv.range) {
              this.rangeGraphics
                .circle(selectedTower.x, selectedTower.y, nextLv.range)
                .stroke({ color: 0x22c55e, width: 1, alpha: 0.55 });
            }
          }

          // 已建成的 PowerTower / MoneyTower：同步顯示覆蓋範圍內的相鄰砲塔光環連線
          if (tpl.tower_class === 'PowerTower' || tpl.tower_class === 'MoneyTower') {
            const rSq = lv.range * lv.range;
            const glowColor = tpl.tower_class === 'PowerTower' ? 0xc084fc : 0xfacc15;
            const coreColor = tpl.tower_class === 'PowerTower' ? 0xf3e8ff : 0xfef08a;
            for (const ally of state.towers) {
              if (ally.uid === selectedTower.uid) continue;
              if (distanceSq(selectedTower.x, selectedTower.y, ally.x, ally.y) <= rSq) {
                this.drawAuraLink(
                  selectedTower.x,
                  selectedTower.y,
                  ally.x,
                  ally.y,
                  glowColor,
                  coreColor,
                  uiPulse,
                );
              }
            }
          }
        }
      } else if (
        overlays?.previewBuildTowerId !== null &&
        overlays?.previewBuildTowerId !== undefined
      ) {
        // Phase A1：建塔即時 Lv.1 射程圈、幽靈預覽與 PowerTower / MoneyTower 光環連線
        const slotPos = map.tower_slots[state.selectedSlotIndex];
        const previewTpl = catalog.towersById.get(overlays.previewBuildTowerId);
        if (slotPos && previewTpl) {
          const [sx, sy] = slotPos;
          const lv1 = getTowerLevelData(previewTpl, 0);
          const affordable = state.cash >= lv1.cost;
          const isPower = previewTpl.tower_class === 'PowerTower';
          const isMoney = previewTpl.tower_class === 'MoneyTower';
          const ringColor = isMoney ? 0xfacc15 : isPower ? 0xa855f7 : 0x38bdf8;
          const strokeColor = affordable ? ringColor : 0xf59e0b;

          this.rangeGraphics
            .circle(sx, sy, lv1.range)
            .fill({ color: ringColor, alpha: affordable ? 0.14 : 0.08 });
          this.rangeGraphics
            .circle(sx, sy, lv1.range)
            .stroke({ color: strokeColor, width: 1.75, alpha: 0.78 + uiPulse * 0.2 });
          this.rangeGraphics
            .circle(sx, sy, Math.max(12, lv1.range - 2.5))
            .stroke({ color: 0xffffff, width: 0.75, alpha: 0.22 + uiPulse * 0.12 });

          // 槽位上顯示半透明預覽砲塔貼圖（使用與實體砲塔一致的原版樞軸與統一縮放）
          const ghostInfo = this.getTowerSpriteInfo(previewTpl.numeric_id, 0);
          const ghostTex = this.getTexture(ghostInfo.url);
          if (ghostTex) {
            this.previewGhostSprite.texture = ghostTex;
            this.previewGhostSprite.visible = true;
            this.previewGhostSprite.x = sx;
            this.previewGhostSprite.y = sy;
            this.applyTowerSpriteTransform(this.previewGhostSprite, ghostTex, ghostInfo.pivot);
            this.previewGhostSprite.rotation = this.isStaticOmniTowerClass(previewTpl.tower_class)
              ? 0
              : -Math.PI / 2;
            this.previewGhostSprite.alpha = affordable ? 0.68 : 0.42;
            this.previewGhostSprite.tint = affordable ? 0xffffff : 0xfdba74;
          }

          if (isPower || isMoney) {
            const rSq = lv1.range * lv1.range;
            const glowColor = isPower ? 0xc084fc : 0xfacc15;
            const coreColor = isPower ? 0xf3e8ff : 0xfef08a;
            for (const ally of state.towers) {
              if (distanceSq(sx, sy, ally.x, ally.y) <= rSq) {
                this.drawAuraLink(sx, sy, ally.x, ally.y, glowColor, coreColor, uiPulse);
              }
            }
          } else {
            // 若預覽建造的砲塔位於現有 Booster 光環內，亦以紫色連線提示受增益
            for (const booster of state.towers) {
              const bTpl = catalog.towersById.get(booster.templateId);
              if (!bTpl || bTpl.tower_class !== 'PowerTower') continue;
              const bLv = getTowerLevelData(bTpl, booster.levelIndex);
              if (distanceSq(booster.x, booster.y, sx, sy) <= bLv.range * bLv.range) {
                this.drawAuraLink(booster.x, booster.y, sx, sy, 0xc084fc, 0xf3e8ff, uiPulse);
              }
            }
          }
        }
      }
    }

    // 3. 砲塔精靈（使用原版旋轉砲塔貼圖）
    const g = this.dynamicGraphics;
    g.clear();

    let tIdx = 0;
    for (const tower of state.towers) {
      const spriteInfo = this.getTowerSpriteInfo(tower.templateId, tower.levelIndex);
      const tex = this.getTexture(spriteInfo.url);
      let sp = this.towerSpritePool[tIdx];
      if (!sp) {
        sp = new Sprite();
        sp.anchor.set(0.5);
        this.towerSpritePool[tIdx] = sp;
        this.towerLayer.addChild(sp);
      }

      const tpl = catalog.towersById.get(tower.templateId);
      const isStaticOmni = this.isStaticOmniTowerClass(tpl?.tower_class);

      if (tex) {
        sp.texture = tex;
        sp.visible = true;
        sp.x = tower.x;
        sp.y = tower.y;
        this.applyTowerSpriteTransform(sp, tex, spriteInfo.pivot);
        sp.rotation = isStaticOmni ? 0 : tower.angleRad;
        sp.tint =
          tower.buildState === 'locked'
            ? 0x60a5fa
            : tower.buildState === 'armed'
              ? 0xfca5a5
              : 0xffffff;
        sp.alpha =
          tower.buildState === 'constructing' || tower.buildState === 'upgrading' ? 0.68 : 1;
      } else {
        sp.visible = false;
        this.drawTowerFallback(g, tower);
      }

      // 建造 / 升級 3000ms 進度條與 Booster 增益 / 鎖定 / 引信視覺
      if (tower.buildState === 'constructing' || tower.buildState === 'upgrading') {
        const pct = Math.max(0, Math.min(1, (state.elapsedMs - tower.stateStartedAtMs) / 3000));
        const barW = 24;
        const barH = 3.2;
        const bx = tower.x - barW / 2;
        const by = tower.y - 18;
        g.rect(bx - 0.5, by - 0.5, barW + 1, barH + 1).fill(0x090d16);
        g.rect(bx, by, barW * pct, barH).fill(
          tower.buildState === 'constructing' ? 0x38bdf8 : 0xfacc15,
        );
        const iconAnimId = tower.buildState === 'constructing' ? 0 : 2;
        const blink = Math.floor(state.elapsedMs / 250) % 2 === 0 ? 0.92 : 0.45;
        this.drawAnimFrame(
          this.towerOverlaySpritePool,
          this.towerLayer,
          towerOverlayIdx,
          iconAnimId,
          0,
          tower.x,
          tower.y,
          0,
          0.55,
          blink,
          0xffffff,
          true,
        );
      } else if (tower.buildState === 'armed') {
        const armedFrame = Math.floor(state.elapsedMs / 90) % 5;
        const drawn = this.drawAnimFrame(
          this.towerOverlaySpritePool,
          this.towerLayer,
          towerOverlayIdx,
          7,
          armedFrame,
          tower.x,
          tower.y,
          0,
          0.65,
          0.95,
          0xffffff,
          true,
        );
        if (!drawn) {
          const pulse = 0.6 + 0.4 * Math.sin(state.elapsedMs / 55);
          g.circle(tower.x, tower.y, 13).stroke({ color: 0xef4444, width: 2, alpha: pulse });
        }
      }

      if (tower.damageBoostPct > 100 || tower.rateBoostPct > 100) {
        const pulseAlpha = 0.45 + 0.25 * Math.sin(state.elapsedMs / 220);
        const drawn = this.drawAnimFrame(
          this.towerOverlaySpritePool,
          this.towerLayer,
          towerOverlayIdx,
          3,
          0,
          tower.x,
          tower.y,
          0,
          0.42,
          pulseAlpha,
          0xffffff,
          true,
        );
        if (!drawn) {
          g.circle(tower.x, tower.y, 15).stroke({ color: 0xa855f7, width: 1.2, alpha: 0.65 });
        }
      }
      if (tower.templateId === 12 && tower.buildState === 'active') {
        const pulse = 0.55 + 0.35 * Math.sin(state.elapsedMs / 240);
        this.drawAnimFrame(
          this.towerOverlaySpritePool,
          this.towerLayer,
          towerOverlayIdx,
          30,
          0,
          tower.x,
          tower.y,
          0,
          TOWER_SPRITE_SCALE,
          pulse,
        );
      }
      if (tower.buildState === 'locked' && tower.lockedUntilMs > state.elapsedMs) {
        this.drawAnimFrame(
          this.towerOverlaySpritePool,
          this.towerLayer,
          towerOverlayIdx,
          64,
          0,
          tower.x,
          tower.y,
          0,
          0.55,
          0.9,
          0xffffff,
          true,
        );
        this.drawAnimFrame(
          this.towerOverlaySpritePool,
          this.towerLayer,
          towerOverlayIdx,
          1,
          0,
          tower.x,
          tower.y - 6,
          0,
          0.55,
          0.95,
          0xffffff,
          true,
        );
      }
      const pips = tower.levelIndex + 1;
      const totalW = (pips - 1) * 4;
      for (let i = 0; i < pips; i++) {
        g.circle(tower.x - totalW / 2 + i * 4, tower.y + 13, 1.3).fill(0xfacc15);
      }
      tIdx++;
    }
    for (let i = tIdx; i < this.towerSpritePool.length; i++) {
      this.towerSpritePool[i].visible = false;
    }
    for (let i = towerOverlayIdx.count; i < this.towerOverlaySpritePool.length; i++) {
      this.towerOverlaySpritePool[i].visible = false;
    }

    // 3.5 燃燒地面 (Napalm FirePatch anim[86..87]) 與凍結場 (FreezeBonus)
    for (const field of state.freezeFields) {
      const remRatio = Math.max(0, Math.min(1, (field.expiresAtMs - state.elapsedMs) / 1000));
      g.circle(field.x, field.y, field.radius).fill({ color: 0x38bdf8, alpha: 0.08 * remRatio });
      g.circle(field.x, field.y, field.radius).stroke({
        color: 0x7dd3fc,
        width: 1.2,
        alpha: 0.35 * remRatio,
      });
    }

    const fireOffsets: Array<[number, number, number]> = [
      [-8, -4, 86],
      [7, -5, 87],
      [-5, 6, 87],
      [6, 5, 86],
    ];
    for (const patch of state.firePatches) {
      const lifeLeft = Math.max(0, patch.expiresAtMs - state.elapsedMs);
      const fadeAlpha = lifeLeft < 400 ? lifeLeft / 400 : 0.92;
      g.circle(patch.x, patch.y, Math.max(10, patch.radius * 0.55)).fill({
        color: 0xf97316,
        alpha: 0.16 * fadeAlpha,
      });
      if (hdEnabled) {
        const flicker = 0.85 + 0.15 * Math.sin(nowUiMs / 75 + patch.uid);
        this.additiveGlowGraphics
          .circle(patch.x, patch.y, Math.max(12, patch.radius * 0.72 * flicker))
          .fill({ color: 0xf97316, alpha: 0.18 * fadeAlpha });
        this.additiveGlowGraphics
          .circle(patch.x, patch.y, Math.max(6, patch.radius * 0.35 * flicker))
          .fill({ color: 0xfef08a, alpha: 0.16 * fadeAlpha });
      }
      for (let f = 0; f < fireOffsets.length; f++) {
        const [ox, oy, animId] = fireOffsets[f];
        const flameFrame = Math.floor(state.elapsedMs / 95 + patch.uid + f) % (animId === 86 ? 5 : 4);
        this.drawAnimFrame(
          this.firePatchSpritePool,
          this.flagAndPathLayer,
          firePatchPoolIdx,
          animId,
          flameFrame,
          patch.x + ox,
          patch.y + oy,
          0,
          0.62,
          fadeAlpha,
          0xffffff,
          true,
          hdEnabled ? 'add' : 'normal',
        );
      }
    }
    for (let i = firePatchPoolIdx.count; i < this.firePatchSpritePool.length; i++) {
      this.firePatchSpritePool[i].visible = false;
    }

    // 4. 怪物精靈（地面與空中排序 + 動畫幀 + Phase B3 受擊延遲血條）
    const sortedCreeps = [...state.creeps].sort((a, b) =>
      a.layer === b.layer ? 0 : a.layer === 'ground' ? -1 : 1,
    );
    const activeCreepUids = new Set<number>();
    const trailDecayDtSec = isPaused ? 0 : frameDtMs / 1000;
    let cIdx = 0;
    for (const creep of sortedCreeps) {
      activeCreepUids.add(creep.uid);
      const tex = this.getTexture(this.getMutantSpriteUrl(creep.templateId, state.elapsedMs));
      let sp = this.creepSpritePool[cIdx];
      if (!sp) {
        sp = new Sprite();
        sp.anchor.set(0.5);
        this.creepSpritePool[cIdx] = sp;
        this.airCreepLayer.addChild(sp);
      }

      if (tex) {
        sp.texture = tex;
        sp.visible = true;
        sp.x = creep.x;
        sp.y = creep.y;
        sp.scale.set(MUTANT_SPRITE_SCALE);
        sp.rotation = creep.angleRad;
        sp.alpha = creep.underTunnel ? 0.22 : 1;
        sp.tint =
          creep.hitFlashMs > 0
            ? 0xffd5d5
            : creep.netUntilMs > state.elapsedMs
              ? 0xa3e635
              : creep.slowPct > 0
                ? 0x7dd3fc
                : 0xffffff;
      } else {
        sp.visible = false;
        this.drawCreepFallback(g, creep);
      }

      if (creep.netUntilMs > state.elapsedMs && !creep.underTunnel) {
        g.circle(creep.x, creep.y, 10).stroke({ color: 0x84cc16, width: 1.2, alpha: 0.8 });
      }

      // 血條 + Phase B3 白色受擊延遲殘影條（進入隧道保護時隱藏）
      const hpRatio = Math.max(0, Math.min(1, creep.hp / Math.max(1, creep.maxHp)));
      let trail = this.creepTrailHp.get(creep.uid);
      if (!trail) {
        trail = { trailRatio: hpRatio, lastHpRatio: hpRatio, holdMs: 0 };
        this.creepTrailHp.set(creep.uid, trail);
      } else {
        if (hpRatio > trail.trailRatio) {
          trail.trailRatio = hpRatio;
          trail.holdMs = 0;
        } else if (hpRatio < trail.lastHpRatio - 0.008) {
          trail.holdMs = Math.max(trail.holdMs, 115);
        }
        trail.lastHpRatio = hpRatio;
        if (!isPaused && trail.trailRatio > hpRatio) {
          if (trail.holdMs > 0) {
            trail.holdMs = Math.max(0, trail.holdMs - frameDtMs);
          } else {
            trail.trailRatio = Math.max(hpRatio, trail.trailRatio - trailDecayDtSec * 0.62);
          }
        }
      }

      const spriteHalfExtent = tex
        ? Math.min(24, Math.max(tex.width, tex.height) * MUTANT_SPRITE_SCALE * 0.35)
        : 12;
      const barTopOffset = Math.max(14.5, spriteHalfExtent + 2.5);
      const isProminent =
        creep.templateId === 15 || creep.templateId === 28 || isBossEnemyId(creep.templateId);
      const hasHpBar =
        !creep.underTunnel && (hpRatio < 1 || trail.trailRatio > hpRatio + 0.004 || isProminent);
      const by = creep.y - barTopOffset;
      if (hasHpBar) {
        const barW = isProminent ? 23 : 15;
        const barH = isProminent ? 3 : 2.6;
        const bx = creep.x - barW / 2;
        g.rect(bx - 0.5, by - 0.5, barW + 1, barH + 1).fill(0x090d16);
        if (trail.trailRatio > hpRatio + 0.004) {
          g.rect(bx, by, barW * trail.trailRatio, barH).fill({ color: 0xf8fafc, alpha: 0.92 });
        }
        const barColor = hpRatio > 0.5 ? 0x22c55e : hpRatio > 0.25 ? 0xfacc15 : 0xef4444;
        g.rect(bx, by, barW * hpRatio, barH).fill(barColor);
      }

      // 色盲友善：空中單位附加高對比向上羽翼箭頭（▲）形狀區分
      if (creep.layer === 'air' && !creep.underTunnel) {
        const wy = hasHpBar ? by - 3.5 : creep.y - barTopOffset + 1;
        g.moveTo(creep.x - 3.6, wy + 2.2)
          .lineTo(creep.x, wy - 1.4)
          .lineTo(creep.x + 3.6, wy + 2.2)
          .stroke({ color: 0x090d16, width: 2.8, cap: 'round', join: 'round' });
        g.moveTo(creep.x - 3.6, wy + 2.2)
          .lineTo(creep.x, wy - 1.4)
          .lineTo(creep.x + 3.6, wy + 2.2)
          .stroke({ color: 0xf3e8ff, width: 1.4, cap: 'round', join: 'round' });
      }
      cIdx++;
    }
    for (const uid of this.creepTrailHp.keys()) {
      if (!activeCreepUids.has(uid)) {
        this.creepTrailHp.delete(uid);
      }
    }
    for (let i = cIdx; i < this.creepSpritePool.length; i++) {
      this.creepSpritePool[i].visible = false;
    }

    // 4.5 Phase B5：地圖主題環境氛圍粒子
    this.updateAndDrawAmbientParticles(
      map,
      frameDtMs,
      isPaused,
      ambientEnabled,
      hdEnabled,
      reducedMotion,
    );

    // 5. 可點擊戰場掉落物
    let dIdx = 0;
    for (const drop of state.drops) {
      const remMs = drop.expiresAtMs - state.elapsedMs;
      if (remMs <= 0) continue;

      const tex = this.getTexture(this.manifest?.bonuses[String(drop.bonusId)]);
      let sp = this.dropSpritePool[dIdx];
      if (!sp) {
        sp = new Sprite();
        sp.anchor.set(0.5);
        this.dropSpritePool[dIdx] = sp;
        this.dropLayer.addChild(sp);
      }
      const bobY = Math.sin(state.elapsedMs / 160 + drop.uid) * 2.5;
      const blink = remMs < 1200 ? (Math.floor(remMs / 140) % 2 === 0 ? 0.95 : 0.4) : 1;

      g.circle(drop.x, drop.y + bobY, 13).fill({ color: 0xfacc15, alpha: 0.16 * blink });
      g.circle(drop.x, drop.y + bobY, 13).stroke({ color: 0xfde047, width: 1.2, alpha: 0.7 * blink });
      if (hdEnabled) {
        const haloR = 15 + uiPulse * 4;
        this.additiveGlowGraphics
          .circle(drop.x, drop.y + bobY, haloR)
          .fill({ color: 0xfacc15, alpha: 0.16 * blink });
      }

      if (tex) {
        sp.texture = tex;
        sp.visible = true;
        sp.x = drop.x;
        sp.y = drop.y + bobY;
        const scale = Math.min(22 / Math.max(tex.width, 1), 22 / Math.max(tex.height, 1));
        sp.scale.set(scale);
        sp.alpha = blink;
      } else {
        sp.visible = false;
      }
      dIdx++;
    }
    for (let i = dIdx; i < this.dropSpritePool.length; i++) {
      this.dropSpritePool[i].visible = false;
    }

    // 6. 投射物（使用原版貼圖與飛行方向旋轉，載入前維持幾何備援）
    for (const proj of state.projectiles) {
      const url = this.getProjectileSpriteUrl(proj.towerTemplateId, state.elapsedMs);
      const tex = this.getTexture(url);
      if (tex) {
        const sp = this.allocSprite(this.projSpritePool, this.projectileLayer, projPoolIdx);
        sp.texture = tex;
        sp.anchor.set(0.5);
        sp.x = proj.x;
        sp.y = proj.y;
        const tid = proj.towerTemplateId;
        const scale =
          tid === 1 || tid === 2
            ? 0.65
            : tid === 4
              ? 0.28
              : tid === 5 || tid === 9 || tid === 11
                ? 0.36
                : tid === 13
                  ? 0.58
                  : tid === 15
                    ? 0.52
                    : 0.45;
        sp.scale.set(scale);
        sp.alpha = 1;
        sp.tint = 0xffffff;
        if (tid === 13 || tid === 15) {
          sp.rotation = state.elapsedMs / 150 + proj.uid;
        } else {
          sp.rotation = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
        }
        sp.visible = true;
      } else {
        const big = proj.splashRadius > 0;
        g.circle(proj.x, proj.y, big ? 4.2 : 2.6).fill(0x0f172a);
        g.circle(proj.x, proj.y, big ? 3.2 : 2.0).fill(proj.color);
      }
    }
    for (let i = projPoolIdx.count; i < this.projSpritePool.length; i++) {
      this.projSpritePool[i].visible = false;
    }

    // 7. 各類攻擊特效（原版序列幀與光束貼圖）、Phase B1 HD 光暈／粒子與 Phase B3 鏡頭震動
    let textIdx = 0;
    const activeFxUids = new Set<number>();
    const ag = this.additiveGlowGraphics;
    const fxBlend: BLEND_MODES = hdEnabled ? 'add' : 'normal';

    for (const fx of state.fxEvents) {
      activeFxUids.add(fx.uid);
      const isNewFx = !this.seenFxUids.has(fx.uid);
      if (isNewFx) {
        this.seenFxUids.add(fx.uid);
        const isCryoFx =
          fx.color === 0x38bdf8 || fx.color === 0x7dd3fc || fx.animId === 23 || fx.animId === 80;

        if (shakeEnabled && !reducedMotion && !isPaused) {
          if (fx.kind === 'leak') {
            this.addScreenShake(4.2);
          } else if (fx.kind === 'explosion' && fx.towerTemplateId !== undefined) {
            const towerClass = catalog.towersById.get(fx.towerTemplateId)?.tower_class;
            if (towerClass === 'MineTower' || towerClass === 'MineNetTower') {
              if (fx.radius >= 55) this.addScreenShake(3.8);
              else if (fx.radius >= 35) this.addScreenShake(1.85);
            }
          }
        }

        if (hdEnabled && !isPaused) {
          if (fx.kind === 'explosion') {
            this.spawnExplosionBurst(fx.x, fx.y, fx.radius, fx.color, isCryoFx);
          } else if (fx.kind === 'kill') {
            for (let k = 0; k < 4; k++) {
              const ang = this.nextVisualRand() * Math.PI * 2;
              const spd = 16 + this.nextVisualRand() * 34;
              this.spawnCombatParticle(
                'spark',
                fx.x,
                fx.y,
                Math.cos(ang) * spd,
                Math.sin(ang) * spd - 8,
                1.0 + this.nextVisualRand() * 0.9,
                0xfde047,
                180 + this.nextVisualRand() * 140,
                0.9,
                12,
              );
            }
          } else if (fx.kind === 'chain' && fx.points && fx.points.length >= 2) {
            for (let i = 1; i < fx.points.length; i++) {
              const [px, py] = fx.points[i];
              for (let s = 0; s < 2; s++) {
                const ang = this.nextVisualRand() * Math.PI * 2;
                const spd = 22 + this.nextVisualRand() * 44;
                this.spawnCombatParticle(
                  'spark',
                  px,
                  py,
                  Math.cos(ang) * spd,
                  Math.sin(ang) * spd,
                  1.0 + this.nextVisualRand() * 0.9,
                  0x7dd3fc,
                  140 + this.nextVisualRand() * 120,
                  0.88,
                  0,
                );
              }
            }
          } else if (fx.kind === 'beam' && fx.x2 !== undefined && fx.y2 !== undefined) {
            for (let s = 0; s < 2; s++) {
              const ang = this.nextVisualRand() * Math.PI * 2;
              const spd = 18 + this.nextVisualRand() * 32;
              this.spawnCombatParticle(
                'spark',
                fx.x2,
                fx.y2,
                Math.cos(ang) * spd,
                Math.sin(ang) * spd,
                1.0 + this.nextVisualRand() * 0.8,
                0xfda4af,
                130 + this.nextVisualRand() * 110,
                0.9,
                0,
              );
            }
          } else if (fx.kind === 'flame' && fx.x2 !== undefined && fx.y2 !== undefined) {
            const mx = (fx.x + fx.x2) * 0.5;
            const my = (fx.y + fx.y2) * 0.5;
            this.spawnCombatParticle(
              'spark',
              mx + (this.nextVisualRand() - 0.5) * 8,
              my + (this.nextVisualRand() - 0.5) * 8,
              (this.nextVisualRand() - 0.5) * 20,
              -18 - this.nextVisualRand() * 24,
              1.1 + this.nextVisualRand() * 0.9,
              0xfbbf24,
              210 + this.nextVisualRand() * 160,
              0.93,
              -10,
            );
          } else if (fx.kind === 'build' || fx.kind === 'bonus') {
            for (let s = 0; s < 6; s++) {
              const ang = (Math.PI * 2 * s) / 6 + this.nextVisualRand() * 0.4;
              const spd = 20 + this.nextVisualRand() * 24;
              this.spawnCombatParticle(
                'spark',
                fx.x,
                fx.y,
                Math.cos(ang) * spd,
                Math.sin(ang) * spd - 6,
                1.1 + this.nextVisualRand() * 0.8,
                fx.color,
                220 + this.nextVisualRand() * 140,
                0.92,
                -8,
              );
            }
          }
        }
      }

      const progress = 1 - fx.ttlMs / fx.maxTtlMs;
      const alpha = Math.max(0, 1 - progress);
      let spriteHandled = false;

      if (fx.kind === 'beam' && fx.x2 !== undefined && fx.y2 !== undefined) {
        const angle = fx.angleRad ?? Math.atan2(fx.y2 - fx.y, fx.x2 - fx.x);
        const startX = fx.x + Math.cos(angle) * 10;
        const startY = fx.y + Math.sin(angle) * 10;
        const beamUrl =
          Math.floor(state.elapsedMs / 75) % 2 === 0
            ? '/assets/extracted/common/r_340.png'
            : '/assets/extracted/common/r_341.png';
        spriteHandled = this.drawStretchedBeam(
          this.fxSpritePool,
          this.fxLayer,
          fxPoolIdx,
          beamUrl,
          startX,
          startY,
          fx.x2,
          fx.y2,
          5.5,
          Math.max(0.45, alpha),
          0xffffff,
          fxBlend,
        );
        if (hdEnabled) {
          ag.moveTo(startX, startY)
            .lineTo(fx.x2, fx.y2)
            .stroke({ color: 0xf43f5e, width: 9.5, alpha: 0.24 * alpha, cap: 'round' });
          ag.moveTo(startX, startY)
            .lineTo(fx.x2, fx.y2)
            .stroke({ color: 0xfda4af, width: 3, alpha: 0.48 * alpha, cap: 'round' });
          ag.circle(startX, startY, 5.5).fill({ color: 0xf43f5e, alpha: 0.32 * alpha });
          ag.circle(fx.x2, fx.y2, 9.5).fill({ color: 0xf43f5e, alpha: 0.34 * alpha });
          ag.circle(fx.x2, fx.y2, 4.2).fill({ color: 0xffffff, alpha: 0.65 * alpha });
        }
        const sparkAnim = this.getAnim(32);
        if (sparkAnim) {
          const fi = Math.floor(progress * sparkAnim.frames.length);
          this.drawAnimFrame(
            this.fxSpritePool,
            this.fxLayer,
            fxPoolIdx,
            32,
            fi,
            fx.x2,
            fx.y2,
            0,
            0.7,
            alpha,
            0xffffff,
            true,
            fxBlend,
          );
        }
      } else if (fx.kind === 'chain' && fx.points && fx.points.length >= 2) {
        const boltUrl =
          Math.floor(state.elapsedMs / 65) % 3 === 0
            ? '/assets/extracted/common/r_379.png'
            : Math.floor(state.elapsedMs / 65) % 3 === 1
              ? '/assets/extracted/common/r_380.png'
              : '/assets/extracted/common/r_381.png';
        let anyHop = false;
        for (let i = 1; i < fx.points.length; i++) {
          const x1 = fx.points[i - 1][0];
          const y1 = fx.points[i - 1][1];
          const x2 = fx.points[i][0];
          const y2 = fx.points[i][1];
          const ok = this.drawStretchedBeam(
            this.fxSpritePool,
            this.fxLayer,
            fxPoolIdx,
            boltUrl,
            x1,
            y1,
            x2,
            y2,
            8,
            Math.max(0.35, alpha),
            0xffffff,
            fxBlend,
          );
          if (ok) anyHop = true;
          if (hdEnabled) {
            ag.moveTo(x1, y1)
              .lineTo(x2, y2)
              .stroke({ color: 0x38bdf8, width: 8.5, alpha: 0.24 * alpha, cap: 'round' });
            ag.moveTo(x1, y1)
              .lineTo(x2, y2)
              .stroke({ color: 0xe0f2fe, width: 2.2, alpha: 0.55 * alpha, cap: 'round' });
            ag.circle(x2, y2, 8).fill({ color: 0x38bdf8, alpha: 0.34 * alpha });
            ag.circle(x2, y2, 3.5).fill({ color: 0xffffff, alpha: 0.65 * alpha });
          }
          const sparkAnim = this.getAnim(33);
          if (sparkAnim) {
            const fi = Math.floor(progress * sparkAnim.frames.length);
            this.drawAnimFrame(
              this.fxSpritePool,
              this.fxLayer,
              fxPoolIdx,
              33,
              fi,
              x2,
              y2,
              0,
              0.48,
              alpha,
              0xffffff,
              true,
              fxBlend,
            );
          }
        }
        spriteHandled = anyHop;
      } else if (fx.kind === 'pierce' && fx.x2 !== undefined && fx.y2 !== undefined) {
        const angle = fx.angleRad ?? Math.atan2(fx.y2 - fx.y, fx.x2 - fx.x);
        const startX = fx.x + Math.cos(angle) * 20;
        const startY = fx.y + Math.sin(angle) * 20;
        const beamOk = this.drawStretchedBeam(
          this.fxSpritePool,
          this.fxLayer,
          fxPoolIdx,
          this.manifest?.beamSprites?.pierce ?? '/assets/extracted/common/r_265.png',
          startX,
          startY,
          fx.x2,
          fx.y2,
          6,
          Math.max(0.35, alpha),
          0xffffff,
          fxBlend,
        );
        if (hdEnabled) {
          ag.moveTo(startX, startY)
            .lineTo(fx.x2, fx.y2)
            .stroke({ color: 0xf97316, width: 8.5, alpha: 0.22 * alpha, cap: 'round' });
          ag.circle(startX, startY, 6).fill({ color: 0xfde047, alpha: 0.42 * alpha });
        }
        const muzzleAnim = this.getAnim(14);
        if (muzzleAnim) {
          const fi = Math.floor(progress * muzzleAnim.frames.length);
          this.drawAnimFrame(
            this.fxSpritePool,
            this.fxLayer,
            fxPoolIdx,
            14,
            fi,
            fx.x,
            fx.y,
            angle,
            TOWER_SPRITE_SCALE,
            alpha,
            0xffffff,
            false,
            fxBlend,
          );
        }
        spriteHandled = beamOk;
      } else if (fx.kind === 'flame' && fx.x2 !== undefined && fx.y2 !== undefined) {
        const animId = fx.animId ?? 25;
        const anim = this.getAnim(animId);
        if (anim) {
          const fi = Math.floor(progress * anim.frames.length);
          const angle = fx.angleRad ?? Math.atan2(fx.y - fx.y2, fx.x - fx.x2);
          spriteHandled = this.drawAnimFrame(
            this.fxSpritePool,
            this.fxLayer,
            fxPoolIdx,
            animId,
            fi,
            fx.x2,
            fx.y2,
            angle,
            TOWER_SPRITE_SCALE,
            Math.max(0.4, alpha),
            0xffffff,
            false,
            fxBlend,
          );
        }
        if (hdEnabled) {
          ag.moveTo(fx.x2, fx.y2)
            .lineTo(fx.x, fx.y)
            .stroke({
              color: 0xf97316,
              width: 15 * (1 - progress * 0.45),
              alpha: 0.24 * alpha,
              cap: 'round',
            });
          ag.circle(fx.x, fx.y, 11 * (1 - progress * 0.35)).fill({
            color: 0xfde047,
            alpha: 0.22 * alpha,
          });
        }
      } else if (fx.animId !== undefined) {
        const anim = this.getAnim(fx.animId);
        if (anim && anim.frames.length > 0) {
          const fi = Math.min(anim.frames.length - 1, Math.floor(progress * anim.frames.length));
          const aid = fx.animId;
          const isMuzzle =
            (aid >= 8 && aid <= 20) ||
            aid === 24 ||
            (aid >= 27 && aid <= 31) ||
            aid === 34;

          if (isMuzzle) {
            spriteHandled = this.drawAnimFrame(
              this.fxSpritePool,
              this.fxLayer,
              fxPoolIdx,
              aid,
              fi,
              fx.x,
              fx.y,
              fx.angleRad ?? 0,
              TOWER_SPRITE_SCALE,
              1,
              0xffffff,
              false,
              fxBlend,
            );
            if (hdEnabled) {
              const ang = fx.angleRad ?? 0;
              ag.circle(fx.x + Math.cos(ang) * 20, fx.y + Math.sin(ang) * 20, 5.5).fill({
                color: 0xfde047,
                alpha: 0.3 * alpha,
              });
            }
          } else {
            let scale = 0.48;
            let ignoreOffset = false;
            if (aid === 65) {
              scale = 0.65;
              ignoreOffset = true;
            } else if (aid === 74) {
              scale = Math.max(0.55, Math.min(1.1, (fx.radius * 1.45) / 56));
              ignoreOffset = true;
            } else if (aid === 75) {
              scale = Math.max(0.32, Math.min(0.85, (fx.radius * 1.85) / 175));
              ignoreOffset = true;
            } else if (aid === 21) {
              scale = Math.max(0.4, Math.min(0.95, (fx.radius * 2) / 184));
              ignoreOffset = true;
            } else if (
              aid === 23 ||
              aid === 76 ||
              aid === 77 ||
              aid === 78 ||
              aid === 79 ||
              aid === 80 ||
              aid === 81 ||
              aid === 88 ||
              aid === 89
            ) {
              const approxMaxDim =
                aid === 76 || aid === 88 || aid === 89 ? 114 : 210;
              scale = Math.max(0.32, Math.min(0.92, (fx.radius * 1.9) / approxMaxDim));
              ignoreOffset = true;
            } else if (aid === 83 || aid === 84 || aid === 90 || aid === 64) {
              scale = 0.48;
              ignoreOffset = true;
            }
            spriteHandled = this.drawAnimFrame(
              this.fxSpritePool,
              this.fxLayer,
              fxPoolIdx,
              aid,
              fi,
              fx.x,
              fx.y,
              fx.angleRad ?? 0,
              scale,
              Math.max(0.35, alpha),
              0xffffff,
              ignoreOffset,
              fx.kind === 'explosion' ? fxBlend : 'normal',
            );
          }
        }
      }

      if (hdEnabled && fx.kind === 'explosion') {
        const isCryoFx =
          fx.color === 0x38bdf8 || fx.color === 0x7dd3fc || fx.animId === 23 || fx.animId === 80;
        const glowColor = isCryoFx ? 0x38bdf8 : 0xf97316;
        const coreColor = isCryoFx ? 0xe0f2fe : 0xfef08a;
        const shockR = Math.max(6, fx.radius * (0.3 + 0.85 * progress));
        const flashAlpha = Math.max(0, 1 - progress * 1.65);
        if (flashAlpha > 0.01) {
          ag.circle(fx.x, fx.y, Math.max(8, fx.radius * 0.72)).fill({
            color: glowColor,
            alpha: 0.34 * flashAlpha,
          });
          ag.circle(fx.x, fx.y, Math.max(5, fx.radius * 0.36)).fill({
            color: coreColor,
            alpha: 0.48 * flashAlpha,
          });
        }
        ag.circle(fx.x, fx.y, shockR).stroke({
          color: coreColor,
          width: 1.6,
          alpha: 0.35 * alpha,
        });
      }

      if (!spriteHandled) {
        if (fx.kind === 'explosion') {
          const r = Math.max(4, fx.radius * (0.35 + 0.65 * progress));
          g.circle(fx.x, fx.y, r).fill({ color: fx.color, alpha: alpha * 0.28 });
          g.circle(fx.x, fx.y, r).stroke({ color: 0xfde047, width: 2, alpha });
        } else if (fx.kind === 'chain' && fx.points && fx.points.length >= 2) {
          g.moveTo(fx.points[0][0], fx.points[0][1]);
          for (let i = 1; i < fx.points.length; i++) {
            const mx = (fx.points[i - 1][0] + fx.points[i][0]) / 2 + ((fx.uid + i) % 2 === 0 ? 4 : -4);
            const my = (fx.points[i - 1][1] + fx.points[i][1]) / 2 + ((fx.uid + i) % 2 === 0 ? -4 : 4);
            g.lineTo(mx, my);
            g.lineTo(fx.points[i][0], fx.points[i][1]);
          }
          g.stroke({ color: fx.color, width: 2.2, alpha });
        } else if (fx.kind === 'beam' && fx.x2 !== undefined && fx.y2 !== undefined) {
          g.moveTo(fx.x, fx.y).lineTo(fx.x2, fx.y2).stroke({ color: 0xf43f5e, width: 3.5, alpha: alpha * 0.7 });
          g.moveTo(fx.x, fx.y).lineTo(fx.x2, fx.y2).stroke({ color: 0xffffff, width: 1.2, alpha });
        } else if (fx.kind === 'pierce' && fx.x2 !== undefined && fx.y2 !== undefined) {
          g.moveTo(fx.x, fx.y).lineTo(fx.x2, fx.y2).stroke({ color: 0xf97316, width: 6, alpha: alpha * 0.5 });
          g.moveTo(fx.x, fx.y).lineTo(fx.x2, fx.y2).stroke({ color: 0xfef08a, width: 2, alpha });
        } else if (fx.kind === 'flame' && fx.x2 !== undefined && fx.y2 !== undefined) {
          g.moveTo(fx.x, fx.y).lineTo(fx.x2, fx.y2).stroke({ color: 0xf97316, width: 14 * (1 - progress * 0.5), alpha: alpha * 0.55, cap: 'round' });
          g.moveTo(fx.x, fx.y).lineTo(fx.x2, fx.y2).stroke({ color: 0xfde047, width: 6, alpha: alpha * 0.85, cap: 'round' });
        } else if (fx.kind === 'heal' || fx.kind === 'lock' || fx.kind === 'net') {
          g.circle(fx.x, fx.y, fx.radius * (0.4 + 0.6 * progress)).stroke({
            color: fx.color,
            width: 1.8,
            alpha,
          });
        } else if (fx.kind === 'muzzle' || fx.kind === 'hit') {
          g.circle(fx.x, fx.y, fx.radius * (1 - progress * 0.4)).fill({
            color: fx.color,
            alpha: alpha * 0.9,
          });
        } else if (fx.kind === 'build' || fx.kind === 'bonus') {
          g.circle(fx.x, fx.y, 12 + progress * 10).stroke({
            color: fx.color,
            width: 2,
            alpha,
          });
        }
      }

      if (fx.text) {
        let label = this.fxTextPool[textIdx];
        if (!label) {
          label = new Text({ text: '', style: this.fxStyle });
          label.anchor.set(0.5);
          this.fxTextPool.push(label);
          this.fxLayer.addChild(label);
        }
        label.visible = true;
        label.text = overlays?.language ? localizeEngineMessage(fx.text, overlays.language) : fx.text;
        label.x = fx.x;
        label.y = fx.y - progress * 14;
        label.alpha = alpha;
        label.tint = fx.color;
        textIdx++;
      }
    }

    for (const uid of this.seenFxUids) {
      if (!activeFxUids.has(uid)) {
        this.seenFxUids.delete(uid);
      }
    }

    // 7.5 Phase B1：更新與繪製物件池火花／煙霧粒子
    this.updateAndDrawCombatParticles(frameDtMs, isPaused, hdEnabled);

    // 7.6 Phase B3：更新與套用微幅鏡頭震動（套用於 root 而不干擾 cameraToWorld 座標轉換）
    if (shakeEnabled && !reducedMotion && !isPaused && this.shakeIntensity > 0.12) {
      const dtSec = frameDtMs / 1000;
      this.shakeClock += dtSec * 52;
      const ox = Math.sin(this.shakeClock * 1.7) * this.shakeIntensity;
      const oy = Math.cos(this.shakeClock * 2.3) * this.shakeIntensity * 0.85;
      this.root.position.set(ox, oy);
      this.shakeIntensity *= Math.exp(-dtSec * 12);
    } else {
      this.shakeIntensity = 0;
      this.root.position.set(0, 0);
    }

    for (let i = fxPoolIdx.count; i < this.fxSpritePool.length; i++) {
      this.fxSpritePool[i].visible = false;
    }
    for (let i = textIdx; i < this.fxTextPool.length; i++) {
      this.fxTextPool[i].visible = false;
    }
  }

  private drawTowerFallback(g: Graphics, tower: TowerInstance): void {
    g.roundRect(tower.x - 11, tower.y - 11, 22, 22, 4).fill(0x273244);
    g.circle(tower.x, tower.y, 6.5).fill(0x38bdf8);
  }

  private drawCreepFallback(g: Graphics, creep: CreepInstance): void {
    if (creep.layer === 'air') {
      // 空中單位幾何備援採用菱形（區別於地面圓形）
      g.poly([
        creep.x,
        creep.y - 6.5,
        creep.x + 6.5,
        creep.y,
        creep.x,
        creep.y + 6.5,
        creep.x - 6.5,
        creep.y,
      ])
        .fill(0xa855f7)
        .stroke({ color: 0xf3e8ff, width: 1.1 });
    } else {
      g.circle(creep.x, creep.y, 5.5).fill(0x84cc16);
    }
  }
}
