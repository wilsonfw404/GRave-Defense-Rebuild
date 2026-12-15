import type { SpriteManifest } from '../engine/types.ts';

/**
 * 將專案內以 `/` 開頭的資源路徑轉為相對路徑 `./...`，
 * 讓網站部署在 GitHub Pages 子路徑（例如 `/<repo>/`）或根目錄時都能正常載入。
 */
export function resolveAssetUrl(path: string): string {
  if (!path) return path;
  if (/^(?:[a-z]+:)?\/\//i.test(path) || path.startsWith('data:') || path.startsWith('blob:')) {
    return path;
  }
  const clean = path.replace(/^\/+/, '').replace(/^\.\//, '');
  return `./${clean}`;
}

/**
 * 將 manifest.json 內的所有圖片 URL 正規化為相對路徑。
 */
export function normalizeSpriteManifest(manifest: SpriteManifest): SpriteManifest {
  const towers: SpriteManifest['towers'] = {};
  for (const [id, entry] of Object.entries(manifest.towers)) {
    towers[id] = {
      turrets: entry.turrets.map(resolveAssetUrl),
      icons: entry.icons.map(resolveAssetUrl),
      ...(entry.turretPivots ? { turretPivots: entry.turretPivots } : {}),
    };
  }

  const mutants: SpriteManifest['mutants'] = {};
  for (const [id, frames] of Object.entries(manifest.mutants)) {
    mutants[id] = frames.map(resolveAssetUrl);
  }

  const bonuses: SpriteManifest['bonuses'] = {};
  for (const [id, url] of Object.entries(manifest.bonuses)) {
    bonuses[id] = resolveAssetUrl(url);
  }

  const animations: SpriteManifest['animations'] = manifest.animations
    ? Object.fromEntries(
        Object.entries(manifest.animations).map(([id, anim]) => [
          id,
          {
            ...anim,
            frames: anim.frames.map((frame) =>
              frame.map((layer) => ({ ...layer, url: resolveAssetUrl(layer.url) })),
            ),
          },
        ]),
      )
    : undefined;

  return {
    ...manifest,
    slot: resolveAssetUrl(manifest.slot),
    mineOrb: resolveAssetUrl(manifest.mineOrb),
    flags: {
      spawn: resolveAssetUrl(manifest.flags.spawn),
      exit: resolveAssetUrl(manifest.flags.exit),
    },
    towers,
    mutants,
    bonuses,
    animations,
    beamSprites: manifest.beamSprites
      ? {
          laser: resolveAssetUrl(manifest.beamSprites.laser),
          chain: resolveAssetUrl(manifest.beamSprites.chain),
          pierce: resolveAssetUrl(manifest.beamSprites.pierce),
        }
      : undefined,
  };
}
