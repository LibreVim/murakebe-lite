import { Megaphone, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { MurakebeMark } from '@/components/MurakebeMark';

interface PlaybackChoiceProps {
  thumbnail: string | null;
  title: string;
  onClean: () => void;
  onAds: () => void;
}

/**
 * Shown before every video. The choice is deliberately not remembered: it is
 * the one decision the app asks the viewer to make for themselves each time.
 */
export function PlaybackChoice({ thumbnail, title, onClean, onAds }: PlaybackChoiceProps) {
  const { t } = useTranslation();

  return (
    <div className="relative overflow-hidden rounded-[14px] border border-gold/25 bg-[#070a0e]">
      {thumbnail ? (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center opacity-[0.22] blur-2xl"
          style={{ backgroundImage: `url(${thumbnail})` }}
        />
      ) : null}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(7,10,14,0.35),rgba(7,10,14,0.86))]"
      />

      <div className="relative flex flex-col items-center px-5 py-10 text-center sm:px-8 sm:py-14">
        <MurakebeMark size={54} className="opacity-90" />
        <p className="eyebrow mt-6">{t('playback.eyebrow')}</p>
        <h2 className="mt-2 max-w-lg font-serif text-[24px] font-medium leading-tight text-white/95 sm:text-[30px]">
          {t('playback.title')}
        </h2>
        <p className="mt-2.5 max-w-md text-[12.5px] leading-relaxed text-white/55">
          {t('playback.message')}
        </p>
        <p className="mt-3 line-clamp-1 max-w-lg text-[11.5px] text-white/35">{title}</p>

        <div className="mt-7 grid w-full max-w-xl gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={onClean}
            className="group flex items-start gap-3 rounded-[12px] border border-gold/45 bg-gold/90 px-4 py-3.5 text-left text-[#0b0f14] transition-colors duration-200 hover:border-gold hover:bg-gold"
          >
            <Play
              size={17}
              strokeWidth={2}
              aria-hidden="true"
              className="mt-0.5 shrink-0"
              fill="currentColor"
            />
            <span className="min-w-0">
              <span className="block text-[13.5px] font-semibold leading-tight">
                {t('playback.clean')}
              </span>
              <span className="mt-1 block text-[11px] leading-snug text-[#0b0f14]/70">
                {t('playback.cleanHint')}
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={onAds}
            className="group flex items-start gap-3 rounded-[12px] border border-white/15 bg-white/[0.04] px-4 py-3.5 text-left text-white/90 transition-colors duration-200 hover:border-gold/40 hover:bg-white/[0.08]"
          >
            <Megaphone
              size={17}
              strokeWidth={1.8}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-gold-bright"
            />
            <span className="min-w-0">
              <span className="block text-[13.5px] font-semibold leading-tight">
                {t('playback.ads')}
              </span>
              <span className="mt-1 block text-[11px] leading-snug text-white/50">
                {t('playback.adsHint')}
              </span>
            </span>
          </button>
        </div>

        <p className="mt-5 max-w-md text-[11px] leading-relaxed text-white/40">
          {t('playback.riskNote')}{' '}
          <Link
            to="/why-clean"
            className="font-medium text-gold-bright/90 underline decoration-gold/40 underline-offset-2 transition-colors hover:text-gold-bright"
          >
            {t('playback.why')}
          </Link>
        </p>
      </div>
    </div>
  );
}
