import { MARK_PATHS } from '@/components/MurakebeMark';
import { cn } from '@/lib/utils';

/**
 * The frame turns, the play stays still. A spinning play mark reads as a bug;
 * a rotating star around a fixed centre reads as a quiet wait.
 */
export function MurakebeSpinner({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 96 96"
      width={size}
      height={size}
      aria-hidden="true"
      className={cn('shrink-0', className)}
      shapeRendering="geometricPrecision"
    >
      <g className="animate-mark-spin">
        <path
          d={MARK_PATHS.FRAME}
          fill="var(--mark-petal)"
          stroke="var(--mark-gold)"
          strokeWidth={3.5}
          strokeLinejoin="round"
        />
      </g>
      <path
        d={MARK_PATHS.INNER}
        fill="var(--mark-navy)"
        stroke="var(--mark-gold)"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <path
        d={MARK_PATHS.PLAY}
        fill="var(--mark-play)"
        stroke="var(--mark-play)"
        strokeWidth={4}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
