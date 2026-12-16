import { ArrowUpCircle, RotateCcw, Skull, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { Application } from 'pixi.js';
import { useEffect, useRef, useState } from 'react';
import { getAvailableTowerIdsForMap } from '../engine/rules/sharedRules.ts';
import type { GameState, MapTemplate } from '../engine/types.ts';
import {
  BattlefieldRenderer,
  clampFlagPos,
  type CameraTransform,
} from '../render/BattlefieldRenderer.ts';
import { getSelectedTowerDetails, useGameStore } from '../store/useGameStore.ts';
import { getEnemyDisplayName, getTowerDisplayName, pickLang } from '../utils/i18n.ts';

function findNearestSlot(
  x: number,
  y: number,
  slots: Array<[number, number]>,
  maxDistPx = 18,
): number | null {
  let bestIdx: number | null = null;
  let bestDistSq = maxDistPx * maxDistPx;
  for (let i = 0; i < slots.length; i++) {
    const dx = x - slots[i][0];
    const dy = y - slots[i][1];
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }
  return bestIdx;
}

interface TrackedPointer {
  clientX: number;
  clientY: number;
  pointerType: string;
}

interface SingleDownState {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  lastClientX: number;
  lastClientY: number;
  pointerType: string;
  moved: boolean;
}

export interface BoardCameraHandle {
  zoomBy: (delta: number) => void;
  panBy: (dx: number, dy: number) => void;
  reset: () => void;
  focusWorldPoint: (wx: number, wy: number) => void;
  getScale: () => number;
}

function computeNativeRenderResolution(
  displayW: number,
  displayH: number,
  logicalW: number,
  logicalH: number,
): number {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const scaleX = displayW > 0 ? (displayW / logicalW) * dpr : dpr;
  const scaleY = displayH > 0 ? (displayH / logicalH) * dpr : dpr;
  const maxRes = logicalW > 480 ? 3.5 : 4;
  const clamped = Math.max(1, Math.min(maxRes, Math.max(dpr, scaleX, scaleY)));
  return Math.round(clamped * 20) / 20;
}

/**
 * 計算環形輪盤按鈕座標，並於鄰近畫布四邊或角落時自動反轉展開方向，避免裁切。
 */
function computeRadialPositions(
  anchorX: number,
  anchorY: number,
  count: number,
  dispW: number,
  dispH: number,
): Array<{ x: number; y: number }> {
  if (count <= 0) return [];
  const baseRadius = Math.min(70, Math.max(52, Math.min(dispW, dispH) * 0.16));
  const btnHalf = 26;
  const edgeMargin = baseRadius + btnHalf + 6;

  const nearTop = anchorY < edgeMargin;
  const nearBottom = anchorY > dispH - edgeMargin;
  const nearLeft = anchorX < edgeMargin;
  const nearRight = anchorX > dispW - edgeMargin;

  let startDeg = -90;
  let endDeg = 270;
  let fullCircle = true;
  let radius = baseRadius;

  if (nearTop && nearLeft) {
    startDeg = 5;
    endDeg = 85;
    fullCircle = false;
    radius = baseRadius + (count >= 4 ? 14 : 4);
  } else if (nearTop && nearRight) {
    startDeg = 95;
    endDeg = 175;
    fullCircle = false;
    radius = baseRadius + (count >= 4 ? 14 : 4);
  } else if (nearBottom && nearLeft) {
    startDeg = -85;
    endDeg = -5;
    fullCircle = false;
    radius = baseRadius + (count >= 4 ? 14 : 4);
  } else if (nearBottom && nearRight) {
    startDeg = -175;
    endDeg = -95;
    fullCircle = false;
    radius = baseRadius + (count >= 4 ? 14 : 4);
  } else if (nearTop) {
    startDeg = 12;
    endDeg = 168;
    fullCircle = false;
    radius = baseRadius + (count >= 5 ? 8 : 0);
  } else if (nearBottom) {
    startDeg = -168;
    endDeg = -12;
    fullCircle = false;
    radius = baseRadius + (count >= 5 ? 8 : 0);
  } else if (nearLeft) {
    startDeg = -78;
    endDeg = 78;
    fullCircle = false;
    radius = baseRadius + (count >= 5 ? 8 : 0);
  } else if (nearRight) {
    startDeg = 102;
    endDeg = 258;
    fullCircle = false;
    radius = baseRadius + (count >= 5 ? 8 : 0);
  }

  const results: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    let deg: number;
    if (fullCircle) {
      deg = startDeg + (360 / count) * i;
    } else if (count === 1) {
      deg = (startDeg + endDeg) / 2;
    } else {
      deg = startDeg + ((endDeg - startDeg) / (count - 1)) * i;
    }
    const rad = (deg * Math.PI) / 180;
    const rawX = anchorX + Math.cos(rad) * radius;
    const rawY = anchorY + Math.sin(rad) * radius;
    results.push({
      x: Math.max(btnHalf, Math.min(dispW - btnHalf, rawX)),
      y: Math.max(btnHalf, Math.min(dispH - btnHalf, rawY)),
    });
  }
  return results;
}

interface BuildPaletteLayout {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  cols: number;
}

/**
 * 當可建砲塔超過 6 種時，改用畫布內錨定浮動格狀面板顯示全部砲塔，並自動避開畫布四邊與槽位本身。
 */
