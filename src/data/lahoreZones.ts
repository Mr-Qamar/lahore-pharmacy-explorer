// Lahore Zone Definitions with real approximate polygon boundaries
// Coordinates are [longitude, latitude] pairs for GeoJSON compatibility

import type { LahoreZoneDefinition } from '../types';

export const LAHORE_ZONES: LahoreZoneDefinition[] = [
  {
    id: 'purana_lahore',
    name: 'Purana Lahore (Walled City)',
    description: 'Androon Lahore, 13 Gates, Bhati, Lohari, Shah Alam, Delhi Gate, Data Darbar, Gawalmandi',
    color: '#f59e0b',
    center: { lat: 31.5810, lng: 74.3170 },
    polygon: [
      [74.303, 31.568], [74.331, 31.568], [74.333, 31.584],
      [74.326, 31.594], [74.306, 31.594], [74.301, 31.580],
      [74.303, 31.568],
    ],
  },
  {
    id: 'central_lahore',
    name: 'Central Lahore',
    description: 'Mall Road, Mayo, Ganga Ram, Mozang, Shimla Pahari, Lawrence Rd, Garhi Shahu',
    color: '#8b5cf6',
    center: { lat: 31.5580, lng: 74.3250 },
    polygon: [
      [74.295, 31.540], [74.335, 31.540], [74.348, 31.565],
      [74.340, 31.595], [74.310, 31.605], [74.288, 31.570],
      [74.295, 31.540],
    ],
  },
  {
    id: 'gulberg',
    name: 'Gulberg (I, II, III)',
    description: 'Gulberg I–III, Main Boulevard, MM Alam Road, Liberty Market, Main Market',
    color: '#3b82f6',
    center: { lat: 31.5200, lng: 74.3480 },
    polygon: [
      [74.322, 31.500],
      [74.368, 31.500],
      [74.372, 31.528],
      [74.360, 31.545],
      [74.332, 31.545],
      [74.322, 31.522],
      [74.322, 31.500],
    ],
  },
  {
    id: 'model_town',
    name: 'Model Town',
    description: 'Model Town Blocks A–M, Link Road, Model Town Park',
    color: '#0ea5e9',
    center: { lat: 31.4880, lng: 74.3220 },
    polygon: [
      [74.305, 31.472], [74.338, 31.472], [74.342, 31.505],
      [74.308, 31.505], [74.305, 31.472],
    ],
  },
  {
    id: 'johar_town',
    name: 'Johar Town',
    description: 'Johar Town Phase 1 & 2 (Blocks A–R), Doctors Hospital, Emporium',
    color: '#10b981',
    center: { lat: 31.4680, lng: 74.2750 },
    polygon: [
      [74.248, 31.448], [74.290, 31.448], [74.292, 31.485],
      [74.260, 31.488], [74.245, 31.470], [74.248, 31.448],
    ],
  },
  {
    id: 'faisal_town',
    name: 'Faisal Town',
    description: 'Faisal Town Blocks A–C, Kotha Pind, Maulana Shaukat Ali Road',
    color: '#14b8a6',
    center: { lat: 31.4920, lng: 74.3020 },
    polygon: [
      [74.290, 31.480], [74.310, 31.480], [74.312, 31.504],
      [74.293, 31.504], [74.290, 31.480],
    ],
  },
  {
    id: 'township',
    name: 'Township',
    description: 'Township (Quaid-e-Azam Town), Sector A-1/A-2, Sector B-1, College Road, Akbar Chowk',
    color: '#f59e0b',
    center: { lat: 31.4550, lng: 74.3100 },
    polygon: [
      [74.290, 31.435],
      [74.334, 31.435],
      [74.336, 31.472],
      [74.296, 31.472],
      [74.290, 31.435],
    ],
  },
  {
    id: 'dha',
    name: 'DHA Defence (Phases 1-8)',
    description: 'DHA Phase 1–8, Sector Y, Sector H, Civic Commercial, Ring Road',
    color: '#84cc16',
    center: { lat: 31.4750, lng: 74.4050 },
    polygon: [
      [74.368, 31.438], [74.465, 31.438], [74.475, 31.505],
      [74.385, 31.508], [74.368, 31.438],
    ],
  },
  {
    id: 'cantt',
    name: 'Lahore Cantt',
    description: 'Cantonment, Saddar, CMH, Cavalry Ground, Askari, PAF Colony',
    color: '#6366f1',
    center: { lat: 31.5350, lng: 74.3900 },
    polygon: [
      [74.358, 31.508], [74.442, 31.508], [74.448, 31.562],
      [74.368, 31.562], [74.358, 31.508],
    ],
  },
  {
    id: 'iqbal_town',
    name: 'Allama Iqbal Town',
    description: 'Moon Market, Karim Block, Chenab Block, Khyber Block, Wahdat Road',
    color: '#ef4444',
    center: { lat: 31.5150, lng: 74.2780 },
    polygon: [
      [74.258, 31.498], [74.295, 31.498], [74.298, 31.532],
      [74.260, 31.532], [74.258, 31.498],
    ],
  },
  {
    id: 'samanabad',
    name: 'Samanabad',
    description: 'Samanabad Roundabout, Poonch Road, Gulshan-e-Ravi, Chauburji South',
    color: '#f43f5e',
    center: { lat: 31.5380, lng: 74.2950 },
    polygon: [
      [74.272, 31.525], [74.310, 31.525], [74.314, 31.552],
      [74.276, 31.552], [74.272, 31.525],
    ],
  },
  {
    id: 'wapda_town',
    name: 'Wapda Town',
    description: 'Wapda Town Phase 1 & 2, Tarbiat Block, PIA Society, Tariq Gardens',
    color: '#f97316',
    center: { lat: 31.4320, lng: 74.2720 },
    polygon: [
      [74.252, 31.418], [74.290, 31.418], [74.292, 31.448],
      [74.255, 31.448], [74.252, 31.418],
    ],
  },
  {
    id: 'valencia',
    name: 'Valencia Town',
    description: 'Valencia Town Blocks A–K, Commercial Zone, Pine Avenue',
    color: '#eab308',
    center: { lat: 31.4120, lng: 74.2550 },
    polygon: [
      [74.238, 31.398], [74.275, 31.398], [74.278, 31.422],
      [74.240, 31.422], [74.238, 31.398],
    ],
  },
  {
    id: 'bahria_town',
    name: 'Bahria Town',
    description: 'Bahria Town Sectors A–F, Safari Villas, Grand Mosque, Hospital',
    color: '#a855f7',
    center: { lat: 31.3700, lng: 74.1800 },
    polygon: [
      [74.148, 31.338], [74.215, 31.338], [74.218, 31.395],
      [74.152, 31.395], [74.148, 31.338],
    ],
  },
  {
    id: 'shahdara',
    name: 'Shahdara',
    description: 'Shahdara Town, GT Road North, Begum Kot, Railway Station North',
    color: '#06b6d4',
    center: { lat: 31.6250, lng: 74.3150 },
    polygon: [
      [74.278, 31.608], [74.352, 31.608], [74.358, 31.662],
      [74.280, 31.662], [74.278, 31.608],
    ],
  },
  {
    id: 'shalimar',
    name: 'Shalimar & Baghbanpura',
    description: 'Shalimar Gardens, Baghbanpura, GT Road East, Shalimar Link Road',
    color: '#ec4899',
    center: { lat: 31.5850, lng: 74.3800 },
    polygon: [
      [74.352, 31.562], [74.422, 31.562], [74.428, 31.618],
      [74.358, 31.618], [74.352, 31.562],
    ],
  },
  {
    id: 'green_town',
    name: 'Green Town',
    description: 'Green Town Main Road, Hamdard Chowk, Sector D-II, Madar-e-Millat Rd North',
    color: '#22c55e',
    center: { lat: 31.4390, lng: 74.3120 },
    polygon: [
      [74.290, 31.430], [74.336, 31.430], [74.336, 31.448],
      [74.290, 31.448], [74.290, 31.430],
    ],
  },
  {
    id: 'bagrian',
    name: 'Bagrian',
    description: 'Bagrian Chowk, Bagrian Road, Maryam Colony, Tehaty, Sector D-I South',
    color: '#14b8a6',
    center: { lat: 31.4240, lng: 74.3050 },
    polygon: [
      [74.290, 31.418], [74.336, 31.418], [74.336, 31.430],
      [74.290, 31.430], [74.290, 31.418],
    ],
  },
  {
    id: 'chungi_amar_sidhu',
    name: 'Chungi Amar Sidhu & Kot Lakhpat',
    description: 'Chungi Amar Sidhu, Walton Road, Kot Lakhpat, Pak Arab Society, Qainchi',
    color: '#fb923c',
    center: { lat: 31.4640, lng: 74.3520 },
    polygon: [
      [74.335, 31.442], [74.375, 31.442], [74.375, 31.490],
      [74.335, 31.490], [74.335, 31.442],
    ],
  },
  {
    id: 'kahna_gajjumatta',
    name: 'Kahna, Youhanabad & Central Park',
    description: 'Youhanabad, Nishtar Colony, Gajjumatta, Kahna Nau, Central Park, Ferozepur Rd South',
    color: '#e11d48',
    center: { lat: 31.3900, lng: 74.3650 },
    polygon: [
      [74.338, 31.340], [74.392, 31.340], [74.392, 31.442],
      [74.338, 31.442], [74.338, 31.340],
    ],
  },
  {
    id: 'thokar_societies',
    name: 'Thokar & Multan Rd Societies',
    description: 'Thokar Niaz Baig, Canal View, EME Society, Park View City, Izmir Town, Jubilee, Sukh Chayn',
    color: '#0284c7',
    center: { lat: 31.4450, lng: 74.2050 },
    polygon: [
      [74.155, 31.390], [74.248, 31.390], [74.252, 31.495],
      [74.160, 31.495], [74.155, 31.390],
    ],
  },
  {
    id: 'lake_city_raiwind',
    name: 'Lake City & Raiwind Rd Societies',
    description: 'Lake City, Al-Kabir Town, LDA Avenue 1, NFC Phase 2, Khayaban-e-Amin, Bahria Nasheman',
    color: '#7c3aed',
    center: { lat: 31.3750, lng: 74.2450 },
    polygon: [
      [74.212, 31.335], [74.285, 31.335], [74.285, 31.415],
      [74.212, 31.415], [74.212, 31.335],
    ],
  },
  {
    id: 'sabzazar_band_road',
    name: 'Sabzazar & Band Road West',
    description: 'Sabzazar, Maraghzar Colony, Awan Town, Babu Sabu, Sanda, Sherakot, Band Road',
    color: '#d97706',
    center: { lat: 31.5350, lng: 74.2550 },
    polygon: [
      [74.225, 31.495], [74.278, 31.495], [74.280, 31.580],
      [74.225, 31.580], [74.225, 31.495],
    ],
  },
  {
    id: 'harbanspura_barki',
    name: 'Harbanspura, Paragon & Barki Rd',
    description: 'Harbanspura, Taj Bagh, Paragon City, Imperial Garden, Askari 11, Barki Road',
    color: '#0d9488',
    center: { lat: 31.5350, lng: 74.4550 },
    polygon: [
      [74.422, 31.500], [74.505, 31.500], [74.505, 31.580],
      [74.422, 31.580], [74.422, 31.500],
    ],
  },
  {
    id: 'dha_phase9_bedian',
    name: 'DHA Phase 9, Prism & Bedian',
    description: 'DHA Phase 9 Town, DHA Phase 9 Prism, Bedian Road, Bhatta Chowk, State Life',
    color: '#65a30d',
    center: { lat: 31.4250, lng: 74.4250 },
    polygon: [
      [74.382, 31.388], [74.478, 31.388], [74.478, 31.455],
      [74.382, 31.455], [74.382, 31.388],
    ],
  },
  {
    id: 'karol_mehmood_booti',
    name: 'Mehmood Booti & Ring Rd North',
    description: 'Mehmood Booti, Karol Ghati, Lakhodher, China Scheme, Gujjarpura Ring Rd',
    color: '#4f46e5',
    center: { lat: 31.6080, lng: 74.4150 },
    polygon: [
      [74.378, 31.580], [74.465, 31.580], [74.465, 31.640],
      [74.378, 31.640], [74.378, 31.580],
    ],
  },
  {
    id: 'defence_road_halloki',
    name: 'Defence Rd, Ali Akbar & Halloki',
    description: 'Ali Akbar Road, Defence Road, Ring Road L-20 South, Halloki, Gajjumatta West',
    color: '#14b8a6',
    center: { lat: 31.3850, lng: 74.3120 },
    polygon: [
      [74.285, 31.340], [74.338, 31.340], [74.338, 31.422],
      [74.285, 31.422], [74.285, 31.340],
    ],
  },
];

