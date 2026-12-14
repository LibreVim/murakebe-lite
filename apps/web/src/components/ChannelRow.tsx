import type { ChannelSummary } from '@murakebe/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { StarMark } from '@/components/StarMark';

export function ChannelRow({ channel }: { channel: ChannelSummary }) {
  const { t } = useTranslation();
  const [avatarFailed, setAvatarFailed] = useState(false);

  return (
    <Link
      to={`/channel/${encodeURIComponent(channel.id)}`}
      className="group -mx-2 flex items-start gap-4 rounded-xl px-2 py-5 transition-colors duration-200 hover:bg-surface/45 focus-visible:bg-surface/45 sm:-mx-3 sm:gap-5 sm:px-3"
    >
      <div className="relative mt-0.5 h-16 w-16 shrink-0 overflow-hidden rounded-full border border-gold/25 bg-surface-2 sm:h-[74px] sm:w-[74px]">
        {!avatarFailed && channel.avatar ? (
          <img
            src={channel.avatar}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setAvatarFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="grid h-full w-full place-items-center">
            <StarMark size={14} className="text-gold/45" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-fg transition-colors group-hover:text-gold-bright sm:text-[16px]">
            {channel.name}
          </h2>
          <span className="text-[11.5px] text-faint">
            {[channel.handle, channel.subscribersText, channel.videosText]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>

        {channel.description ? (
          <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-muted/85">
            {channel.description}
          </p>
        ) : null}

        <p className="mt-2 text-[10px] font-medium uppercase tracking-[0.2em] text-gold/55">
          {t('common.openChannel')}
        </p>
      </div>
    </Link>
  );
}

export function ChannelRowSkeleton() {
  return (
    <div className="flex items-start gap-4 py-5">
      <div className="skeleton h-16 w-16 shrink-0 rounded-full sm:h-[74px] sm:w-[74px]" />
      <div className="flex-1 space-y-2 pt-1">
        <div className="skeleton h-4 w-44 rounded-sm" />
        <div className="skeleton h-3 w-32 rounded-sm" />
        <div className="skeleton h-3 w-full max-w-md rounded-sm" />
      </div>
    </div>
  );
}
