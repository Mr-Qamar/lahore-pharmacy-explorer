// Utility functions for geospatial calculations, formatting, and data processing

import type { Pharmacy, LahoreZone, HoursStatus, VerificationStatus, CoverageStats, ZoneCoverageSummary, MeasurePoint, MeasureResult } from '../types';
import { LAHORE_ZONES, LAHORE_AREA_KM2 } from '../data/lahoreZones';

// ── Marker Colors & Verification Styles ───────────────────────────────────

export const VERIFICATION_COLORS: Record<VerificationStatus, string> = {
  VERIFIED: '#22c55e',      // Green (Verified)
  VERIFIED_PLUS: '#eab308', // Yellow (Verified+)
  UNVERIFIED: '#6b7280',    // Gray
  NEEDS_REVIEW: '#f97316',  // Orange
};

export const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  VERIFIED: '✓ Verified',
  VERIFIED_PLUS: '★ Verified+',
  UNVERIFIED: 'Unverified',
  NEEDS_REVIEW: 'Needs Review',
};

/** Resolves marker pin color based on verification status, hours status, and dark mode */
export function getPharmacyMarkerColor(p: Pharmacy, isDarkMode = false): string {
  if (p.isRecentlyAdded) return '#06b6d4'; // Glowing Cyan for newly discovered pharmacies
  if (p.verificationStatus === 'VERIFIED') return '#22c55e'; // Green
  if (p.verificationStatus === 'VERIFIED_PLUS') return '#eab308'; // Yellow
  if (p.hoursStatus === 'VERIFIED_24_7') return '#22c55e';
  if (p.hoursStatus === 'REPORTED_24_7') return '#f97316';
  if (p.hoursStatus === 'REGULAR_HOURS') return '#38bdf8';
  if (p.hoursStatus === 'CLOSED') return '#ef4444';
  if (isDarkMode) return '#ffffff'; // Crisp white in dark mode for prominent visibility
  return MARKER_COLORS[p.hoursStatus] || '#6b7280';
}

// ── Marker Colors ──────────────────────────────────────────────────────────

export const MARKER_COLORS: Record<HoursStatus, string> = {
  VERIFIED_24_7: '#22c55e',   // green
  REPORTED_24_7: '#f97316',   // orange
  REGULAR_HOURS: '#3b82f6',   // blue
  UNKNOWN: '#6b7280',          // gray
  CLOSED: '#ef4444',           // red
};

export const MARKER_LABELS: Record<HoursStatus, string> = {
  VERIFIED_24_7: 'Verified 24/7',
  REPORTED_24_7: 'Reported 24/7',
  REGULAR_HOURS: 'Regular Hours',
  UNKNOWN: 'Hours Unknown',
  CLOSED: 'Closed',
};

export const COVERAGE_CIRCLE_COLORS: Record<HoursStatus, string> = {
  VERIFIED_24_7: '#22c55e',
  REPORTED_24_7: '#f97316',
  REGULAR_HOURS: '#3b82f6',
  UNKNOWN: '#6b7280',
  CLOSED: '#ef4444',
};

// ── Zone Assignment ────────────────────────────────────────────────────────

/**
 * Point-in-polygon test using ray casting algorithm.
 * polygon: array of [lng, lat] pairs
 */
