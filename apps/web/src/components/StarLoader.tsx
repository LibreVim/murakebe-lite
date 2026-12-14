import { useTranslation } from 'react-i18next';

import { MurakebeSpinner } from '@/components/MurakebeSpinner';
import { cn } from '@/lib/utils';

interface StarLoaderProps {
  label?: string;
  size?: number;
  className?: string;
}

export function StarLoader({ label, size = 28, className }: StarLoaderProps) {
  const { t } = useTranslation();

  return (
    <div role="status" className={cn('flex flex-col items-center gap-4', className)}>
      <MurakebeSpinner size={size} />
      {label ? <span className="eyebrow">{label}</span> : null}
      <span className="sr-only">{t('common.loading')}</span>
    </div>
  );
}
