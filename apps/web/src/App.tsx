import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { DeepLinkHandler } from '@/components/DeepLinkHandler';
import { sendPingIfDue } from '@/lib/telemetry';
import { ChannelPage } from '@/pages/ChannelPage';
import { ExternalPage } from '@/pages/ExternalPage';
import { HistoryPage } from '@/pages/HistoryPage';
import { HomePage } from '@/pages/HomePage';
import { PlaylistPage } from '@/pages/PlaylistPage';
import { ResultsPage } from '@/pages/ResultsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { WatchPage } from '@/pages/WatchPage';
import { WhyCleanPage } from '@/pages/WhyCleanPage';

export function App() {
  useEffect(() => {
    void sendPingIfDue();
  }, []);

  return (
    <>
      <DeepLinkHandler />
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
    </>
  );
}
