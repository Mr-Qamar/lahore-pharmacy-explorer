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
  removePharmacy: (id: string) => void;
  setPharmacies: (pharmacies: Pharmacy[]) => void;
  selectPharmacy: (id: string | null) => void;
  hoverPharmacy: (id: string | null) => void;

  // ── Actions: Map ─────────────────────────────────────────────
  setMapSettings: (settings: Partial<MapSettings>) => void;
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
  verificationStatus: [],
  contactStatus: [],
  zone: 'all',
  searchQuery: '',
  showOnlyCurrentlyOpen: false,
  showOnlyCurrentlyClosed: false,
};

const DEFAULT_MAP_SETTINGS: MapSettings = {
  showCoverageCircles: true,
  coverageCircleMode: 'all',
  coverageOpacity: 0.18,
  showHeatmap: false,
  showMarkers: true,
  showUncoveredAreas: false,
  selectedPharmacyIds: new Set(),
  mapProvider: 'leaflet',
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
          const existingIds = new Set(state.pharmacies.map((p) => p.id));
          const existingPlaceIds = new Set(
            state.pharmacies.map((p) => p.appleMapPlaceId).filter(Boolean)
          );
          const deduped = incoming.filter((p) => {
            if (existingIds.has(p.id)) return false;
            if (p.appleMapPlaceId && existingPlaceIds.has(p.appleMapPlaceId)) return false;
            // Proximity check: skip if within 50m of an existing pharmacy
            const tooClose = state.pharmacies.some((existing) => {
              const dLat = (existing.lat - p.lat) * 111000;
              const dLng = (existing.lng - p.lng) * 111000 * Math.cos(p.lat * (Math.PI / 180));
              return Math.sqrt(dLat * dLat + dLng * dLng) < 50;
            });
            return !tooClose;
          });
          return { pharmacies: [...state.pharmacies, ...deduped] };
        }),

      updatePharmacy: (id, updates) =>
        set((state) => ({
          pharmacies: state.pharmacies.map((p) =>
            p.id === id ? { ...p, ...updates, lastUpdated: new Date().toISOString() } : p
          ),
        })),

      removePharmacy: (id) =>
        set((state) => ({
          pharmacies: state.pharmacies.filter((p) => p.id !== id),
          selectedPharmacyId: state.selectedPharmacyId === id ? null : state.selectedPharmacyId,
        })),

      setPharmacies: (pharmacies) => set({ pharmacies }),

      selectPharmacy: (id) =>
        set({ selectedPharmacyId: id, showPharmacyDetail: id !== null }),

      hoverPharmacy: (id) => set({ hoveredPharmacyId: id }),

      setMapSettings: (settings) =>
        set((state) => ({ mapSettings: { ...state.mapSettings, ...settings } })),

      setMapkitStatus: (status) => set({ mapkitStatus: status }),

      setIsSearching: (val, progress = '') =>
        set({ isSearching: val, searchProgress: progress }),

      setAddModalCoords: (coords) => set({ addModalCoords: coords }),
      setShowAppleKeyModal: (show) => set({ showAppleKeyModal: show }),

      setFilter: (filter) =>
        set((state) => ({ filter: { ...state.filter, ...filter } })),

      resetFilter: () => set({ filter: DEFAULT_FILTER }),

      setSidebarTab: (tab) => set({ sidebarTab: tab }),
      setShowPharmacyDetail: (val) => set({ showPharmacyDetail: val }),
      setCoverageMode: (mode) => set({ coverageMode: mode }),

      getFilteredPharmacies: () => {
        const { pharmacies, filter } = get();
        return pharmacies.filter((p) => {
          if (filter.hoursStatus.length > 0 && !filter.hoursStatus.includes(p.hoursStatus))
            return false;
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
      },

      getSelectedPharmacy: () => {
        const { pharmacies, selectedPharmacyId } = get();
        return pharmacies.find((p) => p.id === selectedPharmacyId);
      },
    }),
    {
      name: 'lahore-pharmacy-store-v18',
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
          state.mapSettings.showCoverageCircles = true;
          state.mapSettings.showMarkers = true;
          state.mapSettings.showZones = true;
          if (typeof window === 'undefined' || !window.mapkit || typeof window.mapkit.Map !== 'function') {
            state.mapSettings.mapProvider = 'leaflet';
          }
          state.mapSettings.selectedPharmacyIds = new Set(
            (state.mapSettings.selectedPharmacyIds as unknown as string[]) || []
          );
          // Always ensure the latest sample pharmacies with the 15 separated zones are loaded
          const sampleMap = new Map(SAMPLE_PHARMACIES.map((p) => [p.id, p]));
          state.pharmacies = state.pharmacies.map((p) => {
            const updated = sampleMap.get(p.id);
            return updated ? { ...p, zone: updated.zone, hoursStatus: updated.hoursStatus } : p;
          });
          const existingIds = new Set(state.pharmacies.map((p) => p.id));
          const missing = SAMPLE_PHARMACIES.filter((p) => !existingIds.has(p.id));
          if (missing.length > 0) {
            state.pharmacies = [...state.pharmacies, ...missing];
          }
        }
      },
    }
  )
);
