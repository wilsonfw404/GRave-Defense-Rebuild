import { useState } from 'react';
import { useGameStore } from '../store/useGameStore.ts';
import { resolveAssetUrl } from '../utils/assetUrl.ts';
import { pickLang } from '../utils/i18n.ts';

export function MapThumbnail({
  background,
  alt,
  className,
}: {
  background: string;
  alt: string;
  className?: string;
}) {
  const language = useGameStore((s) => s.progress.language);
  const parts = background
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const [failed, setFailed] = useState(false);

  if (parts.length === 0 || failed || parts[0] === 'tibet') {
    return (
      <div className={`${className ?? ''} map-thumb-fallback`} aria-label={alt}>
        <span>{parts[0] || 'MAP'}</span>
      </div>
    );
  }

  if (parts.length === 1) {
    return (
      <img
        src={resolveAssetUrl(`/assets/maps/${parts[0]}.jpg`)}
        alt={alt}
        className={className}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <div className={`${className ?? ''} map-thumb-panoramic`} aria-label={alt}>
      <img
        src={resolveAssetUrl(`/assets/maps/${parts[0]}.jpg`)}
        alt={`${alt} ${pickLang(language, '左半', '左半', 'Left')}`}
        className="map-thumb-left"
        loading="lazy"
        onError={() => setFailed(true)}
      />
      <img
        src={resolveAssetUrl(`/assets/maps/${parts[1]}.jpg`)}
        alt={`${alt} ${pickLang(language, '右半', '右半', 'Right')}`}
        className="map-thumb-right"
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </div>
  );
}
