import { Check, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { youtubeWatchUrl } from '@/lib/links';
import { cn } from '@/lib/utils';

interface ShareButtonProps {
  /** YouTube video id, unless a full `url` is supplied. */
  id?: string;
  title: string;
  url?: string;
  className?: string;
}

export function ShareButton({ id, title, url, className }: ShareButtonProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    };
  }, []);

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt(t('common.share'), url);
      return;
    }
    setCopied(true);
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2200);
  };

  const share = async () => {
    const shareUrl = url ?? (id ? youtubeWatchUrl(id) : null);
    if (!shareUrl) return;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url: shareUrl });
        return;
      } catch (error) {
        // The user dismissed the sheet; anything else falls back to copying.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }

    await copy(shareUrl);
  };

  return (
    <button
      type="button"
      onClick={() => void share()}
      aria-label={t('common.share')}
      title={t('common.share')}
      className={cn(
        'flex items-center gap-1.5 rounded-full border border-line px-3 py-2 text-[12px] font-medium text-muted transition-colors hover:border-gold/35 hover:text-gold-bright',
        copied && 'border-gold/35 text-gold-bright',
        className,
      )}
    >
      {copied ? (
        <Check size={14} strokeWidth={2} aria-hidden="true" />
      ) : (
        <Share2 size={14} strokeWidth={1.8} aria-hidden="true" />
      )}
      <span className="hidden sm:inline">
        {copied ? t('common.linkCopied') : t('common.share')}
      </span>
    </button>
  );
}
