export interface CampusZone {
  id: string;
  name: string;
  shortName: string;
  lat: number;
  lng: number;
  code: string;
  hint: string;
}

export const IITB_CENTER: [number, number] = [19.1334, 72.9133];

export const IITB_ZONES: CampusZone[] = [
  {
    id: 'lhc',
    name: 'Lecture Hall Complex (LHC)',
    shortName: 'LHC',
    lat: 19.1306,
    lng: 72.9173,
    code: 'Z-01',
    hint: 'Workshops & tech talks',
  },
  {
    id: 'convocation',
    name: 'Convocation Hall',
    shortName: 'Convo Hall',
    lat: 19.1319,
    lng: 72.9163,
    code: 'Z-02',
    hint: 'Main stage & keynotes',
  },
  {
    id: 'vmcc',
    name: 'VMCC Convention Centre',
    shortName: 'VMCC',
    lat: 19.1325,
    lng: 72.9174,
    code: 'Z-03',
    hint: 'Hackathons & summits',
  },
  {
    id: 'main_bldg',
    name: 'Main Building / Infinity Corridor',
    shortName: 'Main Bldg',
    lat: 19.1326,
    lng: 72.9154,
    code: 'Z-04',
    hint: 'Exhibitions & central hub',
  },
  {
    id: 'kresit',
    name: 'KReSIT / CSE Dept',
    shortName: 'KReSIT',
    lat: 19.1308,
    lng: 72.9158,
    code: 'Z-05',
    hint: 'CS & dev labs',
  },
  {
    id: 'som',
    name: 'SJMSOM Auditorium',
    shortName: 'SOM',
    lat: 19.1315,
    lng: 72.9186,
    code: 'Z-06',
    hint: 'Startup & product tracks',
  },
  {
    id: 'food_court',
    name: 'Gulmohar / Food Court',
    shortName: 'Gulmohar',
    lat: 19.1338,
    lng: 72.9143,
    code: 'Z-07',
    hint: 'Chai, coffee & meetups',
  },
  {
    id: 'sac',
    name: 'SAC / Gymkhana Ground',
    shortName: 'Gymkhana',
    lat: 19.1354,
    lng: 72.9117,
    code: 'Z-08',
    hint: 'Robowars & open arena',
  },
];

export const DESIGNATION_PRESETS = [
  'Student',
  'Software Engineer',
  'Founder',
  'Designer',
  'Researcher',
  'Intern',
] as const;

export const WORKSHOP_OPTIONS = [
  'Full Stack Dev',
  'AI / ML',
  'Cybersecurity',
  'Web3 / Cloud',
  'Robotics / IoT',
  'Startup / Product',
  'Techfest Visitor',
] as const;

export const QUICK_PINGS = [
  'Chai at Gulmohar in 10 mins?',
  'Great meeting you at Techfest!',
  'Near LHC right now — catch up?',
  'Let’s stay in touch after the workshop.',
] as const;

export interface PrivateProfile {
  id: string;
  pass_serial: string;
  connect_code?: string; // ONLY present on own profile
  name: string;
  designation: string;
  college: string;
  workshop: string;
  why_here: string;
  photo_data: string;
  social_url: string;
  zone_id: string;
  lat: number | null;
  lng: number | null;
  share_location: boolean;
  last_seen: number;
  created_at: number;
  connection_count: number;
  met_zone_id?: string;
  met_at?: number;
}

export interface ScanPreview {
  pass_serial: string;
  name: string;
  designation: string;
  college: string;
  workshop: string;
  why_here: string;
  photo_data: string;
  zone_id: string;
}

export interface GraphEdge {
  user_a: string;
  user_b: string;
  met_zone_id: string;
  created_at: number;
}

export interface PingItem {
  id: number;
  from_user_id: string;
  to_user_id: string;
  from_name: string;
  to_name: string;
  message: string;
  zone_id: string;
  created_at: number;
}

export function getZoneById(zoneId: string): CampusZone {
  return IITB_ZONES.find((z) => z.id === zoneId) ?? IITB_ZONES[0];
}

export function formatTimeAgo(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'LIVE';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}M AGO`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}H AGO`;
  return `${Math.floor(hrs / 24)}D AGO`;
}
