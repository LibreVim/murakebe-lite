import { Moon, Sun } from 'lucide-react';

import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggle } = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={cn(
        'group relative grid h-9 w-9 place-items-center rounded-full border border-transparent text-muted transition-colors duration-200 hover:border-line hover:bg-surface/70 hover:text-gold',
        className,
      )}
    >
      {theme === 'dark' ? (
        <Moon size={16} strokeWidth={1.5} aria-hidden="true" />
      ) : (
        <Sun size={16} strokeWidth={1.5} aria-hidden="true" />
      )}
    </button>
  );
}
