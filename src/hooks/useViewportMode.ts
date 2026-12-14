import { useEffect, useState } from 'react';

const COMPACT_MEDIA_QUERY = '(max-width: 900px), (orientation: landscape) and (max-height: 520px)';
const LANDSCAPE_COMPACT_QUERY = '(orientation: landscape) and (max-height: 520px)';

export interface ViewportMode {
  isCompactViewport: boolean;
  isLandscapeCompact: boolean;
}

export function useViewportMode(): ViewportMode {
  const [mode, setMode] = useState<ViewportMode>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return { isCompactViewport: false, isLandscapeCompact: false };
    }
    return {
      isCompactViewport: window.matchMedia(COMPACT_MEDIA_QUERY).matches,
      isLandscapeCompact: window.matchMedia(LANDSCAPE_COMPACT_QUERY).matches,
    };
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const compactMql = window.matchMedia(COMPACT_MEDIA_QUERY);
    const landscapeMql = window.matchMedia(LANDSCAPE_COMPACT_QUERY);

    const update = () => {
      setMode({
        isCompactViewport: compactMql.matches,
        isLandscapeCompact: landscapeMql.matches,
      });
    };

    update();
    compactMql.addEventListener('change', update);
    landscapeMql.addEventListener('change', update);
    return () => {
      compactMql.removeEventListener('change', update);
      landscapeMql.removeEventListener('change', update);
    };
  }, []);

  return mode;
}
