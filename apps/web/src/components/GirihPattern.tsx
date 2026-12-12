import { cn } from '@/lib/utils';

/**
 * A restrained girih lattice: one eight-pointed star per tile, connected by
 * hairlines. Kept at a few percent opacity so it reads as texture, not decor.
 */
export function GirihPattern({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none fixed inset-0 -z-10 text-gold opacity-[0.045]',
        '[mask-image:radial-gradient(ellipse_at_50%_45%,black_35%,transparent_88%)]',
        className,
      )}
    >
      <svg width="100%" height="100%" role="presentation">
        <title>Girih lattice</title>
        <defs>
          <pattern id="girih-lattice" width="160" height="160" patternUnits="userSpaceOnUse">
            <g fill="none" stroke="currentColor" strokeWidth="1">
              <rect x="62" y="62" width="36" height="36" />
              <rect x="62" y="62" width="36" height="36" transform="rotate(45 80 80)" />
              <path d="M0 80h44M116 80h44M80 0v44M80 116v44" />
              <path d="M18 18l18 18M142 18l-18 18M18 142l18-18M142 142l-18-18" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#girih-lattice)" />
      </svg>
    </div>
  );
}
