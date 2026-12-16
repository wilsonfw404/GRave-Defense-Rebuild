/* eslint-disable no-restricted-globals */
const CACHE_VERSION = 'gdhd-pwa-v1';
const CORE_CACHE = `${CACHE_VERSION}-core`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;
const ACTIVE_CACHES = new Set([CORE_CACHE, RUNTIME_CACHE]);

const CORE_RELATIVE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './data/game_data.json',
  './data/story_data.json',
  './assets/sprites/manifest.json',
  './assets/audio/manifest.json',
];

function resolveScopeUrl(relPath) {
  const scope = self.registration ? self.registration.scope : self.location.href;
  const normalized = String(relPath || '').replace(/^\/+/, '');
  return new URL(normalized, scope).toString();
}

async function safeCachePut(cache, requestOrUrl, response) {
  if (!response || (!response.ok && response.type !== 'opaque')) return;
  try {
    await cache.put(requestOrUrl, response.clone());
  } catch {
    // 忽略快取配額或瀏覽器限制
  }
}

async function extractEntryBundleUrls(indexHtmlText) {
  const urls = new Set();
  const assetRegex = /(?:src|href)=["'](\.?\/?assets\/[^"']+\.(?:js|css))["']/gi;
  let match;
  while ((match = assetRegex.exec(indexHtmlText)) !== null) {
    urls.add(resolveScopeUrl(match[1]));
  }
  return Array.from(urls);
}

async function precacheCoreShell() {
  const cache = await caches.open(CORE_CACHE);
  const coreUrls = CORE_RELATIVE_URLS.map((u) => resolveScopeUrl(u));

  await Promise.allSettled(
    coreUrls.map(async (url) => {
      const res = await fetch(url, { cache: 'reload' });
      await safeCachePut(cache, url, res);
    }),
  );

  try {
    const indexUrl = resolveScopeUrl('./index.html');
    const cachedIndex = await cache.match(indexUrl);
    if (cachedIndex) {
      const htmlText = await cachedIndex.text();
      const bundleUrls = await extractEntryBundleUrls(htmlText);
      await Promise.allSettled(
        bundleUrls.map(async (url) => {
          const res = await fetch(url, { cache: 'reload' });
          await safeCachePut(cache, url, res);
        }),
      );
    }
  } catch {
    // 忽略索引解析失敗，執行期仍會透過 SWR 快取
  }
}

