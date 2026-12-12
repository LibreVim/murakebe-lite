import { StarMark } from '@/components/StarMark';
import { cn } from '@/lib/utils';

interface StarLoaderProps {
  label?: string;
  size?: number;
  className?: string;
}

export function StarLoader({ label, size = 22, className }: StarLoaderProps) {
  return (
    <div role="status" className={cn('flex flex-col items-center gap-4', className)}>
      <StarMark size={size} className="animate-star-spin text-gold" />
      {label ? <span className="eyebrow">{label}</span> : null}
      <span className="sr-only">Loading</span>
    </div>
  );
}
