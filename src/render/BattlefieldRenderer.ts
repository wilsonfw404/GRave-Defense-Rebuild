import {
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
  type Texture,
} from 'pixi.js';
import { getTowerLevelData, getTowerVisualTier } from '../engine/rules/sharedRules.ts';
import { resolveAssetUrl } from '../utils/assetUrl.ts';
import type {
  CreepInstance,
  GameDataCatalog,
  GameState,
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
  private readonly dropLayer = new Container();
  private readonly projectileLayer = new Container();
  private readonly fxLayer = new Container();

  private readonly bgGraphics = new Graphics();
  private readonly bgSpriteContainer = new Container();
  private readonly pathGraphics = new Graphics();
  private readonly pathHintGraphics = new Graphics();
  private readonly slotGraphics = new Graphics();
  private readonly rangeGraphics = new Graphics();
  private readonly dynamicGraphics = new Graphics();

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
      this.dropLayer,
      this.projectileLayer,
      this.fxLayer,
    );

    this.bgLayer.addChild(this.bgGraphics, this.bgSpriteContainer);
    this.overlayLayer.addChild(this.pathGraphics);
    this.flagAndPathLayer.addChild(this.pathHintGraphics);
    this.slotLayer.addChild(this.slotGraphics);
    this.rangeLayer.addChild(this.rangeGraphics);
    this.fxLayer.addChild(this.dynamicGraphics);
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
    this.setCameraTransform(this.cameraScale, this.cameraX, this.cameraY);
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
      this.pathGraphics.circle(sx, sy, 8).fill({ color: 0xef4444, alpha: 0.85 });
      this.pathGraphics.circle(sx, sy, 8).stroke({ color: 0xfca5a5, width: 1.5 });
      this.pathGraphics.rect(ex - 9, ey - 9, 18, 18).fill({ color: 0x2563eb, alpha: 0.88 });
      this.pathGraphics.rect(ex - 9, ey - 9, 18, 18).stroke({ color: 0x93c5fd, width: 1.5 });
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

  private getTowerSpriteUrl(templateId: number, levelIndex: number): string | undefined {
    const entry = this.manifest?.towers[String(templateId)];
    if (!entry) return undefined;
    const tierIdx = getTowerVisualTier(levelIndex);
    return entry.turrets[tierIdx] ?? entry.turrets[0];
  }

  private getMutantSpriteUrl(templateId: number, elapsedMs: number): string | undefined {
    const frames = this.manifest?.mutants[String(templateId)];
    if (!frames || frames.length === 0) return undefined;
    const idx = Math.floor(elapsedMs / 135) % frames.length;
    return frames[idx];
  }

  render(
    state: GameState,
    catalog: GameDataCatalog,
    showTacticalOverlay: boolean,
  ): void {
    const map = catalog.mapsById.get(state.mapId);
    if (!map) return;

    if (this.currentMapId !== map.numeric_id) {
      this.currentMapId = map.numeric_id;
      this.drawStaticBackdropAndPaths(map);
      void this.loadMapTexture(map);
    }

    this.overlayLayer.visible = showTacticalOverlay;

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
    const flagFrame = Math.floor(state.elapsedMs / 160) % 4;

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

    // 2. 射程預覽圈、冰凍力場與燃燒區域 (FirePatch)
    this.rangeGraphics.clear();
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
        }
      }
    }

    // 3. 砲塔精靈（使用原版旋轉砲塔貼圖）
    const g = this.dynamicGraphics;
    g.clear();

    let tIdx = 0;
    for (const tower of state.towers) {
      const tex = this.getTexture(this.getTowerSpriteUrl(tower.templateId, tower.levelIndex));
      let sp = this.towerSpritePool[tIdx];
      if (!sp) {
        sp = new Sprite();
        sp.anchor.set(0.5);
        this.towerSpritePool[tIdx] = sp;
        this.towerLayer.addChild(sp);
      }

      const tpl = catalog.towersById.get(tower.templateId);
      const isStaticOmni =
        tpl?.tower_class === 'MoneyTower' ||
        tpl?.tower_class === 'RangeTower' ||
        tpl?.tower_class === 'RangeSlowTower' ||
        tpl?.tower_class === 'MineTower' ||
        tpl?.tower_class === 'MineNetTower';

      if (tex) {
        sp.texture = tex;
        sp.visible = true;
        sp.x = tower.x;
        sp.y = tower.y;
        const scale = Math.min(34 / Math.max(tex.width, 1), 34 / Math.max(tex.height, 1));
        sp.scale.set(scale);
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
          0.5,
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
        );
      }
    }
    for (let i = firePatchPoolIdx.count; i < this.firePatchSpritePool.length; i++) {
      this.firePatchSpritePool[i].visible = false;
    }

    // 4. 怪物精靈（地面與空中排序 + 動畫幀 + 血條）
    const sortedCreeps = [...state.creeps].sort((a, b) =>
      a.layer === b.layer ? 0 : a.layer === 'ground' ? -1 : 1,
    );
    let cIdx = 0;
    for (const creep of sortedCreeps) {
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
        const targetSize = creep.templateId === 15 || creep.templateId === 28 ? 32 : 24;
        const scale = Math.min(targetSize / Math.max(tex.width, 1), targetSize / Math.max(tex.height, 1));
        sp.scale.set(scale);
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

      // 血條（進入隧道保護時隱藏）
      const hpRatio = Math.max(0, Math.min(1, creep.hp / creep.maxHp));
      if (!creep.underTunnel && (hpRatio < 1 || creep.templateId === 15 || creep.templateId === 28)) {
        const barW = creep.templateId === 15 || creep.templateId === 28 ? 22 : 15;
        const barH = 2.6;
        const bx = creep.x - barW / 2;
        const by = creep.y - 14;
        g.rect(bx - 0.5, by - 0.5, barW + 1, barH + 1).fill(0x090d16);
        const barColor = hpRatio > 0.5 ? 0x22c55e : hpRatio > 0.25 ? 0xfacc15 : 0xef4444;
        g.rect(bx, by, barW * hpRatio, barH).fill(barColor);
      }
      cIdx++;
    }
    for (let i = cIdx; i < this.creepSpritePool.length; i++) {
      this.creepSpritePool[i].visible = false;
    }

    // 5. 可點擊戰場掉落物
    let dIdx = 0;
    for (const drop of state.drops) {
      const tex = this.getTexture(this.manifest?.bonuses[String(drop.bonusId)]);
      let sp = this.dropSpritePool[dIdx];
      if (!sp) {
        sp = new Sprite();
        sp.anchor.set(0.5);
        this.dropSpritePool[dIdx] = sp;
        this.dropLayer.addChild(sp);
      }
      const bobY = Math.sin(state.elapsedMs / 160 + drop.uid) * 2.5;
      const remMs = drop.expiresAtMs - state.elapsedMs;
      const blink = remMs < 1200 ? (Math.floor(remMs / 140) % 2 === 0 ? 0.95 : 0.4) : 1;

      g.circle(drop.x, drop.y + bobY, 13).fill({ color: 0xfacc15, alpha: 0.16 * blink });
      g.circle(drop.x, drop.y + bobY, 13).stroke({ color: 0xfde047, width: 1.2, alpha: 0.7 * blink });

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

    // 7. 各類攻擊特效（原版序列幀與光束貼圖）與浮動數值文字
    let textIdx = 0;
    for (const fx of state.fxEvents) {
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
        );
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
          const ok = this.drawStretchedBeam(
            this.fxSpritePool,
            this.fxLayer,
            fxPoolIdx,
            boltUrl,
            fx.points[i - 1][0],
            fx.points[i - 1][1],
            fx.points[i][0],
            fx.points[i][1],
            8,
            Math.max(0.35, alpha),
          );
          if (ok) anyHop = true;
          const sparkAnim = this.getAnim(33);
          if (sparkAnim) {
            const fi = Math.floor(progress * sparkAnim.frames.length);
            this.drawAnimFrame(
              this.fxSpritePool,
              this.fxLayer,
              fxPoolIdx,
              33,
              fi,
              fx.points[i][0],
              fx.points[i][1],
              0,
              0.48,
              alpha,
              0xffffff,
              true,
            );
          }
        }
        spriteHandled = anyHop;
      } else if (fx.kind === 'pierce' && fx.x2 !== undefined && fx.y2 !== undefined) {
        const angle = fx.angleRad ?? Math.atan2(fx.y2 - fx.y, fx.x2 - fx.x);
        const startX = fx.x + Math.cos(angle) * 12;
        const startY = fx.y + Math.sin(angle) * 12;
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
        );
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
            0.38,
            alpha,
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
            0.48,
            Math.max(0.4, alpha),
          );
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
              0.38,
              1,
            );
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
            );
          }
        }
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
        label.text = fx.text;
        label.x = fx.x;
        label.y = fx.y - progress * 14;
        label.alpha = alpha;
        label.tint = fx.color;
        textIdx++;
      }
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
    g.circle(creep.x, creep.y, 5.5).fill(creep.layer === 'air' ? 0xa855f7 : 0x84cc16);
  }
}