// Lahore City boundary matching Google Maps Lahore urban outline
export const LAHORE_BOUNDARY: [number, number][] = [
  [
    74.272,
    31.648
  ],
  [
    74.32,
    31.655
  ],
  [
    74.375,
    31.648
  ],
  [
    74.435,
    31.642
  ],
  [
    74.485,
    31.622
  ],
  [
    74.565,
    31.608
  ],
  [
    74.575,
    31.59
  ],
  [
    74.54,
    31.565
  ],
  [
    74.515,
    31.535
  ],
  [
    74.505,
    31.495
  ],
  [
    74.502,
    31.455
  ],
  [
    74.482,
    31.415
  ],
  [
    74.455,
    31.375
  ],
  [
    74.415,
    31.345
  ],
  [
    74.372,
    31.33
  ],
  [
    74.315,
    31.335
  ],
  [
    74.255,
    31.328
  ],
  [
    74.19,
    31.325
  ],
  [
    74.142,
    31.318
  ],
  [
    74.128,
    31.345
  ],
  [
    74.145,
    31.38
  ],
  [
    74.155,
    31.415
  ],
  [
    74.165,
    31.448
  ],
  [
    74.205,
    31.482
  ],
  [
    74.228,
    31.515
  ],
  [
    74.242,
    31.545
  ],
  [
    74.258,
    31.572
  ],
  [
    74.262,
    31.605
  ],
  [
    74.268,
    31.63
  ],
  [
    74.272,
    31.648
  ]
];

