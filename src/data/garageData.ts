export interface ServiceItem {
  id: string;
  index: string;
  title: string;
  summary: string;
  scope: string[];
  featured?: boolean;
}

export interface GalleryItem {
  id: string;
  category: 'Workshop' | 'Mechanical' | 'Exterior';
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
  verifiedLocation: 'Lunyo, Entebbe, Uganda — near Kambarage Nyere Barracks',
  shortLocation: 'Lunyo, Entebbe, Uganda',
  landmark: 'Near Kambarage Nyere Barracks',
  timezoneLabel: 'EAT (UTC+3)',
  phoneDisplay: '+256 700 000 000',
  phoneHref: 'tel:+256700000000',
  whatsappHref: 'https://wa.me/256700000000',
  emailDisplay: 'contact@lunyogarage.ug',
  emailHref: 'mailto:contact@lunyogarage.ug',
  openingHours: 'Mon – Sat, 8:00 AM – 6:00 PM EAT (UTC+3)',
  confirmationNote: 'To be confirmed by management',
} as const;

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

export const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: 'gal-workshop-bay',
    category: 'Workshop',
    title: 'Main Service Bay Architecture',
    caption: 'Organized work bays prepared for diagnostics, lifts, and clean inspection workflows.',
    image: HERO_IMAGE,
  },
  {
    id: 'gal-engine-inspection',
    category: 'Mechanical',
    title: 'Direct Technician Engine Inspection',
    caption: 'Hands-on mechanical assessment and organized hand tools at the service bench.',
    image: ABOUT_IMAGE,
  },
  {
    id: 'gal-obd-diagnostics',
    category: 'Mechanical',
    title: 'Electronic Fault Scanning',
    caption: 'Diagnostic scanning and engine bay sensor verification during troubleshooting.',
    image: '/src/assets/images/gallery_diagnostics_1796115864763.jpg',
  },
  {
    id: 'gal-brake-suspension',
    category: 'Mechanical',
    title: 'Brake & Suspension Assembly Check',
    caption: 'Underbody lift inspection covering rotors, calipers, shocks, and hub components.',
    image: '/src/assets/images/gallery_brakes_wheel_1796115865055.jpg',
  },
  {
    id: 'gal-exterior-finish',
    category: 'Exterior',
    title: 'Completed Vehicle Presentation',
    caption: 'Clean finished vehicles staged inside the bay prior to customer handover.',
    image: '/src/assets/images/gallery_exterior_finish_1796115865623.jpg',
  },
  {
    id: 'gal-walkin-note',
    category: 'Workshop',
    title: 'Visit Lunyo Garage in Person',
    caption:
      'Official workshop photographs from Lunyo, Entebbe are updated by management. Drive in near Kambarage Nyere Barracks for an in-person inspection.',
    isTypographicSlot: true,
  },
];
