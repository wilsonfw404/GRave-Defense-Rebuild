import { useState } from 'react';
import { resolveAssetUrl } from '../utils/assetUrl.ts';

export function MapThumbnail({
  background,
  alt,
  className,
}: {
  background: string;
  alt: string;
  className?: string;
}) {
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
        alt={`${alt} 左半`}
        className="map-thumb-left"
        loading="lazy"
        onError={() => setFailed(true)}
      />
      <img
        src={resolveAssetUrl(`/assets/maps/${parts[1]}.jpg`)}
        alt={`${alt} 右半`}
        className="map-thumb-right"
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </div>
  );
}