// Lahore approximate area in km²
export const LAHORE_AREA_KM2 = 1772;

// Search grid for multi-area deep pharmacy discovery
// Real commercial hubs across all 27 Lahore zones to find street-level pharmacies
export const LAHORE_SEARCH_GRID: Array<{ lat: number; lng: number; label: string }> = [
  // Township, Bagrian, Green Town & College Road
  { lat: 31.4320, lng: 74.2886, label: "Township Ameer Chowk & College Rd" },
  { lat: 31.4580, lng: 74.3120, label: "Township Akbar Chowk" },
  { lat: 31.4480, lng: 74.3010, label: "Township Sector A1 / Commercial" },
  { lat: 31.4240, lng: 74.3050, label: "Bagrian Chowk & Road" },
  { lat: 31.4390, lng: 74.3120, label: "Green Town Hamdard Chowk" },

  // Johar Town & Faisal Town
  { lat: 31.4680, lng: 74.2750, label: "Johar Town G1 Market" },
  { lat: 31.4820, lng: 74.2810, label: "Johar Town Shaukat Khanum & R1" },
  { lat: 31.4780, lng: 74.2680, label: "Johar Town Doctors Hospital" },
  { lat: 31.4690, lng: 74.2980, label: "Johar Town Allah Hoo Chowk" },
  { lat: 31.4920, lng: 74.3020, label: "Faisal Town Kotha Pind & Moon" },
  { lat: 31.4840, lng: 74.3100, label: "Faisal Town Peco Road" },

  // Gulberg & Model Town
  { lat: 31.5280, lng: 74.3480, label: "Gulberg Main Market" },
  { lat: 31.5120, lng: 74.3460, label: "Gulberg Liberty Market & MM Alam" },
  { lat: 31.5190, lng: 74.3580, label: "Gulberg Ghalib Market & Gurumangat" },
  { lat: 31.4850, lng: 74.3250, label: "Model Town Link Road" },
  { lat: 31.4920, lng: 74.3220, label: "Model Town Central Commercial" },
  { lat: 31.4790, lng: 74.3200, label: "Model Town C Block" },

  // Purana Lahore (Walled City) & Central Lahore
  { lat: 31.5880, lng: 74.3080, label: "Purana Lahore Data Darbar" },
  { lat: 31.5830, lng: 74.3120, label: "Purana Lahore Bhati & Lohari Gate" },
  { lat: 31.5790, lng: 74.3210, label: "Purana Lahore Shah Alam Market" },
  { lat: 31.5820, lng: 74.3280, label: "Purana Lahore Delhi Gate" },
  { lat: 31.5720, lng: 74.3170, label: "Purana Lahore Mayo Hospital" },
  { lat: 31.5580, lng: 74.3250, label: "Central Lahore Mall Road" },
  { lat: 31.5510, lng: 74.3200, label: "Central Lahore Ganga Ram & Mozang" },
  { lat: 31.5640, lng: 74.3480, label: "Central Lahore Garhi Shahu" },

  // DHA Lahore & Cantt
  { lat: 31.4820, lng: 74.3920, label: "DHA Phase 1 H Block" },
  { lat: 31.4720, lng: 74.3820, label: "DHA Phase 3 Y Block Commercial" },
  { lat: 31.4680, lng: 74.4020, label: "DHA Phase 4 Civic Zone" },
  { lat: 31.4550, lng: 74.4250, label: "DHA Phase 5 Broadway" },
  { lat: 31.4450, lng: 74.4550, label: "DHA Phase 6 Main Boulevard" },
  { lat: 31.5350, lng: 74.3900, label: "Lahore Cantt Saddar Bazaar" },
  { lat: 31.5120, lng: 74.3720, label: "Cavalry Ground Commercial" },

  // Iqbal Town, Samanabad, Wapda Town, Valencia, Bahria
  { lat: 31.5150, lng: 74.2780, label: "Iqbal Town Moon Market" },
  { lat: 31.5080, lng: 74.2850, label: "Iqbal Town Karim Block" },
  { lat: 31.5380, lng: 74.2950, label: "Samanabad Roundabout" },
  { lat: 31.5320, lng: 74.3180, label: "Ichhra Bazaar & Ferozepur Rd" },
  { lat: 31.4320, lng: 74.2720, label: "Wapda Town Roundabout" },
  { lat: 31.4410, lng: 74.2780, label: "Wapda Town PIA Road" },
  { lat: 31.4120, lng: 74.2550, label: "Valencia Town Commercial" },
  { lat: 31.3700, lng: 74.1800, label: "Bahria Town Talwar Chowk" },

  // Shalimar, Shahdara, Kot Lakhpat, Raiwind
  { lat: 31.5850, lng: 74.3800, label: "Shalimar Baghbanpura" },
  { lat: 31.6250, lng: 74.3150, label: "Shahdara Chowk GT Road" },
  { lat: 31.4640, lng: 74.3520, label: "Chungi Amar Sidhu & Kot Lakhpat" },
  { lat: 31.3750, lng: 74.2450, label: "Lake City & Raiwind Road" },
  { lat: 31.4450, lng: 74.2050, label: "Thokar Niaz Baig Multan Road" },
  { lat: 31.5350, lng: 74.2550, label: "Sabzazar Main Boulevard" },
  { lat: 31.5350, lng: 74.4550, label: "Harbanspura & Barki Road" },
];

// Search terms to use for each grid cell
export const PHARMACY_SEARCH_TERMS = [
  'pharmacy',
  'medical store',
  '24 hour pharmacy',
  'chemist',
  'drug store',
  'dawakhana',
  'medicine shop',
];

// Lahore map center and initial span
export const LAHORE_CENTER = { lat: 31.5204, lng: 74.3587 };
export const LAHORE_SPAN = { latDelta: 0.45, lngDelta: 0.50 };

