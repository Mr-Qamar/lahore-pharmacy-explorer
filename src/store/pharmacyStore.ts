// Zustand store for all application state

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  Pharmacy,
  PharmacyFilter,
  MapSettings,
  MapkitInitStatus,
  HoursStatus,
  LahoreZone,
} from '../types';
import { SAMPLE_PHARMACIES } from '../data/sampleData';
import {
  filterSparseCoveragePharmacies,
  isValidPharmacyPlace,
  enrichPharmacyWithOperatingHours,
  getPharmacyOperatingInfo,
  parseOperatingHours,
} from '../utils/geoUtils';

interface PharmacyStore {
  // ── Data ─────────────────────────────────────────────────────
  pharmacies: Pharmacy[];
  selectedPharmacyId: string | null;
  hoveredPharmacyId: string | null;

  // ── Map ──────────────────────────────────────────────────────
  mapSettings: MapSettings;
  mapkitStatus: MapkitInitStatus;
  isSearching: boolean;
  searchProgress: string;

  // ── Modals & Context ─────────────────────────────────────────
  addModalCoords: { lat: number; lng: number } | null;
  showAppleKeyModal: boolean;

  // ── Filters ──────────────────────────────────────────────────
  filter: PharmacyFilter;

  // ── UI ───────────────────────────────────────────────────────
  sidebarTab: 'filters' | 'list' | 'analysis' | 'import';
  showPharmacyDetail: boolean;
  coverageMode: 'all' | '247_only';

  // ── Actions: Pharmacies ──────────────────────────────────────
  addPharmacies: (pharmacies: Pharmacy[]) => void;
  updatePharmacy: (id: string, updates: Partial<Pharmacy>) => void;
  applyScrapedOverrides: (overrides: Record<string, Partial<Pharmacy>>) => void;
  removePharmacy: (id: string) => void;
  setPharmacies: (pharmacies: Pharmacy[]) => void;
  selectPharmacy: (id: string | null) => void;
  hoverPharmacy: (id: string | null) => void;
  convertAllNewToExisting: () => void;

  // ── Actions: Map ─────────────────────────────────────────────
  setMapSettings: (settings: Partial<MapSettings>) => void;
  togglePharmacyCircle: (id: string) => void;
  clearSelectedCircles: () => void;
  setMapkitStatus: (status: MapkitInitStatus) => void;
  setIsSearching: (val: boolean, progress?: string) => void;
  setAddModalCoords: (coords: { lat: number; lng: number } | null) => void;
  setShowAppleKeyModal: (show: boolean) => void;

  // ── Actions: Filters ─────────────────────────────────────────
  setFilter: (filter: Partial<PharmacyFilter>) => void;
  resetFilter: () => void;

  // ── Actions: UI ──────────────────────────────────────────────
  setSidebarTab: (tab: PharmacyStore['sidebarTab']) => void;
  setShowPharmacyDetail: (val: boolean) => void;
  setCoverageMode: (mode: 'all' | '247_only') => void;

  // ── Computed helpers ─────────────────────────────────────────
  getFilteredPharmacies: () => Pharmacy[];
  getSelectedPharmacy: () => Pharmacy | undefined;
}

const DEFAULT_FILTER: PharmacyFilter = {
  hoursStatus: [],
  operatingCategories: [],
  openStatusFilter: 'all',
  sortBy: 'operating_hours',
  verificationStatus: [],
  contactStatus: [],
  zone: 'all',
  searchQuery: '',
  showOnlyCurrentlyOpen: false,
  showOnlyCurrentlyClosed: false,
  sparseCoverageFilter: false,
  sparseRadiusKm: 1.5,
  sparseSeed: 0,
};

const DEFAULT_MAP_SETTINGS: MapSettings = {
  showCoverageCircles: false,
  coverageCircleMode: 'all',
  coverageOpacity: 0.18,
  showHeatmap: false,
  showMarkers: true,
  showUncoveredAreas: false,
  selectedPharmacyIds: new Set(),
  mapProvider: 'apple',
  appleColorScheme: 'dark',
  tileLayer: 'dark',
  showZones: true,
};

