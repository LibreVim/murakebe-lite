import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { DeepLinkHandler } from '@/components/DeepLinkHandler';
import { MurakebeSpinner } from '@/components/MurakebeSpinner';
import { sendPingIfDue } from '@/lib/telemetry';
import { HomePage } from '@/pages/HomePage';
import { ResultsPage } from '@/pages/ResultsPage';

// Home and search are the first screen; everything else, especially the
// player and its dash.js dependency, loads on demand so startup stays light.
const ChannelPage = lazy(() =>
  import('@/pages/ChannelPage').then((module) => ({ default: module.ChannelPage })),
);
const ExternalPage = lazy(() =>
  import('@/pages/ExternalPage').then((module) => ({ default: module.ExternalPage })),
);
const HistoryPage = lazy(() =>
  import('@/pages/HistoryPage').then((module) => ({ default: module.HistoryPage })),
);
const PlaylistPage = lazy(() =>
  import('@/pages/PlaylistPage').then((module) => ({ default: module.PlaylistPage })),
);
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((module) => ({ default: module.SettingsPage })),
);
const WatchPage = lazy(() =>
  import('@/pages/WatchPage').then((module) => ({ default: module.WatchPage })),
);
const WhyCleanPage = lazy(() =>
  import('@/pages/WhyCleanPage').then((module) => ({ default: module.WhyCleanPage })),
);

function RouteFallback() {
  return (
    <div className="grid min-h-screen place-items-center" role="status" aria-live="polite">
      <MurakebeSpinner size={32} />
    </div>
  );
}

export function App() {
  useEffect(() => {
    void sendPingIfDue();
  }, []);

  return (
    <>
      <DeepLinkHandler />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/results" element={<ResultsPage />} />
          <Route path="/channel/:id" element={<ChannelPage />} />
          <Route path="/playlist/:id" element={<PlaylistPage />} />
          <Route path="/watch/:id" element={<WatchPage />} />
          <Route path="/external" element={<ExternalPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/why-clean" element={<WhyCleanPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}
