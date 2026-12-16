import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { useGameStore } from './store/useGameStore.ts';
import './styles.css';
import { initPwaSupport } from './utils/pwa.ts';

initPwaSupport({
  onUpdateAvailable: () => {
    useGameStore.getState().setSwUpdateAvailableAction(true);
  },
  onOnlineChange: (online) => {
    useGameStore.getState().setOnlineStatusAction(online);
  },
  onOfflineCacheProgress: (progress) => {
    useGameStore.getState().setOfflineCacheProgressAction(progress);
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
