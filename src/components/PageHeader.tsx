import { ChevronRight } from 'lucide-react';
import { PageLink } from '../context/NavigationContext';

interface PageHeaderProps {
  eyebrow: string;
  title: string;
  description: string;
  currentPageLabel: string;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  currentPageLabel,
}: PageHeaderProps) {
  return (
    <section className="relative overflow-hidden border-b border-white/10 bg-[#0D0D11] pt-28 pb-14 lg:pt-32 lg:pb-16">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-[#D4AF37]/[0.05] to-transparent"
      />
      <div className="ecg-reveal relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Clean Breadcrumb */}
        <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 text-xs text-[#A8A29E]">
          <PageLink
            to="/"
            className="transition-colors duration-150 hover:text-[#D4AF37] focus-visible:outline-2 focus-visible:outline-[#D4AF37]"
          >
            Home
          </PageLink>
          <ChevronRight className="h-3.5 w-3.5 text-[#D4AF37]/60" aria-hidden="true" />
          <span className="font-medium text-[#D4AF37]" aria-current="page">
            {currentPageLabel}
          </span>
        </nav>

        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="h-px w-8 bg-[#D4AF37]/75" />
          <p className="text-xs font-medium tracking-wide text-[#D4AF37] sm:text-sm">{eyebrow}</p>
        </div>

        <h1
          className="mt-3.5 max-w-3xl font-display font-bold tracking-tight text-[#F5F3EE]"
          style={{
            fontSize: 'clamp(1.95rem, 3.6vw, 3.1rem)',
            lineHeight: 1.15,
            textWrap: 'balance',
          }}
        >
          {title}
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#D6D3CD]">
          {description}
        </p>
      </div>
    </section>
  );
}