function computeBuildPaletteLayout(
  anchorX: number,
  anchorY: number,
  count: number,
  dispW: number,
  dispH: number,
): BuildPaletteLayout {
  const tileW = 46;
  const tileH = 48;
  const gap = 4;
  const pad = 8;
  const headerH = 22;
  const headerGap = 6;
  const margin = 6;
  const slotClearance = 22;

  let cols = 4;
  if (dispW < 224) {
    cols = 3;
  } else if (count > 12 && dispW >= 276) {
    cols = 5;
  }

  const rows = Math.max(1, Math.ceil(count / cols));
  const naturalW = cols * tileW + (cols - 1) * gap + pad * 2;
  const naturalH = headerH + headerGap + rows * tileH + (rows - 1) * gap + pad * 2;

  const maxW = Math.max(120, dispW - margin * 2);
  const maxH = Math.max(110, dispH - margin * 2);
  const width = Math.min(naturalW, maxW);
  const height = Math.min(naturalH, maxH);

  const clampX = (x: number) => Math.max(margin, Math.min(dispW - width - margin, x));
  const clampY = (y: number) => Math.max(margin, Math.min(dispH - height - margin, y));

  let left = clampX(anchorX - width / 2);
  let top = clampY(anchorY - slotClearance - height);

  if (anchorY - slotClearance - height >= margin) {
    top = anchorY - slotClearance - height;
  } else if (anchorY + slotClearance + height <= dispH - margin) {
    top = anchorY + slotClearance;
  } else if (anchorX + slotClearance + width <= dispW - margin) {
    left = anchorX + slotClearance;
    top = clampY(anchorY - height / 2);
  } else if (anchorX - slotClearance - width >= margin) {
    left = anchorX - slotClearance - width;
    top = clampY(anchorY - height / 2);
  } else {
    left = clampX(anchorX - width / 2);
    top = clampY(anchorY - height / 2);
  }

  return {
    left,
    top,
    width,
    maxHeight: maxH,
    cols,
  };
}

