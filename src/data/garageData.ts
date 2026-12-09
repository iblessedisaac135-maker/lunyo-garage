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
  businessName: 'Entebbe Central Garage',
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
    'https://www.google.com/maps/search/?api=1&query=Entebbe+Central+Garage+Near+Kambarage+Nyerere+Barracks+Entebbe+Uganda',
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
    handle: '@entebbecentralgarage (To be confirmed)',
    href: 'https://facebook.com',
    isExternal: true,
  },
  {
    id: 'instagram',
    label: 'Instagram',
    handle: '@entebbecentralgarage (To be confirmed)',
    href: 'https://instagram.com',
    isExternal: true,
  },
  {
    id: 'x',
    label: 'X (Twitter)',
    handle: '@entebbecentralgarage (To be confirmed)',
    href: 'https://x.com',
    isExternal: true,
  },
];

// Authentic Ugandan/East African workshop photography + preserved suitable garage visuals
export const HERO_IMAGE = '/src/assets/images/hero_uganda_garage_1796807908487.jpg';
export const ABOUT_IMAGE = '/src/assets/images/about_ugandan_mechanics_1796807908565.jpg';

export interface WhyChooseItem {
  index: string;
  title: string;
  description: string;
}

export const WHY_CHOOSE_US: WhyChooseItem[] = [
  {
    index: '01.',
    title: 'Inspection-First Diagnostics',
    description:
      'Every vehicle receives a practical fault check and clear explanation of findings before repair work proceeds.',
  },
  {
    index: '02.',
    title: 'Entebbe & Highway Readiness',
    description:
      'Servicing tailored to passenger cars, 4x4 SUVs, and commercial pickups operating across Entebbe and Kampala.',
  },
  {
    index: '03.',
    title: 'Direct Workshop Desk Access',
    description:
      'Speak straight with the team by telephone, WhatsApp, or in person—no call-center layers or unclear handoffs.',
  },
  {
    index: '04.',
    title: 'Accessible Entebbe Location',
    description:
      'Conveniently situated near Kambarage / Nyerere Barracks, Entebbe, Uganda for scheduled maintenance or urgent checks.',
  },
];

export const MISSION_VISION = {
  mission: {
    label: 'Our Mission',
    title: 'Reliable, Transparent Vehicle Care',
    body: 'To keep motorists across Entebbe safe on the road through accurate diagnostics, careful mechanical servicing, and straightforward communication at every step.',
  },
  vision: {
    label: 'Our Vision',
    title: 'A Trusted Workshop Standard in Entebbe',
    body: 'To be the garage motorists and fleet owners around Entebbe rely on first for honest advice, dependable workmanship, and organized vehicle handover.',
  },
} as const;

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
      'Ugandan workshop technician inspecting pickup brake assembly and underbody suspension on a hydraulic lift.',
    image: '/src/assets/images/gallery_uganda_repair_1796807909972.jpg',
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
    title: 'Visit Entebbe Central Garage in Person',
    caption:
      'Find us near Kambarage / Nyerere Barracks, Entebbe, Uganda. Authentic garage photographs are updated directly by Entebbe Central Garage management.',
    isTypographicSlot: true,
  },
];
