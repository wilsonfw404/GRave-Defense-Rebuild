import { useCallback, useEffect, useState, type RefObject } from 'react';

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenEnabled?: boolean;
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

function getFullscreenElement(): Element | null {
  const doc = document as WebkitDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

export interface FullscreenState {
  isFullscreen: boolean;
  isNativeFullscreen: boolean;
  isTheaterMode: boolean;
  toggleFullscreen: () => Promise<void>;
  exitFullscreen: () => Promise<void>;
}

/**
 * 在指定容器上管理原生 Fullscreen API，
 * 若遇 iOS Safari 或受限環境不支援原生全螢幕，自動降級為 CSS 劇院模式。
 */
export function useFullscreen(targetRef: RefObject<HTMLElement | null>): FullscreenState {
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isTheaterMode, setIsTheaterMode] = useState(false);

  useEffect(() => {
    const sync = () => {
      const fsEl = getFullscreenElement();
      const active = fsEl !== null && (targetRef.current === null || fsEl === targetRef.current);
      setIsNativeFullscreen(active);
      if (active) {
        setIsTheaterMode(false);
      }
    };

    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync as EventListener);
    sync();

    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync as EventListener);
    };
  }, [targetRef]);

  const exitFullscreen = useCallback(async () => {
    const doc = document as WebkitDocument;
    if (getFullscreenElement()) {
      try {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // 忽略退出錯誤，並同步清除劇院模式
      }
    }
    setIsTheaterMode(false);
  }, []);

  const enterFullscreen = useCallback(async () => {
    const el = targetRef.current as WebkitElement | null;
    if (!el) return;

    const request = el.requestFullscreen ?? el.webkitRequestFullscreen;
    const doc = document as WebkitDocument;
    const enabled = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled ?? Boolean(request);

    if (request && enabled) {
      try {
        const nativeEntered = await Promise.race<boolean>([
          Promise.resolve(request.call(el)).then(() => Boolean(getFullscreenElement())),
          new Promise<boolean>((resolve) => {
            window.setTimeout(() => resolve(Boolean(getFullscreenElement())), 280);
          }),
        ]);
        if (!nativeEntered && !getFullscreenElement()) {
          setIsTheaterMode(true);
        }
        return;
      } catch {
        // 自動降級至 CSS 劇院模式
      }
    }
    setIsTheaterMode(true);
  }, [targetRef]);

  const toggleFullscreen = useCallback(async () => {
    if (isNativeFullscreen || isTheaterMode || getFullscreenElement()) {
      await exitFullscreen();
    } else {
      await enterFullscreen();
    }
  }, [isNativeFullscreen, isTheaterMode, exitFullscreen, enterFullscreen]);

  return {
    isFullscreen: isNativeFullscreen || isTheaterMode,
    isNativeFullscreen,
    isTheaterMode,
    toggleFullscreen,
    exitFullscreen,
  };
}
