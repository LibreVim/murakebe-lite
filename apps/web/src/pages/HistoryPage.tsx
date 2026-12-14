import { History as HistoryIcon, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';

import { GirihPattern } from '@/components/GirihPattern';
import { Notice } from '@/components/Notice';
import { SiteHeader } from '@/components/SiteHeader';
import { StarMark } from '@/components/StarMark';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useLanguage } from '@/i18n/useLanguage';
import { clearHistory, type HistoryEntry, removeHistoryEntry, useHistory } from '@/lib/history';
import { cn, formatClock } from '@/lib/utils';

type Bucket = 'today' | 'yesterday' | 'earlier';

const BUCKET_ORDER: Bucket[] = ['today', 'yesterday', 'earlier'];

function dayBucket(timestamp: number): Bucket {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const today = startOfToday.getTime();
  if (timestamp >= today) return 'today';
  if (timestamp >= today - 24 * 60 * 60 * 1000) return 'yesterday';
  return 'earlier';
}

function HistoryRow({
  entry,
  locale,
  onRemove,
}: {
  entry: HistoryEntry;
  locale: string;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const duration = entry.durationSeconds ?? 0;
  const progress = duration > 0 ? Math.min(1, entry.positionSeconds / duration) : 0;
  const resumable =
    entry.positionSeconds >= 10 && (duration === 0 || entry.positionSeconds < duration - 15);
  const bucket = dayBucket(entry.watchedAt);
  const watchedText = new Intl.DateTimeFormat(locale, {
    ...(bucket === 'today'
      ? { hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short' }),
  }).format(new Date(entry.watchedAt));

  return (
    <div className="group flex items-center gap-3 py-3.5 sm:gap-4">
      <Link
        to={`/watch/${encodeURIComponent(entry.id)}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/40 sm:gap-4"
      >
        <div className="relative aspect-video w-[104px] shrink-0 overflow-hidden rounded-[8px] border border-line bg-surface-2 transition-colors group-hover:border-gold/35 sm:w-[152px]">
          {entry.thumbnail ? (
            <img
              src={entry.thumbnail}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="grid h-full w-full place-items-center">
              <StarMark size={10} className="text-gold/45" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[13.5px] font-medium leading-snug text-fg transition-colors group-hover:text-gold-bright sm:text-[14px]">
            {entry.title}
          </p>
          <p className="mt-1 truncate text-[11.5px] text-muted">{entry.channelName}</p>
          <div className="mt-1.5 flex items-center gap-2 text-[10.5px] tracking-wide text-faint">
            <span>{watchedText}</span>
            {resumable ? (
              <>
                <StarMark size={4} className="text-gold/50" />
                <span className="text-gold/80">
                  {t('history.resumeAt', { time: formatClock(entry.positionSeconds) })}
                </span>
              </>
            ) : null}
          </div>
          {duration > 0 ? (
            <div className="mt-2 h-[2px] w-full max-w-[220px] overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-gold/80"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          ) : null}
        </div>
      </Link>

      <button
        type="button"
        onClick={onRemove}
        aria-label={t('history.remove')}
        title={t('history.remove')}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-surface hover:text-danger"
      >
        <Trash2 size={15} strokeWidth={1.7} aria-hidden="true" />
      </button>
    </div>
  );
}

export function HistoryPage() {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const entries = useHistory();

  useDocumentTitle(`${t('history.title')} — murakebe`);

  const groups = BUCKET_ORDER.map((bucket) => ({
    bucket,
    entries: entries.filter((entry) => dayBucket(entry.watchedAt) === bucket),
  })).filter((group) => group.entries.length > 0);

  const clear = () => {
    if (window.confirm(t('history.clearConfirm'))) clearHistory();
  };

  return (
    <div className="relative flex min-h-svh flex-col">
      <GirihPattern />
      <SiteHeader back />

      <main className="relative mx-auto w-full max-w-3xl flex-1 px-4 pb-14 pt-8 sm:px-6 sm:pt-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">{t('history.eyebrow')}</p>
            <h1 className="mt-2 font-serif text-[34px] leading-none tracking-[-0.02em] text-fg sm:text-[40px]">
              {t('history.title')}
            </h1>
            <p className="mt-3 max-w-md text-[12.5px] leading-relaxed text-muted">
              {t('history.intro')}
            </p>
          </div>

          {entries.length > 0 ? (
            <button
              type="button"
              onClick={clear}
              className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[11.5px] text-muted transition-colors hover:border-danger/40 hover:text-danger"
            >
              <Trash2 size={13} strokeWidth={1.7} aria-hidden="true" />
              {t('history.clearAll')}
            </button>
          ) : null}
        </div>

        <div className="relative mt-8 h-px w-full bg-line">
          <StarMark
            size={7}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-bg text-gold/70 [box-shadow:0_0_0_4px_var(--bg)]"
          />
        </div>

        {entries.length === 0 ? (
          <Notice
            eyebrow={t('history.eyebrow')}
            title={t('history.emptyTitle')}
            message={t('history.emptyMessage')}
            action={
              <button type="button" className="btn-gold" onClick={() => navigate('/')}>
                {t('common.backToNiche')}
              </button>
            }
          />
        ) : (
          <div className="mt-2">
            {groups.map((group) => (
              <section key={group.bucket} className="mt-6 first:mt-3">
                <div className="mb-1 flex items-center gap-2">
                  <HistoryIcon
                    size={12}
                    strokeWidth={1.7}
                    className="text-gold/70"
                    aria-hidden="true"
                  />
                  <p className="eyebrow text-[9px]">{t(`history.${group.bucket}`)}</p>
                </div>
                <div className="divide-y divide-line">
                  {group.entries.map((entry) => (
                    <HistoryRow
                      key={entry.id}
                      entry={entry}
                      locale={language}
                      onRemove={() => removeHistoryEntry(entry.id)}
                    />
                  ))}
                </div>
              </section>
            ))}

            <div
              className={cn(
                'flex items-center justify-center gap-3 py-12 text-[9px] font-medium uppercase tracking-[0.26em] text-faint/75',
              )}
            >
              <StarMark size={4} className="text-gold/45" />
              <span>{t('history.watched')}</span>
              <StarMark size={4} className="text-gold/45" />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