export function PixiBoard({
  cameraHandleRef,
  onRequestSellTower,
}: {
  cameraHandleRef?: React.MutableRefObject<BoardCameraHandle | null>;
  onRequestSellTower?: () => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const localCameraRef = useRef<BoardCameraHandle | null>(null);
  const syncResolutionRef = useRef<((displayW: number, displayH: number) => void) | null>(null);
  const frameSizeRef = useRef<{ w: number; h: number } | null>(null);
  const reducedMotionRef = useRef<boolean>(false);

  const catalog = useGameStore((s) => s.catalog);
  const spriteManifest = useGameStore((s) => s.spriteManifest);
  const progress = useGameStore((s) => s.progress);
  const hud = useGameStore((s) => s.hud);
  const previewBuildTowerId = useGameStore((s) => s.previewBuildTowerId);
  const buildTowerAction = useGameStore((s) => s.buildTowerAction);
  const upgradeSelectedTowerAction = useGameStore((s) => s.upgradeSelectedTowerAction);
  const sellSelectedTowerAction = useGameStore((s) => s.sellSelectedTowerAction);
  const selectSlotAction = useGameStore((s) => s.selectSlotAction);
  const setPreviewBuildTowerId = useGameStore((s) => s.setPreviewBuildTowerId);

  const mapId = hud?.mapId ?? 0;
  const map = catalog?.mapsById.get(mapId);
  const lang = progress.language;

  const widthPx = map?.grid_size.width_px ?? 320;
  const heightPx = map?.grid_size.height_px ?? 480;
  const [frameSize, setFrameSize] = useState<{ w: number; h: number } | null>(null);
  const [cameraTransform, setCameraTransform] = useState<CameraTransform>({
    scale: 1,
    x: 0,
    y: 0,
  });

  // 監聽系統 prefers-reduced-motion 偏好，供鏡頭震動與環境粒子減速使用
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedMotionRef.current = mq.matches;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const updateFit = () => {
      const style = getComputedStyle(stage);
      const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const rect = stage.getBoundingClientRect();
      const availW = Math.max(160, rect.width - padX);
      const availH = Math.max(160, rect.height - padY);
      const scale = Math.min(availW / widthPx, availH / heightPx);
      const nextSize = {
        w: Math.max(160, Math.floor(widthPx * scale)),
        h: Math.max(160, Math.floor(heightPx * scale)),
      };
      frameSizeRef.current = nextSize;
      setFrameSize(nextSize);
      syncResolutionRef.current?.(nextSize.w, nextSize.h);
    };

    let rafId = 0;
    const scheduleFit = () => {
      updateFit();
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateFit);
    };

    scheduleFit();
    const ro = new ResizeObserver(scheduleFit);
    ro.observe(stage);
    window.addEventListener('resize', scheduleFit);
    window.addEventListener('orientationchange', scheduleFit);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', scheduleFit);
      window.removeEventListener('orientationchange', scheduleFit);
    };
  }, [widthPx, heightPx]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !catalog || !map) return;

    let disposed = false;
    let initialized = false;
    let cleanupListeners: (() => void) | null = null;
    const app = new Application();
    const renderer = new BattlefieldRenderer(spriteManifest);
    renderer.setViewportSize(widthPx, heightPx);
    setCameraTransform({ scale: 1, x: 0, y: 0 });

    const syncCameraState = (tr: CameraTransform) => {
      setCameraTransform((prev) =>
        Math.abs(prev.scale - tr.scale) >= 0.005 ||
        Math.abs(prev.x - tr.x) >= 0.5 ||
        Math.abs(prev.y - tr.y) >= 0.5
          ? { scale: tr.scale, x: tr.x, y: tr.y }
          : prev,
      );
    };

    const handle: BoardCameraHandle = {
      zoomBy: (delta: number) => {
        const current = renderer.getCameraTransform();
        const next = renderer.zoomAt(current.scale + delta, widthPx / 2, heightPx / 2);
        syncCameraState(next);
      },
      panBy: (dx: number, dy: number) => {
        const next = renderer.panBy(dx, dy);
        syncCameraState(next);
      },
      reset: () => {
        const next = renderer.resetCamera();
        syncCameraState(next);
      },
      focusWorldPoint: (wx: number, wy: number) => {
        const next = renderer.centerOnWorldPoint(wx, wy);
        syncCameraState(next);
      },
      getScale: () => renderer.getCameraTransform().scale,
    };

    localCameraRef.current = handle;
    if (cameraHandleRef) {
      cameraHandleRef.current = handle;
    }

    const setup = async () => {
      const hostRect = host.getBoundingClientRect();
      const initW = frameSizeRef.current?.w ?? hostRect.width;
      const initH = frameSizeRef.current?.h ?? hostRect.height;
      let appliedRes = computeNativeRenderResolution(initW, initH, widthPx, heightPx);

      await app.init({
        width: widthPx,
        height: heightPx,
        resolution: appliedRes,
        autoDensity: false,
        antialias: true,
        backgroundColor: 0x0b101b,
      });
      initialized = true;

      if (disposed) {
        app.destroy(true, { children: true });
        return;
      }

      const syncResolution = (displayW: number, displayH: number) => {
        if (disposed || !initialized) return;
        const nextRes = computeNativeRenderResolution(displayW, displayH, widthPx, heightPx);
        if (Math.abs(nextRes - appliedRes) >= 0.05) {
          appliedRes = nextRes;
          app.renderer.resize(widthPx, heightPx, nextRes);
        }
      };
      syncResolutionRef.current = syncResolution;
      if (frameSizeRef.current) {
        syncResolution(frameSizeRef.current.w, frameSizeRef.current.h);
      }

      const canvas = app.canvas;
      canvas.className = 'battlefield-canvas';
      host.replaceChildren(canvas);
      app.stage.addChild(renderer.camera);

      const toCanvasCoords = (clientX: number, clientY: number): [number, number] => {
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return [0, 0];
        return [
          ((clientX - rect.left) / rect.width) * widthPx,
          ((clientY - rect.top) / rect.height) * heightPx,
        ];
      };

      const toLogical = (clientX: number, clientY: number): [number, number] => {
        const [cx, cy] = toCanvasCoords(clientX, clientY);
        return renderer.canvasToWorld(cx, cy);
      };

      const findSpawnPathIdsAt = (
        lx: number,
        ly: number,
        mapObj: MapTemplate,
        state: GameState,
        showOverlay: boolean,
        radiusPx = 22,
      ): string[] => {
        const w = mapObj.grid_size.width_px;
        const h = mapObj.grid_size.height_px;
        const candidatePathIds = showOverlay
          ? Object.keys(mapObj.paths)
          : Array.from(
              new Set(
                state.pathHints
                  .filter((hint) => hint.startWaypointIndex === 0 && hint.startSegmentProgress === 0)
                  .map((hint) => hint.pathId),
              ),
            );
        const hits: string[] = [];
        for (const pathId of candidatePathIds) {
          const pts = mapObj.paths[pathId];
          if (!pts || pts.length < 2) continue;
          const [fx, fy] = clampFlagPos(pts[0][0], pts[0][1], w, h);
          if (Math.hypot(lx - fx, ly - fy) <= radiusPx) {
            hits.push(pathId);
          }
        }
        return hits;
      };

      const findCreepAt = (lx: number, ly: number, state: GameState, radiusPx = 16) => {
        for (let i = state.creeps.length - 1; i >= 0; i--) {
          const c = state.creeps[i];
          if (c.hp <= 0 || c.underTunnel) continue;
          if (Math.hypot(lx - c.x, ly - c.y) <= radiusPx) return c;
        }
        return null;
      };

      const activePointers = new Map<number, TrackedPointer>();
      let singleDown: SingleDownState | null = null;
      let pinchActive = false;
      let lastPinchDist = 0;
      let lastPinchMidCanvas: [number, number] = [0, 0];
      let gestureConsumed = false;
      let lastEmptyTap: { time: number; clientX: number; clientY: number } | null = null;

      const getPinchMetrics = (): { dist: number; midCanvas: [number, number] } | null => {
        if (activePointers.size < 2) return null;
        const iter = activePointers.values();
        const p1 = iter.next().value;
        const p2 = iter.next().value;
        if (!p1 || !p2) return null;
        const dist = Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY);
        const midClientX = (p1.clientX + p2.clientX) / 2;
        const midClientY = (p1.clientY + p2.clientY) / 2;
        return {
          dist,
          midCanvas: toCanvasCoords(midClientX, midClientY),
        };
      };

      const handleTap = (clientX: number, clientY: number, pointerType: string) => {
        const store = useGameStore.getState();
        const currentMap = store.catalog?.mapsById.get(store.engineState?.mapId ?? 0);
        if (!currentMap || !store.engineState) return;

        const isTouch = pointerType === 'touch';
        const dropRadius = isTouch ? 30 : 20;
        const slotRadius = isTouch ? 26 : 18;
        const flagRadius = isTouch ? 28 : 22;
        const creepRadius = isTouch ? 22 : 16;

        const [lx, ly] = toLogical(clientX, clientY);

        // 1. 優先判定是否點擊到戰場掉落物（bonus_rules）
        for (const drop of store.engineState.drops) {
          if (
            drop.expiresAtMs > store.engineState.elapsedMs &&
            Math.hypot(lx - drop.x, ly - drop.y) <= dropRadius
          ) {
            lastEmptyTap = null;
            store.collectDropAction(drop.uid);
            return;
          }
        }

        // 2. 判定建築槽位
        const slotIdx = findNearestSlot(lx, ly, currentMap.tower_slots, slotRadius);
        if (slotIdx !== null) {
          lastEmptyTap = null;
          store.selectSlotAction(slotIdx);
          return;
        }

        // 3. 點擊目前顯示的出怪紅旗顯示該路徑動態箭頭指示
        const flagPaths = findSpawnPathIdsAt(
          lx,
          ly,
          currentMap,
          store.engineState,
          store.showTacticalOverlay,
          flagRadius,
        );
        if (flagPaths.length > 0) {
          lastEmptyTap = null;
          for (const pid of flagPaths) {
            store.triggerPathHintAction(pid, 0, 0);
          }
          return;
        }

        // 4. 點擊場上怪物顯示其後續剩餘路徑脈衝
        const clickedCreep = findCreepAt(lx, ly, store.engineState, creepRadius);
        if (clickedCreep) {
          lastEmptyTap = null;
          store.triggerPathHintAction(
            clickedCreep.pathId,
            clickedCreep.waypointIndex,
            clickedCreep.segmentProgress,
          );
          return;
        }

        // 5. 空白處：縮放狀態下雙擊重置為 1x 全圖，否則取消選取
        const now = performance.now();
        if (
          renderer.getCameraTransform().scale > 1.01 &&
          lastEmptyTap &&
          now - lastEmptyTap.time <= 340 &&
          Math.hypot(clientX - lastEmptyTap.clientX, clientY - lastEmptyTap.clientY) <= 32
        ) {
          const next = renderer.resetCamera();
          syncCameraState(next);
          lastEmptyTap = null;
          store.selectSlotAction(null);
          return;
        }

        lastEmptyTap = { time: now, clientX, clientY };
        store.selectSlotAction(null);
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;

        activePointers.set(e.pointerId, {
          clientX: e.clientX,
          clientY: e.clientY,
          pointerType: e.pointerType,
        });

        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // 某些環境下忽略 capture 錯誤
        }

        if (activePointers.size === 1) {
          gestureConsumed = false;
          pinchActive = false;
          singleDown = {
            pointerId: e.pointerId,
            startClientX: e.clientX,
            startClientY: e.clientY,
            lastClientX: e.clientX,
            lastClientY: e.clientY,
            pointerType: e.pointerType,
            moved: false,
          };
        } else if (activePointers.size >= 2) {
          pinchActive = true;
          gestureConsumed = true;
          singleDown = null;
          renderer.setHoveredSlot(null);
          const metrics = getPinchMetrics();
          if (metrics) {
            lastPinchDist = metrics.dist;
            lastPinchMidCanvas = metrics.midCanvas;
          }
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (activePointers.has(e.pointerId)) {
          activePointers.set(e.pointerId, {
            clientX: e.clientX,
            clientY: e.clientY,
            pointerType: e.pointerType,
          });
        }

        // 雙指縮放與雙指平移
        if (activePointers.size >= 2 && pinchActive) {
          const metrics = getPinchMetrics();
          if (metrics && lastPinchDist > 4 && metrics.dist > 4) {
            const dx = metrics.midCanvas[0] - lastPinchMidCanvas[0];
            const dy = metrics.midCanvas[1] - lastPinchMidCanvas[1];
            renderer.panBy(dx, dy);
            const current = renderer.getCameraTransform();
            const ratio = metrics.dist / lastPinchDist;
            const next = renderer.zoomAt(
              current.scale * ratio,
              metrics.midCanvas[0],
              metrics.midCanvas[1],
            );
            syncCameraState(next);
          }
          if (metrics) {
            lastPinchDist = metrics.dist;
            lastPinchMidCanvas = metrics.midCanvas;
          }
          return;
        }

        // 單指／滑鼠拖曳平移（僅在縮放 > 1x 時啟動）
        if (activePointers.size === 1 && singleDown && singleDown.pointerId === e.pointerId) {
          const currentScale = renderer.getCameraTransform().scale;
          if (currentScale > 1.01) {
            const tapSlop = singleDown.pointerType === 'touch' ? 9 : 5;
            const distFromStart = Math.hypot(
              e.clientX - singleDown.startClientX,
              e.clientY - singleDown.startClientY,
            );
            if (singleDown.moved || distFromStart >= tapSlop) {
              singleDown.moved = true;
              gestureConsumed = true;
              const rect = canvas.getBoundingClientRect();
              if (rect.width > 0 && rect.height > 0) {
                const dx = ((e.clientX - singleDown.lastClientX) / rect.width) * widthPx;
                const dy = ((e.clientY - singleDown.lastClientY) / rect.height) * heightPx;
                const next = renderer.panBy(dx, dy);
                syncCameraState(next);
              }
              singleDown.lastClientX = e.clientX;
              singleDown.lastClientY = e.clientY;
              renderer.setHoveredSlot(null);
              canvas.style.cursor = 'grabbing';
              return;
            }
          }
          return;
        }

        // 桌面滑鼠懸停回饋
        if (e.pointerType !== 'mouse') return;
        const store = useGameStore.getState();
        const currentMap = store.catalog?.mapsById.get(store.engineState?.mapId ?? 0);
        if (!currentMap || !store.engineState) return;
        const [lx, ly] = toLogical(e.clientX, e.clientY);

        const overDrop = store.engineState.drops.some(
          (d) =>
            d.expiresAtMs > store.engineState!.elapsedMs &&
            Math.hypot(lx - d.x, ly - d.y) <= 20,
        );
        const slotIdx = overDrop ? null : findNearestSlot(lx, ly, currentMap.tower_slots, 18);
        const overFlag =
          !overDrop &&
          slotIdx === null &&
          findSpawnPathIdsAt(
            lx,
            ly,
            currentMap,
            store.engineState,
            store.showTacticalOverlay,
            22,
          ).length > 0;
        const overCreep =
          !overDrop &&
          slotIdx === null &&
          !overFlag &&
          findCreepAt(lx, ly, store.engineState, 16) !== null;
        renderer.setHoveredSlot(slotIdx);
        canvas.style.cursor =
          overDrop || slotIdx !== null || overFlag || overCreep
            ? 'pointer'
            : renderer.getCameraTransform().scale > 1.01
              ? 'grab'
              : 'default';
      };

      const onPointerUpOrCancel = (e: PointerEvent) => {
        activePointers.delete(e.pointerId);
        try {
          if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
          }
        } catch {
          // 忽略 release 錯誤
        }

        if (
          e.type === 'pointerup' &&
          activePointers.size === 0 &&
          !gestureConsumed &&
          singleDown &&
          singleDown.pointerId === e.pointerId
        ) {
          handleTap(e.clientX, e.clientY, singleDown.pointerType);
        }

        if (activePointers.size < 2) {
          pinchActive = false;
        }
        if (activePointers.size === 0) {
          singleDown = null;
          gestureConsumed = false;
          canvas.style.cursor = renderer.getCameraTransform().scale > 1.01 ? 'grab' : 'default';
        }
      };

      const onPointerLeave = () => {
        if (activePointers.size === 0) {
          renderer.setHoveredSlot(null);
        }
      };

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const [cx, cy] = toCanvasCoords(e.clientX, e.clientY);
        const current = renderer.getCameraTransform();
        const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
        const next = renderer.zoomAt(current.scale * factor, cx, cy);
        syncCameraState(next);
      };

      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerUpOrCancel);
      canvas.addEventListener('pointercancel', onPointerUpOrCancel);
      canvas.addEventListener('pointerleave', onPointerLeave);
      canvas.addEventListener('wheel', onWheel, { passive: false });

      cleanupListeners = () => {
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUpOrCancel);
        canvas.removeEventListener('pointercancel', onPointerUpOrCancel);
        canvas.removeEventListener('pointerleave', onPointerLeave);
        canvas.removeEventListener('wheel', onWheel);
      };

      app.ticker.add((ticker) => {
        const store = useGameStore.getState();
        store.tickFrame(ticker.deltaMS);
        if (store.engineState && store.catalog) {
          const showWavePreview = store.previewWaveHover || store.previewWavePinned;
          const previewWavePathIds =
            showWavePreview && store.hud && store.hud.nextWavePathIds.length > 0
              ? store.hud.nextWavePathIds
              : null;
          renderer.render(store.engineState, store.catalog, store.showTacticalOverlay, {
            previewBuildTowerId: store.previewBuildTowerId,
            previewWavePathIds,
            deltaMs: ticker.deltaMS,
            language: store.progress.language,
            hdEffectsEnabled: store.progress.hdEffectsEnabled,
            casSharpenEnabled: store.progress.casSharpenEnabled,
            screenShakeEnabled: store.progress.screenShakeEnabled,
            ambientParticlesEnabled: store.progress.ambientParticlesEnabled,
            prefersReducedMotion: reducedMotionRef.current,
          });
        }
      });
    };

    void setup();

    return () => {
      disposed = true;
      localCameraRef.current = null;
      if (cameraHandleRef) {
        cameraHandleRef.current = null;
      }
      syncResolutionRef.current = null;
      cleanupListeners?.();
      renderer.destroy();
      if (initialized) {
        app.destroy(true, { children: true });
      }
    };
  }, [catalog, spriteManifest, map, widthPx, heightPx, cameraHandleRef]);

  const zoomLevel = Math.round(cameraTransform.scale * 100) / 100;
  const isZoomed = zoomLevel > 1.01;

  // Phase B3：基地 HP < 25% 時呈現微紅心跳警示暗角
  const hpRatio =
    hud && hud.maxLivesHp > 0 ? Math.max(0, Math.min(1, hud.livesHp / hud.maxLivesHp)) : 1;
  const showLowHpVignette = Boolean(
    hud && hud.phase === 'playing' && hud.livesHp > 0 && hpRatio < 0.25,
  );
  const isCriticalHp = hpRatio < 0.12;

  // Phase B4：大型 Boss 登場電影式血條橫幅
  const activeBosses = hud && hud.phase === 'playing' ? hud.activeBosses : [];
  const bossBannerNode =
    activeBosses.length > 0 && catalog ? (
      <div
        className="boss-banner-stack"
        role="status"
        aria-live="polite"
        aria-label={pickLang(lang, '頭目戰血條', '头目战血条', 'Boss health bar')}
      >
        {activeBosses.map((boss) => {
          const tpl = catalog.enemiesById.get(boss.templateId);
          if (!tpl) return null;
          const bossName = getEnemyDisplayName(tpl, lang);
          const pct = Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100));
          const portraitUrl = spriteManifest?.mutants[String(boss.templateId)]?.[0];
          return (
            <div key={boss.templateId} className="boss-banner-card">
              <div className="boss-banner-head">
                <div className="boss-banner-title-group">
                  {portraitUrl && (
                    <img src={portraitUrl} alt="" className="boss-banner-avatar" aria-hidden="true" />
                  )}
                  <span className="boss-banner-tag">
                    <Skull size={11} aria-hidden="true" />
                    BOSS
                  </span>
                  <span className="boss-banner-name">{bossName}</span>
                  {boss.count > 1 && <span className="boss-banner-count">×{boss.count}</span>}
                  {boss.isAir && (
                    <span
                      className="boss-banner-air"
                      title={pickLang(lang, '空中頭目單位', '空中头目单位', 'Flying Boss')}
                    >
                      ▲
                    </span>
                  )}
                  {boss.slowPct > 0 && (
                    <span
                      className="boss-banner-slow"
                      title={pickLang(
                        lang,
                        `減速 ${boss.slowPct}%`,
                        `减速 ${boss.slowPct}%`,
                        `Slowed ${boss.slowPct}%`,
                      )}
                    >
                      ❄
                    </span>
                  )}
                </div>
                <span className="boss-banner-hp-text">
                  {Math.ceil(boss.hp).toLocaleString('en-US')} /{' '}
                  {Math.ceil(boss.maxHp).toLocaleString('en-US')}
                </span>
              </div>
              <div className="boss-hp-track" aria-hidden="true">
                <div className="boss-hp-trail" style={{ width: `${pct}%` }} />
                <div
                  className={`boss-hp-fill ${pct <= 25 ? 'is-low' : ''}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    ) : null;

  // Phase C2：戰場環形快捷輪盤定位與項目計算
  const selectedDetails = getSelectedTowerDetails(catalog, map, hud);
  let radialMenuNode: React.ReactNode = null;
  if (
    progress.radialMenuEnabled &&
    catalog &&
    map &&
    hud &&
    hud.phase === 'playing' &&
    hud.selectedSlotIndex !== null &&
    frameSize
  ) {
    const slotPos = map.tower_slots[hud.selectedSlotIndex];
    if (slotPos) {
      const cxCanvas = slotPos[0] * cameraTransform.scale + cameraTransform.x;
      const cyCanvas = slotPos[1] * cameraTransform.scale + cameraTransform.y;
      const anchorX = (cxCanvas / widthPx) * frameSize.w;
      const anchorY = (cyCanvas / heightPx) * frameSize.h;

      if (anchorX >= 0 && anchorX <= frameSize.w && anchorY >= 0 && anchorY <= frameSize.h) {
        if (selectedDetails) {
          const canUpgrade =
            selectedDetails.upgradeCost !== null &&
            selectedDetails.tower.buildState === 'active' &&
            hud.cash >= selectedDetails.upgradeCost;
          const actions = [
            {
              key: 'upgrade',
              kind: 'upgrade' as const,
              disabled: !canUpgrade,
              label:
                selectedDetails.upgradeCost !== null
                  ? pickLang(
                      lang,
                      `升級 Lv.${selectedDetails.tower.levelIndex + 2} ($${selectedDetails.upgradeCost})`,
                      `升级 Lv.${selectedDetails.tower.levelIndex + 2} ($${selectedDetails.upgradeCost})`,
                      `Upgrade Lv.${selectedDetails.tower.levelIndex + 2} ($${selectedDetails.upgradeCost})`,
                    )
                  : pickLang(lang, '已滿級 Lv.5', '已满级 Lv.5', 'Max Lv.5'),
              subText:
                selectedDetails.upgradeCost !== null ? `$${selectedDetails.upgradeCost}` : 'MAX',
              onClick: () => {
                if (canUpgrade) upgradeSelectedTowerAction();
              },
            },
            {
              key: 'sell',
              kind: 'sell' as const,
              disabled: false,
              label: pickLang(
                lang,
                `出售 +$${selectedDetails.sellRefund}`,
                `出售 +$${selectedDetails.sellRefund}`,
                `Sell +$${selectedDetails.sellRefund}`,
              ),
              subText: `+$${selectedDetails.sellRefund}`,
              onClick: () => {
                if (onRequestSellTower) onRequestSellTower();
                else sellSelectedTowerAction();
              },
            },
            {
              key: 'close',
              kind: 'close' as const,
              disabled: false,
              label: pickLang(lang, '關閉輪盤', '关闭轮盘', 'Close menu'),
              subText: '',
              onClick: () => selectSlotAction(null),
            },
          ];

          const positions = computeRadialPositions(
            anchorX,
            anchorY,
            actions.length,
            frameSize.w,
            frameSize.h,
          );

          radialMenuNode = (
            <div
              className="radial-menu-overlay"
              role="group"
              aria-label={pickLang(
                lang,
                '砲塔環形快捷操作',
                '炮塔环形快捷操作',
                'Tower radial quick actions',
              )}
            >
              <div
                className="radial-ring-guide"
                style={{ left: `${anchorX}px`, top: `${anchorY}px` }}
                aria-hidden="true"
              />
              {actions.map((act, i) => (
                <button
                  key={act.key}
                  type="button"
                  className={`radial-node-btn radial-${act.kind} ${act.disabled ? 'is-disabled' : ''}`}
                  style={{ left: `${positions[i].x}px`, top: `${positions[i].y}px` }}
                  disabled={act.disabled}
                  title={act.label}
                  aria-label={act.label}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    act.onClick();
                  }}
                >
                  {act.kind === 'upgrade' ? (
                    <ArrowUpCircle size={17} aria-hidden="true" />
                  ) : act.kind === 'sell' ? (
                    <Trash2 size={16} aria-hidden="true" />
                  ) : (
                    <X size={16} aria-hidden="true" />
                  )}
                  {act.subText && <span className="radial-node-cost">{act.subText}</span>}
                </button>
              ))}
            </div>
          );
        } else {
          // 空槽位：6 種以內用環形輪盤；超過 6 種時於畫布內顯示完整可選砲塔格狀面板，確保全砲塔皆可點擊建造
          const availableTowerIds = getAvailableTowerIdsForMap(
            map,
            hud.sandboxUnlockAllTowers,
          );

          if (availableTowerIds.length <= 6) {
            const positions = computeRadialPositions(
              anchorX,
              anchorY,
              availableTowerIds.length,
              frameSize.w,
              frameSize.h,
            );

            radialMenuNode = (
              <div
                className="radial-menu-overlay"
                role="group"
                aria-label={pickLang(
                  lang,
                  '快速建塔環形輪盤',
                  '快速建塔环形轮盘',
                  'Quick build radial menu',
                )}
                onMouseLeave={() => setPreviewBuildTowerId(null)}
              >
                <div
                  className="radial-ring-guide"
                  style={{ left: `${anchorX}px`, top: `${anchorY}px` }}
                  aria-hidden="true"
                />
                {availableTowerIds.map((tid, i) => {
                  const tpl = catalog.towersById.get(tid);
                  if (!tpl) return null;
                  const cost = tpl.levels[0]?.cost ?? 0;
                  const affordable = hud.cash >= cost;
                  const iconUrl = spriteManifest?.towers[String(tid)]?.icons[0];
                  const displayName = getTowerDisplayName(tpl, lang);
                  const isPreviewing = previewBuildTowerId === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      className={`radial-node-btn radial-build ${affordable ? '' : 'is-disabled'} ${isPreviewing ? 'is-previewing' : ''}`}
                      style={{ left: `${positions[i].x}px`, top: `${positions[i].y}px` }}
                      aria-disabled={!affordable}
                      title={`${displayName} ($${cost})`}
                      aria-label={`${pickLang(lang, '建造', '建造', 'Build')} ${displayName} ($${cost})`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseEnter={() => setPreviewBuildTowerId(tid)}
                      onFocus={() => setPreviewBuildTowerId(tid)}
                      onBlur={() => {
                        if (useGameStore.getState().previewBuildTowerId === tid) {
                          setPreviewBuildTowerId(null);
                        }
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!affordable) return;
                        buildTowerAction(hud.selectedSlotIndex!, tid);
                      }}
                    >
                      {iconUrl ? (
                        <img src={iconUrl} alt={displayName} className="radial-tower-icon" />
                      ) : (
                        <span className="radial-tower-fallback">{i + 1}</span>
                      )}
                      <span className={`radial-node-cost ${affordable ? '' : 'is-expensive'}`}>
                        ${cost}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          } else {
            const paletteLayout = computeBuildPaletteLayout(
              anchorX,
              anchorY,
              availableTowerIds.length,
              frameSize.w,
              frameSize.h,
            );

            radialMenuNode = (
              <div
                className="radial-menu-overlay"
                role="group"
                aria-label={pickLang(
                  lang,
                  '畫布快速建塔選單',
                  '画布快速建塔菜单',
                  'Canvas tower build menu',
                )}
              >
                <div
                  className="radial-slot-anchor"
                  style={{ left: `${anchorX}px`, top: `${anchorY}px` }}
                  aria-hidden="true"
                />
                <div
                  className="canvas-build-palette"
                  style={{
                    left: `${paletteLayout.left}px`,
                    top: `${paletteLayout.top}px`,
                    width: `${paletteLayout.width}px`,
                    maxHeight: `${paletteLayout.maxHeight}px`,
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  onMouseLeave={() => setPreviewBuildTowerId(null)}
                >
                  <div className="canvas-build-palette-head">
                    <span className="canvas-build-palette-title">
                      {pickLang(
                        lang,
                        `槽位 #${hud.selectedSlotIndex + 1} · ${availableTowerIds.length} 種砲塔`,
                        `槽位 #${hud.selectedSlotIndex + 1} · ${availableTowerIds.length} 种炮塔`,
                        `Slot #${hud.selectedSlotIndex + 1} · ${availableTowerIds.length} Towers`,
                      )}
                    </span>
                    <button
                      type="button"
                      className="canvas-build-palette-close"
                      onClick={(e) => {
                        e.stopPropagation();
                        selectSlotAction(null);
                      }}
                      aria-label={pickLang(
                        lang,
                        '關閉建塔選單',
                        '关闭建塔菜单',
                        'Close tower menu',
                      )}
                      title={pickLang(lang, '關閉', '关闭', 'Close')}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </div>

                  <div
                    className="canvas-build-palette-grid"
                    style={{
                      gridTemplateColumns: `repeat(${paletteLayout.cols}, minmax(0, 1fr))`,
                    }}
                  >
                    {availableTowerIds.map((tid, i) => {
                      const tpl = catalog.towersById.get(tid);
                      if (!tpl) return null;
                      const cost = tpl.levels[0]?.cost ?? 0;
                      const affordable = hud.cash >= cost;
                      const iconUrl = spriteManifest?.towers[String(tid)]?.icons[0];
                      const displayName = getTowerDisplayName(tpl, lang);
                      const isPreviewing = previewBuildTowerId === tid;
                      return (
                        <button
                          key={tid}
                          type="button"
                          className={`canvas-palette-btn ${affordable ? '' : 'is-disabled'} ${isPreviewing ? 'is-previewing' : ''}`}
                          aria-disabled={!affordable}
                          title={`${displayName} ($${cost})`}
                          aria-label={`${pickLang(lang, '建造', '建造', 'Build')} ${displayName} ($${cost})`}
                          onMouseEnter={() => setPreviewBuildTowerId(tid)}
                          onFocus={() => setPreviewBuildTowerId(tid)}
                          onBlur={() => {
                            if (useGameStore.getState().previewBuildTowerId === tid) {
                              setPreviewBuildTowerId(null);
                            }
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!affordable) return;
                            buildTowerAction(hud.selectedSlotIndex!, tid);
                          }}
                        >
                          {i < 9 && <span className="canvas-palette-hotkey">{i + 1}</span>}
                          {iconUrl ? (
                            <img src={iconUrl} alt={displayName} className="radial-tower-icon" />
                          ) : (
                            <span className="radial-tower-fallback">{i + 1}</span>
                          )}
                          <span className={`radial-node-cost ${affordable ? '' : 'is-expensive'}`}>
                            ${cost}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          }
        }
      }
    }
  }

  return (
    <div ref={stageRef} className="board-stage">
      <div
        className="board-frame"
        style={
          frameSize
            ? {
                width: `${frameSize.w}px`,
                height: `${frameSize.h}px`,
              }
            : ({
                aspectRatio: `${widthPx} / ${heightPx}`,
                '--map-aspect': String(widthPx / heightPx),
              } as React.CSSProperties)
        }
        aria-label={pickLang(lang, '遊戲戰場畫布', '游戏战场画布', 'Battlefield canvas')}
      >
        <div ref={hostRef} className="board-canvas-host" />
        {showLowHpVignette && (
          <div
            className={`low-hp-vignette ${isCriticalHp ? 'is-critical' : ''}`}
            aria-hidden="true"
          />
        )}
        {bossBannerNode}
        {radialMenuNode}
      </div>

      <div
        className="camera-controls"
        role="group"
        aria-label={pickLang(lang, '戰場視野縮放控制', '战场视野缩放控制', 'Battlefield zoom controls')}
      >
        <button
          type="button"
          className="btn-camera"
          onClick={() => localCameraRef.current?.zoomBy(-0.35)}
          disabled={!isZoomed}
          title={pickLang(lang, '縮小視野（快捷鍵 -）', '缩小视野（快捷键 -）', 'Zoom out (-)')}
          aria-label={pickLang(lang, '縮小視野', '缩小视野', 'Zoom out')}
        >
          <ZoomOut size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={`btn-camera btn-camera-reset ${isZoomed ? 'is-zoomed' : ''}`}
          onClick={() => localCameraRef.current?.reset()}
          disabled={!isZoomed}
          title={pickLang(
            lang,
            '重置視野為 1x 全圖（快捷鍵 0，或雙擊空白處）',
            '重置视野为 1x 全图（快捷键 0，或双击空白处）',
            'Reset zoom to 1x (hotkey 0, or double-tap empty space)',
          )}
          aria-label={
            isZoomed
              ? pickLang(
                  lang,
                  `目前 ${zoomLevel.toFixed(1)} 倍，點擊重置為 1x 全圖`,
                  `当前 ${zoomLevel.toFixed(1)} 倍，点击重置为 1x 全图`,
                  `Current zoom ${zoomLevel.toFixed(1)}x, click to reset to 1x`,
                )
              : pickLang(lang, '目前為 1x 全圖', '当前为 1x 全图', 'Currently at 1x full view')
          }
        >
          {isZoomed && <RotateCcw size={13} aria-hidden="true" />}
          <span>{zoomLevel.toFixed(1)}x</span>
        </button>

        <button
          type="button"
          className="btn-camera"
          onClick={() => localCameraRef.current?.zoomBy(0.35)}
          disabled={zoomLevel >= BattlefieldRenderer.MAX_ZOOM - 0.01}
          title={pickLang(lang, '放大視野（快捷鍵 +）', '放大视野（快捷键 +）', 'Zoom in (+)')}
          aria-label={pickLang(lang, '放大視野', '放大视野', 'Zoom in')}
        >
          <ZoomIn size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
