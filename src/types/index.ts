// ============================================================
// Core Types for Lahore Pharmacy Coverage Explorer
// ============================================================

export type HoursStatus =
  | 'VERIFIED_24_7'
  | 'REPORTED_24_7'
  | 'REGULAR_HOURS'
  | 'UNKNOWN'
  | 'CLOSED';

export type OperatingCategory =
  | '24_hours'
  | '20_hours'
  | '15_hours'
  | '12_hours'
  | 'under_12'
  | 'unknown';

export interface OperatingHoursInfo {
  category: OperatingCategory;
  durationHours: number;
  isOpenNow: boolean | null;
  statusLabel: string;
  detailText: string;
  badgeColor: string;
  openTimeStr?: string;
  closeTimeStr?: string;
}

export type VerificationStatus = 'VERIFIED' | 'VERIFIED_PLUS' | 'UNVERIFIED' | 'NEEDS_REVIEW';

export type DataSource =
  | 'APPLE_MAPS_SEARCH'
  | 'APPLE_MAPS_POI'
  | 'MANUAL_ENTRY'
  | 'CSV_IMPORT'
  | 'OPENSTREETMAP'
  | 'OFFICIAL_REGISTRY'
  | 'SAMPLE_DATASET';

export type ContactStatus =
  | 'NOT_CONTACTED'
  | 'CONTACTED'
  | 'INTERESTED'
  | 'REGISTERED'
  | 'NOT_INTERESTED';

export type LahoreZone =
  | 'purana_lahore'
  | 'central_lahore'
  | 'gulberg'
  | 'model_town'
  | 'johar_town'
  | 'faisal_town'
  | 'township'
  | 'dha'
  | 'cantt'
  | 'iqbal_town'
  | 'samanabad'
  | 'wapda_town'
  | 'valencia'
  | 'bahria_town'
  | 'shahdara'
  | 'shalimar'
  | 'green_town'
  | 'bagrian'
  | 'chungi_amar_sidhu'
  | 'kahna_gajjumatta'
  | 'thokar_societies'
  | 'lake_city_raiwind'
  | 'sabzazar_band_road'
  | 'harbanspura_barki'
  | 'dha_phase9_bedian'
  | 'karol_mehmood_booti'
  | 'defence_road_halloki'
  | 'unknown';

export interface Pharmacy {
  id: string;                          // Unique internal ID
  appleMapPlaceId?: string;            // Apple Maps Place ID (for dedup)
  appleMapUrl?: string;                // Direct URL to Apple Maps place
  rating?: number;                     // Rating percentage (e.g., 100 for 100%)
  ratingCount?: number;                // Total user ratings count (e.g., 1, 5, 24)
  name: string;
  address: string;
  lat: number;
  lng: number;
  phone?: string;
  website?: string;

  // Opening hours
  hoursStatus: HoursStatus;
  hoursRaw?: string;                   // Raw string from source (e.g., "Mon-Sat 8am-10pm")
  hoursConfidence: 'high' | 'medium' | 'low';  // How reliable the hours data is
  operatingCategory?: OperatingCategory; // '24_hours' | '20_hours' | '15_hours' | '12_hours' | 'unknown'
  dailyHoursDuration?: number;         // Total daily operating hours (e.g. 24, 19, 15, 12)
  openTimeMinutes?: number;            // Minutes from midnight (e.g. 7:00 AM = 420)
  closeTimeMinutes?: number;           // Minutes from midnight (e.g. 2:00 AM = 120, 11:00 PM = 1380)

  // Verification
  verificationStatus: VerificationStatus;
  verifiedBy?: string;
  verifiedAt?: string;                 // ISO timestamp

  // Source tracking
  dataSource: DataSource;
  discoveredAt: string;                // ISO timestamp
  lastUpdated: string;                 // ISO timestamp

  // Research tracking
  contactStatus: ContactStatus;
  notes?: string;
  fieldTeamNotes?: string;

