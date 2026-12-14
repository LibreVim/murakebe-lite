import { BookOpen, Cpu, ExternalLink, Info, Scale } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { GirihPattern } from '@/components/GirihPattern';
import { SearchBar } from '@/components/SearchBar';
import { SiteHeader } from '@/components/SiteHeader';
import { StarMark } from '@/components/StarMark';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { searchTarget } from '@/lib/links';

const SOURCES = [
  { key: 'sourceTerms', href: 'https://www.youtube.com/t/terms' },
  { key: 'sourceCreators', href: 'https://www.youtube.com/creators/' },
  { key: 'sourceHow', href: 'https://www.youtube.com/howyoutubeworks/' },
] as const;

export function WhyCleanPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  useDocumentTitle(`${t('whyClean.title')} — murakebe`);

  const runSearch = (query: string) => {
    navigate(searchTarget(query));
  };

  const sections = [
    { icon: Cpu, title: t('whyClean.technicalTitle'), body: t('whyClean.technicalBody') },
    { icon: Scale, title: t('whyClean.legalTitle'), body: t('whyClean.legalBody') },
    { icon: BookOpen, title: t('whyClean.religiousTitle'), body: t('whyClean.religiousBody') },
  ];

  return (
    <div className="relative flex min-h-svh flex-col">
      <GirihPattern />
      <SiteHeader back>
        <SearchBar onSubmit={runSearch} compact className="max-w-[520px]" />
      </SiteHeader>

      <main className="relative mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        <div className="flex items-center gap-2.5">
          <p className="eyebrow">{t('whyClean.eyebrow')}</p>
          <StarMark size={5} className="text-gold/50" />
        </div>
        <h1 className="mt-2.5 font-serif text-[32px] leading-[1.1] tracking-[-0.02em] text-fg sm:text-[42px]">
          {t('whyClean.title')}
        </h1>
        <p className="mt-4 max-w-xl text-[13px] leading-relaxed text-muted sm:text-[13.5px]">
          {t('whyClean.intro')}
        </p>

        <div className="relative mt-8 h-px w-full bg-line">
          <StarMark
            size={7}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-bg text-gold/70 [box-shadow:0_0_0_4px_var(--bg)]"
          />
        </div>

        <div className="mt-8 space-y-8">
          {sections.map((section, index) => (
            <section key={section.title} className="flex gap-4">
              <div className="pt-0.5">
                <section.icon
                  size={17}
                  strokeWidth={1.6}
                  className="text-gold/75"
                  aria-hidden="true"
                />
              </div>
              <div className="min-w-0">
                <h2 className="flex items-baseline gap-2 text-[15px] font-semibold tracking-[-0.005em] text-fg">
                  <span className="text-[10px] font-medium tabular-nums text-faint/80">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  {section.title}
                </h2>
                <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
                  {section.body}
                </p>
              </div>
            </section>
          ))}
        </div>

        <div className="mt-9 flex gap-3 rounded-[12px] border border-gold/25 bg-gold/[0.045] p-4 sm:p-5">
          <Info
            size={16}
            strokeWidth={1.7}
            className="mt-0.5 shrink-0 text-gold/80"
            aria-hidden="true"
          />
          <p className="text-[12.5px] leading-relaxed text-muted">{t('whyClean.scholarNote')}</p>
        </div>

        <section className="mt-10">
          <h2 className="eyebrow">{t('whyClean.sourcesTitle')}</h2>
          <ul className="mt-3 divide-y divide-line">
            {SOURCES.map((source) => (
              <li key={source.key}>
                <a
                  href={source.href}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="group flex items-center gap-2 py-3 text-[12.5px] text-muted transition-colors hover:text-gold-bright"
                >
                  {t(`whyClean.${source.key}`)}
                  <ExternalLink
                    size={12}
                    strokeWidth={1.8}
                    className="text-faint transition-colors group-hover:text-gold/70"
                    aria-hidden="true"
                  />
                </a>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-8 text-[11.5px] leading-relaxed text-faint">{t('whyClean.footer')}</p>

        <div className="mt-9">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
            className="btn-gold inline-flex"
          >
            {t('whyClean.back')}
          </button>
        </div>
      </main>
    </div>
  );
}