export const usePharmacyStore = create<PharmacyStore>()(
  persist(
    (set, get) => ({
      pharmacies: SAMPLE_PHARMACIES,
      selectedPharmacyId: null,
      hoveredPharmacyId: null,
      mapSettings: DEFAULT_MAP_SETTINGS,
      mapkitStatus: { mode: 'demo' },
      isSearching: false,
      searchProgress: '',
      addModalCoords: null,
      showAppleKeyModal: false,
      filter: DEFAULT_FILTER,
      sidebarTab: 'filters',
      showPharmacyDetail: false,
      coverageMode: 'all',

      addPharmacies: (incoming) =>
        set((state) => {
          const validIncoming = incoming
            .filter((p) => isValidPharmacyPlace(p.name))
            .map(enrichPharmacyWithOperatingHours);
          const existingIds = new Set(state.pharmacies.map((p) => p.id));
          const existingPlaceIds = new Set(
            state.pharmacies.map((p) => p.appleMapPlaceId).filter(Boolean)
          );
          const deduped = validIncoming.filter((p) => {
            if (existingIds.has(p.id)) return false;
            if (p.appleMapPlaceId && existingPlaceIds.has(p.appleMapPlaceId)) return false;
            // Only skip duplicate if within 4 meters with the exact matching name
            const isDuplicate = state.pharmacies.some((existing) => {
              const dLat = (existing.lat - p.lat) * 111000;
              const dLng = (existing.lng - p.lng) * 111000 * Math.cos(p.lat * (Math.PI / 180));
              const dist = Math.sqrt(dLat * dLat + dLng * dLng);
              if (dist < 4) {
                const n1 = existing.name.toLowerCase().replace(/[^a-z0-9]/g, '');
                const n2 = p.name.toLowerCase().replace(/[^a-z0-9]/g, '');
                if (n1 === n2) {
                  return true;
                }
              }
              return false;
            });
            return !isDuplicate;
          });
          return { pharmacies: [...state.pharmacies, ...deduped] };
        }),

      updatePharmacy: (id, updates) =>
        set((state) => ({
          pharmacies: state.pharmacies.map((p) => {
            if (p.id !== id) return p;
            const updated = { ...p, ...updates, lastUpdated: new Date().toISOString() };
            return enrichPharmacyWithOperatingHours(updated);
          }),
        })),

      applyScrapedOverrides: (overrides) =>
        set((state) => {
          if (!overrides || Object.keys(overrides).length === 0) return state;
          let changed = false;
          const next = state.pharmacies.map((p) => {
            const ov = overrides[p.id];
            if (!ov) return p;
            changed = true;
            const parsed = ov.hoursRaw ? parseOperatingHours(ov.hoursRaw) : null;
            return enrichPharmacyWithOperatingHours({
              ...p,
              ...ov,
              hoursStatus: parsed ? parsed.hoursStatus : 'UNKNOWN',
              hoursRaw: ov.hoursRaw || undefined,
              hoursConfidence: ov.hoursRaw ? 'high' : 'low',
              operatingCategory: parsed ? parsed.category : 'unknown',
              dailyHoursDuration: parsed ? parsed.dailyHoursDuration : 0,
              openTimeMinutes: parsed?.openTimeMinutes,
              closeTimeMinutes: parsed?.closeTimeMinutes,
              verificationStatus: 'VERIFIED',
              verifiedBy: 'apple_maps_scraper',
            });
          });
          return changed ? { pharmacies: next } : state;
        }),

      removePharmacy: (id) =>
        set((state) => ({
          pharmacies: state.pharmacies.filter((p) => p.id !== id),
          selectedPharmacyId: state.selectedPharmacyId === id ? null : state.selectedPharmacyId,
        })),

      convertAllNewToExisting: () => {
        set((state) => ({
          pharmacies: state.pharmacies.map((p) =>
            p.isRecentlyAdded ? { ...p, isRecentlyAdded: false } : p
          ),
          filter: {
            ...state.filter,
            showRecentlyAddedOnly: false,
          },
        }));

        try {
          fetch('/api/convert-new-to-existing', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }).catch(() => {
            fetch('http://localhost:3001/api/convert-new-to-existing', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
            }).catch(() => {});
          });
        } catch {}
      },

      setPharmacies: (pharmacies) => set({ pharmacies }),

      selectPharmacy: (id) =>
        set((state) => {
          if (id !== null && !state.mapSettings.showCoverageCircles) {
            const nextIds = new Set(state.mapSettings.selectedPharmacyIds);
            nextIds.add(id);
            return {
              selectedPharmacyId: id,
              showPharmacyDetail: true,
              mapSettings: { ...state.mapSettings, selectedPharmacyIds: nextIds },
            };
          }
          return { selectedPharmacyId: id, showPharmacyDetail: id !== null };
        }),

      togglePharmacyCircle: (id) =>
        set((state) => {
          const nextIds = new Set(state.mapSettings.selectedPharmacyIds);
          if (nextIds.has(id)) {
            nextIds.delete(id);
          } else {
            nextIds.add(id);
          }
          return {
            mapSettings: { ...state.mapSettings, selectedPharmacyIds: nextIds },
          };
        }),

      clearSelectedCircles: () =>
        set((state) => ({
          mapSettings: { ...state.mapSettings, selectedPharmacyIds: new Set<string>() },
        })),

      hoverPharmacy: (id) => set({ hoveredPharmacyId: id }),

      setMapSettings: (settings) =>
        set((state) => ({ mapSettings: { ...state.mapSettings, ...settings } })),

      setMapkitStatus: (status) => set({ mapkitStatus: status }),

      setIsSearching: (val, progress = '') =>
        set({ isSearching: val, searchProgress: progress }),

      setAddModalCoords: (coords) => set({ addModalCoords: coords }),
      setShowAppleKeyModal: (show) => set({ showAppleKeyModal: show }),

      setFilter: (newFilter) =>
        set((state) => {
          const nextFilter = { ...state.filter, ...newFilter };
          // If enabling 1.5km radius sparse filter, turn on coverage circles so circles are visible
          let nextMapSettings = state.mapSettings;
          if (newFilter.sparseCoverageFilter === true && !state.mapSettings.showCoverageCircles) {
            nextMapSettings = {
              ...state.mapSettings,
              showCoverageCircles: true,
              coverageCircleMode: 'all',
            };
          }
          return { filter: nextFilter, mapSettings: nextMapSettings };
        }),

      resetFilter: () => set({ filter: DEFAULT_FILTER }),

      setSidebarTab: (tab) => set({ sidebarTab: tab }),
      setShowPharmacyDetail: (val) => set({ showPharmacyDetail: val }),
      setCoverageMode: (mode) => set({ coverageMode: mode }),

      getFilteredPharmacies: () => {
        const { pharmacies, filter } = get();
        const base = pharmacies.filter((p) => {
          if (filter.hoursStatus.length > 0 && !filter.hoursStatus.includes(p.hoursStatus))
            return false;
          if (
            filter.operatingCategories &&
            filter.operatingCategories.length > 0 &&
            !filter.operatingCategories.includes(p.operatingCategory || 'unknown')
          )
            return false;
          if (filter.openStatusFilter && filter.openStatusFilter !== 'all') {
            const opInfo = getPharmacyOperatingInfo(p);
            if (filter.openStatusFilter === 'open_now' && opInfo.isOpenNow !== true) {
              return false;
            }
            if (filter.openStatusFilter === 'closed_now' && opInfo.isOpenNow !== false) {
              return false;
            }
          }
          if (
            filter.verificationStatus.length > 0 &&
            !filter.verificationStatus.includes(p.verificationStatus)
          )
            return false;
          if (
            filter.contactStatus.length > 0 &&
            !filter.contactStatus.includes(p.contactStatus)
          )
            return false;
          if (filter.zone !== 'all' && p.zone !== filter.zone) return false;
          if (filter.showRecentlyAddedOnly && !p.isRecentlyAdded) return false;
          if (filter.searchQuery) {
            const q = filter.searchQuery.toLowerCase();
            if (
              !p.name.toLowerCase().includes(q) &&
              !p.address.toLowerCase().includes(q)
            )
              return false;
          }
          return true;
        });

        // Sort results
        let sorted = base;
        const sortMode = filter.sortBy || 'operating_hours';
        if (sortMode === 'operating_hours') {
          sorted = [...base].sort((a, b) => {
            const durA = a.dailyHoursDuration ?? (a.operatingCategory === '24_hours' ? 24 : 0);
            const durB = b.dailyHoursDuration ?? (b.operatingCategory === '24_hours' ? 24 : 0);
            if (durB !== durA) return durB - durA; // highest hours first (24h -> 20h -> 15h -> 12h -> unknown)
            const infoA = getPharmacyOperatingInfo(a);
            const infoB = getPharmacyOperatingInfo(b);
            if (infoA.isOpenNow !== infoB.isOpenNow) {
              if (infoA.isOpenNow === true) return -1;
              if (infoB.isOpenNow === true) return 1;
            }
            return a.name.localeCompare(b.name);
          });
        } else if (sortMode === 'name') {
          sorted = [...base].sort((a, b) => a.name.localeCompare(b.name));
        } else if (sortMode === 'zone') {
          sorted = [...base].sort((a, b) => a.zone.localeCompare(b.zone));
        }

        if (filter.sparseCoverageFilter) {
          return filterSparseCoveragePharmacies(
            sorted,
            filter.sparseRadiusKm || 1.5,
            filter.sparseSeed || 0,
            true
          );
        }

        return sorted;
      },

      getSelectedPharmacy: () => {
        const { pharmacies, selectedPharmacyId } = get();
        return pharmacies.find((p) => p.id === selectedPharmacyId);
      },
    }),
    {
      name: 'lahore-pharmacy-store-v21',
      // Don't persist transient UI state or set objects
      partialize: (state) => ({
        pharmacies: state.pharmacies,
        mapSettings: {
          ...state.mapSettings,
          selectedPharmacyIds: [],
        },
        coverageMode: state.coverageMode,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          // Immediately purge any non-pharmacy places and enrich with operating hours
          state.pharmacies = state.pharmacies
            .filter((p) => isValidPharmacyPlace(p.name))
            .map(enrichPharmacyWithOperatingHours);
          state.mapSettings.showMarkers = true;
          state.mapSettings.showZones = true;
          state.mapSettings.mapProvider = 'apple';
          state.mapSettings.selectedPharmacyIds = new Set(
            (state.mapSettings.selectedPharmacyIds as unknown as string[]) || []
          );
          
          // Strict 1-to-1 Apple Maps Verified Directory keyed by unique Place ID
          const VERIFIED_APPLE_PLACE_IDS: Record<string, Partial<Pharmacy>> = {
            // Servaid Pharmacy Johar Town (Verified from Apple Maps URL)
            'IF53D183C8F0EBCD3': {
              name: 'Servaid Pharmacy',
              address: 'Johar Town, Lahore, Pakistan',
              lat: 31.461621,
              lng: 74.269461,
              hoursRaw: 'Every Day 9:00 AM – 2:00 AM',
              hoursStatus: 'REGULAR_HOURS',
              operatingCategory: '20_hours',
              dailyHoursDuration: 17,
              openTimeMinutes: 540,
              closeTimeMinutes: 120,
              phone: '+92 304 1409409',
              rating: 100,
              ratingCount: 1,
              verificationStatus: 'VERIFIED',
            },
            // Mahmood Pharmacy Johar Avenue (Verified from Apple Maps URL)
            'ID04ED90C94A9AF44': {
              name: 'Mahmood Pharmacy',
              address: 'Johar Avenue, Lahore, Pakistan',
              lat: 31.375015,
              lng: 74.174058,
              hoursRaw: 'Every Day 7:00 AM – 2:00 AM',
              hoursStatus: 'REGULAR_HOURS',
              operatingCategory: '20_hours',
              dailyHoursDuration: 19,
              openTimeMinutes: 420,
              closeTimeMinutes: 120,
              phone: '+92 321 4264000',
              rating: 100,
              ratingCount: 1,
              verificationStatus: 'VERIFIED',
            },
            // Bashir Sons Pharmacy Ameer Chowk (Verified from Apple Maps URL)
            'IA2563F610CA26627': {
              name: 'Bashir Sons Pharmacy (Ameer Chowk)',
              address: 'College Road, near Cakes & Bakes, Ameer Chowk, Lahore',
              lat: 31.432020,
              lng: 74.288650,
              hoursRaw: 'Every Day 7:00 AM – 2:00 AM',
              hoursStatus: 'REGULAR_HOURS',
              operatingCategory: '20_hours',
              dailyHoursDuration: 19,
              openTimeMinutes: 420,
              closeTimeMinutes: 120,
              phone: '+92 300 8370571',
              rating: 100,
              ratingCount: 1,
              verificationStatus: 'VERIFIED',
              isBestPharmacy: true,
            },
          };

          const sampleMap = new Map(SAMPLE_PHARMACIES.map((p) => [p.id, p]));
          state.pharmacies = state.pharmacies.map((p) => {
            const pid = p.appleMapPlaceId || '';
            const internalPid = p.id.replace('amk-', '');
            
            // 1. Strict Place ID match takes absolute precedence
            const verified = VERIFIED_APPLE_PLACE_IDS[pid] || VERIFIED_APPLE_PLACE_IDS[internalPid];
            if (verified) {
              return enrichPharmacyWithOperatingHours({
                ...p,
                ...verified,
                appleMapPlaceId: pid || internalPid,
              });
            }

            // 1.5 Preserve user-scraped authentic Apple Maps records across reloads
            if (p.verifiedBy === 'apple_maps_scraper') {
              return enrichPharmacyWithOperatingHours(p);
            }

            // 2. Sample map matching: if sampleData has no phone, purge old cached phone!
            const updated = sampleMap.get(p.id);
            if (updated) {
              return enrichPharmacyWithOperatingHours({
                ...p,
                zone: updated.zone,
                hoursStatus: updated.hoursStatus,
                hoursRaw: updated.hoursRaw,
                phone: updated.phone, // Strictly respect updated.phone (purges reused hotlines)
                appleMapPlaceId: updated.appleMapPlaceId || p.appleMapPlaceId,
                lat: updated.lat || p.lat,
                lng: updated.lng || p.lng,
                operatingCategory: updated.operatingCategory,
                dailyHoursDuration: updated.dailyHoursDuration,
                openTimeMinutes: updated.openTimeMinutes,
                closeTimeMinutes: updated.closeTimeMinutes,
                rating: updated.rating ?? p.rating ?? 100,
                ratingCount: updated.ratingCount ?? p.ratingCount ?? 1,
                verificationStatus: updated.verificationStatus,
              });
            }

            if ((p.zone as string) === 'green_town_bagrian') {
              return enrichPharmacyWithOperatingHours({
                ...p,
                zone: p.lat >= 31.430 ? 'green_town' : 'bagrian',
                rating: p.rating ?? 100,
                ratingCount: p.ratingCount ?? 1,
              });
            }
            return enrichPharmacyWithOperatingHours({
              ...p,
              rating: p.rating ?? 100,
              ratingCount: p.ratingCount ?? 1,
            });
          });
          const existingIds = new Set(state.pharmacies.map((p) => p.id));
          const missing = SAMPLE_PHARMACIES.filter((p) => !existingIds.has(p.id)).map(
            enrichPharmacyWithOperatingHours
          );
          if (missing.length > 0) {
            state.pharmacies = [...state.pharmacies, ...missing];
          }
        }
      },
    }
  )
);
