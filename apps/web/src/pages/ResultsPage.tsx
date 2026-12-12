import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';

import { GirihPattern } from '@/components/GirihPattern';
import { Notice } from '@/components/Notice';
import { SearchBar } from '@/components/SearchBar';
import { SiteHeader } from '@/components/SiteHeader';
import { StarMark } from '@/components/StarMark';
import { VideoRow, VideoRowSkeleton } from '@/components/VideoRow';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useRecentSearches } from '@/hooks/useRecentSearches';
import { api, shouldRetry } from '@/lib/api';

const SKELETON_KEYS = ['one', 'two', 'three', 'four', 'five'];

export function ResultsPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { add } = useRecentSearches();

  const query = (params.get('q') ?? '').trim();
  useDocumentTitle(query ? `${query} — mihrab` : 'mihrab');

  const search = useQuery({
    queryKey: ['search', query],
    queryFn: () => api.search(query),
    enabled: query.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: shouldRetry,
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset scroll on a new query
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [query]);

  if (!query) {
    return <Navigate to="/" replace />;
  }

  const runSearch = (next: string) => {
    add(next);
    setParams({ q: next });
  };

  const results = search.data?.results ?? [];

  return (
    <div className="relative flex min-h-svh flex-col">
      <GirihPattern />
      <SiteHeader>
        <SearchBar
          value={query}
          onSubmit={runSearch}
          compact
          className="max-w-[560px]"
          placeholder="Search"
        />
      </SiteHeader>

      <main className="relative mx-auto w-full max-w-4xl flex-1 px-4 pb-10 sm:px-6">
        <div className="flex items-baseline justify-between pb-4 pt-7 sm:pt-9">
          <p className="eyebrow">Results</p>
          {search.data ? (
            <p className="text-[11px] tabular-nums tracking-wide text-faint">
              {results.length} {results.length === 1 ? 'result' : 'results'}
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
              {SKELETON_KEYS.map((key) => (
                <VideoRowSkeleton key={key} />
              ))}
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
        ) : results.length === 0 ? (
          <Notice
            eyebrow="No results"
            title={`Nothing found for “${query}”.`}
            message="Try a broader phrase, a different spelling, or one of the suggestions on the home screen."
            action={
              <button type="button" className="btn-gold" onClick={() => navigate('/')}>
                Start over
              </button>
            }
          />
        ) : (
          <>
            <div className="divide-y divide-line">
              {results.map((result) => (
                <VideoRow key={result.id} result={result} />
              ))}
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
