import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { GirihPattern } from '@/components/GirihPattern';
import { Notice } from '@/components/Notice';
import { SearchBar } from '@/components/SearchBar';
import { SiteHeader } from '@/components/SiteHeader';
import { StarMark } from '@/components/StarMark';
import { VideoRow, VideoRowSkeleton } from '@/components/VideoRow';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ApiError, api, shouldRetry } from '@/lib/api';
import { translateError } from '@/lib/errors';
import { searchTarget } from '@/lib/links';

const SKELETON_KEYS = ['one', 'two', 'three', 'four', 'five'];

export function PlaylistPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const navigate = useNavigate();

  const playlistQuery = useQuery({
    queryKey: ['playlist', id],
    queryFn: () => api.playlist(id),
    enabled: id.length > 0,
    staleTime: 10 * 60 * 1000,
    retry: shouldRetry,
  });

  const playlist = playlistQuery.data;
  useDocumentTitle(playlist ? `${playlist.title} — murakebe` : 'murakebe');

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset scroll on a new playlist
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  const runSearch = (query: string) => {
    navigate(searchTarget(query));
  };

  const notFound =
    playlistQuery.error instanceof ApiError &&
    (playlistQuery.error.status === 404 || playlistQuery.error.status === 400);

  return (
    <div className="relative flex min-h-svh flex-col">
      <GirihPattern />
      <SiteHeader back>
        <SearchBar
          onSubmit={runSearch}
          compact
          className="max-w-[520px]"
          placeholder={t('common.search')}
        />
      </SiteHeader>

      <main className="relative mx-auto w-full max-w-4xl flex-1 px-4 pb-10 sm:px-6">
        {notFound ? (
          <Notice
            eyebrow={t('watch.unavailableEyebrow')}
            title={t('playlist.unavailableTitle')}
            message={t('watch.goneMessage')}
            action={
              <button type="button" className="btn-gold" onClick={() => navigate('/')}>
                {t('common.backToNiche')}
              </button>
            }
          />
        ) : playlistQuery.isError ? (
          <Notice
            eyebrow={t('watch.unavailableEyebrow')}
            title={t('playlist.unavailableTitle')}
            message={translateError(t, playlistQuery.error)}
            action={
              <button type="button" className="btn-gold" onClick={() => playlistQuery.refetch()}>
                {t('common.tryAgain')}
              </button>
            }
          />
        ) : playlistQuery.isPending ? (
          <div role="status" aria-busy="true" aria-label={t('playlist.loading')} className="pt-8">
            <div className="skeleton h-44 w-full rounded-[16px] sm:h-52" />
            <div className="mt-8 divide-y divide-line">
              {SKELETON_KEYS.map((key) => (
                <VideoRowSkeleton key={key} />
              ))}
            </div>
          </div>
        ) : playlist ? (
          <>
            <header className="relative mt-6 overflow-hidden rounded-[18px] border border-line bg-surface/35">
              {playlist.thumbnail ? (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-cover bg-center opacity-20 blur-2xl"
                  style={{ backgroundImage: `url(${playlist.thumbnail})` }}
                />
              ) : null}

              <div className="relative flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-7">
                <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-[12px] border border-line bg-surface-2 sm:w-[260px]">
                  {playlist.thumbnail ? (
                    <img src={playlist.thumbnail} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full w-full place-items-center">
                      <StarMark size={14} className="text-gold/45" />
                    </div>
                  )}
                  {playlist.videoCountText ? (
                    <span className="absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white/85">
                      {playlist.videoCountText}
                    </span>
                  ) : null}
                </div>

                <div className="min-w-0">
                  <p className="eyebrow">{t('playlist.eyebrow')}</p>
                  <h1 className="mt-1.5 font-serif text-[24px] leading-tight tracking-[-0.01em] text-fg sm:text-[29px]">
                    {playlist.title}
                  </h1>

                  {playlist.channel.id ? (
                    <Link
                      to={`/channel/${encodeURIComponent(playlist.channel.id)}`}
                      className="mt-2.5 inline-block text-[12.5px] font-medium text-gold-bright transition-colors hover:text-fg"
                    >
                      {playlist.channel.name}
                    </Link>
                  ) : (
                    <p className="mt-2.5 text-[12.5px] font-medium text-fg">
                      {playlist.channel.name}
                    </p>
                  )}

                  <p className="mt-1.5 text-[11.5px] tracking-wide text-faint">
                    {[playlist.viewsText, playlist.updatedText].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </div>

              {playlist.description && playlist.description !== playlist.title ? (
                <p className="relative max-w-3xl whitespace-pre-wrap px-5 pb-6 text-[12.5px] leading-relaxed text-muted/85 sm:px-7">
                  {playlist.description}
                </p>
              ) : null}
            </header>

            <div className="flex items-baseline justify-between pb-4 pt-9">
              <p className="eyebrow">{t('channel.videos')}</p>
              <p className="text-[11px] tabular-nums tracking-wide text-faint">
                {t('playlist.videoCount', { count: playlist.videos.length })}
              </p>
            </div>

            <div className="relative h-px w-full bg-line">
              <StarMark
                size={7}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-bg text-gold/70 [box-shadow:0_0_0_4px_var(--bg)]"
              />
            </div>

            {playlist.videos.length === 0 ? (
              <Notice
                eyebrow={t('playlist.eyebrow')}
                title={t('playlist.emptyTitle')}
                message={t('playlist.emptyMessage')}
                action={
                  <button type="button" className="btn-gold" onClick={() => navigate('/')}>
                    {t('common.backToNiche')}
                  </button>
                }
              />
            ) : (
              <>
                <div className="divide-y divide-line">
                  {playlist.videos.map((video) => (
                    <VideoRow key={video.id} result={video} />
                  ))}
                </div>
                <div className="flex items-center justify-center gap-3 py-12 text-[9px] font-medium uppercase tracking-[0.26em] text-faint/75">
                  <StarMark size={4} className="text-gold/45" />
                  <span>{t('playlist.endOfVideos')}</span>
                  <StarMark size={4} className="text-gold/45" />
                </div>
              </>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
