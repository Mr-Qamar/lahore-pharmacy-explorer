// Hook for Apple Maps pharmacy search using MapKit JS APIs

import { useCallback } from 'react';
import { usePharmacyStore } from '../store/pharmacyStore';
import {
  LAHORE_SEARCH_GRID,
  LAHORE_ZONES,
  PHARMACY_SEARCH_TERMS,
} from '../data/lahoreZones';
import {
  generateId,
  assignZone,
  normalizePharmacyName,
  haversineDistance,
} from '../utils/geoUtils';
import type { Pharmacy, LahoreZone } from '../types';

const COVERAGE_RADIUS_KM = 1.5;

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

          const pharmacies: Pharmacy[] = data.places.map((place) => {
            const coord = place.coordinate;
            return {
              id: generateId('amk'),
              appleMapPlaceId: (place as unknown as { _originalResult?: { id?: string } })._originalResult?.id,
              name: place.name || 'Unknown Pharmacy',
              address: place.formattedAddress || '',
              lat: coord.latitude,
              lng: coord.longitude,
              phone: (place as unknown as { phoneNumber?: string }).phoneNumber || undefined,
              hoursStatus: 'UNKNOWN' as const,
              hoursConfidence: 'low' as const,
              verificationStatus: 'UNVERIFIED' as const,
              contactStatus: 'NOT_CONTACTED' as const,
              dataSource: 'APPLE_MAPS_SEARCH' as const,
              zone: assignZone(coord.latitude, coord.longitude),
              discoveredAt: new Date().toISOString(),
              lastUpdated: new Date().toISOString(),
            };
          });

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

            const pharmacies: Pharmacy[] = data.places.map((place) => {
              const coord = place.coordinate;
              return {
                id: generateId('poi'),
                appleMapPlaceId: (place as unknown as { _originalResult?: { id?: string } })._originalResult?.id,
                name: place.name || 'Unknown Pharmacy',
                address: place.formattedAddress || '',
                lat: coord.latitude,
                lng: coord.longitude,
                phone: (place as unknown as { phoneNumber?: string }).phoneNumber || undefined,
                hoursStatus: 'UNKNOWN' as const,
                hoursConfidence: 'low' as const,
                verificationStatus: 'UNVERIFIED' as const,
                contactStatus: 'NOT_CONTACTED' as const,
                dataSource: 'APPLE_MAPS_POI' as const,
                zone: assignZone(coord.latitude, coord.longitude),
                discoveredAt: new Date().toISOString(),
                lastUpdated: new Date().toISOString(),
              };
            });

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
        if (p.appleMapPlaceId && existing.appleMapPlaceId === p.appleMapPlaceId) return true;
        if (haversineDistance(existing.lat, existing.lng, p.lat, p.lng) < 0.05) return true;
        const na = normalizePharmacyName(existing.name);
        const nb = normalizePharmacyName(p.name);
        if (na && na === nb && haversineDistance(existing.lat, existing.lng, p.lat, p.lng) < 0.3) return true;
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
      // POI category search per cell
      const poiResults = await searchPOICategory(cell.lat, cell.lng, 4);
      allFound.push(...poiResults);
      completed++;
      setIsSearching(true, `Searching ${cell.label}… (${completed}/${totalOps})`);

      // Text search per term per cell
      for (const term of PHARMACY_SEARCH_TERMS) {
        const textResults = await searchSingleRegion(cell.lat, cell.lng, `${term} Lahore`, 4);
        allFound.push(...textResults);
        completed++;
        setIsSearching(true, `"${term}" in ${cell.label}… (${completed}/${totalOps})`);
        // Throttle to avoid rate limiting
        await new Promise((r) => setTimeout(r, 300));
      }
    }

    const unique = deduplicate(allFound);
    addPharmacies(unique);
    setIsSearching(false, `Found ${unique.length} unique pharmacies`);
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
    setIsSearching(false, `Added ${unique.length} live places near ${zone.name}`);
  }, [mapkitStatus.mode, searchPOICategory, searchSingleRegion, deduplicate, addPharmacies, setIsSearching]);

  return { runCityWideSearch, runZoneSearch };
}

