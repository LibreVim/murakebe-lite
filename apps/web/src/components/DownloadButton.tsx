import type { StreamQuality } from '@mihrab/shared';
import { Check, ChevronDown, Download } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { apiUrl } from '@/lib/native';
import { cn } from '@/lib/utils';

const FALLBACK_HEIGHTS = [1080, 720, 480, 360];

interface DownloadButtonProps {
  id: string;
  qualities: StreamQuality[];
}

export function DownloadButton({ id, qualities }: DownloadButtonProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [preparing, setPreparing] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);

  const heights = useMemo(() => {
    const available = qualities
      .map((quality) => quality.height)
      .filter((height) => Number.isFinite(height) && height > 0);
    const unique = [...new Set(available)].sort((a, b) => b - a);
    return unique.length > 0 ? unique : FALLBACK_HEIGHTS;
  }, [qualities]);

  const best = heights[0] ?? 1080;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  useEffect(() => {
    return () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    };
  }, []);

  const start = (height: number) => {
    setOpen(false);
    setPreparing(height);

    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.src = apiUrl(`/api/download/${encodeURIComponent(id)}?height=${height}`);
    document.body.appendChild(frame);
    window.setTimeout(() => frame.remove(), 120_000);

    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPreparing(null), 12_000);
  };

  return (
    <div ref={menuRef} className="relative flex items-stretch">
      <button
        type="button"
        onClick={() => start(best)}
        disabled={preparing != null}
        className="flex items-center gap-2 rounded-l-full border border-r-0 border-gold/35 px-3.5 py-2 text-[12px] font-medium text-gold-bright transition-colors hover:bg-gold/10 hover:text-fg disabled:opacity-60 sm:px-4"
      >
        <Download size={14} strokeWidth={1.8} aria-hidden="true" />
        <span>
          {preparing != null
            ? t('download.preparing', { height: preparing })
            : t('download.download')}
        </span>
        <span className="hidden text-[10.5px] text-gold/60 sm:inline">{best}p</span>
      </button>

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={t('download.chooseQuality')}
        aria-haspopup="menu"
        aria-expanded={open}
        className="grid w-8 place-items-center rounded-r-full border border-gold/35 text-gold-bright transition-colors hover:bg-gold/10 hover:text-fg"
      >
        <ChevronDown
          size={14}
          strokeWidth={1.9}
          aria-hidden="true"
          className={cn('transition-transform duration-200', open && 'rotate-180')}
        />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label={t('download.chooseQuality')}
          className="absolute right-0 top-full z-40 mt-2 w-40 overflow-hidden rounded-xl border border-line-strong bg-bg/95 py-1 shadow-[var(--shadow)] backdrop-blur"
        >
          <p className="px-3 py-1.5 text-[9px] font-medium uppercase tracking-[0.2em] text-faint">
            {t('download.menuTitle')}
          </p>
          {heights.map((height, index) => (
            <button
              key={height}
              type="button"
              role="menuitemradio"
              aria-checked={false}
              onClick={() => start(height)}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-[12px] text-muted transition-colors hover:bg-surface/70 hover:text-fg"
            >
              <span>{height}p</span>
              {index === 0 ? (
                <span className="text-[9.5px] uppercase tracking-wide text-gold/65">
                  {t('download.best')}
                </span>
              ) : preparing === height ? (
                <Check size={13} strokeWidth={2.2} className="text-gold" aria-hidden="true" />
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
