import type { SVGProps } from 'react';

interface StarMarkProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  size?: number;
}

/**
 * An eight-pointed star (hatem), drawn with long points so the mark still
 * reads as a star at small sizes. Used as the brand mark, bullets and dividers.
 */
export function StarMark({ size = 12, className, ...props }: StarMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      className={className}
      shapeRendering="geometricPrecision"
      {...props}
    >
      <path d="M12 1.6 13.75 8.1 19.3 4.7 15.9 10.25 22.4 12 15.9 13.75 19.3 19.3 13.75 15.9 12 22.4 10.25 15.9 4.7 19.3 8.1 13.75 1.6 12 8.1 10.25 4.7 4.7 10.25 8.1Z" />
    </svg>
  );
}