async function warmManifestAssets(includeMaps, clientId) {
  const cache = await caches.open(RUNTIME_CACHE);
  const urls = new Set();

  try {
    const spriteRes = await fetch(resolveScopeUrl('./assets/sprites/manifest.json'));
    if (spriteRes.ok) {
      const spriteData = await spriteRes.json();
      if (spriteData.slot) urls.add(resolveScopeUrl(spriteData.slot));
      if (spriteData.mineOrb) urls.add(resolveScopeUrl(spriteData.mineOrb));
      if (spriteData.flags) {
        if (spriteData.flags.spawn) urls.add(resolveScopeUrl(spriteData.flags.spawn));
        if (spriteData.flags.exit) urls.add(resolveScopeUrl(spriteData.flags.exit));
      }
      if (spriteData.beamSprites) {
        for (const u of Object.values(spriteData.beamSprites)) {
          if (typeof u === 'string') urls.add(resolveScopeUrl(u));
        }
      }
      if (spriteData.towers) {
        for (const t of Object.values(spriteData.towers)) {
          for (const u of t.turrets || []) urls.add(resolveScopeUrl(u));
          for (const u of t.icons || []) urls.add(resolveScopeUrl(u));
        }
      }
      if (spriteData.mutants) {
        for (const frames of Object.values(spriteData.mutants)) {
          for (const u of frames || []) urls.add(resolveScopeUrl(u));
        }
      }
      if (spriteData.bonuses) {
        for (const u of Object.values(spriteData.bonuses)) {
          if (typeof u === 'string') urls.add(resolveScopeUrl(u));
        }
      }
      if (spriteData.animations) {
        for (const anim of Object.values(spriteData.animations)) {
          for (const frame of anim.frames || []) {
            for (const layer of frame || []) {
              if (layer && layer.url) urls.add(resolveScopeUrl(layer.url));
            }
          }
        }
      }
    }
  } catch {
    // 忽略精靈清單讀取失敗
  }

  try {
    const audioRes = await fetch(resolveScopeUrl('./assets/audio/manifest.json'));
    if (audioRes.ok) {
      const audioData = await audioRes.json();
      for (const u of Object.values(audioData.music || {})) {
        if (typeof u === 'string') urls.add(resolveScopeUrl(u));
      }
      for (const u of Object.values(audioData.sfx || {})) {
        if (typeof u === 'string') urls.add(resolveScopeUrl(u));
      }
    }
  } catch {
    // 忽略音檔清單讀取失敗
  }

  if (includeMaps) {
    try {
      const gameDataRes = await fetch(resolveScopeUrl('./data/game_data.json'));
      if (gameDataRes.ok) {
        const gameData = await gameDataRes.json();
        for (const m of gameData.maps || []) {
          if (m && typeof m.background === 'string' && m.background) {
            urls.add(resolveScopeUrl(`./assets/maps/${m.background}`));
          }
        }
      }
    } catch {
      // 忽略地圖清單讀取失敗
    }
  }

  const list = Array.from(urls);
  let completed = 0;
  const BATCH_SIZE = 6;

  const notifyClient = async (done) => {
    if (!clientId) return;
    try {
      const client = await self.clients.get(clientId);
      if (client) {
        client.postMessage({
          type: 'OFFLINE_CACHE_PROGRESS',
          cached: completed,
          total: list.length,
          done,
        });
      }
    } catch {
      // 忽略通知錯誤
    }
  };

  for (let i = 0; i < list.length; i += BATCH_SIZE) {
    const batch = list.slice(i, i + BATCH_SIZE);
    await Promise.allSettled(
      batch.map(async (url) => {
        const existing = await caches.match(url);
        if (!existing) {
          const res = await fetch(url);
          await safeCachePut(cache, url, res);
        }
        completed += 1;
      }),
    );
    await notifyClient(false);
  }
  await notifyClient(true);
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheCoreShell());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.map((key) => {
          if (!ACTIVE_CACHES.has(key)) {
            return caches.delete(key);
          }
          return Promise.resolve(false);
        }),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'WARM_OFFLINE_CACHE') {
    const clientId = event.source && 'id' in event.source ? event.source.id : null;
    event.waitUntil(warmManifestAssets(Boolean(data.includeMaps), clientId));
  }
});

function isSkippableRequest(url) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
  if (
    url.pathname.includes('/@vite') ||
    url.pathname.includes('/@react-refresh') ||
    url.pathname.startsWith('/src/')
  ) {
    return true;
  }
  return false;
}

async function handleNavigationRequest(request) {
  const coreCache = await caches.open(CORE_CACHE);
  try {
    const networkRes = await fetch(request);
    if (networkRes && networkRes.ok) {
      await safeCachePut(coreCache, request, networkRes);
      return networkRes;
    }
  } catch {
    // 離線時退回快取 HTML
  }
  const cachedExact = await caches.match(request);
  if (cachedExact) return cachedExact;
  const cachedIndex = await coreCache.match(resolveScopeUrl('./index.html'));
  if (cachedIndex) return cachedIndex;
  const cachedRoot = await coreCache.match(resolveScopeUrl('./'));
  if (cachedRoot) return cachedRoot;
  return new Response('Offline — GRave Defense HD cache unavailable', {
    status: 503,
    statusText: 'Service Unavailable',
  });
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await caches.match(request);

  const networkPromise = fetch(request)
    .then(async (networkRes) => {
      if (networkRes && (networkRes.ok || networkRes.type === 'opaque')) {
        await safeCachePut(cache, request, networkRes);
      }
      return networkRes;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(networkPromise);
    return cached;
  }

  const fresh = await networkPromise;
  if (fresh) return fresh;

  return new Response('', { status: 504, statusText: 'Offline Cache Miss' });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (isSkippableRequest(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigationRequest(request));
    return;
  }

  const isSameOrigin = url.origin === self.location.origin;
  const isGoogleFonts =
    url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com';
  if (!isSameOrigin && !isGoogleFonts) return;

  event.respondWith(staleWhileRevalidate(event, request));
});