  // Classification
  zone: LahoreZone;
  isPartner?: boolean;                 // Working partner pharmacy (auto-included in 1.5km filter)
  partnerSince?: string;               // ISO timestamp when marked as partner
  partnerNotes?: string;               // Partnership agreement / commission notes
  isBestPharmacy?: boolean;            // Best Pharmacy status (e.g. top 24/7 landmark)
  isRecentlyAdded?: boolean;           // Highlighted for newly discovered pharmacies

  // Computed at runtime
  distanceFromSelected?: number;       // km
}

export interface PharmacyFilter {
  hoursStatus: HoursStatus[];
  operatingCategories: OperatingCategory[];
  openStatusFilter: 'all' | 'open_now' | 'closed_now';
  sortBy: 'name' | 'operating_hours' | 'zone';
  verificationStatus: VerificationStatus[];
  contactStatus: ContactStatus[];
  zone: LahoreZone | 'all';
  zones: LahoreZone[];             // Selected zones for multi-zone filtering ([] = all zones)
  zoneMode: boolean;               // Interactive map Zone Mode (double-click areas & zone popups)
  searchQuery: string;
  showOnlyCurrentlyOpen: boolean;
  showOnlyCurrentlyClosed: boolean;
  sparseCoverageFilter: boolean; // 1.5km radius / 3km diameter sparse coverage filter
  sparseRadiusKm: number;        // Default 1.5 km
  sparseSeed: number;            // Global random seed (shuffles all tiers at once)
  sparseTierSeeds?: Partial<Record<OperatingCategory, number>>; // Independent per-tier shuffle seeds
  showRecentlyAddedOnly?: boolean; // Highlight newly discovered pharmacies
  partnerFilter?: 'all' | 'partners_only' | 'non_partners'; // Filter by Partner Network status
}

export interface MapSettings {
  showCoverageCircles: boolean;
  coverageCircleMode: 'all' | 'verified_247' | 'partners' | 'selected';
  coverageOpacity: number;             // 0–1
  showHeatmap: boolean;
  showMarkers: boolean;
  showUncoveredAreas: boolean;
  selectedPharmacyIds: Set<string>;
  mapProvider: 'leaflet' | 'apple';
  appleColorScheme?: 'dark' | 'light'; // Apple Maps dark mode styling (like maps.apple.com)
  tileLayer: 'dark' | 'streets' | 'satellite';
  showZones: boolean;
}

export interface LahoreZoneDefinition {
  id: LahoreZone;
  name: string;
  description: string;
  color: string;
  // Approximate center for zone labels
  center: { lat: number; lng: number };
  // GeoJSON polygon coordinates [lng, lat] pairs
  polygon: [number, number][];
}

export interface CoverageStats {
  totalPharmacies: number;
  verified247: number;
  reported247: number;
  regularHours: number;
  unknownHours: number;
  closed: number;
  verified: number;
  unverified: number;
  coverageAreaKm2: number;
  lahoreAreaKm2: number;
  coveragePercentage: number;
  uncoveredAreaKm2: number;
}

export interface ZoneCoverageSummary {
  zoneId: LahoreZone;
  zoneName: string;
  color: string;
  selectedZones?: LahoreZoneDefinition[];
  totalAreaKm2: number;
  coveredAreaKm2: number;
  uncoveredAreaKm2: number;
  coveragePercentage: number;
  totalPharmacies: number;
  verified247Count: number;
  reported247Count: number;
  regularHoursCount: number;
  closedCount: number;
}

export interface MeasurePoint {
  lat: number;
  lng: number;
  name?: string;
  address?: string;
  pharmacyId?: string;
}

export interface MeasureResult {
  from: MeasurePoint;
  to: MeasurePoint;
  displacementKm: number;
  estimatedRoadKm: number;
  estimatedBikeMinutes: number;
}

export interface SearchResult {
  pharmacies: Pharmacy[];
  source: DataSource;
  searchRegion: string;
  timestamp: string;
  error?: string;
}

export interface MapkitInitStatus {
  mode: 'live' | 'demo' | 'loading' | 'error';
  message?: string;
}

// MapKit JS type extensions (supplement @types/mapkit-js)
declare global {
  interface Window {
    mapkit: typeof mapkit;
  }
}
