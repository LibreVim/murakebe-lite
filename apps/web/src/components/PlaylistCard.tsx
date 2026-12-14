import type { ChannelPlaylist } from '@murakebe/shared';
import { ListVideo } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { StarMark } from '@/components/StarMark';

export function PlaylistCard({ playlist }: { playlist: ChannelPlaylist }) {
  const [failed, setFailed] = useState(false);

  return (
    <Link
      to={`/playlist/${encodeURIComponent(playlist.id)}`}
      className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/40"
    >
      <div className="relative aspect-video w-full overflow-hidden rounded-[10px] border border-line bg-surface-2 transition-colors duration-300 group-hover:border-gold/35">
        {!failed && playlist.thumbnail ? (
          <img
            src={playlist.thumbnail}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="grid h-full w-full place-items-center">
            <StarMark size={12} className="text-gold/40" />
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

        <span className="absolute left-2 top-2 grid h-6 w-6 place-items-center rounded bg-black/65 text-white/80 backdrop-blur-sm">
          <ListVideo size={13} strokeWidth={1.8} aria-hidden="true" />
        </span>

        {playlist.videoCountText ? (
          <span className="absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white/85">
            {playlist.videoCountText}
          </span>
        ) : null}
      </div>

      <p className="mt-2.5 line-clamp-2 text-[12.5px] font-medium leading-snug text-fg transition-colors group-hover:text-gold-bright sm:text-[13px]">
        {playlist.title}
      </p>
    </Link>
  );
}
