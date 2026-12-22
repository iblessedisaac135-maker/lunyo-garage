import { useState } from 'react';
import { ArrowRight, Expand } from 'lucide-react';
import { PageLink } from '../context/NavigationContext';
import { GALLERY_ITEMS, GalleryCategory, GalleryItem } from '../data/garageData';
import { SafeImage } from './SafeImage';

interface GalleryProps {
  onInspectItem: (item: GalleryItem) => void;
}

const CATEGORIES: Array<'All' | GalleryCategory> = [
  'All',
  'Garage Exterior',
  'Mechanics Working',
  'Vehicles Being Repaired',
  'Garage Interior',
];

export function Gallery({ onInspectItem }: GalleryProps) {
  const [activeCategory, setActiveCategory] = useState<'All' | GalleryCategory>('All');

  const visibleItems =
    activeCategory === 'All'
      ? GALLERY_ITEMS
      : GALLERY_ITEMS.filter((item) => item.category === activeCategory);

  return (
    <section id="gallery" className="border-t border-white/10 bg-[#101014] py-20 lg:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Header + Filter Bar */}
        <div className="flex flex-col justify-between gap-6 border-b border-white/10 pb-10">
          <div className="max-w-2xl">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-px w-8 bg-[#D4AF37]/75" />
              <p className="text-xs font-medium tracking-wide text-[#D4AF37] sm:text-sm">
                Workshop Gallery
              </p>
            </div>
            <h2
              className="mt-3 font-display text-3xl font-bold tracking-tight text-[#F5F3EE] sm:text-4xl"
              style={{ textWrap: 'balance' }}
            >
              Inside the Workshop &amp; Service Bays
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#A8A29E]">
              Organized across four workshop sections—garage exterior, mechanics working, vehicles
              being repaired, and garage interior. Click any photograph to inspect it in detail.
            </p>
          </div>

          {/* Segmented Filter Controls */}
          <div
            role="group"
            aria-label="Filter gallery by category"
            className="inline-flex w-fit flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] p-1"
          >
            {CATEGORIES.map((category) => {
              const isSelected = activeCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setActiveCategory(category)}
                  className={`min-h-[40px] rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#D4AF37] ${
                    isSelected
                      ? 'bg-[#D4AF37] text-[#09090B]'
                      : 'text-[#D6D3CD] hover:text-[#F5F3EE]'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </div>

        {/* Gallery Grid */}
        <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => {
            if (item.isTypographicSlot) {
              return (
                <div
                  key={item.id}
                  className="flex aspect-[4/3] flex-col justify-between rounded-lg border border-[#D4AF37]/30 bg-gradient-to-br from-[#16140E] to-[#0B0B0D] p-7 transition-all duration-200 hover:border-[#D4AF37]/60"
                >
                  <div>
                    <p className="text-xs font-medium text-[#D4AF37]">{item.category}</p>
                    <h3 className="mt-2 font-display text-xl font-semibold text-[#F5F3EE]">
                      {item.title}
                    </h3>
                    <p className="mt-3 text-sm leading-relaxed text-[#D6D3CD]">{item.caption}</p>
                  </div>

                  <PageLink
                    to="/contact"
                    className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-[#D4AF37] transition-colors hover:text-[#E5C158]"
                  >
                    <span>Book an Inspection</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </PageLink>
                </div>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onInspectItem(item)}
                className="group relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-white/10 bg-[#09090B] text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D4AF37]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
              >
                <SafeImage
                  src={item.image}
                  alt={item.title}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  fallbackTitle={item.title}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#09090B]/95 via-[#09090B]/40 to-transparent"
                />

                <div className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-[#09090B]/85 text-[#D4AF37] opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                  <Expand className="h-4 w-4" aria-hidden="true" />
                </div>

                <div className="absolute right-0 bottom-0 left-0 p-5">
                  <p className="text-xs font-medium text-[#D4AF37]">{item.category}</p>
                  <h3 className="mt-1 text-base font-semibold text-[#F5F3EE]">{item.title}</h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#D6D3CD]">
                    {item.caption}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
