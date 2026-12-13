import { Check, Languages } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LOCALES } from '@/i18n/registry';
import { useLanguage } from '@/i18n/useLanguage';
import { cn } from '@/lib/utils';

export function LanguageMenu({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { language, languages, setLanguage } = useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={t('language.label')}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-9 items-center gap-1.5 rounded-full border border-transparent px-2 text-muted transition-colors duration-200 hover:border-line hover:bg-surface/70 hover:text-gold"
      >
        <Languages size={16} strokeWidth={1.5} aria-hidden="true" />
        <span className="hidden text-[10.5px] font-medium uppercase tracking-[0.14em] sm:inline">
          {language}
        </span>
      </button>

      {open ? (
        <div
          role="menu"
          aria-label={t('language.label')}
          className="absolute right-0 top-full z-50 mt-2 w-44 overflow-hidden rounded-xl border border-line-strong bg-bg/95 py-1 shadow-[var(--shadow)] backdrop-blur"
        >
          {languages.map((code) => {
            const meta = LOCALES[code];
            const active = code === language;
            return (
              <button
                key={code}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setLanguage(code);
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12.5px] transition-colors hover:bg-surface/70',
                  active ? 'text-gold-bright' : 'text-muted hover:text-fg',
                )}
              >
                <span>{meta.endonym}</span>
                <span className="flex items-center gap-2">
                  <span className="text-[9.5px] uppercase tracking-[0.16em] text-faint">
                    {meta.code}
                  </span>
                  {active ? <Check size={13} strokeWidth={2.2} aria-hidden="true" /> : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
