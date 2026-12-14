import type { ChannelSummary, SearchResult } from '@murakebe/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';

import { ChannelRow, ChannelRowSkeleton } from '@/components/ChannelRow';
import { GirihPattern } from '@/components/GirihPattern';
import { LoadMore } from '@/components/LoadMore';
import { Notice } from '@/components/Notice';
import { SearchBar } from '@/components/SearchBar';
import { SiteHeader } from '@/components/SiteHeader';
import { StarMark } from '@/components/StarMark';
import { VideoRow, VideoRowSkeleton } from '@/components/VideoRow';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { api, shouldRetry } from '@/lib/api';
import { translateError } from '@/lib/errors';
import { parseContentLink, searchTarget } from '@/lib/links';
import { cn, uniqueById } from '@/lib/utils';

const SKELETON_KEYS = ['one', 'two', 'three', 'four', 'five'];

type Mode = 'videos' | 'channels';

interface SearchPage {
  videos: SearchResult[];
  channels: ChannelSummary[];
  continuation: string | null;
}

export function ResultsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  const query = (params.get('q') ?? '').trim();
  const mode: Mode = params.get('type') === 'channels' ? 'channels' : 'videos';
  useDocumentTitle(query ? `${query} — murakebe` : 'murakebe');

  const search = useInfiniteQuery({
    queryKey: ['search', mode, query],
    queryFn: async ({ pageParam }): Promise<SearchPage> => {
      if (mode === 'channels') {
        const response = await api.searchChannels(query, pageParam);
        return { videos: [], channels: response.results, continuation: response.continuation };
      }
      const response = await api.search(query, pageParam);
      return { videos: response.results, channels: [], continuation: response.continuation };
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.continuation,
    enabled: query.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: shouldRetry,
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset scroll on a new query or mode
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [query, mode]);

  // A pasted link should never become a YouTube search query.
  if (parseContentLink(query)) {
    return <Navigate to={searchTarget(query)} replace />;
  }

  if (!query) {
    return <Navigate to="/" replace />;
  }

  const runSearch = (next: string) => {
    // A pasted link leaves search entirely.
    if (parseContentLink(next)) {
      navigate(searchTarget(next));
      return;
    }
    setParams(mode === 'channels' ? { q: next, type: 'channels' } : { q: next });
  };

  const switchMode = (next: Mode) => {
    setParams(next === 'channels' ? { q: query, type: 'channels' } : { q: query });
  };

  const modes: Array<{ value: Mode; label: string }> = [
    { value: 'videos', label: t('search.videos') },
    { value: 'channels', label: t('search.channels') },
  ];

  const pages = search.data?.pages ?? [];
  const videos = uniqueById(pages.flatMap((page) => page.videos));
  const channels = uniqueById(pages.flatMap((page) => page.channels));
  const count = mode === 'channels' ? channels.length : videos.length;
  const countLabel =
    mode === 'channels' ? t('search.channelCount', { count }) : t('search.resultCount', { count });

  return (
    <div className="relative flex min-h-svh flex-col">
      <GirihPattern />
      <SiteHeader>
        <SearchBar
          value={query}
          onSubmit={runSearch}
          compact
          className="max-w-[560px]"
          placeholder={
            mode === 'channels' ? t('search.placeholderChannels') : t('search.placeholder')
          }
        />
      </SiteHeader>

      <main className="relative mx-auto w-full max-w-4xl flex-1 px-4 pb-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3 pb-4 pt-7 sm:pt-9">
          <div>
            <p className="eyebrow">{t('search.eyebrow')}</p>
            <div
              role="tablist"
              aria-label={t('search.typeLabel')}
              className="mt-2.5 inline-flex rounded-full border border-line bg-surface/55 p-0.5"
            >
              {modes.map((item) => (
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
            <p className="pb-1 text-[11px] tabular-nums tracking-wide text-faint">{countLabel}</p>
          ) : null}
        </div>

        <div className="relative h-px w-full bg-line">
          <StarMark
            size={7}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-bg text-gold/70 [box-shadow:0_0_0_4px_var(--bg)]"
          />
        </div>

        {search.isPending ? (
          <div role="status" aria-busy="true" aria-label={t('search.searching')}>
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
        ) : search.isError && !search.data ? (
          <Notice
            eyebrow={t('search.unavailableEyebrow')}
            title={t('search.unavailableTitle')}
            message={translateError(t, search.error)}
            action={
              <button type="button" className="btn-gold" onClick={() => search.refetch()}>
                {t('common.tryAgain')}
              </button>
            }
          />
        ) : count === 0 ? (
          <Notice
            eyebrow={t('search.emptyEyebrow')}
            title={t('search.emptyTitle', { query })}
            message={mode === 'channels' ? t('search.emptyChannels') : t('search.emptyVideos')}
            action={
              <button type="button" className="btn-gold" onClick={() => navigate('/')}>
                {t('common.startOver')}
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
            {search.hasNextPage ? (
              <LoadMore
                loading={search.isFetchingNextPage}
                failed={search.isFetchNextPageError}
                onClick={() => void search.fetchNextPage()}
              />
            ) : (
              <div className="flex items-center justify-center gap-3 py-12 text-[9px] font-medium uppercase tracking-[0.26em] text-faint/75">
                <StarMark size={4} className="text-gold/45" />
                <span>{t('search.endOfResults')}</span>
                <StarMark size={4} className="text-gold/45" />
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
