// Hook for Apple Maps pharmacy search using MapKit JS APIs

import { useCallback } from 'react';
import { usePharmacyStore } from '../store/pharmacyStore';
import { isLocalDesktopRuntime } from '../lib/supabaseClient';
import {
  LAHORE_CENTER,
  LAHORE_SPAN,
  LAHORE_SEARCH_GRID,
  LAHORE_ZONES,
  PHARMACY_SEARCH_TERMS,
} from '../data/lahoreZones';
import {
  generateId,
  assignZone,
  normalizePharmacyName,
  haversineDistance,
  isValidPharmacyPlace,
  enrichPharmacyWithOperatingHours,
} from '../utils/geoUtils';
import type { Pharmacy, LahoreZone } from '../types';

const COVERAGE_RADIUS_KM = 1.5;

function extractPlaceId(place: mapkit.Place): string | undefined {
  const p = place as unknown as { id?: string; _originalResult?: { id?: string } };
  return p.id || p._originalResult?.id;
}

function extractPlacePhone(place: mapkit.Place): string | undefined {
  const p = place as unknown as { telephone?: string; phoneNumber?: string };
  return p.telephone || p.phoneNumber || undefined;
}

function extractPlaceHours(place: mapkit.Place): string | undefined {
  const p = place as unknown as {
    hours?: string | string[];
    openingHours?: string | string[];
    _originalResult?: { hours?: string | string[]; openingHours?: string | string[] };
  };
  const raw = p.hours || p.openingHours || p._originalResult?.hours || p._originalResult?.openingHours;
  if (Array.isArray(raw)) return raw.join(', ');
  if (raw) return String(raw);
  return undefined;
}

