import aboutUgandanMechanicsImg from '../assets/images/about_ugandan_mechanics_1796807908565.jpg';
import ugandaToolingBenchImg from '../assets/images/uganda_tooling_bench_1797937676618.jpg';
import ugandaBrakesSuspensionImg from '../assets/images/uganda_brakes_suspension_1797937676222.jpg';
import galleryDiagnosticsImg from '../assets/images/gallery_diagnostics_1796115864763.jpg';
import ugandaHandoverFinishImg from '../assets/images/uganda_handover_finish_1797937678146.jpg';
import galleryUgandaRepairImg from '../assets/images/gallery_uganda_repair_1796807909972.jpg';
import ugandaExteriorForecourtImg from '../assets/images/uganda_exterior_forecourt_1797937676094.jpg';
import heroUgandaGarageImg from '../assets/images/hero_uganda_garage_1796807908487.jpg';

export const HERO_IMAGE = heroUgandaGarageImg;
export const ABOUT_IMAGE = aboutUgandanMechanicsImg;

export const GARAGE_INFO = {
  businessName: 'Entebbe Central Garage',
  shortLocation: 'Lunyo / Entebbe, Uganda',
  landmark: 'Near Kambarage / Nyerere Barracks',
  verifiedLocation: 'Lunyo, Entebbe (Near Kambarage / Nyerere Barracks), Uganda',
  phoneDisplay: '+256 772 418 920',
  phoneHref: 'tel:+256772418920',
  whatsappDisplay: '+256 772 418 920',
  whatsappHref: 'https://wa.me/256772418920',
  emailDisplay: 'desk@entebbecentralgarage.ug',
  emailHref: 'mailto:desk@entebbecentralgarage.ug',
  googleMapsHref:
    'https://www.google.com/maps/search/?api=1&query=Lunyo+Entebbe+Uganda+Nyerere+Barracks',
  openingHours: 'Mon–Sat · 08:00–18:30 EAT',
  timezoneLabel: 'EAT (UTC+3)',
  confirmationNote: 'Confirmed at Workshop Desk',
} as const;

export interface SocialLinkItem {
  id: string;
  label: string;
  handle: string;
  href: string;
}

export const SOCIAL_LINKS: SocialLinkItem[] = [
  {
    id: 'whatsapp',
    label: 'WhatsApp Desk',
    handle: '+256 772 418 920',
    href: 'https://wa.me/256772418920',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    handle: '@entebbecentralgarage',
    href: 'https://www.facebook.com/',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    handle: '@entebbecentralgarage',
    href: 'https://www.instagram.com/',
  },
  {
    id: 'maps',
    label: 'Google Maps',
    handle: 'Entebbe, Uganda',
    href: 'https://www.google.com/maps/search/?api=1&query=Lunyo+Entebbe+Uganda',
  },
];

export interface WhyChooseUsItem {
  index: string;
  title: string;
  description: string;
}

export const WHY_CHOOSE_US: WhyChooseUsItem[] = [
  {
    index: '01.',
    title: 'Clear Diagnostic Findings',
    description:
      'Every warning light, mechanical fault, or electrical issue is checked systematically before quoting repairs.',
  },
  {
    index: '02.',
    title: 'Approved Repair Scope',
    description:
      'We explain urgent repairs versus routine servicing upfront so nothing proceeds without your agreement.',
  },
  {
    index: '03.',
    title: 'Everyday & 4x4 Readiness',
    description:
      'Equipped for compact sedans, hybrid commuters, Toyota SUVs, and commercial pickups across Entebbe.',
  },
  {
    index: '04.',
    title: 'Direct Accountability',
    description:
      'Track your service inquiries, vehicles, and inspection notes directly with our workshop team.',
  },
];

export const MISSION_VISION = {
  mission: {
    label: 'Our Mission',
    title: 'Dependable, Transparent Mechanical Care for Entebbe Motorists',
    body: 'To inspect carefully, communicate honestly, and deliver lasting repairs that keep families, commuters, and organizations moving safely across Entebbe and Kampala.',
  },
  vision: {
    label: 'Our Vision',
    title: 'Entebbe’s Most Trusted Independent Service Workshop',
    body: 'To set the benchmark for organized diagnostics, documented maintenance history, and respectful customer care in Uganda’s automotive repair sector.',
  },
} as const;

export interface ServiceItem {
  id: string;
  index: string;
  title: string;
  summary: string;
  scope: string[];
  featured?: boolean;
}

