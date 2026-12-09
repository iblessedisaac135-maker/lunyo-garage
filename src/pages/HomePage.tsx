import { ArrowRight, MapPin, MessageCircle, Phone } from 'lucide-react';
import { Hero } from '../components/Hero';
import { SafeImage } from '../components/SafeImage';
import { PageLink } from '../context/NavigationContext';
import {
  ABOUT_IMAGE,
  GALLERY_ITEMS,
  GARAGE_INFO,
  GalleryItem,
  SERVICES_LIST,
  WHY_CHOOSE_US,
} from '../data/garageData';

interface HomePageProps {
  onOpenMapModal: () => void;
  onSelectService: (serviceTitle: string) => void;
  onInspectGalleryItem: (item: GalleryItem) => void;
}

export function HomePage({
  onOpenMapModal,
  onSelectService,
  onInspectGalleryItem,
}: HomePageProps) {
  const featuredServices = SERVICES_LIST.slice(0, 3);
  const galleryPreview = GALLERY_ITEMS.filter((item) => !item.isTypographicSlot).slice(0, 3);

  return (
    <>
      <Hero onOpenMapModal={onOpenMapModal} />

      {/* Corporate Overview & Why Choose Us */}
      <section className="border-t border-white/10 bg-[#101014] py-20 lg:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="lg:col-span-5">
              <div className="relative h-full min-h-[300px] overflow-hidden rounded-lg border border-[#D4AF37]/25 bg-[#09090B]">
                <SafeImage
                  src={ABOUT_IMAGE}
                  alt="Ugandan mechanics inspecting a vehicle engine bay at Entebbe Central Garage"
                  className="h-full w-full object-cover"
                  fallbackTitle="Entebbe Central Garage Workshop"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#09090B]/90 via-transparent to-transparent"
                />
                <div className="absolute right-0 bottom-0 left-0 p-5">
                  <p className="text-xs font-medium text-[#D4AF37]">Entebbe Workshop</p>
                  <p className="mt-1 text-sm font-medium text-[#F5F3EE]">
                    {GARAGE_INFO.verifiedLocation}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-center lg:col-span-7">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="h-px w-8 bg-[#D4AF37]/70" />
                <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                  Why Choose Entebbe Central Garage
                </p>
              </div>
              <h2
                className="mt-3 font-display text-3xl font-bold tracking-tight text-[#F5F3EE] sm:text-4xl"
                style={{ textWrap: 'balance' }}
              >
                Built Around Clear Diagnostics &amp; Honest Workmanship
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#D6D3CD]">
                Serving motorists around Entebbe and Kampala from {GARAGE_INFO.verifiedLocation},
                our workshop combines hands-on mechanical skill with transparent communication
                before any repair begins.
              </p>

              {/* 4-Pillar Why Choose Us Grid */}
              <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {WHY_CHOOSE_US.map((pillar) => (
                  <div
                    key={pillar.index}
                    className="rounded-lg border border-white/10 bg-[#0B0B0E] p-5 transition-colors duration-200 hover:border-[#D4AF37]/45"
                  >
                    <span className="font-mono text-xs font-medium tabular-nums text-[#D4AF37]">
                      {pillar.index}
                    </span>
                    <h3 className="mt-2 text-sm font-semibold text-[#F5F3EE]">{pillar.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#A8A29E]">
                      {pillar.description}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <PageLink
                  to="/about"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#09090B] whitespace-nowrap transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#E5C158] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
                >
                  <span>About Entebbe Central Garage</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </PageLink>

                <button
                  type="button"
                  onClick={onOpenMapModal}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-white/15 px-5 py-2.5 text-sm font-medium text-[#F5F3EE] whitespace-nowrap transition-colors hover:border-[#D4AF37]/60 hover:text-[#D4AF37] cursor-pointer"
                >
                  <MapPin className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                  <span>Directions Near Barracks</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Services Overview */}
      <section className="border-t border-white/10 bg-[#09090B] py-20 lg:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-8 sm:flex-row sm:items-end">
            <div>
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="h-px w-8 bg-[#D4AF37]/70" />
                <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                  Our Services
                </p>
              </div>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#F5F3EE] sm:text-4xl">
                Core Workshop Capabilities
              </h2>
            </div>

            <PageLink
              to="/services"
              className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-[#D4AF37] whitespace-nowrap transition-colors hover:text-[#E5C158]"
            >
              <span>View All 6 Services</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </PageLink>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {featuredServices.map((service) => (
              <article
                key={service.id}
                className="group relative flex flex-col justify-between overflow-hidden rounded-lg border border-white/10 bg-[#111115] p-7 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D4AF37]/60"
              >
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-[#D4AF37]/50 via-transparent to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                />
                <div>
                  <span className="font-mono text-sm font-medium tabular-nums text-[#D4AF37]">
                    {service.index}
                  </span>
                  <h3 className="mt-3 text-lg font-semibold text-[#F5F3EE] transition-colors group-hover:text-[#D4AF37]">
                    {service.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#D6D3CD]">{service.summary}</p>
                  <ul className="mt-5 space-y-1.5 border-t border-white/10 pt-4 text-xs text-[#A8A29E]">
                    {service.scope.map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <span aria-hidden="true" className="text-[#D4AF37]">
                          ·
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-2">
                  <button
                    type="button"
                    onClick={() => onSelectService(service.title)}
                    className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-[#D4AF37] transition-colors hover:text-[#E5C158] cursor-pointer"
                  >
                    <span>Inquire About Service</span>
                    <ArrowRight
                      className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Gallery Overview */}
      <section className="border-t border-white/10 bg-[#101014] py-20 lg:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-8 sm:flex-row sm:items-end">
            <div>
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="h-px w-8 bg-[#D4AF37]/70" />
                <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                  Workshop Gallery
                </p>
              </div>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#F5F3EE] sm:text-4xl">
                Inside Our Service Bays
              </h2>
            </div>

            <PageLink
              to="/gallery"
              className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-[#D4AF37] whitespace-nowrap transition-colors hover:text-[#E5C158]"
            >
              <span>Open Full Gallery</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </PageLink>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {galleryPreview.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onInspectGalleryItem(item)}
                className="group relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-white/10 bg-[#09090B] text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D4AF37]/60 focus-visible:outline-2 focus-visible:outline-[#D4AF37] cursor-pointer"
              >
                <SafeImage
                  src={item.image}
                  alt={item.title}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  fallbackTitle={item.title}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#09090B]/95 via-[#09090B]/35 to-transparent"
                />
                <div className="absolute right-0 bottom-0 left-0 p-5">
                  <p className="text-xs font-medium text-[#D4AF37]">{item.category}</p>
                  <h3 className="mt-1 text-base font-semibold text-[#F5F3EE]">{item.title}</h3>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Corporate Booking & WhatsApp Conversion Band */}
      <section className="border-t border-[#D4AF37]/25 bg-gradient-to-b from-[#11100C] to-[#09090B] py-18 lg:py-22">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-4 sm:px-6 lg:flex-row lg:items-center lg:px-8">
          <div className="max-w-2xl">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-px w-8 bg-[#D4AF37]/70" />
              <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                Book an Inspection
              </p>
            </div>
            <h2 className="mt-3 font-display text-2xl font-bold text-[#F5F3EE] sm:text-3xl">
              Speak Directly With the Entebbe Central Garage Desk
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#D6D3CD]">
              Reach us at {GARAGE_INFO.verifiedLocation} by telephone, WhatsApp, or through our
              service inquiry form.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <PageLink
              to="/contact"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#09090B] whitespace-nowrap transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#E5C158]"
            >
              <span>Contact Us</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </PageLink>
            <a
              href={GARAGE_INFO.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-md border border-[#D4AF37]/50 px-5 py-2.5 text-sm font-semibold text-[#D4AF37] whitespace-nowrap transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#D4AF37] hover:text-[#09090B]"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>Book on WhatsApp</span>
            </a>
            <a
              href={GARAGE_INFO.phoneHref}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-md border border-white/15 px-5 py-2.5 text-sm font-semibold text-[#F5F3EE] whitespace-nowrap transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37]"
            >
              <Phone className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <span className="font-mono tabular-nums">{GARAGE_INFO.phoneDisplay}</span>
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
