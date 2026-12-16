export interface OfflineCacheProgress {
  cached: number;
  total: number;
  done: boolean;
}

export interface PwaStatusCallbacks {
  onUpdateAvailable: () => void;
  onOnlineChange: (online: boolean) => void;
  onOfflineCacheProgress?: (progress: OfflineCacheProgress) => void;
}

let activeRegistration: ServiceWorkerRegistration | null = null;
let reloadingForUpdate = false;
let initialized = false;

export function isServiceWorkerSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator;
}

export function initPwaSupport(callbacks: PwaStatusCallbacks): () => void {
  if (typeof window === 'undefined') return () => {};

  const syncOnline = () => callbacks.onOnlineChange(navigator.onLine);
  syncOnline();
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);

  if (!isServiceWorkerSupported() || !import.meta.env.PROD || initialized) {
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }
  initialized = true;

  const onControllerChange = () => {
    if (reloadingForUpdate) return;
    reloadingForUpdate = true;
    window.location.reload();
  };

  const onMessage = (event: MessageEvent) => {
    const data = event.data as {
      type?: string;
      cached?: number;
      total?: number;
      done?: boolean;
    } | null;
    if (!data || data.type !== 'OFFLINE_CACHE_PROGRESS') return;
    callbacks.onOfflineCacheProgress?.({
      cached: data.cached ?? 0,
      total: data.total ?? 0,
      done: Boolean(data.done),
    });
  };

  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  navigator.serviceWorker.addEventListener('message', onMessage);

  const registerSw = async () => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      activeRegistration = registration;

      if (registration.waiting && navigator.serviceWorker.controller) {
        callbacks.onUpdateAvailable();
      }

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            callbacks.onUpdateAvailable();
          }
        });
      });
    } catch {
      // 在不支援 SW 或受限環境（例如 file:// 或無痕模式）靜默忽略
    }
  };

  if (document.readyState === 'complete') {
    void registerSw();
  } else {
    window.addEventListener('load', () => void registerSw(), { once: true });
  }

  return () => {
    window.removeEventListener('online', syncOnline);
    window.removeEventListener('offline', syncOnline);
    navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    navigator.serviceWorker.removeEventListener('message', onMessage);
  };
}

export function applyServiceWorkerUpdate(): boolean {
  const waiting = activeRegistration?.waiting;
  if (!waiting) return false;
  waiting.postMessage({ type: 'SKIP_WAITING' });
  return true;
}

export async function checkForServiceWorkerUpdate(): Promise<boolean> {
  if (!activeRegistration) return false;
  try {
    await activeRegistration.update();
    return Boolean(activeRegistration.waiting);
  } catch {
    return false;
  }
}

export function requestWarmOfflineCache(includeMaps = true): boolean {
  if (!isServiceWorkerSupported()) return false;
  const worker = activeRegistration?.active ?? navigator.serviceWorker.controller;
  if (!worker) return false;
  worker.postMessage({ type: 'WARM_OFFLINE_CACHE', includeMaps });
  return true;
}