export const SERVICES_LIST: ServiceItem[] = [
  {
    id: 'diagnostics',
    index: '01.',
    title: 'Computerized Engine & Electrical Diagnostics',
    summary:
      'Methodical fault-code scanning, live sensor testing, battery and alternator checks, and wiring inspections to pinpoint issues accurately before replacing parts.',
    scope: [
      'OBD-II fault scanning & live data',
      'Check-engine & ABS warning light tracing',
      'Battery, starter & charging system tests',
      'Ignition, fuel & airflow sensor checks',
    ],
    featured: true,
  },
  {
    id: 'maintenance',
    index: '02.',
    title: 'Scheduled Servicing & Preventive Maintenance',
    summary:
      'Routine oil and filter service, fluid top-ups, belt inspections, and multi-point safety checks tailored for Ugandan road and dust conditions.',
    scope: [
      'Engine oil & OEM filter replacement',
      'Transmission, coolant & brake fluid checks',
      'Spark plugs, air & cabin filter servicing',
      'Full 24-point roadworthiness check',
    ],
  },
  {
    id: 'brakes-suspension',
    index: '03.',
    title: 'Brakes, Suspension & Steering',
    summary:
      'Brake pad and rotor servicing, shock absorbers, bushings, ball joints, and steering rack repairs built for Entebbe and tarmac/murram roads.',
    scope: [
      'Brake pads, shoes & rotor machining',
      'Shock absorbers, struts & control arms',
      'Steering rack, tie rods & wheel bearings',
      'Handbrake & hydraulic line inspection',
    ],
  },
  {
    id: 'engine-cooling',
    index: '04.',
    title: 'Mechanical Repairs & Cooling Systems',
    summary:
      'Engine mechanical work, timing kits, gasket repairs, radiator servicing, water pumps, and overheating prevention.',
    scope: [
      'Radiator flush, hoses & thermostat care',
      'Timing belt & timing chain replacement',
      'Cylinder head, gaskets & mountings',
      'Clutch & drivetrain mechanical work',
    ],
  },
  {
    id: 'ac-comfort',
    index: '05.',
    title: 'Automotive AC & Cabin Cooling',
    summary:
      'Leak testing, compressor diagnostics, condenser cleaning, and refrigerant recharging for reliable cabin cooling in Lake Victoria humidity.',
    scope: [
      'AC pressure & leak detection',
      'Refrigerant recovery & recharge',
      'Compressor & cooling fan checks',
      'Blower motor & cabin airflow service',
    ],
  },
  {
    id: 'bodywork',
    index: '06.',
    title: 'Panel Beating, Bodywork & Finishing',
    summary:
      'Accident dent correction, bumper alignment, rust protection, and clean colour-matched paint refinishing.',
    scope: [
      'Panel alignment & dent restoration',
      'Bumper repair & trim refitting',
      'Surface prep & colour-matched spraying',
      'Headlamp polishing & exterior finishing',
    ],
  },
];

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
  image: string;
  isTypographicSlot?: boolean;
}

export const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: 'bay-overview',
    category: 'Garage Interior',
    title: 'Main Service Bay & SUV Reception',
    caption:
      'Covered, well-lit indoor inspection bays in Lunyo, Entebbe equipped for passenger sedans and 4x4 SUVs.',
    image: heroUgandaGarageImg,
  },
  {
    id: 'engine-inspection',
    category: 'Mechanics Working',
    title: 'Hands-On Engine Bay Inspection',
    caption:
      'Mechanics inspecting cooling lines, intake components, and wiring harnesses before confirming repair estimates.',
    image: aboutUgandanMechanicsImg,
  },
  {
    id: 'diagnostics-bay',
    category: 'Vehicles Being Repaired',
    title: 'Diagnostic Scan & Electrical Check',
    caption:
      'Electronic control module testing and charging-circuit verification prior to parts replacement.',
    image: galleryDiagnosticsImg,
  },
  {
    id: 'brakes-hub-service',
    category: 'Vehicles Being Repaired',
    title: 'Brake Caliper & Suspension Inspection',
    caption:
      'Careful inspection of brake rotors, pads, shock absorbers, and wheel hubs for reliable stopping power on Ugandan roads.',
    image: ugandaBrakesSuspensionImg,
  },
  {
    id: 'mechanical-overhaul',
    category: 'Mechanics Working',
    title: 'Undercarriage & Drivetrain Repair',
    caption:
      'Careful mechanical servicing backed by clean tooling and clear repair documentation.',
    image: galleryUgandaRepairImg,
  },
  {
    id: 'workshop-precision',
    category: 'Garage Interior',
    title: 'Organized Tooling & Servicing Bench',
    caption:
      'Structured workshop bays keeping calibrated tools, multimeters, and disassembled components neatly organized.',
    image: ugandaToolingBenchImg,
  },
  {
    id: 'exterior-yard',
    category: 'Garage Exterior',
    title: 'Customer Intake & Forecourt Access',
    caption:
      'Spacious paved forecourt near Kambarage / Nyerere Barracks in Entebbe for easy drop-off and collection.',
    image: ugandaExteriorForecourtImg,
  },
  {
    id: 'exterior-finish',
    category: 'Garage Exterior',
    title: 'Post-Service Exterior Handover',
    caption:
      'Completed vehicles inspected and prepared for customer handover at our Entebbe workshop bay.',
    image: ugandaHandoverFinishImg,
  },
  {
    id: 'workshop-cta-slot',
    category: 'Garage Exterior',
    title: 'Visit Entebbe Central Garage',
    caption:
      'Open Monday to Saturday, 08:00–18:30 EAT. Book ahead online or speak directly with our workshop desk.',
    image: heroUgandaGarageImg,
    isTypographicSlot: true,
  },
];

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
