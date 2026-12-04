export interface ServiceItem {
  id: string;
  index: string;
  title: string;
  summary: string;
  scope: string[];
  featured?: boolean;
}

export type GalleryCategory =
  | 'Garage Exterior'
  | 'Mechanics Working'
  | 'Vehicles Being Repaired'
  | 'Garage Interior';

export interface GalleryItem {
  id: string;
  category: GalleryCategory;
  title: string;
  caption: string;
  image?: string;
  isTypographicSlot?: boolean;
}

export interface ServiceInquiry {
  referenceId: string;
  fullName: string;
  phone: string;
  email: string;
  vehicleDetails: string;
  serviceCategory: string;
  preferredDate: string;
  preferredTime: string;
  notes: string;
  submittedAtEAT: string;
}

export const GARAGE_INFO = {
  businessName: 'Lunyo Garage',
  verifiedLocation: 'Near Kambarage / Nyerere Barracks, Entebbe, Uganda',
  shortLocation: 'Entebbe, Uganda',
  landmark: 'Near Kambarage / Nyerere Barracks',
  timezoneLabel: 'EAT (UTC+3)',
  phoneDisplay: '+256760112076',
  phoneHref: 'tel:+256760112076',
  whatsappDisplay: '+256700587252',
  whatsappHref: 'https://wa.me/256700587252',
  emailDisplay: 'iblessedisaac135@gmail.com',
  emailHref: 'mailto:iblessedisaac135@gmail.com',
  googleMapsHref:
    'https://www.google.com/maps/search/?api=1&query=Lunyo+Garage+Near+Kambarage+Nyerere+Barracks+Entebbe+Uganda',
  openingHours: 'Mon – Sat, 8:00 AM – 6:00 PM EAT (UTC+3)',
  confirmationNote: 'To be confirmed by management',
} as const;

export interface SocialLinkItem {
  id: string;
  label: string;
  handle: string;
  href: string;
  isExternal: boolean;
}

export const SOCIAL_LINKS: SocialLinkItem[] = [
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    handle: '+256700587252',
    href: GARAGE_INFO.whatsappHref,
    isExternal: true,
  },
  {
    id: 'facebook',
    label: 'Facebook',
    handle: '@lunyogarage (To be confirmed)',
    href: 'https://facebook.com',
    isExternal: true,
  },
  {
    id: 'instagram',
    label: 'Instagram',
    handle: '@lunyogarage (To be confirmed)',
    href: 'https://instagram.com',
    isExternal: true,
  },
  {
    id: 'x',
    label: 'X (Twitter)',
    handle: '@lunyogarage (To be confirmed)',
    href: 'https://x.com',
    isExternal: true,
  },
];

// Replace these image paths with your authentic garage photographs when ready
export const HERO_IMAGE = '/src/assets/images/hero_lunyo_garage_1796115863519.jpg';
export const ABOUT_IMAGE = '/src/assets/images/about_workshop_precision_1796115864860.jpg';

export const SERVICES_LIST: ServiceItem[] = [
  {
    id: 'engine-diagnostics',
    index: '01.',
    title: 'Engine Diagnostics & Mechanical Repair',
    summary:
      'Systematic fault finding, engine servicing, cooling system checks, and core mechanical repairs tailored to passenger cars and SUVs.',
    scope: [
      'Electronic fault code scanning',
      'Engine tune-ups & belt checks',
      'Cooling & fuel system service',
    ],
    featured: true,
  },
  {
    id: 'preventive-maintenance',
    index: '02.',
    title: 'Scheduled Maintenance & Fluid Care',
    summary:
      'Routine servicing designed to protect engine longevity and catch wear early before it leads to roadside breakdowns.',
    scope: [
      'Engine oil & filter replacement',
      'Transmission & coolant checks',
      'Multi-point safety inspection',
    ],
  },
  {
    id: 'brakes-suspension',
    index: '03.',
    title: 'Brakes, Steering & Suspension',
    summary:
      'Inspection and replacement of worn braking and underbody components for dependable handling on Entebbe and highway roads.',
    scope: [
      'Brake pads, discs & fluid service',
      'Shock absorbers & bushings',
      'Steering & wheel alignment checks',
    ],
  },
  {
    id: 'auto-electrical',
    index: '04.',
    title: 'Auto Electrical & Air Conditioning',
    summary:
      'Electrical troubleshooting for starting, charging, lighting, and cabin climate comfort.',
    scope: [
      'Battery & alternator testing',
      'Starter & wiring fault repair',
      'AC inspection & refrigerant service',
    ],
  },
  {
    id: 'bodywork-paint',
    index: '05.',
    title: 'Bodywork & Paint Refinishing',
    summary:
      'Panel repair, dent restoration, and exterior refinishing assessed directly at the workshop prior to scheduling.',
    scope: [
      'Panel beating & dent correction',
      'Scratch & bumper restoration',
      'Color matching & surface finish',
    ],
  },
  {
    id: 'pre-trip-inspection',
    index: '06.',
    title: 'Pre-Trip & General Vehicle Inspection',
    summary:
      'Practical visual and mechanical checks before long journeys or seasonal upkeep, with clear findings shared upfront.',
    scope: [
      'Underbody & fluid leak check',
      'Tyre, lighting & wiper check',
      'Clear written service notes',
    ],
    featured: true,
  },
];

// Gallery slots prepared for authentic photographs across all four workshop categories
export const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: 'gal-exterior-main',
    category: 'Garage Exterior',
    title: 'Garage Exterior & Customer Approach',
    caption:
      'Exterior view and service bay entrance near Kambarage / Nyerere Barracks in Entebbe (ready for authentic exterior photo).',
    image: HERO_IMAGE,
  },
  {
    id: 'gal-mechanics-working',
    category: 'Mechanics Working',
    title: 'Mechanics Working at the Service Bench',
    caption:
      'Technicians carrying out hands-on inspection and engine bay diagnostics (ready for authentic mechanics photo).',
    image: ABOUT_IMAGE,
  },
  {
    id: 'gal-vehicle-diagnostics',
    category: 'Vehicles Being Repaired',
    title: 'Vehicle Engine & Fault Diagnostics',
    caption:
      'Active vehicle troubleshooting with diagnostic scanning tools (ready for authentic repair photo).',
    image: '/src/assets/images/gallery_diagnostics_1796115864763.jpg',
  },
  {
    id: 'gal-vehicle-brakes-repair',
    category: 'Vehicles Being Repaired',
    title: 'Brake & Suspension Servicing on Lift',
    caption:
      'Underbody brake, rotor, and suspension inspection during active repair (ready for authentic vehicle repair photo).',
    image: '/src/assets/images/gallery_brakes_wheel_1796115865055.jpg',
  },
  {
    id: 'gal-garage-interior',
    category: 'Garage Interior',
    title: 'Garage Interior & Service Bays',
    caption:
      'Interior workshop layout, service bays, and completed vehicle staging area (ready for authentic interior photo).',
    image: '/src/assets/images/gallery_exterior_finish_1796115865623.jpg',
  },
  {
    id: 'gal-walkin-note',
    category: 'Garage Exterior',
    title: 'Visit Lunyo Garage in Person',
    caption:
      'Find us near Kambarage / Nyerere Barracks, Entebbe, Uganda. Authentic garage photographs are updated directly by Lunyo Garage management.',
    isTypographicSlot: true,
  },
];
