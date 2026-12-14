import { cn } from '@/lib/utils';

interface ArchProps {
  className?: string;
  strokeWidth?: number;
}

/**
 * A single-line pointed arch, drawn after the murakebe niche.
 * Intentionally spare: one hairline, no inner ornament.
 */
export function Arch({ className, strokeWidth = 1.25 }: ArchProps) {
  return (
    <svg
      viewBox="0 0 320 480"
      fill="none"
      aria-hidden="true"
      preserveAspectRatio="none"
      className={cn('pointer-events-none', className)}
    >
      <path
        d="M40 470V244C40 148 101 62 160 26C219 62 280 148 280 244V470"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        vectorEffect="non-scaling-stroke"
        strokeLinecap="square"
      />
    </svg>
  );
}
