import type { ChannelSummary, SearchResult } from '@mihrab/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';

import { ChannelRow, ChannelRowSkeleton } from '@/components/ChannelRow';
import { GirihPattern } from '@/components/GirihPattern';
import { Notice } from '@/components/Notice';
import { SearchBar } from '@/components/SearchBar';
import { SiteHeader } from '@/components/SiteHeader';
import { StarMark } from '@/components/StarMark';
import { VideoRow, VideoRowSkeleton } from '@/components/VideoRow';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useRecentSearches } from '@/hooks/useRecentSearches';
import { api, shouldRetry } from '@/lib/api';
import { cn } from '@/lib/utils';

const SKELETON_KEYS = ['one', 'two', 'three', 'four', 'five'];
const MODES = [
  { value: 'videos', label: 'Videos' },
  { value: 'channels', label: 'Channels' },
] as const;

type Mode = (typeof MODES)[number]['value'];

interface SearchPayload {
  videos: SearchResult[];
  channels: ChannelSummary[];
}

export function ResultsPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { add } = useRecentSearches();

  const query = (params.get('q') ?? '').trim();
  const mode: Mode = params.get('type') === 'channels' ? 'channels' : 'videos';
  useDocumentTitle(query ? `${query} — mihrab` : 'mihrab');

  const search = useQuery({
    queryKey: ['search', mode, query],
    queryFn: async (): Promise<SearchPayload> => {
      if (mode === 'channels') {
        const response = await api.searchChannels(query);
        return { videos: [], channels: response.results };
      }
      const response = await api.search(query);
      return { videos: response.results, channels: [] };
    },
    enabled: query.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: shouldRetry,
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset scroll on a new query or mode
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [query, mode]);

  if (!query) {
    return <Navigate to="/" replace />;
  }

  const runSearch = (next: string) => {
    add(next);
    setParams(mode === 'channels' ? { q: next, type: 'channels' } : { q: next });
  };

  const switchMode = (next: Mode) => {
    setParams(next === 'channels' ? { q: query, type: 'channels' } : { q: query });
  };

  const videos = search.data?.videos ?? [];
  const channels = search.data?.channels ?? [];
  const count = mode === 'channels' ? channels.length : videos.length;
  const noun = mode === 'channels' ? 'channel' : 'result';

  return (
    <div className="relative flex min-h-svh flex-col">
      <GirihPattern />
      <SiteHeader>
        <SearchBar
          value={query}
          onSubmit={runSearch}
          compact
          className="max-w-[560px]"
          placeholder={mode === 'channels' ? 'Search channels' : 'Search'}
        />
      </SiteHeader>

      <main className="relative mx-auto w-full max-w-4xl flex-1 px-4 pb-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3 pb-4 pt-7 sm:pt-9">
          <div>
            <p className="eyebrow">Results</p>
            <div
              role="tablist"
              aria-label="Result type"
              className="mt-2.5 inline-flex rounded-full border border-line bg-surface/55 p-0.5"
            >
              {MODES.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  aria-selected={mode === item.value}
                  onClick={() => switchMode(item.value)}
                  className={cn(
                    'rounded-full px-3.5 py-1.5 text-[11.5px] font-medium tracking-wide transition-colors duration-200',
                    mode === item.value ? 'bg-gold/90 text-[#0b0f14]' : 'text-muted hover:text-fg',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          {search.data ? (
            <p className="pb-1 text-[11px] tabular-nums tracking-wide text-faint">
              {count} {count === 1 ? noun : `${noun}s`}
            </p>
          ) : null}
        </div>

        <div className="relative h-px w-full bg-line">
          <StarMark
            size={7}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-bg text-gold/70 [box-shadow:0_0_0_4px_var(--bg)]"
          />
        </div>

        {search.isPending ? (
          <div role="status" aria-busy="true" aria-label="Searching">
            <div className="divide-y divide-line">
              {SKELETON_KEYS.map((key) =>
                mode === 'channels' ? (
                  <ChannelRowSkeleton key={key} />
                ) : (
                  <VideoRowSkeleton key={key} />
                ),
              )}
            </div>
          </div>
        ) : search.isError ? (
          <Notice
            eyebrow="Search unavailable"
            title="The niche is quiet right now."
            message={
              search.error instanceof Error
                ? search.error.message
                : 'Could not reach YouTube. Try again in a moment.'
            }
            action={
              <button type="button" className="btn-gold" onClick={() => search.refetch()}>
                Try again
              </button>
            }
          />
        ) : count === 0 ? (
          <Notice
            eyebrow="No results"
            title={`Nothing found for “${query}”.`}
            message={
              mode === 'channels'
                ? 'Try the channel handle, a different spelling, or switch back to video results.'
                : 'Try a broader phrase, a different spelling, or one of the suggestions on the home screen.'
            }
            action={
              <button type="button" className="btn-gold" onClick={() => navigate('/')}>
                Start over
              </button>
            }
          />
        ) : (
          <>
            <div className="divide-y divide-line">
              {mode === 'channels'
                ? channels.map((channel) => <ChannelRow key={channel.id} channel={channel} />)
                : videos.map((result) => <VideoRow key={result.id} result={result} />)}
            </div>
            <div className="flex items-center justify-center gap-3 py-12 text-[9px] font-medium uppercase tracking-[0.26em] text-faint/75">
              <StarMark size={4} className="text-gold/45" />
              <span>End of results</span>
              <StarMark size={4} className="text-gold/45" />
            </div>
          </>
        )}
      </main>
    </div>
  );
}
