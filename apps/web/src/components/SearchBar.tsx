import { Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn, isEditableTarget } from '@/lib/utils';

interface SearchBarProps {
  value?: string;
  onSubmit: (query: string) => void;
  autoFocus?: boolean;
  compact?: boolean;
  showShortcut?: boolean;
  className?: string;
  placeholder?: string;
}

function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
}

export function SearchBar({
  value: controlledValue,
  onSubmit,
  autoFocus = false,
  compact = false,
  showShortcut = true,
  className,
  placeholder,
}: SearchBarProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState(controlledValue ?? '');
  const label = placeholder ?? t('common.search');
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  useEffect(() => {
    if (controlledValue !== undefined) setValue(controlledValue);
  }, [controlledValue]);

  useEffect(() => {
    if (!autoFocus) return;
    const media = window.matchMedia('(pointer: fine)');
    if (media.matches) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    if (!showShortcut) return;

    const onKeyDown = (event: KeyboardEvent) => {
      const finePointer = window.matchMedia('(pointer: fine)').matches;
      if (!finePointer || isEditableTarget(event.target)) return;

      const isK = event.key.toLowerCase() === 'k';
      if ((event.metaKey || event.ctrlKey) && isK) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }

      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showShortcut]);

  const submit = () => {
    const query = value.trim();
    if (!query) {
      inputRef.current?.focus();
      return;
    }
    onSubmit(query);
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className={cn(
        'group relative flex w-full items-center rounded-full border border-gold/25 bg-surface/75 backdrop-blur-md transition-all duration-200',
        'focus-within:border-gold/60 focus-within:bg-surface-2 focus-within:shadow-[0_0_0_4px_var(--gold-soft)]',
        compact ? 'h-10 gap-2 pl-3.5 pr-2' : 'h-14 gap-3 pl-5 pr-3',
        className,
      )}
    >
      <Search
        size={compact ? 15 : 18}
        strokeWidth={1.6}
        className={cn(
          'shrink-0 text-muted transition-colors duration-200 group-focus-within:text-gold',
          compact ? 'ml-0.5' : '',
        )}
        aria-hidden="true"
      />
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <input
        ref={inputRef}
        id={inputId}
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder={label}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && value) {
            event.preventDefault();
            setValue('');
          }
        }}
        className={cn(
          'peer min-w-0 flex-1 appearance-none bg-transparent text-fg outline-none placeholder:text-faint',
          compact ? 'text-[13.5px]' : 'text-[15px]',
          '[&::-webkit-search-cancel-button]:hidden',
        )}
      />

      {value ? (
        <button
          type="button"
          onClick={() => {
            setValue('');
            inputRef.current?.focus();
          }}
          aria-label={t('common.clearSearch')}
          className={cn(
            'grid shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-fg',
            compact ? 'h-6 w-6' : 'h-8 w-8',
          )}
        >
          <X size={compact ? 13 : 15} strokeWidth={1.8} aria-hidden="true" />
        </button>
      ) : showShortcut ? (
        <kbd
          className={cn(
            'hidden shrink-0 select-none items-center gap-0.5 rounded-md border border-line bg-bg/50 px-1.5 py-0.5 font-sans text-[10px] font-medium tracking-wide text-faint sm:inline-flex',
            compact ? 'mr-0.5' : '',
          )}
        >
          {isApplePlatform() ? '⌘K' : 'Ctrl K'}
        </kbd>
      ) : null}
    </form>
  );
}
