import type { ChannelPage as ChannelPageData, SearchResult } from '@murakebe/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';

import { ChannelRowSkeleton } from '@/components/ChannelRow';
import { GirihPattern } from '@/components/GirihPattern';
import { LoadMore } from '@/components/LoadMore';
import { Notice } from '@/components/Notice';
import { PlaylistCard } from '@/components/PlaylistCard';
import { SearchBar } from '@/components/SearchBar';
import { SiteHeader } from '@/components/SiteHeader';
import { StarMark } from '@/components/StarMark';
import { VideoRow } from '@/components/VideoRow';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { api, shouldRetry } from '@/lib/api';
import { translateError } from '@/lib/errors';
import { searchTarget } from '@/lib/links';
import { cn, uniqueById } from '@/lib/utils';

const SKELETON_KEYS = ['one', 'two', 'three', 'four', 'five'];

type ChannelTab = 'videos' | 'shorts' | 'posts' | 'playlists';

interface ChannelFeedPage {
  /** Present on the first page only; later pages reuse it. */
  channel: ChannelPageData | null;
  videos: SearchResult[];
  continuation: string | null;
}

export function ChannelPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [tab, setTab] = useState<ChannelTab>('videos');

  const channelQuery = useInfiniteQuery({
    queryKey: ['channel', id],
    queryFn: async ({ pageParam }): Promise<ChannelFeedPage> => {
      if (pageParam) {
        const page = await api.channelVideos(id, pageParam);
        return { channel: null, videos: page.videos, continuation: page.continuation };
      }
      const first = await api.channel(id);
      return { channel: first, videos: first.videos, continuation: first.videosContinuation };
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.continuation,
    enabled: id.length > 0,
    staleTime: 10 * 60 * 1000,
    retry: shouldRetry,
  });

  const pages = channelQuery.data?.pages ?? [];
  const channel = pages[0]?.channel ?? null;
  const videos = uniqueById(pages.flatMap((page) => page.videos)).map((video) =>
    video.channel.name === '' && channel
      ? {
          ...video,
          channel: { id: channel.id, name: channel.name, avatar: channel.avatar },
        }
      : video,
  );
  useDocumentTitle(channel ? `${channel.name} — murakebe` : 'murakebe');

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset scroll on a new channel
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  const runSearch = (query: string) => {
    navigate(searchTarget(query));
  };

  const tabs: Array<{ value: ChannelTab; label: string; count: number }> = [
    {
      value: 'videos',
      label: t('channel.videos'),
      count: videos.length,
    },
    ...(channel && channel.shorts.length > 0
      ? [
          {
            value: 'shorts' as const,
            label: t('channel.shorts'),
            count: channel.shorts.length,
          },
        ]
      : []),
    ...(channel && channel.posts.length > 0
      ? [
          {
            value: 'posts' as const,
            label: t('channel.posts'),
            count: channel.posts.length,
          },
        ]
      : []),
    ...(channel && channel.playlists.length > 0
      ? [
          {
            value: 'playlists' as const,
            label: t('channel.playlists'),
            count: channel.playlists.length,
          },
        ]
      : []),
  ];

  // Some channels (and the on-device server before it supports playlists) send
  // none. Do not offer an empty tab strip.
  const showTabs =
    (channel?.playlists.length ?? 0) > 0 ||
    (channel?.shorts.length ?? 0) > 0 ||
    (channel?.posts.length ?? 0) > 0;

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
        {channelQuery.isError ? (
          <Notice
            eyebrow={t('channel.unavailableEyebrow')}
            title={t('channel.unavailableTitle')}
            message={translateError(t, channelQuery.error)}
            action={
              <button type="button" className="btn-gold" onClick={() => channelQuery.refetch()}>
                {t('common.tryAgain')}
              </button>
            }
          />
        ) : channelQuery.isPending ? (
          <div role="status" aria-busy="true" aria-label={t('channel.loading')} className="pt-8">
            <div className="flex items-center gap-4">
              <div className="skeleton h-20 w-20 rounded-full" />
              <div className="space-y-2">
                <div className="skeleton h-5 w-48 rounded-sm" />
                <div className="skeleton h-3 w-32 rounded-sm" />
              </div>
            </div>
            <div className="mt-10 divide-y divide-line">
              {SKELETON_KEYS.map((key) => (
                <ChannelRowSkeleton key={key} />
              ))}
            </div>
          </div>
        ) : channel ? (
          <>
            <header className="relative mt-6 overflow-hidden rounded-[18px] border border-line bg-surface/35">
              {channel.banner ? (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-cover bg-center opacity-20 blur-2xl"
                  style={{ backgroundImage: `url(${channel.banner})` }}
                />
              ) : null}

              <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-7">
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border border-gold/30 bg-surface-2 sm:h-24 sm:w-24">
                  {channel.avatar ? (
                    <img src={channel.avatar} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full w-full place-items-center">
                      <StarMark size={16} className="text-gold/45" />
                    </div>
                  )}
                </div>

                <div className="min-w-0">
                  <p className="eyebrow">{t('channel.eyebrow')}</p>
                  <h1 className="mt-1.5 font-serif text-[25px] leading-tight tracking-[-0.01em] text-fg sm:text-[30px]">
                    {channel.name}
                  </h1>
                  <p className="mt-2 text-[11.5px] tracking-wide text-faint sm:text-[12px]">
                    {[channel.handle, channel.subscribersText, channel.videosText]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              </div>

              {channel.description ? (
                <p className="relative max-w-3xl whitespace-pre-wrap px-5 pb-6 text-[12.5px] leading-relaxed text-muted/85 sm:px-7">
                  {channel.description}
                </p>
              ) : null}
            </header>

            <div className="flex flex-wrap items-end justify-between gap-3 pb-4 pt-9">
              {showTabs ? (
                <div
                  role="tablist"
                  aria-label={t('channel.eyebrow')}
                  className="inline-flex rounded-full border border-line bg-surface/55 p-0.5"
                >
                  {tabs.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      role="tab"
                      aria-selected={tab === item.value}
                      onClick={() => setTab(item.value)}
                      className={cn(
                        'flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-medium tracking-wide transition-colors duration-200',
                        tab === item.value
                          ? 'bg-gold/90 text-[#0b0f14]'
                          : 'text-muted hover:text-fg',
                      )}
                    >
                      {item.label}
                      <span
                        className={cn(
                          'text-[10px] tabular-nums',
                          tab === item.value ? 'text-[#0b0f14]/65' : 'text-faint',
                        )}
                      >
                        {item.count}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="eyebrow">{t('channel.videos')}</p>
              )}
            </div>

            <div className="relative h-px w-full bg-line">
              <StarMark
                size={7}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-bg text-gold/70 [box-shadow:0_0_0_4px_var(--bg)]"
              />
            </div>

            {tab === 'playlists' && channel.playlists.length > 0 ? (
              <>
                <div className="grid grid-cols-2 gap-x-4 gap-y-6 py-6 sm:grid-cols-3 sm:gap-x-5">
                  {channel.playlists.map((playlist) => (
                    <PlaylistCard key={playlist.id} playlist={playlist} />
                  ))}
                </div>
                <div className="flex items-center justify-center gap-3 py-10 text-[9px] font-medium uppercase tracking-[0.26em] text-faint/75">
                  <StarMark size={4} className="text-gold/45" />
                  <span>{t('channel.playlistCount', { count: channel.playlists.length })}</span>
                  <StarMark size={4} className="text-gold/45" />
                </div>
              </>
            ) : tab === 'shorts' ? (
              <>
                <div className="grid grid-cols-2 gap-x-3 gap-y-6 py-6 sm:grid-cols-3 md:grid-cols-4">
                  {channel.shorts.map((short) => (
                    <button
                      key={short.id}
                      type="button"
                      onClick={() => navigate(`/watch/${encodeURIComponent(short.id)}`)}
                      className="group text-left"
                    >
                      <div className="relative aspect-[9/16] overflow-hidden rounded-[12px] border border-line bg-surface-2">
                        {short.thumbnail ? (
                          <img
                            src={short.thumbnail}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="grid h-full w-full place-items-center">
                            <StarMark size={14} className="text-gold/40" />
                          </div>
                        )}
                        <span className="absolute bottom-2 left-2 rounded-full bg-black/65 px-2 py-0.5 text-[9px] font-medium uppercase tracking-wider text-white/80">
                          {t('channel.shorts')}
                        </span>
                      </div>
                      <p className="mt-2 line-clamp-2 text-[12.5px] leading-snug text-fg/90">
                        {short.title}
                      </p>
                      {short.viewsText ? (
                        <p className="mt-0.5 text-[10.5px] text-faint">{short.viewsText}</p>
                      ) : null}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-center gap-3 py-8 text-[9px] font-medium uppercase tracking-[0.26em] text-faint/75">
                  <StarMark size={4} className="text-gold/45" />
                  <span>{t('channel.shorts')}</span>
                  <StarMark size={4} className="text-gold/45" />
                </div>
              </>
            ) : tab === 'posts' ? (
              <div className="space-y-4 py-6">
                {channel.posts.map((post) => (
                  <article
                    key={post.id}
                    className="overflow-hidden rounded-[14px] border border-line bg-surface/35"
                  >
                    <div className="px-4 pt-3.5">
                      <div className="flex items-center justify-between gap-3 text-[10.5px] tracking-wide text-faint">
                        <span>{post.publishedText ?? ''}</span>
                        {post.likesText ? <span>♥ {post.likesText}</span> : null}
                      </div>
                      {post.text ? (
                        <p className="mt-2 whitespace-pre-wrap text-[12.5px] leading-relaxed text-muted">
                          {post.text}
                        </p>
                      ) : null}
                    </div>
                    {post.thumbnail ? (
                      <img
                        src={post.thumbnail}
                        alt=""
                        loading="lazy"
                        className="mt-3 max-h-80 w-full object-cover"
                      />
                    ) : null}
                    <div className="pb-2" />
                  </article>
                ))}
              </div>
            ) : videos.length === 0 ? (
              <Notice
                eyebrow={t('channel.emptyEyebrow')}
                title={t('channel.emptyTitle')}
                message={t('channel.emptyMessage')}
                action={
                  <button type="button" className="btn-gold" onClick={() => navigate('/')}>
                    {t('common.backToNiche')}
                  </button>
                }
              />
            ) : (
              <>
                <div className="divide-y divide-line">
                  {videos.map((video) => (
                    <VideoRow key={video.id} result={video} />
                  ))}
                </div>
                {channelQuery.hasNextPage ? (
                  <LoadMore
                    loading={channelQuery.isFetchingNextPage}
                    failed={channelQuery.isFetchNextPageError}
                    onClick={() => void channelQuery.fetchNextPage()}
                  />
                ) : (
                  <div className="flex items-center justify-center gap-3 py-12 text-[9px] font-medium uppercase tracking-[0.26em] text-faint/75">
                    <StarMark size={4} className="text-gold/45" />
                    <span>{t('channel.endOfVideos')}</span>
                    <StarMark size={4} className="text-gold/45" />
                  </div>
                )}
              </>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
