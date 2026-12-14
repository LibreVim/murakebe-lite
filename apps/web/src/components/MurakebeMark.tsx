import type { SVGProps } from 'react';

import { cn } from '@/lib/utils';

/**
 * The eight-pointed star emblem: a cream star frame, a lapis star nested
 * between its points, and the play mark at the centre.
 *
 * Two sizes exist because the frame turns to mush below ~28px:
 * `full` for empty states, loaders and the big play button; `compact`
 * (one star + play) for headers, badges and favicons.
 */
const FRAME =
  'M48,3 L57.95,23.98 L79.82,16.18 L72.02,38.05 L93,48 L72.02,57.95 L79.82,79.82 L57.95,72.02 L48,93 L38.05,72.02 L16.18,79.82 L23.98,57.95 L3,48 L23.98,38.05 L16.18,16.18 L38.05,23.98 Z';
const INNER =
  'M57.76,24.44 L56.84,39.16 L71.56,38.24 L60.5,48 L71.56,57.76 L56.84,56.84 L57.76,71.56 L48,60.5 L38.24,71.56 L39.16,56.84 L24.44,57.76 L35.5,48 L24.44,38.24 L39.16,39.16 L38.24,24.44 L48,35.5 Z';
const COMPACT =
  'M48,3 L55.65,29.52 L79.82,16.18 L66.48,40.35 L93,48 L66.48,55.65 L79.82,79.82 L55.65,66.48 L48,93 L40.35,66.48 L16.18,79.82 L29.52,55.65 L3,48 L29.52,40.35 L16.18,16.18 L40.35,29.52 Z';
const PLAY = 'M42 37 L58 48 L42 59 Z';

export const MARK_PATHS = { FRAME, INNER, COMPACT, PLAY };

interface MurakebeMarkProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height' | 'title'> {
  size?: number;
  variant?: 'full' | 'compact';
  /** Decorative by default. Pass a title only when the mark carries meaning. */
  title?: string;
}

export function MurakebeMark({
  size = 32,
  variant = 'full',
  title,
  className,
  ...props
}: MurakebeMarkProps) {
  return (
    <svg
      viewBox="0 0 96 96"
      width={size}
      height={size}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      className={cn('shrink-0', className)}
      shapeRendering="geometricPrecision"
      {...props}
    >
      <title>{title ?? 'murakebe'}</title>

      {variant === 'full' ? (
        <>
          <path
            d={FRAME}
            fill="var(--mark-petal)"
            stroke="var(--mark-gold)"
            strokeWidth={3.5}
            strokeLinejoin="round"
          />
          <path
            d={INNER}
            fill="var(--mark-navy)"
            stroke="var(--mark-gold)"
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </>
      ) : (
        <path
          d={COMPACT}
          fill="var(--mark-navy)"
          stroke="var(--mark-gold)"
          strokeWidth={4}
          strokeLinejoin="round"
        />
      )}

      <path
        d={PLAY}
        fill="var(--mark-play)"
        stroke="var(--mark-play)"
        strokeWidth={4}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
