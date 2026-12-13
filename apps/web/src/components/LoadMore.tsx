import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';

interface LoadMoreProps {
  loading: boolean;
  failed: boolean;
  onClick: () => void;
  className?: string;
}

/**
 * Pagination is explicit: one quiet button at the end of the list. No infinite
 * scroll, no "you might also like" tail.
 */
export function LoadMore({ loading, failed, onClick, className }: LoadMoreProps) {
  const { t } = useTranslation();

  return (
    <div className={cn('flex flex-col items-center gap-2.5 py-9', className)}>
      {failed ? <p className="text-[11.5px] text-danger">{t('errors.load_more_failed')}</p> : null}
      <button
        type="button"
        onClick={onClick}
        disabled={loading}
        className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-[11.5px] font-medium tracking-wide text-muted transition-colors hover:border-gold/35 hover:text-gold-bright disabled:cursor-wait disabled:opacity-60"
      >
        {failed ? (
          <RefreshCw size={12} strokeWidth={1.9} aria-hidden="true" />
        ) : (
          <span className="h-1 w-1 rounded-full bg-gold/70" aria-hidden="true" />
        )}
        {loading ? t('common.loadingMore') : failed ? t('common.tryAgain') : t('common.loadMore')}
      </button>
    </div>
  );
}