export function usePharmacySearch() {
  const { addPharmacies, setIsSearching, mapkitStatus } = usePharmacyStore();

  const searchSingleRegion = useCallback(
    (
      lat: number,
      lng: number,
      term: string,
      radiusKm: number = 3
    ): Promise<Pharmacy[]> => {
      return new Promise((resolve) => {
        if (!window.mapkit) { resolve([]); return; }

        const radiusDeg = radiusKm / 111;
        const region = new window.mapkit.CoordinateRegion(
          new window.mapkit.Coordinate(lat, lng),
          new window.mapkit.CoordinateSpan(radiusDeg * 2, radiusDeg * 2)
        );

        const search = new window.mapkit.Search({
          region,
          includePointsOfInterest: true,
          includeAddresses: true,
        });

        search.search(term, (err: unknown, data: { places: mapkit.Place[] }) => {
          if (err || !data?.places) { resolve([]); return; }

          const pharmacies: Pharmacy[] = [];
          for (const place of data.places) {
            const coord = place.coordinate;
            if (!coord) continue;

            // Reject results outside the search radius
            const dist = haversineDistance(lat, lng, coord.latitude, coord.longitude);
            if (dist > radiusKm * 1.3) continue;

            const cat = (place as unknown as { pointOfInterestCategory?: string }).pointOfInterestCategory;
            if (!isValidPharmacyPlace(place.name || '', cat)) continue;

            const hoursText = extractPlaceHours(place);
            pharmacies.push(
              enrichPharmacyWithOperatingHours({
                id: generateId('amk'),
                appleMapPlaceId: extractPlaceId(place),
                name: place.name || 'Unknown Pharmacy',
                address: place.formattedAddress || '',
                lat: coord.latitude,
                lng: coord.longitude,
                phone: extractPlacePhone(place),
                hoursStatus: hoursText ? (/24\s*hour|24\/7/i.test(hoursText) ? 'VERIFIED_24_7' : 'REGULAR_HOURS') : 'UNKNOWN',
                hoursRaw: hoursText,
                hoursConfidence: hoursText ? 'medium' : 'low',
                verificationStatus: 'UNVERIFIED' as const,
                contactStatus: 'NOT_CONTACTED' as const,
                dataSource: 'APPLE_MAPS_SEARCH' as const,
                zone: assignZone(coord.latitude, coord.longitude),
                discoveredAt: new Date().toISOString(),
                lastUpdated: new Date().toISOString(),
              })
            );
          }

          resolve(pharmacies);
        });
      });
    },
    []
  );

  const searchPOICategory = useCallback(
    (lat: number, lng: number, radiusKm: number = 3): Promise<Pharmacy[]> => {
      return new Promise((resolve) => {
        if (!window.mapkit?.PointsOfInterestSearch) { resolve([]); return; }

        try {
          const poiFilter = window.mapkit.PointOfInterestFilter.including([
            window.mapkit.PointOfInterestCategory.pharmacy,
          ]);

          const radiusDeg = radiusKm / 111;
          const region = new window.mapkit.CoordinateRegion(
            new window.mapkit.Coordinate(lat, lng),
            new window.mapkit.CoordinateSpan(radiusDeg * 2, radiusDeg * 2)
          );

          const poiSearch = new window.mapkit.PointsOfInterestSearch({
            region,
            pointOfInterestFilter: poiFilter,
          });

          poiSearch.search((err: unknown, data: { places: mapkit.Place[] }) => {
            if (err || !data?.places) { resolve([]); return; }

            const pharmacies: Pharmacy[] = [];
            for (const place of data.places) {
              const coord = place.coordinate;
              if (!coord) continue;

              const dist = haversineDistance(lat, lng, coord.latitude, coord.longitude);
              if (dist > radiusKm * 1.3) continue;

              const cat = (place as unknown as { pointOfInterestCategory?: string }).pointOfInterestCategory;
              if (!isValidPharmacyPlace(place.name || '', cat)) continue;

              const hoursText = extractPlaceHours(place);
              pharmacies.push(
                enrichPharmacyWithOperatingHours({
                  id: generateId('poi'),
                  appleMapPlaceId: extractPlaceId(place),
                  name: place.name || 'Unknown Pharmacy',
                  address: place.formattedAddress || '',
                  lat: coord.latitude,
                  lng: coord.longitude,
                  phone: extractPlacePhone(place),
                  hoursStatus: hoursText ? (/24\s*hour|24\/7/i.test(hoursText) ? 'VERIFIED_24_7' : 'REGULAR_HOURS') : 'UNKNOWN',
                  hoursRaw: hoursText,
                  hoursConfidence: hoursText ? 'medium' : 'low',
                  verificationStatus: 'UNVERIFIED' as const,
                  contactStatus: 'NOT_CONTACTED' as const,
                  dataSource: 'APPLE_MAPS_POI' as const,
                  zone: assignZone(coord.latitude, coord.longitude),
                  discoveredAt: new Date().toISOString(),
                  lastUpdated: new Date().toISOString(),
                })
              );
            }

            resolve(pharmacies);
          });
        } catch {
          resolve([]);
        }
      });
    },
    []
  );

  /**
   * Deduplicate a list of pharmacies using place ID, proximity, and name matching
   */
  const deduplicate = useCallback((incoming: Pharmacy[]): Pharmacy[] => {
    const result: Pharmacy[] = [];
    for (const p of incoming) {
      const isDup = result.some((existing) => {
        if (p.appleMapPlaceId && existing.appleMapPlaceId && p.appleMapPlaceId === existing.appleMapPlaceId) return true;
        const dist = haversineDistance(existing.lat, existing.lng, p.lat, p.lng);
        // Only consider duplicate if practically on top of each other (< 4 meters) AND matching names
        if (dist < 0.004) {
          const na = normalizePharmacyName(existing.name);
          const nb = normalizePharmacyName(p.name);
          if (na && na === nb) return true;
        }
        return false;
      });
      if (!isDup) result.push(p);
    }
    return result;
  }, []);

  /**
   * Full city-wide pharmacy discovery using grid-based multi-region search
   */
  const runCityWideSearch = useCallback(async () => {
    if (mapkitStatus.mode !== 'live') {
      console.warn('MapKit not in live mode — skipping search');
      return;
    }

    setIsSearching(true, 'Starting city-wide search...');
    const allFound: Pharmacy[] = [];

    const totalOps = LAHORE_SEARCH_GRID.length * PHARMACY_SEARCH_TERMS.length + LAHORE_SEARCH_GRID.length;
    let completed = 0;

    for (const cell of LAHORE_SEARCH_GRID) {
      // POI category search per cell with fine 1.8km radius for street-level discovery
      const poiResults = await searchPOICategory(cell.lat, cell.lng, 1.8);
      allFound.push(...poiResults);
      completed++;
      setIsSearching(true, `Scanning ${cell.label}… (${completed}/${totalOps})`);

      // Focused search terms per commercial cell
      const activeTerms = ['pharmacy', 'medical store', 'chemist'];
      for (const term of activeTerms) {
        const textResults = await searchSingleRegion(cell.lat, cell.lng, `${term} ${cell.label} Lahore`, 1.8);
        allFound.push(...textResults);
        completed++;
        setIsSearching(true, `"${term}" in ${cell.label}… (${completed}/${totalOps})`);
        // Throttle to avoid rate limiting
        await new Promise((r) => setTimeout(r, 120));
      }
    }

    const unique = deduplicate(allFound);
    addPharmacies(unique);
    if (isLocalDesktopRuntime()) {
      try {
        fetch('http://localhost:3001/api/save-discovered-pharmacies', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pharmacies: unique }),
        }).catch(() => {});
      } catch {}
    }
    setIsSearching(false, `Discovered ${unique.length} unique pharmacies across Lahore!`);
  }, [mapkitStatus.mode, searchPOICategory, searchSingleRegion, deduplicate, addPharmacies, setIsSearching]);

  /**
   * Deep sub-grid Apple Maps discovery inside a single selected zone
   */
  const runZoneSearch = useCallback(async (zoneId: LahoreZone) => {
    if (mapkitStatus.mode !== 'live') return;
    const zone = LAHORE_ZONES.find((z) => z.id === zoneId);
    if (!zone) return;

    setIsSearching(true, `Scanning ${zone.name} via Apple Maps…`);
    let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
    for (const [lng, lat] of zone.polygon) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }

    const points: Array<{ lat: number; lng: number }> = [];
    for (const r of [0.25, 0.5, 0.75]) {
      for (const c of [0.25, 0.5, 0.75]) {
        points.push({
          lat: minLat + (maxLat - minLat) * r,
          lng: minLng + (maxLng - minLng) * c,
        });
      }
    }

    const allFound: Pharmacy[] = [];
    const zoneTerms = ['pharmacy', 'medical store', 'chemist', '24 hour pharmacy'];
    let done = 0;
    const total = points.length * (1 + zoneTerms.length);

    for (const pt of points) {
      const poiResults = await searchPOICategory(pt.lat, pt.lng, 2.5);
      allFound.push(...poiResults);
      done++;
      setIsSearching(true, `Scanning ${zone.name}… (${done}/${total})`);

      for (const term of zoneTerms) {
        const res = await searchSingleRegion(pt.lat, pt.lng, `${term} ${zone.name} Lahore`, 2.5);
        allFound.push(...res);
        done++;
        setIsSearching(true, `Scanning ${zone.name}… (${done}/${total})`);
        await new Promise((r) => setTimeout(r, 150));
      }
    }

    const unique = deduplicate(allFound);
    addPharmacies(unique);
    if (isLocalDesktopRuntime()) {
      try {
        fetch('http://localhost:3001/api/save-discovered-pharmacies', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pharmacies: unique }),
        }).catch(() => {});
      } catch {}
    }
    setIsSearching(false, `Added ${unique.length} live places near ${zone.name}`);
  }, [mapkitStatus.mode, searchPOICategory, searchSingleRegion, deduplicate, addPharmacies, setIsSearching]);

  /**
   * Search current visible viewport on Apple Maps and extract all registered pharmacies
   */
  const searchViewport = useCallback(
    async (centerLat: number, centerLng: number, spanLat: number = 0.015, spanLng: number = 0.015): Promise<number> => {
      if (mapkitStatus.mode !== 'live') {
        alert('Apple MapKit JS is offline or in mock mode. Live token server is required to query Apple Maps.');
        return 0;
      }
      if (!window.mapkit) return 0;

      setIsSearching(true, 'Scanning Apple Maps in visible area...');

      const effectiveSpanLat = Math.min(Math.max(spanLat, 0.002), 0.08);
      const effectiveSpanLng = Math.min(Math.max(spanLng, 0.002), 0.08);

      const region = new window.mapkit.CoordinateRegion(
        new window.mapkit.Coordinate(centerLat, centerLng),
        new window.mapkit.CoordinateSpan(effectiveSpanLat, effectiveSpanLng)
      );

      // Strict bounding box for the visible camera area with an 8% margin
      const actualSpanLat = Math.max(spanLat, 0.002);
      const actualSpanLng = Math.max(spanLng, 0.002);
      const padLat = actualSpanLat * 0.08;
      const padLng = actualSpanLng * 0.08;
      const minLat = centerLat - actualSpanLat / 2 - padLat;
      const maxLat = centerLat + actualSpanLat / 2 + padLat;
      const minLng = centerLng - actualSpanLng / 2 - padLng;
      const maxLng = centerLng + actualSpanLng / 2 + padLng;

      const isInsideViewport = (lat: number, lng: number) =>
        lat >= minLat && lat <= maxLat && lng >= minLng && lng <= maxLng;

      const allFound: Pharmacy[] = [];

      // 1. POI Search in this viewport region
      if (window.mapkit.PointsOfInterestSearch && window.mapkit.PointOfInterestFilter) {
        try {
          const poiSearch = new window.mapkit.PointsOfInterestSearch({
            region,
            pointOfInterestFilter: window.mapkit.PointOfInterestFilter.including([
              window.mapkit.PointOfInterestCategory.pharmacy,
            ]),
          });

          await new Promise<void>((resolve) => {
            poiSearch.search((err: unknown, data: { places: mapkit.Place[] }) => {
              if (!err && data?.places) {
                for (const place of data.places) {
                  const coord = place.coordinate;
                  if (!coord) continue;

                  // Bounding check: must be strictly inside current visible viewport
                  if (!isInsideViewport(coord.latitude, coord.longitude)) continue;

                  // Business validation: reject massage centers, spas, salons, etc.
                  const cat = (place as unknown as { pointOfInterestCategory?: string }).pointOfInterestCategory;
                  if (!isValidPharmacyPlace(place.name || '', cat)) continue;

                  const hoursText = extractPlaceHours(place);
                  allFound.push(
                    enrichPharmacyWithOperatingHours({
                      id: generateId('poi'),
                      appleMapPlaceId: extractPlaceId(place),
                      name: place.name || 'Pharmacy',
                      address: place.formattedAddress || 'Lahore',
                      lat: coord.latitude,
                      lng: coord.longitude,
                      phone: extractPlacePhone(place),
                      hoursStatus: hoursText ? (/24\s*hour|24\/7/i.test(hoursText) ? 'VERIFIED_24_7' : 'REGULAR_HOURS') : 'UNKNOWN',
                      hoursRaw: hoursText,
                      hoursConfidence: hoursText ? 'medium' : 'low',
                      verificationStatus: 'UNVERIFIED',
                      contactStatus: 'NOT_CONTACTED',
                      dataSource: 'APPLE_MAPS_POI',
                      zone: assignZone(coord.latitude, coord.longitude),
                      discoveredAt: new Date().toISOString(),
                      lastUpdated: new Date().toISOString(),
                      isRecentlyAdded: true,
                    })
                  );
                }
              }
              resolve();
            });
          });
        } catch (e) {
          console.warn('Viewport POI notice:', e);
        }
      }

      // 2. Focused text queries in this viewport
      const terms = ['pharmacy', 'medical store', 'chemist'];
      for (const term of terms) {
        try {
          const search = new window.mapkit.Search({
            region,
            includePointsOfInterest: true,
            includeAddresses: false,
          });

          await new Promise<void>((resolve) => {
            search.search(term, (err: unknown, data: { places: mapkit.Place[] }) => {
              if (!err && data?.places) {
                for (const place of data.places) {
                  const coord = place.coordinate;
                  if (!coord) continue;

                  // Bounding check: must be strictly inside current visible viewport
                  if (!isInsideViewport(coord.latitude, coord.longitude)) continue;

                  // Business validation: reject massage centers, spas, salons, etc.
                  const cat = (place as unknown as { pointOfInterestCategory?: string }).pointOfInterestCategory;
                  if (!isValidPharmacyPlace(place.name || '', cat)) continue;

                  const hoursText = extractPlaceHours(place);
                  allFound.push(
                    enrichPharmacyWithOperatingHours({
                      id: generateId('amk'),
                      appleMapPlaceId: extractPlaceId(place),
                      name: place.name || 'Pharmacy',
                      address: place.formattedAddress || 'Lahore',
                      lat: coord.latitude,
                      lng: coord.longitude,
                      phone: extractPlacePhone(place),
                      hoursStatus: hoursText ? (/24\s*hour|24\/7/i.test(hoursText) ? 'VERIFIED_24_7' : 'REGULAR_HOURS') : 'UNKNOWN',
                      hoursRaw: hoursText,
                      hoursConfidence: hoursText ? 'medium' : 'low',
                      verificationStatus: 'UNVERIFIED',
                      contactStatus: 'NOT_CONTACTED',
                      dataSource: 'APPLE_MAPS_SEARCH',
                      zone: assignZone(coord.latitude, coord.longitude),
                      discoveredAt: new Date().toISOString(),
                      lastUpdated: new Date().toISOString(),
                      isRecentlyAdded: true,
                    })
                  );
                }
              }
              resolve();
            });
          });
          await new Promise((r) => setTimeout(r, 150));
        } catch (e) {
          console.warn('Viewport search notice:', e);
        }
      }

      const unique = deduplicate(allFound);
      const beforeCount = usePharmacyStore.getState().pharmacies.length;
      addPharmacies(unique);
      const afterCount = usePharmacyStore.getState().pharmacies.length;
      const added = afterCount - beforeCount;

      if (unique.length > 0 && isLocalDesktopRuntime()) {
        try {
          fetch('http://localhost:3001/api/save-discovered-pharmacies', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pharmacies: unique }),
          }).catch(() => {});
        } catch {}
      }

      setIsSearching(false, `Found ${unique.length} Apple Maps places (${added} new saved)`);
      return added;
    },
    [mapkitStatus.mode, setIsSearching, deduplicate, addPharmacies]
  );

  /**
   * Search Apple Maps for pharmacies by name or keywords across Lahore
   */
  const searchAppleMapsByName = useCallback(
    async (query: string): Promise<Pharmacy[]> => {
      const q = query.trim();
      if (!q) return [];
      if (!window.mapkit?.Search) return [];

      const region = new window.mapkit.CoordinateRegion(
        new window.mapkit.Coordinate(LAHORE_CENTER.lat, LAHORE_CENTER.lng),
        new window.mapkit.CoordinateSpan(LAHORE_SPAN.latDelta, LAHORE_SPAN.lngDelta)
      );

      const search = new window.mapkit.Search({
        region,
        includePointsOfInterest: true,
        includeAddresses: false,
      });

      // Construct targeted search query:
      // If query already contains medical/pharmacy words, keep as is + Lahore; otherwise add pharmacy
      const queryWithContext = /pharmacy|medical|chemist|store|pharma|dawa|medicos|dispensary/i.test(q)
        ? (q.toLowerCase().includes('lahore') ? q : `${q}, Lahore`)
        : (q.toLowerCase().includes('lahore') ? `${q} pharmacy` : `${q} pharmacy, Lahore`);

      return new Promise<Pharmacy[]>((resolve) => {
        search.search(queryWithContext, (err: unknown, data: { places: mapkit.Place[] }) => {
          if (err || !data?.places) {
            resolve([]);
            return;
          }

          const results: Pharmacy[] = [];
          for (const place of data.places) {
            const coord = place.coordinate;
            if (!coord) continue;

            // Reject if outside Lahore metropolitan area (~35 km radius from center)
            const dist = haversineDistance(LAHORE_CENTER.lat, LAHORE_CENTER.lng, coord.latitude, coord.longitude);
            if (dist > 35) continue;

            const cat = (place as unknown as { pointOfInterestCategory?: string }).pointOfInterestCategory;
            if (!isValidPharmacyPlace(place.name || '', cat)) continue;

            const hoursText = extractPlaceHours(place);
            results.push(
              enrichPharmacyWithOperatingHours({
                id: generateId('amk'),
                appleMapPlaceId: extractPlaceId(place),
                name: place.name || 'Pharmacy',
                address: place.formattedAddress || 'Lahore',
                lat: coord.latitude,
                lng: coord.longitude,
                phone: extractPlacePhone(place),
                hoursStatus: hoursText ? (/24\s*hour|24\/7/i.test(hoursText) ? 'VERIFIED_24_7' : 'REGULAR_HOURS') : 'UNKNOWN',
                hoursRaw: hoursText,
                hoursConfidence: hoursText ? 'medium' : 'low',
                verificationStatus: 'UNVERIFIED',
                contactStatus: 'NOT_CONTACTED',
                dataSource: 'APPLE_MAPS_SEARCH',
                zone: assignZone(coord.latitude, coord.longitude),
                discoveredAt: new Date().toISOString(),
                lastUpdated: new Date().toISOString(),
                isRecentlyAdded: true,
              })
            );
          }

          resolve(deduplicate(results));
        });
      });
    },
    [deduplicate]
  );

  return { runCityWideSearch, runZoneSearch, searchViewport, searchAppleMapsByName };
}

