// Utility functions for geospatial calculations, formatting, and data processing

import type {
  Pharmacy,
  PharmacyFilter,
  LahoreZone,
  HoursStatus,
  VerificationStatus,
  CoverageStats,
  ZoneCoverageSummary,
  LahoreZoneDefinition,
  MeasurePoint,
  MeasureResult,
  OperatingCategory,
  OperatingHoursInfo,
} from '../types';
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

export const PARTNER_MARKER_COLOR = '#f97316';  // Vibrant Tangerine-Gold (Partner Pharmacies)
export const PARTNER_CIRCLE_STROKE = '#fbbf24'; // Warm Gold 1.5km coverage ring edge for Partners

/** Resolves marker pin color based on Partner status, Operating Hours tier, status tag, and dark mode */
export function getPharmacyMarkerColor(p: Pharmacy, isDarkMode = false): string {
  if (p.isPartner) return PARTNER_MARKER_COLOR;
  if (p.isRecentlyAdded) return '#14b8a6'; // Distinct glowing Teal-Mint for newly discovered pharmacies
  if (p.hoursStatus === 'CLOSED') return '#ef4444';
  if (p.hoursStatus === 'VERIFIED_24_7' || p.operatingCategory === '24_hours') {
    return OPERATING_CATEGORY_CONFIG['24_hours'].color;
  }
  if (p.hoursStatus === 'REPORTED_24_7') return '#f97316'; // Orange
  if (p.operatingCategory === '20_hours') return OPERATING_CATEGORY_CONFIG['20_hours'].color;
  if (p.operatingCategory === '15_hours') return OPERATING_CATEGORY_CONFIG['15_hours'].color;
  if (p.operatingCategory === '12_hours') return OPERATING_CATEGORY_CONFIG['12_hours'].color;
  if (p.operatingCategory === 'under_12') return OPERATING_CATEGORY_CONFIG.under_12.color;
  if (p.hoursStatus === 'REGULAR_HOURS') return OPERATING_CATEGORY_CONFIG.under_12.color;
  if (isDarkMode) return '#ffffff'; // Crisp white in dark mode for Hours Unknown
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
 * Resolves the effective OperatingCategory cleanly, ensuring any known-hours entry falls into
 * 24_hours / 20_hours / 15_hours / 12_hours (never leaving published hours inside 'unknown').
 */
export function getEffectiveOperatingCategory(p: Pharmacy): OperatingCategory {
  if (p.hoursStatus === 'CLOSED') return 'unknown';
  if (p.operatingCategory && p.operatingCategory !== 'unknown') return p.operatingCategory;
  if (p.hoursStatus === 'VERIFIED_24_7' || p.hoursStatus === 'REPORTED_24_7') return '24_hours';
  if (p.dailyHoursDuration && p.dailyHoursDuration > 0) {
    if (p.dailyHoursDuration >= 23.9) return '24_hours';
    if (p.dailyHoursDuration >= 20) return '20_hours';
    if (p.dailyHoursDuration >= 15) return '15_hours';
    if (p.dailyHoursDuration >= 12) return '12_hours';
    return 'under_12';
  }
  if (p.hoursStatus === 'REGULAR_HOURS') return 'under_12';
  return 'unknown';
}

/**
 * Resolves the active selected zones cleanly from filter (`zones` array or legacy `zone`).
 */
export function getActiveZones(filter: Pick<PharmacyFilter, 'zone' | 'zones'>): LahoreZone[] {
  if (filter.zones && filter.zones.length > 0) return filter.zones;
  if (filter.zone && filter.zone !== 'all') return [filter.zone];
  return [];
}

/**
 * Shared filter predicate so Sidebar, MapView, and Store stay 100% consistent.
 */
export function matchesPharmacyBaseFilter(p: Pharmacy, filter: PharmacyFilter): boolean {
  if (filter.hoursStatus.length > 0 && !filter.hoursStatus.includes(p.hoursStatus)) {
    return false;
  }
  if (filter.operatingCategories) {
    const effectiveCat = getEffectiveOperatingCategory(p);
    if (!filter.operatingCategories.includes(effectiveCat)) {
      return false;
    }
  }
  if (filter.openStatusFilter && filter.openStatusFilter !== 'all') {
    const opInfo = getPharmacyOperatingInfo(p);
    if (filter.openStatusFilter === 'open_now' && opInfo.isOpenNow !== true) return false;
    if (filter.openStatusFilter === 'closed_now' && opInfo.isOpenNow !== false) return false;
  }
  if (filter.verificationStatus.length > 0 && !filter.verificationStatus.includes(p.verificationStatus)) {
    return false;
  }
  if (filter.contactStatus.length > 0 && !filter.contactStatus.includes(p.contactStatus)) {
    return false;
  }
  if (filter.partnerFilter === 'partners_only' && !p.isPartner) return false;
  if (filter.partnerFilter === 'non_partners' && p.isPartner) return false;
  const activeZones = getActiveZones(filter);
  if (activeZones.length > 0 && !activeZones.includes(p.zone)) return false;
  if (filter.showRecentlyAddedOnly && !p.isRecentlyAdded) return false;
  if (filter.searchQuery) {
    const q = filter.searchQuery.toLowerCase();
    if (!p.name.toLowerCase().includes(q) && !p.address.toLowerCase().includes(q)) {
      return false;
    }
  }
  return true;
}

/**
 * Priority rank for Sparse 1.5 km Circle Filter:
 * Strictly preserves Highest Operating Hours First:
 *   24 Hours (6) > 20h+ Daily (5) > 15h+ Daily (4) > 12h+ Daily (3) > <12h Daily (2) > Unknown (1)
 */
function getSparsePriorityScore(p: Pharmacy): { cat: OperatingCategory; tier: number; subScore: number } {
  const cat = getEffectiveOperatingCategory(p);
  const tierMap: Record<OperatingCategory, number> = {
    '24_hours': 6,
    '20_hours': 5,
    '15_hours': 4,
    '12_hours': 3,
    under_12: 2,
    unknown: 1,
  };
  const tier = p.hoursStatus === 'CLOSED' ? 0 : tierMap[cat] ?? 1;
  const dur = p.dailyHoursDuration ?? (cat === '24_hours' ? 24 : 0);
  const verifiedBonus = p.verificationStatus === 'VERIFIED_PLUS' ? 40 : p.verificationStatus === 'VERIFIED' ? 20 : 0;
  const bestBonus = p.isBestPharmacy ? 15 : 0;
  const phoneBonus = p.phone ? 5 : 0;
  return {
    cat,
    tier,
    subScore: Math.round(dur * 10) + verifiedBonus + bestBonus + phoneBonus,
  };
}

/**
 * Filters pharmacies so every kept pharmacy holds a 1.5 km radius (3 km diameter)
 * without overlapping another hub inside 1.5 km.
 * STRICT PRIORITY: Always selects highest operating hours first (24h -> 20h+ -> 15h+ -> 12h+ -> <12h -> Unknown)
 * Supports independent per-tier random shuffling via `tierSeeds` as well as global `seed`.
 */
export function filterSparseCoveragePharmacies(
  pharmacies: Pharmacy[],
  radiusKm = 1.5,
  seed = 0,
  _areaWise = true,
  tierSeeds?: Partial<Record<OperatingCategory, number>>
): Pharmacy[] {
  if (pharmacies.length <= 1) return pharmacies;

  const deterministicJitter = (key: string, s: number): number => {
    let h = 2166136261 ^ Math.imul(s + 1, 2654435761);
    for (let i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    // Final Murmur3 avalanche so small seeds scatter uniformly
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };

  // Sort strictly from Highest Priority Tier -> Lowest Priority Tier
  const prioritized = [...pharmacies].sort((a, b) => {
    const sa = getSparsePriorityScore(a);
    const sb = getSparsePriorityScore(b);
    if (sb.tier !== sa.tier) return sb.tier - sa.tier;

    const effectiveSeed = (seed || 0) + (tierSeeds?.[sa.cat] || 0);
    if (effectiveSeed > 0) {
      return (
        deterministicJitter(`${sa.cat}:${b.id}`, effectiveSeed) -
        deterministicJitter(`${sa.cat}:${a.id}`, effectiveSeed)
      );
    }

    if (sb.subScore !== sa.subScore) return sb.subScore - sa.subScore;
    return a.name.localeCompare(b.name);
  });

  const kept: Pharmacy[] = [];
  for (const candidate of prioritized) {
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

export function computeCoverageStats(
  pharmacies: Pharmacy[],
  coverageMode: 'all' | '247_only' | 'partners_only'
): CoverageStats {
  const pharmaciesForCoverage =
    coverageMode === 'partners_only'
      ? pharmacies.filter((p) => Boolean(p.isPartner))
      : coverageMode === '247_only'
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
 * Computes combined area coverage metrics across one or multiple selected zones.
 * When adjacent zones are selected together, overlapping boundaries are sampled as a union.
 */
export function computeMultiZoneCoverageSummary(
  zoneIds: LahoreZone[],
  allPharmacies: Pharmacy[],
  coverageMode: 'all' | '247_only' | 'partners_only' = 'all',
  radiusKm = 1.5
): ZoneCoverageSummary | null {
  if (!zoneIds || zoneIds.length === 0) return null;

  const zoneIdSet = new Set(zoneIds);
  const selectedZones = LAHORE_ZONES.filter((z) => zoneIdSet.has(z.id));
  const inZone = allPharmacies.filter((p) => zoneIdSet.has(p.zone));

  if (selectedZones.length === 0) {
    return {
      zoneId: zoneIds[0],
      zoneName: zoneIds[0] === 'unknown' ? 'Other / Outer Lahore' : zoneIds.join(', '),
      color: '#94a3b8',
      selectedZones: [],
      totalAreaKm2: 0,
      coveredAreaKm2: 0,
      uncoveredAreaKm2: 0,
      coveragePercentage: 0,
      totalPharmacies: inZone.length,
      verified247Count: inZone.filter((p) => p.hoursStatus === 'VERIFIED_24_7').length,
      reported247Count: inZone.filter((p) => p.hoursStatus === 'REPORTED_24_7').length,
      regularHoursCount: inZone.filter((p) => p.hoursStatus === 'REGULAR_HOURS').length,
      closedCount: inZone.filter((p) => p.hoursStatus === 'CLOSED').length,
    };
  }

  const candidatesForCoverage =
    coverageMode === 'partners_only'
      ? allPharmacies.filter((p) => Boolean(p.isPartner))
      : coverageMode === '247_only'
        ? allPharmacies.filter(
            (p) =>
              p.hoursStatus === 'VERIFIED_24_7' ||
              p.hoursStatus === 'REPORTED_24_7' ||
              p.operatingCategory === '24_hours'
          )
        : allPharmacies;

  let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
  for (const zone of selectedZones) {
    for (const [lng, lat] of zone.polygon) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
  }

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
      if (selectedZones.some((z) => pointInPolygon(lat, lng, z.polygon))) {
        totalInsideCells++;
        const covered = nearbyPharmacies.some(
          (p) => haversineDistance(lat, lng, p.lat, p.lng) <= radiusKm
        );
        if (covered) coveredCells++;
      }
    }
  }

  const cellArea = step * 110.87 * (step * 94.86);
  const totalAreaKm2 =
    totalInsideCells > 0
      ? Math.round(totalInsideCells * cellArea * 10) / 10
      : Math.round(selectedZones.reduce((s, z) => s + calculatePolygonAreaKm2(z.polygon), 0) * 10) / 10;
  const coveredAreaKm2 = Math.round(coveredCells * cellArea * 10) / 10;
  const coveragePercentage =
    totalInsideCells > 0 ? Math.min(100, Math.round((coveredCells / totalInsideCells) * 1000) / 10) : 0;
  const uncoveredAreaKm2 = Math.max(0, Math.round((totalAreaKm2 - coveredAreaKm2) * 10) / 10);

  return {
    zoneId: selectedZones[0].id,
    zoneName:
      selectedZones.length === 1
        ? selectedZones[0].name
        : `${selectedZones.length} Zones (${selectedZones.map((z) => z.name).join(' + ')})`,
    color: selectedZones[0].color,
    selectedZones,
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

/**
 * Computes detailed area coverage metrics for a specific zone.
 */
export function computeZoneCoverageSummary(
  zoneId: LahoreZone,
  allPharmacies: Pharmacy[],
  coverageMode: 'all' | '247_only' | 'partners_only' = 'all',
  radiusKm = 1.5
): ZoneCoverageSummary | null {
  return computeMultiZoneCoverageSummary([zoneId], allPharmacies, coverageMode, radiusKm);
}

export interface PartnerCoverageSummary {
  totalPartners: number;
  partnerSharePct: number;
  coveredAreaKm2: number;
  coveragePct: number;
  uncoveredPct: number;
  zonesWithPartners: number;
  totalZones: number;
  tierCounts: Record<OperatingCategory, number>;
  zoneBreakdown: Array<{
    zoneId: LahoreZone;
    zoneName: string;
    partnerCount: number;
    totalCount: number;
    partnerSharePct: number;
  }>;
  zeroPartnerZones: Array<{
    zoneId: LahoreZone;
    zoneName: string;
    totalCount: number;
    hours24Count: number;
  }>;
}

/**
 * Computes dedicated Partner Network coverage metrics, operating tier mix,
 * and expansion gap zones (zones with zero active Partner pharmacies).
 */
export function computePartnerCoverageSummary(allPharmacies: Pharmacy[]): PartnerCoverageSummary {
  const partners = allPharmacies.filter((p) => Boolean(p.isPartner));
  const stats = computeCoverageStats(allPharmacies, 'partners_only');
  const tierCounts = countPharmaciesByOperatingTier(partners);

  const byZone = new Map<LahoreZone, { total: number; partners: number; hours24: number }>();
  for (const z of LAHORE_ZONES) {
    byZone.set(z.id, { total: 0, partners: 0, hours24: 0 });
  }
  for (const p of allPharmacies) {
    const bucket = byZone.get(p.zone);
    if (!bucket) continue;
    bucket.total++;
    if (p.isPartner) bucket.partners++;
    if (p.hoursStatus === 'VERIFIED_24_7' || p.operatingCategory === '24_hours') {
      bucket.hours24++;
    }
  }

  const zoneBreakdown: PartnerCoverageSummary['zoneBreakdown'] = [];
  const zeroPartnerZones: PartnerCoverageSummary['zeroPartnerZones'] = [];

  for (const z of LAHORE_ZONES) {
    const b = byZone.get(z.id)!;
    if (b.partners > 0) {
      zoneBreakdown.push({
        zoneId: z.id,
        zoneName: z.name,
        partnerCount: b.partners,
        totalCount: b.total,
        partnerSharePct: b.total > 0 ? Math.round((b.partners / b.total) * 1000) / 10 : 0,
      });
    } else if (b.total > 0) {
      zeroPartnerZones.push({
        zoneId: z.id,
        zoneName: z.name,
        totalCount: b.total,
        hours24Count: b.hours24,
      });
    }
  }

  zoneBreakdown.sort((a, b) => b.partnerCount - a.partnerCount || b.totalCount - a.totalCount);
  zeroPartnerZones.sort((a, b) => b.hours24Count - a.hours24Count || b.totalCount - a.totalCount);

  return {
    totalPartners: partners.length,
    partnerSharePct:
      allPharmacies.length > 0
        ? Math.round((partners.length / allPharmacies.length) * 1000) / 10
        : 0,
    coveredAreaKm2: stats.coverageAreaKm2,
    coveragePct: stats.coveragePercentage,
    uncoveredPct: Math.max(0, Math.round((100 - stats.coveragePercentage) * 10) / 10),
    zonesWithPartners: zoneBreakdown.length,
    totalZones: LAHORE_ZONES.filter((z) => (byZone.get(z.id)?.total ?? 0) > 0).length,
    tierCounts,
    zoneBreakdown,
    zeroPartnerZones,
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
  address?: string,
  appleMapUrl?: string
): string {
  if (appleMapUrl && (appleMapUrl.includes('place-id=') || appleMapUrl.includes('auid='))) {
    return appleMapUrl;
  }
  if (appleMapPlaceId && appleMapPlaceId.length > 5 && /^I[A-Z0-9]+$/i.test(appleMapPlaceId)) {
    const addr = encodeURIComponent(address || 'Lahore, Pakistan');
    const n = encodeURIComponent(name);
    return `https://maps.apple.com/place?place-id=${appleMapPlaceId}&address=${addr}&coordinate=${lat}%2C${lng}&name=${n}`;
  }
  const encoded = encodeURIComponent(name);
  return `https://maps.apple.com/?q=${encoded}&ll=${lat},${lng}&z=17`;
}

export function getMobileOs(): 'ios' | 'android' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  ) {
    return 'ios';
  }
  return 'desktop';
}

/**
 * Returns native-app-first Directions & Place URLs:
 * - iOS phones/iPads: `maps://` URL scheme opens the native Apple Maps app directly.
 * - Android phones/tablets: `https://www.google.com/maps/dir/` & `geo:` URIs launch native Google Maps app.
 * - Desktop: uses official `https://maps.apple.com/...` web URLs.
 */
export function getNativeMapLinks(
  lat: number,
  lng: number,
  name: string,
  appleMapPlaceId?: string,
  address?: string,
  appleMapUrl?: string
): {
  platform: 'ios' | 'android' | 'desktop';
  openNativeApp: boolean;
  directionsUrl: string;
  placeUrl: string;
  openPlaceLabel: string;
} {
  const platform = getMobileOs();
  const encodedName = encodeURIComponent(name);

  if (platform === 'ios') {
    return {
      platform,
      openNativeApp: true,
      directionsUrl: `maps://?daddr=${lat},${lng}&dirflg=d&q=${encodedName}`,
      placeUrl: `maps://?q=${encodedName}&ll=${lat},${lng}`,
      openPlaceLabel: 'Open in Apple Maps App',
    };
  }

  if (platform === 'android') {
    return {
      platform,
      openNativeApp: true,
      directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
      placeUrl: `geo:${lat},${lng}?q=${lat},${lng}(${encodedName})`,
      openPlaceLabel: 'Open in Google Maps App',
    };
  }

  return {
    platform,
    openNativeApp: false,
    directionsUrl: `https://maps.apple.com/?daddr=${lat},${lng}&dirflg=d`,
    placeUrl: getOpenInAppleMapsUrl(lat, lng, name, appleMapPlaceId, address, appleMapUrl),
    openPlaceLabel: 'Open in Official Apple Maps',
  };
}

// ── Operating Hours Categories & Real-Time Open/Closed Engine ──────────────

export const OPERATING_CATEGORIES: OperatingCategory[] = [
  '24_hours',
  '20_hours',
  '15_hours',
  '12_hours',
  'under_12',
  'unknown',
];

export const OPERATING_CATEGORY_CONFIG: Record<
  OperatingCategory,
  {
    label: string;
    shortLabel: string;
    badge: string;
    color: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
    description: string;
    minHours: number;
    sortOrder: number;
  }
> = {
  '24_hours': {
    label: '24 Hours (Round-the-clock)',
    shortLabel: '24 Hours',
    badge: '24h Daily',
    color: '#22c55e', // Green
    bgClass: 'bg-emerald-500/15',
    textClass: 'text-emerald-400',
    borderClass: 'border-emerald-500/40',
    description: 'Open 24/7 day and night (24 hrs/day)',
    minHours: 24,
    sortOrder: 1,
  },
  '20_hours': {
    label: '20+ Hours (20–23.9 hrs/day)',
    shortLabel: '20h+ Daily',
    badge: '20h+ Daily',
    color: '#22d3ee', // Luminous Aqua Cyan
    bgClass: 'bg-cyan-400/15',
    textClass: 'text-cyan-300',
    borderClass: 'border-cyan-400/50',
    description: 'Open 20–23.9 hrs/day (e.g. 6:00 AM – 2:00 AM)',
    minHours: 20,
    sortOrder: 2,
  },
  '15_hours': {
    label: '15+ Hours (15–19.9 hrs/day)',
    shortLabel: '15h+ Daily',
    badge: '15h+ Daily',
    color: '#6366f1', // Royal Indigo-Blue
    bgClass: 'bg-indigo-500/20',
    textClass: 'text-indigo-300',
    borderClass: 'border-indigo-400/50',
    description: 'Open 15–19.9 hrs/day (e.g. 7:00 AM – 2:00 AM)',
    minHours: 15,
    sortOrder: 3,
  },
  '12_hours': {
    label: '12+ Hours (12–14.9 hrs/day)',
    shortLabel: '12h+ Daily',
    badge: '12h+ Daily',
    color: '#d946ef', // Orchid / Fuchsia Purple
    bgClass: 'bg-fuchsia-500/15',
    textClass: 'text-fuchsia-300',
    borderClass: 'border-fuchsia-400/45',
    description: 'Open 12–14.9 hrs/day (e.g. 9:00 AM – 11:00 PM)',
    minHours: 12,
    sortOrder: 4,
  },
  under_12: {
    label: 'Under 12 Hours (<12 hrs/day)',
    shortLabel: '< 12h Daily',
    badge: '<12h Daily',
    color: '#eab308', // Amber/Yellow
    bgClass: 'bg-amber-500/15',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-500/40',
    description: 'Daytime / short shift (<12 hrs/day, e.g. 9 AM – 5 PM)',
    minHours: 1,
    sortOrder: 5,
  },
  unknown: {
    label: 'Hours Unspecified',
    shortLabel: 'Unknown',
    badge: 'Unknown',
    color: '#6b7280', // Gray
    bgClass: 'bg-gray-500/15',
    textClass: 'text-gray-400',
    borderClass: 'border-gray-500/40',
    description: 'Hours not published on Apple Maps',
    minHours: 0,
    sortOrder: 6,
  },
};

/** Format minutes from midnight to readable 12-hour AM/PM string */
export function formatMinutesTo12h(minutes: number): string {
  const norm = ((minutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(norm / 60);
  const m = norm % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const mm = m > 0 ? `:${m.toString().padStart(2, '0')}` : ':00';
  return `${h12}${mm} ${ampm}`;
}

/** Parses single time string like "7:00 AM", "7 AM", "02:00", "11:30 PM" into minutes from 00:00 */
export function parseTimeToMinutes(timeStr: string, defaultAmPm?: 'AM' | 'PM'): number | null {
  const clean = timeStr.trim().toUpperCase();
  const match = clean.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!match) return null;

  let hour = parseInt(match[1], 10);
  const min = match[2] ? parseInt(match[2], 10) : 0;
  const ampm = (match[3] as 'AM' | 'PM' | undefined) || defaultAmPm;

  if (ampm === 'PM' && hour < 12) hour += 12;
  if (ampm === 'AM' && hour === 12) hour = 0;

  return hour * 60 + min;
}

interface ScheduleInterval {
  startM: number;
  endM: number; // 1440 for full 24h day, or 0..1439 clock time (endM < startM means crosses midnight)
  durationMins: number;
}

const DAY_PREFIX_ORDER = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const DAY_SHORT_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function parseDayTokenIndex(tok: string): number {
  const s = tok.trim().toLowerCase().slice(0, 3);
  return DAY_PREFIX_ORDER.indexOf(s as (typeof DAY_PREFIX_ORDER)[number]);
}

function expandDaySpec(spec: string): number[] | null {
  const clean = spec.trim().toLowerCase();
  if (!clean || /every\s*day|daily|mon\s*[-–]\s*sun|sun\s*[-–]\s*sat/i.test(clean)) {
    return [0, 1, 2, 3, 4, 5, 6];
  }
  const rangeMatch = clean.match(/^([a-z]+)\s*(?:[-–]|to)\s*([a-z]+)$/i);
  if (rangeMatch) {
    const startIdx = parseDayTokenIndex(rangeMatch[1]);
    const endIdx = parseDayTokenIndex(rangeMatch[2]);
    if (startIdx >= 0 && endIdx >= 0) {
      const days: number[] = [];
      let cur = startIdx;
      for (let guard = 0; guard < 7; guard++) {
        days.push(cur);
        if (cur === endIdx) break;
        cur = (cur + 1) % 7;
      }
      return days;
    }
  }
  const single = parseDayTokenIndex(clean);
  return single >= 0 ? [single] : null;
}

/**
 * Parses single-day or multi-day Apple Maps hours (including Jumma breaks & day-closed clauses)
 * into a 7-day schedule array indexed by JS/PKT day (0=Sun .. 6=Sat).
 */
function parseWeeklySchedule(raw: string): { matchedAny: boolean; dayMap: ScheduleInterval[][] } {
  const dayMap: ScheduleInterval[][] = Array.from({ length: 7 }, () => []);
  const segments = raw.split(/\s*·\s*/);
  let matchedAny = false;

  const dayRegex =
    /^(Every\s*Day|Daily|(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs?)?|Fri|Sat(?:ur)?|Sun)(?:day)?(?:\s*(?:–|-|to)\s*(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs?)?|Fri|Sat(?:ur)?|Sun)(?:day)?)?)\s*[:,]?\s*(.*)$/i;

  for (const seg of segments) {
    const trimmedSeg = seg.trim();
    if (!trimmedSeg) continue;

    let targetDays = [0, 1, 2, 3, 4, 5, 6];
    let body = trimmedSeg;

    const dm = trimmedSeg.match(dayRegex);
    if (dm) {
      const parsedDays = expandDaySpec(dm[1]);
      if (parsedDays) {
        targetDays = parsedDays;
        body = dm[2].trim();
      }
    }

    if (/\bclosed\b/i.test(body)) {
      matchedAny = true;
      for (const d of targetDays) dayMap[d] = [];
      continue;
    }

    if (/24\s*(hours?|hrs?|\/7)|round\s*the\s*clock|always\s*open/i.test(body)) {
      matchedAny = true;
      for (const d of targetDays) {
        dayMap[d] = [{ startM: 0, endM: 1440, durationMins: 1440 }];
      }
      continue;
    }

    const rangeMatches = Array.from(
      body.matchAll(
        /(\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)\s*(?:–|-|to)\s*(\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)/gi
      )
    );
    if (rangeMatches.length > 0) {
      const ivs: ScheduleInterval[] = [];
      for (const rm of rangeMatches) {
        const s = parseTimeToMinutes(rm[1].trim());
        const e = parseTimeToMinutes(rm[2].trim());
        if (s !== null && e !== null) {
          let durationMins: number;
          let normalizedEnd = e;
          if (s === e && /am|pm/i.test(rm[0])) {
            durationMins = 1440;
            normalizedEnd = 1440;
          } else if (e < s) {
            durationMins = 1440 - s + e;
          } else {
            durationMins = e - s;
          }
          ivs.push({ startM: s === e ? 0 : s, endM: normalizedEnd, durationMins });
        }
      }
      if (ivs.length > 0) {
        matchedAny = true;
        for (const d of targetDays) dayMap[d] = ivs;
      }
    }
  }

  return { matchedAny, dayMap };
}

function isUnspecifiedHoursRaw(raw: string): boolean {
  return !raw || /^(hours?\s*unknown|unknown|n\/a|none|-)$/i.test(raw);
}

/**
 * Parses raw hours string or status from Apple Maps into structured category, duration, and minutes.
 * Always resolves strictly from real `hoursRaw` when present, never leaving stale status tags behind.
 */
export function parseOperatingHours(
  hoursRaw?: string,
  hoursStatus?: HoursStatus
): {
  category: OperatingCategory;
  dailyHoursDuration: number;
  openTimeMinutes?: number;
  closeTimeMinutes?: number;
  hoursRawFormatted: string;
  hoursStatus: HoursStatus;
} {
  const raw = (hoursRaw || '').trim();
  const unspecified = isUnspecifiedHoursRaw(raw);

  // 1. Always evaluate real raw schedule string when published
  if (!unspecified) {
    if (/^(permanently|temporarily)\s*closed$/i.test(raw)) {
      return {
        category: 'unknown',
        dailyHoursDuration: 0,
        hoursRawFormatted: raw,
        hoursStatus: 'CLOSED',
      };
    }

    const { matchedAny, dayMap } = parseWeeklySchedule(raw);
    if (matchedAny) {
      const dayMins = dayMap.map((ivs) => ivs.reduce((sum, iv) => sum + iv.durationMins, 0));
      const totalWeeklyMins = dayMins.reduce((a, b) => a + b, 0);

      if (totalWeeklyMins === 0) {
        return {
          category: 'unknown',
          dailyHoursDuration: 0,
          hoursRawFormatted: raw,
          hoursStatus: 'CLOSED',
        };
      }

      const avgHours = totalWeeklyMins / 60 / 7;
      const allDays24 = dayMins.every((m) => m >= 1435);

      // Representative open/close minutes from first open day (prefer Mon/Sun weekday if uniform)
      const firstOpenDay = dayMap.find((ivs) => ivs.length > 0) || [];
      const openTimeMinutes = firstOpenDay[0]?.startM;
      const closeTimeMinutes = firstOpenDay[firstOpenDay.length - 1]?.endM;

      if (allDays24) {
        return {
          category: '24_hours',
          dailyHoursDuration: 24,
          openTimeMinutes: 0,
          closeTimeMinutes: 1440,
          hoursRawFormatted: raw,
          hoursStatus: hoursStatus === 'REPORTED_24_7' ? 'REPORTED_24_7' : 'VERIFIED_24_7',
        };
      }

      let category: OperatingCategory = 'under_12';
      if (avgHours >= 20) {
        category = '20_hours';
      } else if (avgHours >= 15) {
        category = '15_hours';
      } else if (avgHours >= 12) {
        category = '12_hours';
      } else {
        category = 'under_12';
      }

      return {
        category,
        dailyHoursDuration: Math.round(avgHours * 10) / 10,
        openTimeMinutes,
        closeTimeMinutes,
        hoursRawFormatted: raw,
        hoursStatus: 'REGULAR_HOURS',
      };
    }
  }

  // 2. Fallback when raw hours string is absent/unrecognized
  if (hoursStatus === 'CLOSED') {
    return {
      category: 'unknown',
      dailyHoursDuration: 0,
      hoursRawFormatted: 'Closed',
      hoursStatus: 'CLOSED',
    };
  }

  if (hoursStatus === 'VERIFIED_24_7' || hoursStatus === 'REPORTED_24_7') {
    return {
      category: '24_hours',
      dailyHoursDuration: 24,
      openTimeMinutes: 0,
      closeTimeMinutes: 1440,
      hoursRawFormatted: !unspecified ? raw : 'Open 24 Hours',
      hoursStatus,
    };
  }

  // 3. Default Unknown
  return {
    category: 'unknown',
    dailyHoursDuration: 0,
    hoursRawFormatted: !unspecified ? raw : 'Hours Unknown',
    hoursStatus: hoursStatus || 'UNKNOWN',
  };
}

/**
 * Returns current minutes, formatted local time, and day of week (0=Sun..6=Sat) in PKT (UTC+5)
 */
export function getPakistanCurrentMinutes(targetDate?: Date): {
  currentMinutes: number;
  timeString: string;
  dayOfWeek: number;
} {
  const now = targetDate || new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const pktDate = new Date(utc + 5 * 3600000);
  const h = pktDate.getHours();
  const m = pktDate.getMinutes();
  const currentMinutes = h * 60 + m;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const mm = m < 10 ? `0${m}` : m;
  const timeString = `${h12}:${mm} ${ampm} PKT`;
  return { currentMinutes, timeString, dayOfWeek: pktDate.getDay() };
}

/**
 * Real-time calculator for pharmacy open/closed status and tier
 */
export function getPharmacyOperatingInfo(p: Pharmacy, targetDate?: Date): OperatingHoursInfo {
  const effectiveCategory = getEffectiveOperatingCategory(p);

  // 1. Closed status
  if (p.hoursStatus === 'CLOSED') {
    return {
      category: 'unknown',
      durationHours: 0,
      isOpenNow: false,
      statusLabel: '🔴 CLOSED',
      detailText: 'Temporarily / Permanently Closed',
      badgeColor: '#ef4444',
    };
  }

  // 2. Full 7-day 24/7 Pharmacy
  if (effectiveCategory === '24_hours') {
    return {
      category: '24_hours',
      durationHours: 24,
      isOpenNow: true,
      statusLabel: '🟢 OPEN NOW',
      detailText: 'Open 24/7 (Round-the-clock)',
      badgeColor: '#22c55e',
      openTimeStr: '12:00 AM',
      closeTimeStr: '11:59 PM',
    };
  }

  // 3. Evaluate weekly schedule against current PKT day & time (supports day-specific closures & split shifts)
  const raw = (p.hoursRaw || '').trim();
  const duration = p.dailyHoursDuration || 0;
  const { currentMinutes, dayOfWeek } = getPakistanCurrentMinutes(targetDate);

  if (raw && !isUnspecifiedHoursRaw(raw)) {
    const { matchedAny, dayMap } = parseWeeklySchedule(raw);
    if (matchedAny) {
      const prevDay = (dayOfWeek + 6) % 7;

      // Check overnight shift carried over from yesterday (e.g. yesterday 7 AM – 2 AM checked at 1 AM today)
      for (const iv of dayMap[prevDay]) {
        if (iv.endM < 1440 && iv.endM < iv.startM && currentMinutes < iv.endM) {
          const closeStr = formatMinutesTo12h(iv.endM);
          return {
            category: effectiveCategory,
            durationHours: duration,
            isOpenNow: true,
            statusLabel: '🟢 OPEN NOW',
            detailText: `Closes at ${closeStr}`,
            badgeColor: '#22c55e',
            openTimeStr: formatMinutesTo12h(iv.startM),
            closeTimeStr: closeStr,
          };
        }
      }

      const todayIntervals = dayMap[dayOfWeek];
      // Check all intervals scheduled for today
      for (const iv of todayIntervals) {
        if (iv.startM === 0 && iv.endM === 1440) {
          return {
            category: effectiveCategory,
            durationHours: duration,
            isOpenNow: true,
            statusLabel: '🟢 OPEN NOW',
            detailText: `Open 24 Hours today (${DAY_SHORT_LABELS[dayOfWeek]})`,
            badgeColor: '#22c55e',
            openTimeStr: '12:00 AM',
            closeTimeStr: '11:59 PM',
          };
        }
        const isInShift =
          iv.endM <= iv.startM
            ? currentMinutes >= iv.startM
            : currentMinutes >= iv.startM && currentMinutes < iv.endM;
        if (isInShift) {
          const closeStr = iv.endM === 0 || iv.endM === 1440 ? '12:00 AM' : formatMinutesTo12h(iv.endM);
          return {
            category: effectiveCategory,
            durationHours: duration,
            isOpenNow: true,
            statusLabel: '🟢 OPEN NOW',
            detailText: `Closes at ${closeStr}`,
            badgeColor: '#22c55e',
            openTimeStr: formatMinutesTo12h(iv.startM),
            closeTimeStr: closeStr,
          };
        }
      }

      // Upcoming shift later today (including post-Jumma afternoon shift)
      const nextToday = todayIntervals.find((iv) => iv.startM > currentMinutes);
      if (nextToday) {
        const openStr = formatMinutesTo12h(nextToday.startM);
        return {
          category: effectiveCategory,
          durationHours: duration,
          isOpenNow: false,
          statusLabel: '🔴 CLOSED NOW',
          detailText: `Opens today at ${openStr}`,
          badgeColor: '#ef4444',
          openTimeStr: openStr,
          closeTimeStr: formatMinutesTo12h(nextToday.endM),
        };
      }

      // Look ahead to the next open day
      for (let offset = 1; offset <= 7; offset++) {
        const nextDayIdx = (dayOfWeek + offset) % 7;
        const iv = dayMap[nextDayIdx][0];
        if (iv) {
          const nextOpenStr = formatMinutesTo12h(iv.startM);
          const dayNote =
            todayIntervals.length === 0
              ? `Closed ${DAY_SHORT_LABELS[dayOfWeek]} • Opens ${DAY_SHORT_LABELS[nextDayIdx]} ${nextOpenStr}`
              : `Opens ${offset === 1 ? 'tomorrow' : DAY_SHORT_LABELS[nextDayIdx]} at ${nextOpenStr}`;
          return {
            category: effectiveCategory,
            durationHours: duration,
            isOpenNow: false,
            statusLabel: '🔴 CLOSED NOW',
            detailText: dayNote,
            badgeColor: '#ef4444',
            openTimeStr: nextOpenStr,
            closeTimeStr: formatMinutesTo12h(iv.endM),
          };
        }
      }
    }
  }

  // 4. Fallback for stored openTimeMinutes / closeTimeMinutes without raw string
  const openM = p.openTimeMinutes;
  const closeM = p.closeTimeMinutes;
  if (openM !== undefined && closeM !== undefined) {
    const isOpen =
      closeM < openM
        ? currentMinutes >= openM || currentMinutes < closeM
        : currentMinutes >= openM && currentMinutes < closeM;
    const openTimeStr = formatMinutesTo12h(openM);
    const closeTimeStr = formatMinutesTo12h(closeM);
    return {
      category: effectiveCategory,
      durationHours: duration,
      isOpenNow: isOpen,
      statusLabel: isOpen ? '🟢 OPEN NOW' : '🔴 CLOSED NOW',
      detailText: isOpen ? `Closes at ${closeTimeStr}` : `Opens at ${openTimeStr}`,
      badgeColor: isOpen ? '#22c55e' : '#ef4444',
      openTimeStr,
      closeTimeStr,
    };
  }

  // 5. Unknown
  return {
    category: effectiveCategory,
    durationHours: duration,
    isOpenNow: null,
    statusLabel: '⚪ HOURS UNKNOWN',
    detailText: 'Hours not specified on Apple Maps',
    badgeColor: '#6b7280',
  };
}

/**
 * Enriches a pharmacy object with parsed operating hours, duration category, and minutes
 */
export function enrichPharmacyWithOperatingHours(p: Pharmacy): Pharmacy {
  const parsed = parseOperatingHours(p.hoursRaw, p.hoursStatus);
  const hasRealRaw = !isUnspecifiedHoursRaw((p.hoursRaw || '').trim());
  return {
    ...p,
    hoursStatus: parsed.hoursStatus,
    hoursRaw: hasRealRaw ? p.hoursRaw : undefined,
    operatingCategory: parsed.category,
    dailyHoursDuration: parsed.dailyHoursDuration,
    openTimeMinutes: parsed.openTimeMinutes,
    closeTimeMinutes: parsed.closeTimeMinutes,
  };
}

/**
 * Counts pharmacies grouped into each OperatingCategory using resolved hours/status.
 */
export function countPharmaciesByOperatingTier(
  pharmacies: Pharmacy[]
): Record<OperatingCategory, number> {
  const counts: Record<OperatingCategory, number> = {
    '24_hours': 0,
    '20_hours': 0,
    '15_hours': 0,
    '12_hours': 0,
    under_12: 0,
    unknown: 0,
  };
  for (const p of pharmacies) {
    counts[getEffectiveOperatingCategory(p)]++;
  }
  return counts;
}

export interface UncoveredCell {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/**
 * Computes fine ~280m merged uncovered regions inside the target boundary polygon
 * where zero active pharmacies fall within `radiusKm` (default 1.5 km).
 * Horizontal and vertical strip merging keeps MapKit overlay count low (~250-400)
 * while matching the circular coverage boundary tightly.
 */
export function computeUncoveredGapCells(
  pharmacies: Pharmacy[],
  zonePolygons: [number, number][] | [number, number][][],
  radiusKm = 1.5
): UncoveredCell[] {
  if (!zonePolygons || zonePolygons.length === 0) return [];
  const polys: [number, number][][] = Array.isArray(zonePolygons[0]?.[0])
    ? (zonePolygons as [number, number][][])
    : [zonePolygons as [number, number][]];
  const validPolys = polys.filter((poly) => poly.length >= 3);
  if (validPolys.length === 0) return [];

  let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
  for (const poly of validPolys) {
    for (const [lng, lat] of poly) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
  }

  const stepLat = 0.0025; // ~277m N-S
  const stepLng = 0.0030; // ~284m E-W at Lahore latitude
  const rowCount = Math.ceil((maxLat - minLat) / stepLat);
  const colCount = Math.ceil((maxLng - minLng) / stepLng);
  const radiusSq = radiusKm * radiusKm;
  const kmPerDegLat = 110.87;
  const kmPerDegLng = 94.86;

  // Quick coordinate-distance check against covered pharmacies
  const isCoveredPoint = (cLat: number, cLng: number): boolean => {
    for (let i = 0; i < pharmacies.length; i++) {
      const p = pharmacies[i];
      const dy = (cLat - p.lat) * kmPerDegLat;
      const dx = (cLng - p.lng) * kmPerDegLng;
      if (dx * dx + dy * dy <= radiusSq) return true;
    }
    return false;
  };

  const merged: UncoveredCell[] = [];
  let prevRowMap = new Map<string, UncoveredCell>();

  for (let r = 0; r < rowCount; r++) {
    const lat0 = minLat + r * stepLat;
    const lat1 = minLat + (r + 1) * stepLat;
    const cLat = (lat0 + lat1) / 2;

    const curRowMap = new Map<string, UncoveredCell>();
    let runStartCol: number | null = null;

    const flushRun = (endCol: number) => {
      if (runStartCol === null) return;
      const key = `${runStartCol}:${endCol}`;
      const existing = prevRowMap.get(key);
      if (existing) {
        existing.maxLat = lat1;
        curRowMap.set(key, existing);
      } else {
        const cell: UncoveredCell = {
          minLat: lat0,
          maxLat: lat1,
          minLng: minLng + runStartCol * stepLng,
          maxLng: minLng + endCol * stepLng,
        };
        merged.push(cell);
        curRowMap.set(key, cell);
      }
      runStartCol = null;
    };

    for (let c = 0; c < colCount; c++) {
      const lng0 = minLng + c * stepLng;
      const lng1 = minLng + (c + 1) * stepLng;
      const cLng = (lng0 + lng1) / 2;
      const uncovered = validPolys.some((poly) => pointInPolygon(cLat, cLng, poly)) && !isCoveredPoint(cLat, cLng);
      if (uncovered) {
        if (runStartCol === null) runStartCol = c;
      } else if (runStartCol !== null) {
        flushRun(c);
      }
    }
    flushRun(colCount);
    prevRowMap = curRowMap;
  }

  return merged;
}



