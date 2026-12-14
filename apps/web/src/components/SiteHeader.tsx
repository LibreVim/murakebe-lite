import { ArrowLeft, History, Settings } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { LanguageMenu } from '@/components/LanguageMenu';
import { MurakebeMark } from '@/components/MurakebeMark';
import { ThemeToggle } from '@/components/ThemeToggle';
import { cn } from '@/lib/utils';

export function Brand({ className }: { className?: string }) {
  const { t } = useTranslation();

  return (
    <Link
      to="/"
      aria-label={t('common.home')}
      className={cn('group flex shrink-0 items-center gap-2.5', className)}
    >
      <MurakebeMark
        variant="compact"
        size={18}
        className="transition-transform duration-700 group-hover:rotate-45"
      />
      <span className="font-serif text-[21px] font-medium leading-none tracking-[-0.025em] text-fg">
        murakebe
      </span>
    </Link>
  );
}

interface SiteHeaderProps {
  children?: ReactNode;
  back?: boolean;
  bordered?: boolean;
  className?: string;
}

export function SiteHeader({
  children,
  back = false,
  bordered = true,
  className,
}: SiteHeaderProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const onSettings = location.pathname === '/settings';
  const onHistory = location.pathname === '/history';

  const goBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  return (
    <header
      className={cn(
        'sticky top-0 z-40 w-full pt-[env(safe-area-inset-top)] transition-colors duration-300',
        bordered ? 'border-b border-line bg-bg/80 backdrop-blur-xl' : 'bg-transparent',
        className,
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <div className="flex shrink-0 items-center">
          {back ? (
            <button
              type="button"
              onClick={goBack}
              aria-label={t('common.back')}
              className="-ml-2 grid h-9 w-9 place-items-center rounded-full text-muted transition-colors hover:bg-surface hover:text-fg"
            >
              <ArrowLeft size={18} strokeWidth={1.6} aria-hidden="true" />
            </button>
          ) : (
            <Brand />
          )}
        </div>

        {children ? (
          <div className="flex min-w-0 flex-1 justify-center px-0.5 sm:px-4">{children}</div>
        ) : null}

        <div className={cn('flex shrink-0 items-center gap-0.5', children ? '' : 'ml-auto')}>
          <ThemeToggle className="hidden sm:grid" />
          <LanguageMenu />

          <Link
            to="/history"
            aria-label={t('common.history')}
            title={t('common.history')}
            aria-current={onHistory ? 'page' : undefined}
            className={cn(
              'grid h-9 w-9 place-items-center rounded-full border border-transparent transition-colors duration-200',
              onHistory
                ? 'border-gold/35 bg-gold/10 text-gold-bright'
                : 'text-muted hover:border-line hover:bg-surface/70 hover:text-gold',
            )}
          >
            <History size={16} strokeWidth={1.5} aria-hidden="true" />
          </Link>

          <Link
            to={onSettings ? '/' : '/settings'}
            aria-label={t('common.settings')}
            title={t('common.settings')}
            aria-current={onSettings ? 'page' : undefined}
            className={cn(
              'grid h-9 w-9 place-items-center rounded-full border border-transparent transition-colors duration-200',
              onSettings
                ? 'border-gold/35 bg-gold/10 text-gold-bright'
                : 'text-muted hover:border-line hover:bg-surface/70 hover:text-gold',
            )}
          >
            <Settings size={16} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}
