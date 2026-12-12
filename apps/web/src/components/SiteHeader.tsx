import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { StarMark } from '@/components/StarMark';
import { ThemeToggle } from '@/components/ThemeToggle';
import { cn } from '@/lib/utils';

export function Brand({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      aria-label="mihrab home"
      className={cn('group flex shrink-0 items-center gap-2.5', className)}
    >
      <StarMark
        size={13}
        className="text-gold transition-transform duration-500 group-hover:rotate-45"
      />
      <span className="font-serif text-[21px] font-medium leading-none tracking-[-0.025em] text-fg">
        mihrab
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
  const navigate = useNavigate();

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
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
        <div className="flex shrink-0 items-center">
          {back ? (
            <button
              type="button"
              onClick={goBack}
              aria-label="Go back"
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

        <div className={cn('flex shrink-0 items-center', children ? '' : 'ml-auto')}>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
