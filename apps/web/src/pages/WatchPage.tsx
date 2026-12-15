import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Info, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { AdPlayer } from '@/components/AdPlayer';
import { DownloadButton } from '@/components/DownloadButton';
import { GirihPattern } from '@/components/GirihPattern';
import { Notice } from '@/components/Notice';
import { PlaybackChoice } from '@/components/PlaybackChoice';
import { Player } from '@/components/Player';
import { SearchBar } from '@/components/SearchBar';
import { ShareButton } from '@/components/ShareButton';
import { SiteHeader } from '@/components/SiteHeader';
import { StarLoader } from '@/components/StarLoader';
import { StarMark } from '@/components/StarMark';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ApiError, api, shouldRetry } from '@/lib/api';
import { translateError } from '@/lib/errors';
import { recordWatch } from '@/lib/history';
import { searchTarget } from '@/lib/links';
import { cn } from '@/lib/utils';

type PlaybackMode = 'ask' | 'clean' | 'ads';

export function WatchPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const [mode, setMode] = useState<PlaybackMode>('ask');
  const [adFallback, setAdFallback] = useState(false);

  // The same page component handles every video; a new id gets a new question.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on navigation
  useEffect(() => {
    setMode('ask');
    setAdFallback(false);
    setDescriptionOpen(false);
  }, [id]);

  const videoQuery = useQuery({
    queryKey: ['video', id],
    queryFn: () => api.video(id),
    enabled: id.length > 0,
    staleTime: 10 * 60 * 1000,
    retry: shouldRetry,
  });

  const streamQuery = useQuery({
    queryKey: ['stream', id],
    queryFn: () => api.stream(id),
    // Clean playback is the only mode that needs extracted streams. Asking
    // first also avoids a second, expensive lookup for a missing video.
    enabled: videoQuery.isSuccess && mode === 'clean',
    staleTime: 30 * 60 * 1000,
    retry: shouldRetry,
  });

  const video = videoQuery.data;
  useDocumentTitle(video ? `${video.title} — murakebe` : 'murakebe');

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset scroll on a new video
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  // Opening a video is enough to put it in history; the player keeps the
  // position up to date from there.
  useEffect(() => {
    if (!video) return;
    recordWatch({
      id: video.id,
      title: video.title,
      channelId: video.channel.id,
      channelName: video.channel.name,
      thumbnail: video.thumbnail,
      durationSeconds: video.durationSeconds,
    });
  }, [video]);

  const runSearch = (query: string) => {
    navigate(searchTarget(query));
  };

  const notFound =
    videoQuery.error instanceof ApiError &&
    (videoQuery.error.status === 404 || videoQuery.error.status === 400);

  return (
    <div className="relative flex min-h-svh flex-col">
      <GirihPattern />
      <SiteHeader back>
        <SearchBar
          onSubmit={runSearch}
          compact
          className="max-w-[520px]"
          placeholder={t('watch.placeholder')}
        />
      </SiteHeader>

      <main className="relative mx-auto w-full max-w-[1080px] flex-1 px-3 pb-6 pt-5 sm:px-6 sm:pt-8">
        {notFound ? (
          <Notice
            eyebrow={t('watch.unavailableEyebrow')}
            title={t('watch.goneTitle')}
            message={t('watch.goneMessage')}
            action={
              <button type="button" className="btn-gold" onClick={() => navigate('/')}>
                {t('common.backToNiche')}
              </button>
            }
          />
        ) : (
          <>
            <div className="relative">
              {video?.thumbnail ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-8 top-4 -z-10 h-[60%] rounded-[48px] bg-cover bg-center opacity-25 blur-3xl sm:inset-x-24"
                  style={{ backgroundImage: `url(${video.thumbnail})` }}
                />
              ) : null}

              {adFallback && mode === 'clean' ? (
                <div className="mb-3 flex items-start gap-2 rounded-[10px] border border-gold/25 bg-gold/[0.06] px-3 py-2.5">
                  <Info
                    size={14}
                    strokeWidth={1.8}
                    className="mt-0.5 shrink-0 text-gold/80"
                    aria-hidden="true"
                  />
                  <p className="flex-1 text-[11.5px] leading-relaxed text-muted">
                    {t('watch.adFallback')}
                  </p>
                  <button
                    type="button"
                    onClick={() => setAdFallback(false)}
                    aria-label={t('watch.dismiss')}
                    title={t('watch.dismiss')}
                    className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-surface hover:text-fg"
                  >
                    <X size={12} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              ) : null}

              {mode === 'ask' ? (
                video ? (
                  <PlaybackChoice
                    thumbnail={video.thumbnail}
                    title={video.title}
                    onClean={() => setMode('clean')}
                    onAds={() => setMode('ads')}
                  />
                ) : (
                  <div className="relative aspect-video w-full overflow-hidden rounded-[14px] border border-gold/25 bg-black">
                    <StarLoader
                      label={t('watch.preparing')}
                      size={34}
                      className="absolute inset-0 m-auto h-fit"
                    />
                  </div>
                )
              ) : mode === 'ads' && video ? (
                <AdPlayer
                  key={`ads-${video.id}`}
                  video={video}
                  onFallback={() => {
                    setAdFallback(true);
                    setMode('clean');
                  }}
                />
              ) : video && streamQuery.data ? (
                <Player key={video.id} video={video} stream={streamQuery.data} />
              ) : streamQuery.isError ? (
                <div className="relative flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-[14px] border border-gold/25 bg-black px-6 text-center">
                  <StarMark size={16} className="text-gold/60" />
                  <p className="max-w-sm text-[13px] leading-relaxed text-white/60">
                    {translateError(t, streamQuery.error)}
                  </p>
                  <p className="max-w-xs text-[11px] leading-relaxed text-white/40">
                    {t('watch.adsFallbackHint')}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void streamQuery.refetch()}
                      className="rounded-full border border-gold/40 px-4 py-2 text-[12px] font-medium text-gold-bright transition-colors hover:bg-gold/10 hover:text-fg"
                    >
                      {t('common.tryAgain')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdFallback(false);
                        setMode('ads');
                      }}
                      className="rounded-full border border-gold/45 bg-gold/90 px-4 py-2 text-[12px] font-semibold text-[#0b0f14] transition-colors hover:border-gold hover:bg-gold"
                    >
                      {t('watch.switchToAds')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="relative aspect-video w-full overflow-hidden rounded-[14px] border border-gold/25 bg-black">
                  {video?.thumbnail ? (
                    <img
                      src={video.thumbnail}
                      alt=""
                      className="absolute inset-0 h-full w-full scale-[1.01] object-cover opacity-45"
                    />
                  ) : null}
                  <div className="absolute inset-0 bg-black/45" />
                  <StarLoader
                    label={t('watch.preparing')}
                    size={34}
                    className="absolute inset-0 m-auto h-fit"
                  />
                </div>
              )}

              {mode !== 'ask' && video ? (
                <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2 text-[10.5px] tracking-wide text-faint">
                  <span>{mode === 'clean' ? t('watch.cleanMode') : t('watch.adMode')}</span>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAdFallback(false);
                      setMode(mode === 'clean' ? 'ads' : 'clean');
                    }}
                    className="font-medium text-gold/80 underline decoration-gold/30 underline-offset-2 transition-colors hover:text-gold-bright"
                  >
                    {mode === 'clean' ? t('watch.switchToAds') : t('watch.switchToClean')}
                  </button>
                </div>
              ) : null}
            </div>

            <section className="mt-6 sm:mt-8">
              {video ? (
                <>
                  <h1 className="max-w-4xl text-[19px] font-semibold leading-[1.35] tracking-[-0.01em] text-fg sm:text-[24px] sm:leading-[1.3]">
                    {video.title}
                  </h1>

                  <div className="mt-4 flex flex-wrap items-center gap-3 sm:mt-5">
                    {(() => {
                      const channelBody = (
                        <>
                          <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full border border-gold/30 bg-surface-2 transition-colors group-hover/channel:border-gold/55 sm:h-10 sm:w-10">
                            {video.channel.avatar ? (
                              <img
                                src={video.channel.avatar}
                                alt=""
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="grid h-full w-full place-items-center">
                                <StarMark size={8} className="text-gold/50" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 text-left">
                            <p className="truncate text-[13.5px] font-medium text-fg transition-colors group-hover/channel:text-gold-bright sm:text-[14px]">
                              {video.channel.name}
                            </p>
                            <p className="mt-0.5 text-[11.5px] text-muted sm:text-[12px]">
                              {[video.viewsText, video.publishedText].filter(Boolean).join(' · ')}
                            </p>
                          </div>
                        </>
                      );

                      return video.channel.id ? (
                        <Link
                          to={`/channel/${encodeURIComponent(video.channel.id)}`}
                          className="group/channel flex min-w-0 items-center gap-3 rounded-full pr-2 transition-opacity hover:opacity-95"
                        >
                          {channelBody}
                        </Link>
                      ) : (
                        <div className="group/channel flex min-w-0 items-center gap-3">
                          {channelBody}
                        </div>
                      );
                    })()}

                    <div className="ml-auto flex items-center gap-2">
                      <ShareButton id={video.id} title={video.title} />
                      {mode === 'clean' ? (
                        <DownloadButton
                          id={video.id}
                          qualities={
                            streamQuery.data?.mode === 'dash'
                              ? (streamQuery.data.qualities ?? [])
                              : []
                          }
                        />
                      ) : null}
                    </div>
                  </div>

                  {video.description ? (
                    <div className="mt-6 border-t border-line-strong sm:mt-7">
                      <button
                        type="button"
                        onClick={() => setDescriptionOpen((value) => !value)}
                        aria-expanded={descriptionOpen}
                        className="flex w-full items-center gap-2 py-3.5 text-left"
                      >
                        <StarMark size={5} className="text-gold/60" />
                        <span className="eyebrow">{t('watch.description')}</span>
                        <ChevronDown
                          size={15}
                          strokeWidth={1.6}
                          className={cn(
                            'ml-auto text-muted transition-transform duration-300',
                            descriptionOpen && 'rotate-180',
                          )}
                          aria-hidden="true"
                        />
                      </button>

                      {descriptionOpen ? (
                        <div className="max-w-3xl whitespace-pre-wrap pb-7 text-[13px] leading-relaxed text-muted">
                          {video.description}
                        </div>
                      ) : (
                        <p className="line-clamp-2 mb-4 max-w-3xl text-[12.5px] leading-relaxed text-muted/75">
                          {video.description}
                        </p>
                      )}
                    </div>
                  ) : null}
                </>
              ) : videoQuery.isError ? (
                <Notice
                  eyebrow={t('watch.unavailableEyebrow')}
                  title={t('watch.loadErrorTitle')}
                  message={translateError(t, videoQuery.error)}
                  action={
                    <button type="button" className="btn-gold" onClick={() => videoQuery.refetch()}>
                      {t('common.tryAgain')}
                    </button>
                  }
                />
              ) : (
                <div
                  className="mt-7 space-y-3"
                  role="status"
                  aria-busy="true"
                  aria-label={t('watch.loadingDetails')}
                >
                  <div className="skeleton h-6 w-3/4 rounded-sm" />
                  <div className="skeleton h-4 w-40 rounded-sm" />
                </div>
              )}
            </section>

            <div className="flex flex-col items-center gap-3 pb-10 pt-20 opacity-80 sm:pt-28">
              <StarMark size={6} className="text-gold/35" />
              <p className="text-[9px] font-medium uppercase tracking-[0.28em] text-faint/70">
                {t('watch.endOfPage')}
              </p>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
