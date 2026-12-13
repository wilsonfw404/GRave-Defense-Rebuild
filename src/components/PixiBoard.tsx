import { Application } from 'pixi.js';
import { useEffect, useRef, useState } from 'react';
import type { GameState, MapTemplate } from '../engine/types.ts';
import { BattlefieldRenderer, clampFlagPos } from '../render/BattlefieldRenderer.ts';
import { useGameStore } from '../store/useGameStore.ts';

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

export function PixiBoard() {
  const stageRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const catalog = useGameStore((s) => s.catalog);
  const spriteManifest = useGameStore((s) => s.spriteManifest);
  const mapId = useGameStore((s) => s.hud?.mapId ?? 0);
  const map = catalog?.mapsById.get(mapId);

  const widthPx = map?.grid_size.width_px ?? 320;
  const heightPx = map?.grid_size.height_px ?? 480;
  const [frameSize, setFrameSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const updateFit = () => {
      const style = getComputedStyle(stage);
      const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const availW = Math.max(200, stage.clientWidth - padX);
      const availH = Math.max(200, stage.clientHeight - padY);
      const scale = Math.min(availW / widthPx, availH / heightPx);
      setFrameSize({
        w: Math.max(200, Math.floor(widthPx * scale)),
        h: Math.max(200, Math.floor(heightPx * scale)),
      });
    };

    updateFit();
    const ro = new ResizeObserver(updateFit);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [widthPx, heightPx]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !catalog || !map) return;

    let disposed = false;
    let initialized = false;
    let cleanupListeners: (() => void) | null = null;
    const app = new Application();
    const renderer = new BattlefieldRenderer(spriteManifest);

    const setup = async () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      await app.init({
        width: widthPx,
        height: heightPx,
        resolution: dpr,
        autoDensity: false,
        antialias: true,
        backgroundColor: 0x0b101b,
      });
      initialized = true;

      if (disposed) {
        app.destroy(true, { children: true });
        return;
      }

      const canvas = app.canvas;
      canvas.className = 'battlefield-canvas';
      host.replaceChildren(canvas);
      app.stage.addChild(renderer.root);

      const toLogical = (clientX: number, clientY: number): [number, number] => {
        const rect = canvas.getBoundingClientRect();
        return [
          ((clientX - rect.left) / rect.width) * widthPx,
          ((clientY - rect.top) / rect.height) * heightPx,
        ];
      };

      const findSpawnPathIdsAt = (lx: number, ly: number, mapObj: MapTemplate): string[] => {
        const w = mapObj.grid_size.width_px;
        const h = mapObj.grid_size.height_px;
        const hits: string[] = [];
        for (const [pathId, pts] of Object.entries(mapObj.paths)) {
          if (pts.length < 2) continue;
          const [fx, fy] = clampFlagPos(pts[0][0], pts[0][1], w, h);
          if (Math.hypot(lx - fx, ly - fy) <= 22) {
            hits.push(pathId);
          }
        }
        return hits;
      };

      const findCreepAt = (lx: number, ly: number, state: GameState) => {
        for (let i = state.creeps.length - 1; i >= 0; i--) {
          const c = state.creeps[i];
          if (c.hp <= 0 || c.underTunnel) continue;
          if (Math.hypot(lx - c.x, ly - c.y) <= 16) return c;
        }
        return null;
      };

      const onPointerMove = (e: PointerEvent) => {
        const store = useGameStore.getState();
        const currentMap = store.catalog?.mapsById.get(store.engineState?.mapId ?? 0);
        if (!currentMap || !store.engineState) return;
        const [lx, ly] = toLogical(e.clientX, e.clientY);

        const overDrop = store.engineState.drops.some(
          (d) => Math.hypot(lx - d.x, ly - d.y) <= 20,
        );
        const slotIdx = overDrop ? null : findNearestSlot(lx, ly, currentMap.tower_slots);
        const overFlag =
          !overDrop && slotIdx === null && findSpawnPathIdsAt(lx, ly, currentMap).length > 0;
        const overCreep =
          !overDrop && slotIdx === null && !overFlag && findCreepAt(lx, ly, store.engineState) !== null;
        renderer.setHoveredSlot(slotIdx);
        canvas.style.cursor =
          overDrop || slotIdx !== null || overFlag || overCreep ? 'pointer' : 'default';
      };

      const onPointerLeave = () => {
        renderer.setHoveredSlot(null);
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0) return;
        const store = useGameStore.getState();
        const currentMap = store.catalog?.mapsById.get(store.engineState?.mapId ?? 0);
        if (!currentMap || !store.engineState) return;
        const [lx, ly] = toLogical(e.clientX, e.clientY);

        // 1. 優先判定是否點擊到戰場掉落物（bonus_rules）
        for (const drop of store.engineState.drops) {
          if (Math.hypot(lx - drop.x, ly - drop.y) <= 20) {
            store.collectDropAction(drop.uid);
            return;
          }
        }

        // 2. 判定建築槽位
        const slotIdx = findNearestSlot(lx, ly, currentMap.tower_slots);
        if (slotIdx !== null) {
          store.selectSlotAction(slotIdx);
          return;
        }

        // 3. 原版 `World::OnTap` / `0x073a8c`：點擊出怪點紅旗顯示該路徑動態箭頭指示
        const flagPaths = findSpawnPathIdsAt(lx, ly, currentMap);
        if (flagPaths.length > 0) {
          for (const pid of flagPaths) {
            store.triggerPathHintAction(pid, 0, 0);
          }
          return;
        }

        // 4. 原版 `Creep::OnClick` (`0x009910`)：點擊場上怪物顯示其後續剩餘路徑脈衝
        const clickedCreep = findCreepAt(lx, ly, store.engineState);
        if (clickedCreep) {
          store.triggerPathHintAction(
            clickedCreep.pathId,
            clickedCreep.waypointIndex,
            clickedCreep.segmentProgress,
          );
          return;
        }

        store.selectSlotAction(null);
      };

      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerleave', onPointerLeave);
      canvas.addEventListener('pointerdown', onPointerDown);
      cleanupListeners = () => {
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerleave', onPointerLeave);
        canvas.removeEventListener('pointerdown', onPointerDown);
      };

      app.ticker.add((ticker) => {
        const store = useGameStore.getState();
        store.tickFrame(ticker.deltaMS);
        if (store.engineState && store.catalog) {
          renderer.render(store.engineState, store.catalog, store.showTacticalOverlay);
        }
      });
    };

    void setup();

    return () => {
      disposed = true;
      cleanupListeners?.();
      if (initialized) {
        app.destroy(true, { children: true });
      }
    };
  }, [catalog, spriteManifest, map, widthPx, heightPx]);

  return (
    <div ref={stageRef} className="board-stage">
      <div
        ref={hostRef}
        className="board-frame"
        style={
          frameSize
            ? {
                width: `${frameSize.w}px`,
                height: `${frameSize.h}px`,
              }
            : {
                aspectRatio: `${widthPx} / ${heightPx}`,
                '--map-aspect': String(widthPx / heightPx),
              } as React.CSSProperties
        }
        aria-label="遊戲戰場畫布"
      />
    </div>
  );
}
