import { Navigate, Route, Routes } from 'react-router-dom';

import { ChannelPage } from '@/pages/ChannelPage';
import { HomePage } from '@/pages/HomePage';
import { ResultsPage } from '@/pages/ResultsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { WatchPage } from '@/pages/WatchPage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/results" element={<ResultsPage />} />
      <Route path="/channel/:id" element={<ChannelPage />} />
      <Route path="/watch/:id" element={<WatchPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
