import '@fontsource-variable/geist';
import '@fontsource/cormorant-garamond/latin-400.css';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/noto-naskh-arabic/arabic-500.css';

import './index.css';
import '@/i18n';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import { App } from '@/App';
import { i18n } from '@/i18n';
import { bootstrapNative } from '@/lib/native';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

// Metadata is fetched in the current language, so cached results cannot be
// reused after a switch.
i18n.on('languageChanged', () => {
  queryClient.clear();
});

const container = document.getElementById('root');
if (!container) throw new Error('Root container missing');

async function start() {
  await bootstrapNative();

  createRoot(container as HTMLElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  );
}

void start();