export function pointInPolygon(lat: number, lng: number, polygon: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function assignZone(lat: number, lng: number): LahoreZone {
  for (const zone of LAHORE_ZONES) {
    if (pointInPolygon(lat, lng, zone.polygon)) {
      return zone.id;
    }
  }
  return 'unknown';
}

// ── Distance Calculation ───────────────────────────────────────────────────

/** Haversine distance between two coordinates in km */
export function haversineDistance(
  lat1: number, lng1: number,
  lat2: number, lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Computes displacement, estimated road route distance, and bike delivery time between two points */
export function computeMeasurement(from: MeasurePoint, to: MeasurePoint): MeasureResult {
  const displacement = haversineDistance(from.lat, from.lng, to.lat, to.lng);
  const displacementKm = Math.round(displacement * 100) / 100;
  // Road route factor (~1.28x straight line in Lahore urban network)
  const estimatedRoadKm = Math.round(displacement * 1.28 * 10) / 10;
  // Average bike speed ~25 km/h in city traffic + 2 min pickup buffer
  const estimatedBikeMinutes = Math.max(2, Math.round((estimatedRoadKm / 25) * 60 + 2));

  return {
    from,
    to,
    displacementKm,
    estimatedRoadKm,
    estimatedBikeMinutes,
  };
}

// ── Sparse 1.5 km Coverage Filter (3 km Diameter Grid) ─────────────────────

/**
 * Filters pharmacies area-wise so that every selected pharmacy draws a 1.5 km
 * radius circle (3 km diameter). Any other pharmacy inside that circle is removed.
 * Uses real pharmacies from the dataset, optionally starting from a random seed.
 */
export function filterSparseCoveragePharmacies(
  pharmacies: Pharmacy[],
  radiusKm = 1.5,
  seed = 0,
  areaWise = true
): Pharmacy[] {
  if (pharmacies.length <= 1) return pharmacies;

  const shuffle = <T>(array: T[], s: number): T[] => {
    const copy = [...array];
    let currentSeed = Math.abs((s + 1) * 9301 + 49297) % 233280;
    for (let i = copy.length - 1; i > 0; i--) {
      currentSeed = (currentSeed * 9301 + 49297) % 233280;
      const rnd = currentSeed / 233280;
      const j = Math.floor(rnd * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  if (areaWise) {
    const byZone = new Map<string, Pharmacy[]>();
    for (const p of pharmacies) {
      const z = p.zone || 'unknown';
      let arr = byZone.get(z);
      if (!arr) {
        arr = [];
        byZone.set(z, arr);
      }
      arr.push(p);
    }

    const selected: Pharmacy[] = [];
    for (const [, zoneList] of byZone.entries()) {
      const candidates = shuffle(zoneList, seed);
      const keptInZone: Pharmacy[] = [];

      for (const candidate of candidates) {
        const isCovered = keptInZone.some(
          (k) => haversineDistance(k.lat, k.lng, candidate.lat, candidate.lng) < radiusKm
        );
        if (!isCovered) {
          keptInZone.push(candidate);
        }
      }
      selected.push(...keptInZone);
    }
    return selected;
  }

  const candidates = shuffle(pharmacies, seed);
  const kept: Pharmacy[] = [];
  for (const candidate of candidates) {
    const isCovered = kept.some(
      (k) => haversineDistance(k.lat, k.lng, candidate.lat, candidate.lng) < radiusKm
    );
    if (!isCovered) {
      kept.push(candidate);
    }
  }
  return kept;
}

// ── Coverage Calculation ───────────────────────────────────────────────────

/**
 * Approximate coverage area using circle union estimation.
 * Uses a grid-sampling approach to avoid double-counting overlapping circles.
 * This is an approximation; for exact results use Turf.js polygon union.
 */
export function estimateCoverageAreaKm2(pharmacies: Pharmacy[], radiusKm = 1.5): number {
  if (pharmacies.length === 0) return 0;

  // Grid resolution: ~200m cells
  const cellSizeDeg = 0.002; // ~200m at Lahore's latitude
  const latMin = 31.30, latMax = 31.72;
  const lngMin = 74.08, lngMax = 74.55;
  const radiusKmSq = radiusKm * radiusKm;
  const kmPerDegLat = 110.87;
  const kmPerDegLng = 94.86;

  // Spatial bucket index (~2.2 km cells) so each grid point only checks nearby pharmacies
  const bucketDeg = 0.02;
  const buckets = new Map<number, Pharmacy[]>();
  const bucketKey = (bLat: number, bLng: number) => bLat * 10000 + bLng;

  for (const p of pharmacies) {
    const bLat = Math.floor(p.lat / bucketDeg);
    const bLng = Math.floor(p.lng / bucketDeg);
    const key = bucketKey(bLat, bLng);
    let arr = buckets.get(key);
    if (!arr) {
      arr = [];
      buckets.set(key, arr);
    }
    arr.push(p);
  }

  let coveredCells = 0;

  for (let lat = latMin; lat < latMax; lat += cellSizeDeg) {
    const bLat = Math.floor(lat / bucketDeg);
    for (let lng = lngMin; lng < lngMax; lng += cellSizeDeg) {
      const bLng = Math.floor(lng / bucketDeg);
      let covered = false;

      for (let dLat = -1; dLat <= 1 && !covered; dLat++) {
        for (let dLng = -1; dLng <= 1 && !covered; dLng++) {
          const list = buckets.get(bucketKey(bLat + dLat, bLng + dLng));
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const p = list[i];
            const dy = (lat - p.lat) * kmPerDegLat;
            const dx = (lng - p.lng) * kmPerDegLng;
            if (dx * dx + dy * dy <= radiusKmSq) {
              covered = true;
              break;
            }
          }
        }
      }

      if (covered) coveredCells++;
    }
  }

  const cellAreaKm2 = cellSizeDeg * 111 * cellSizeDeg * 94.8;
  return coveredCells * cellAreaKm2;
}

export function computeCoverageStats(pharmacies: Pharmacy[], coverageMode: 'all' | '247_only'): CoverageStats {
  const pharmaciesForCoverage = coverageMode === '247_only'
    ? pharmacies.filter((p) => p.hoursStatus === 'VERIFIED_24_7' || p.hoursStatus === 'REPORTED_24_7')
    : pharmacies;

  const coverageAreaKm2 = estimateCoverageAreaKm2(pharmaciesForCoverage);
  const coveragePercentage = Math.min(100, (coverageAreaKm2 / LAHORE_AREA_KM2) * 100);

  return {
    totalPharmacies: pharmacies.length,
    verified247: pharmacies.filter((p) => p.hoursStatus === 'VERIFIED_24_7').length,
    reported247: pharmacies.filter((p) => p.hoursStatus === 'REPORTED_24_7').length,
    regularHours: pharmacies.filter((p) => p.hoursStatus === 'REGULAR_HOURS').length,
    unknownHours: pharmacies.filter((p) => p.hoursStatus === 'UNKNOWN').length,
    closed: pharmacies.filter((p) => p.hoursStatus === 'CLOSED').length,
    verified: pharmacies.filter((p) => p.verificationStatus === 'VERIFIED').length,
    unverified: pharmacies.filter((p) => p.verificationStatus === 'UNVERIFIED').length,
    coverageAreaKm2: Math.round(coverageAreaKm2 * 10) / 10,
    lahoreAreaKm2: LAHORE_AREA_KM2,
    coveragePercentage: Math.round(coveragePercentage * 10) / 10,
    uncoveredAreaKm2: Math.round((LAHORE_AREA_KM2 - coverageAreaKm2) * 10) / 10,
  };
}

/**
 * Calculates the geodesic surface area of a polygon in km2 using the Shoelace formula.
 */
export function calculatePolygonAreaKm2(polygon: [number, number][]): number {
  const n = polygon.length;
  if (n < 3) return 0;
  const cosLat = Math.cos((31.5 * Math.PI) / 180);
  const kmPerDegLng = 111.32 * cosLat;
  const kmPerDegLat = 110.87;

  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const xi = polygon[i][0] * kmPerDegLng;
    const yi = polygon[i][1] * kmPerDegLat;
    const xj = polygon[j][0] * kmPerDegLng;
    const yj = polygon[j][1] * kmPerDegLat;
    area += xi * yj - xj * yi;
  }
  return Math.round(Math.abs(area / 2) * 10) / 10;
}

/**
 * Computes detailed area coverage metrics for a specific zone.
 */
export function computeZoneCoverageSummary(
  zoneId: LahoreZone,
  allPharmacies: Pharmacy[],
  coverageMode: 'all' | '247_only' = 'all',
  radiusKm = 1.5
): ZoneCoverageSummary | null {
  const zone = LAHORE_ZONES.find((z) => z.id === zoneId);
  if (!zone) return null;

  const inZone = allPharmacies.filter((p) => p.zone === zoneId);
  const candidatesForCoverage = (coverageMode === '247_only'
    ? allPharmacies.filter((p) => p.hoursStatus === 'VERIFIED_24_7' || p.hoursStatus === 'REPORTED_24_7')
    : allPharmacies
  );

  // Compute bounding box
  let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
  for (const [lng, lat] of zone.polygon) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }

  // Candidates within radius of the zone bounding box
  const nearbyPharmacies = candidatesForCoverage.filter(
    (p) =>
      p.lat >= minLat - 0.02 &&
      p.lat <= maxLat + 0.02 &&
      p.lng >= minLng - 0.02 &&
      p.lng <= maxLng + 0.02
  );

  const step = 0.0025; // ~250m grid sampling
  let totalInsideCells = 0;
  let coveredCells = 0;

  for (let lat = minLat; lat <= maxLat; lat += step) {
    for (let lng = minLng; lng <= maxLng; lng += step) {
      if (pointInPolygon(lat, lng, zone.polygon)) {
        totalInsideCells++;
        const covered = nearbyPharmacies.some(
          (p) => haversineDistance(lat, lng, p.lat, p.lng) <= radiusKm
        );
        if (covered) coveredCells++;
      }
    }
  }

  const cellArea = (step * 110.87) * (step * 94.86);
  const totalAreaKm2 = totalInsideCells > 0 ? Math.round(totalInsideCells * cellArea * 10) / 10 : calculatePolygonAreaKm2(zone.polygon);
  const coveredAreaKm2 = Math.round(coveredCells * cellArea * 10) / 10;
  const coveragePercentage = totalInsideCells > 0 ? Math.min(100, Math.round((coveredCells / totalInsideCells) * 1000) / 10) : 0;
  const uncoveredAreaKm2 = Math.max(0, Math.round((totalAreaKm2 - coveredAreaKm2) * 10) / 10);

  return {
    zoneId: zone.id,
    zoneName: zone.name,
    color: zone.color,
    totalAreaKm2,
    coveredAreaKm2,
    uncoveredAreaKm2,
    coveragePercentage,
    totalPharmacies: inZone.length,
    verified247Count: inZone.filter((p) => p.hoursStatus === 'VERIFIED_24_7').length,
    reported247Count: inZone.filter((p) => p.hoursStatus === 'REPORTED_24_7').length,
    regularHoursCount: inZone.filter((p) => p.hoursStatus === 'REGULAR_HOURS').length,
    closedCount: inZone.filter((p) => p.hoursStatus === 'CLOSED').length,
  };
}

// ── ID Generation ──────────────────────────────────────────────────────────

export function generateId(prefix = 'ph'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// ── Deduplication ─────────────────────────────────────────────────────────

export function normalizePharmacyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff\s]/g, '')
    .replace(/\b(pharmacy|medical|store|chemist|drug|medicines?|dawakhana)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ── Pharmacy Place Validation & Blacklist ───────────────────────────────────

export const NON_PHARMACY_EXCLUSION_REGEX =
  /\b(spa|spas|massage|massages|masseur|salon|salons|beauty|parlour|parlor|gym|fitness|yoga|snooker|hotel|motel|resort|restaurant|cafe|coffee|bakery|bakers|bake|burger|pizza|shawarma|sweets|sweet|boutique|tailor|garments|cloth|textile|laundry|dry clean|dry cleaner|rent a car|car rental|real estate|property|properties|barber|hair cut|hair salon|auto|motors|workshop|hardware|sanitary)\b/i;

export const PHARMACY_CONFIRMATION_REGEX =
  /\b(pharmacy|pharmacies|pharma|pharmacie|pharmacia|farmacia|farmazia|phamacy|pharmaceuticals|chemist|chemists|medical store|medical|medicos|medicose|medica|medicine|medicines|drug store|drugstore|drug|drugs|dispensary|dispensery|dawakhana|dawa khana|apothecary|homeopathic|homeo|meds|servaid|dvago|clinix|fazal din|d-watson|chughtai)\b|فارمیسی|میڈیکل|دواخانہ/i;

/**
 * Checks whether a discovered place from Apple Maps is genuinely a pharmacy
 * and not a massage center, spa, salon, restaurant, or unrelated business.
 */
export function isValidPharmacyPlace(name: string, category?: string): boolean {
  if (!name || typeof name !== 'string') return false;

  const trimmed = name.trim();
  if (trimmed.length < 3) return false;

  // 1. Strict blacklist rejection — NEVER allow massage centers, spas, salons, etc.
  if (NON_PHARMACY_EXCLUSION_REGEX.test(trimmed)) {
    // If it contains non-medical leisure/spa/massage terms, reject immediately
    if (/\b(spa|spas|massage|massages|masseur|salon|salons|gym|fitness|snooker|hotel|motel|resort|restaurant|cafe|coffee|burger|pizza|shawarma|bakery|barber)\b/i.test(trimmed)) {
      return false;
    }
  }

  if (category && /\b(spa|spas|massage|massages|salon|salons|gym|hotel|restaurant)\b/i.test(category)) {
    return false;
  }

  // 2. If Apple Maps explicitly categorized it as Pharmacy
  if (category && /pharmacy/i.test(category)) return true;

  // 3. Name must match authentic pharmacy / medical store indicators
  return PHARMACY_CONFIRMATION_REGEX.test(trimmed);
}

export function areDuplicates(a: Pharmacy, b: Pharmacy): boolean {
  if (a.appleMapPlaceId && b.appleMapPlaceId && a.appleMapPlaceId === b.appleMapPlaceId) return true;
  if (haversineDistance(a.lat, a.lng, b.lat, b.lng) < 0.05) return true; // within 50m
  const nameA = normalizePharmacyName(a.name);
  const nameB = normalizePharmacyName(b.name);
  if (nameA && nameA === nameB && haversineDistance(a.lat, a.lng, b.lat, b.lng) < 0.3) return true;
  return false;
}

// ── CSV Import/Export ──────────────────────────────────────────────────────

export function pharmacyToCSVRow(p: Pharmacy): Record<string, string> {
  return {
    pharmacy_name: p.name,
    address: p.address,
    latitude: String(p.lat),
    longitude: String(p.lng),
    phone: p.phone || '',
    opening_hours: p.hoursRaw || '',
    hours_status: p.hoursStatus,
    is_24_7: (p.hoursStatus === 'VERIFIED_24_7' || p.hoursStatus === 'REPORTED_24_7') ? 'yes' : 'no',
    verification_status: p.verificationStatus,
    contact_status: p.contactStatus,
    data_source: p.dataSource,
    zone: p.zone,
    notes: p.notes || '',
    discovered_at: p.discoveredAt,
    last_updated: p.lastUpdated,
  };
}

export function csvRowToPharmacy(row: Record<string, string>): Pharmacy {
  const lat = parseFloat(row.latitude || row.lat || '0');
  const lng = parseFloat(row.longitude || row.lng || row.long || '0');
  return {
    id: generateId('csv'),
    name: row.pharmacy_name || row.name || 'Unknown',
    address: row.address || '',
    lat,
    lng,
    phone: row.phone || undefined,
    hoursStatus: (row.hours_status as Pharmacy['hoursStatus']) || (row.is_24_7 === 'yes' ? 'REPORTED_24_7' : 'UNKNOWN'),
    hoursRaw: row.opening_hours || undefined,
    hoursConfidence: 'low',
    verificationStatus: (row.verification_status as Pharmacy['verificationStatus']) || 'UNVERIFIED',
    contactStatus: (row.contact_status as Pharmacy['contactStatus']) || 'NOT_CONTACTED',
    dataSource: (row.data_source as Pharmacy['dataSource']) || 'CSV_IMPORT',
    zone: assignZone(lat, lng),
    notes: row.notes || undefined,
    discoveredAt: row.discovered_at || new Date().toISOString(),
    lastUpdated: row.last_updated || new Date().toISOString(),
  };
}

// ── Formatting Helpers ─────────────────────────────────────────────────────

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)}m`;
  return `${km.toFixed(1)}km`;
}

export function formatCoord(val: number, decimals = 6): string {
  return val.toFixed(decimals);
}

export function getZoneName(zoneId: LahoreZone): string {
  if (zoneId === 'unknown') return 'Unknown Zone';
  return LAHORE_ZONES.find((z) => z.id === zoneId)?.name ?? zoneId;
}

export function getOpenInAppleMapsUrl(
  lat: number,
  lng: number,
  name: string,
  appleMapPlaceId?: string,
  address?: string
): string {
  if (appleMapPlaceId && appleMapPlaceId.length > 5) {
    const addr = encodeURIComponent(address || 'Lahore, Pakistan');
    const n = encodeURIComponent(name);
    return `https://maps.apple.com/place?place-id=${appleMapPlaceId}&address=${addr}&coordinate=${lat}%2C${lng}&name=${n}`;
  }
  const encoded = encodeURIComponent(name);
  return `https://maps.apple.com/?q=${encoded}&ll=${lat},${lng}&z=17`;
}

