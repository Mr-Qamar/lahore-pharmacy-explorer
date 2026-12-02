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
  OperatingCategory,
} from '../types';
import { SAMPLE_PHARMACIES } from '../data/sampleData';
import {
  filterSparseCoveragePharmacies,
  isValidPharmacyPlace,
  enrichPharmacyWithOperatingHours,
  getPharmacyOperatingInfo,
  parseOperatingHours,
  matchesPharmacyBaseFilter,
  getActiveZones,
  OPERATING_CATEGORIES,
} from '../utils/geoUtils';
import {
  isSupabaseConfigured,
  isLocalDesktopRuntime,
  fetchAllPharmaciesFromSupabase,
  upsertPharmaciesInSupabase,
  deletePharmaciesInSupabase,
  fetchAppSettingsFromSupabase,
  saveSparseOverridesInSupabase,
  subscribeToSupabaseRealtime,
} from '../lib/supabaseClient';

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
  activeView: 'map' | 'scraper';
  sidebarTab: 'filters' | 'list' | 'analysis' | 'import';
  mobileSheetDetent: 'peek' | 'half' | 'full';
  showPharmacyDetail: boolean;
  coverageMode: 'all' | '247_only' | 'partners_only';

  // ── Actions: Pharmacies ──────────────────────────────────────
  addPharmacies: (pharmacies: Pharmacy[], opts?: { skipPersist?: boolean }) => void;
  updatePharmacy: (id: string, updates: Partial<Pharmacy>, opts?: { skipPersist?: boolean }) => void;
  togglePharmacyPartner: (id: string) => void;
  applyScrapedOverrides: (overrides: Record<string, Partial<Pharmacy>>) => void;
  wipeAllPharmacyDetails: () => void;
  removePharmacy: (id: string) => void;
  removePharmacies: (ids: string[], opts?: { skipPersist?: boolean }) => void;
  setPharmacies: (pharmacies: Pharmacy[]) => void;
  upsertFromRealtime: (pharmacy: Pharmacy) => void;
  initSupabaseSync: () => Promise<() => void>;
  supabaseSyncStatus: 'idle' | 'loading' | 'ready' | 'error';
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
  sparsePinnedIds: string[];
  sparseExcludedIds: string[];
  editRequestedPharmacyId: string | null;
  setFilter: (filter: Partial<PharmacyFilter>) => void;
  resetFilter: () => void;
  toggleZoneSelection: (zoneId: LahoreZone) => void;
  setZones: (zones: LahoreZone[]) => void;
  clearZones: () => void;
  setZoneMode: (enabled: boolean) => void;
  openEditPharmacy: (id: string) => void;
  clearEditRequest: () => void;
  shuffleSparseTier: (category?: OperatingCategory) => void;
  resetSparseShuffle: () => void;
  addToSparseFilter: (id: string) => void;
  removeFromSparseFilter: (id: string) => void;
  resetPharmacySparseOverride: (id: string) => void;
  clearSparseManualOverrides: () => void;
  getSparseFilterMemberStatus: (id: string) => 'partner_auto' | 'pinned' | 'excluded' | 'auto_kept' | 'auto_hidden';

  // ── Actions: UI ──────────────────────────────────────────────
  setActiveView: (view: 'map' | 'scraper') => void;
  setSidebarTab: (tab: PharmacyStore['sidebarTab']) => void;
  setMobileSheetDetent: (detent: 'peek' | 'half' | 'full') => void;
  openMobileSheet: (tab?: PharmacyStore['sidebarTab'], detent?: 'half' | 'full') => void;
  setShowPharmacyDetail: (val: boolean) => void;
  setCoverageMode: (mode: 'all' | '247_only' | 'partners_only') => void;

  // ── Computed helpers ─────────────────────────────────────────
  getFilteredPharmacies: () => Pharmacy[];
  getSelectedPharmacy: () => Pharmacy | undefined;
}

const DEFAULT_FILTER: PharmacyFilter = {
  hoursStatus: [],
  operatingCategories: [...OPERATING_CATEGORIES],
  openStatusFilter: 'all',
  sortBy: 'operating_hours',
  verificationStatus: [],
  contactStatus: [],
  zone: 'all',
  zones: [],
  zoneMode: false,
  searchQuery: '',
  showOnlyCurrentlyOpen: false,
  showOnlyCurrentlyClosed: false,
  partnerFilter: 'all',
  sparseCoverageFilter: true,
  sparseRadiusKm: 1.5,
  sparseSeed: 0,
  sparseTierSeeds: {},
};

const DEFAULT_MAP_SETTINGS: MapSettings = {
  showCoverageCircles: true,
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

function sortPharmaciesForDisplay(base: Pharmacy[], sortBy: PharmacyFilter['sortBy']): Pharmacy[] {
  const sortMode = sortBy || 'operating_hours';
  if (sortMode === 'operating_hours') {
    return [...base].sort((a, b) => {
      const durA = a.dailyHoursDuration ?? (a.operatingCategory === '24_hours' ? 24 : 0);
      const durB = b.dailyHoursDuration ?? (b.operatingCategory === '24_hours' ? 24 : 0);
      if (durB !== durA) return durB - durA;
      const infoA = getPharmacyOperatingInfo(a);
      const infoB = getPharmacyOperatingInfo(b);
      if (infoA.isOpenNow !== infoB.isOpenNow) {
        if (infoA.isOpenNow === true) return -1;
        if (infoB.isOpenNow === true) return 1;
      }
      return a.name.localeCompare(b.name);
    });
  }
  if (sortMode === 'name') {
    return [...base].sort((a, b) => a.name.localeCompare(b.name));
  }
  if (sortMode === 'zone') {
    return [...base].sort((a, b) => a.zone.localeCompare(b.zone));
  }
  return base;
}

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
      sparsePinnedIds: [],
      sparseExcludedIds: [],
      editRequestedPharmacyId: null,
      supabaseSyncStatus: 'idle',
      activeView: 'map',
      sidebarTab: 'filters',
      mobileSheetDetent: 'peek',
      showPharmacyDetail: false,
      coverageMode: 'all',

      addPharmacies: (incoming, opts) => {
        let addedRows: Pharmacy[] = [];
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
          addedRows = deduped;
          return { pharmacies: [...state.pharmacies, ...deduped] };
        });
        if (!opts?.skipPersist && isSupabaseConfigured && addedRows.length > 0) {
          upsertPharmaciesInSupabase(addedRows).catch(() => {});
        }
      },

      updatePharmacy: (id, updates, opts) => {
        let updatedRow: Pharmacy | null = null;
        set((state) => ({
          pharmacies: state.pharmacies.map((p) => {
            if (p.id !== id) return p;
            const updated = enrichPharmacyWithOperatingHours({
              ...p,
              ...updates,
              lastUpdated: new Date().toISOString(),
            });
            updatedRow = updated;
            return updated;
          }),
        }));
        if (!opts?.skipPersist && isSupabaseConfigured && updatedRow) {
          upsertPharmaciesInSupabase([updatedRow]).catch(() => {});
        }
      },

      togglePharmacyPartner: (id) => {
        const target = get().pharmacies.find((p) => p.id === id);
        if (!target) return;
        const nextIsPartner = !target.isPartner;
        get().updatePharmacy(id, {
          isPartner: nextIsPartner,
          partnerSince: nextIsPartner ? (target.partnerSince || new Date().toISOString()) : undefined,
        });
      },

      applyScrapedOverrides: (overrides) =>
        set((state) => {
          const ovMap = overrides || {};
          let changed = false;
          const next = state.pharmacies.map((p) => {
            const ov = ovMap[p.id];
            if (!ov) {
              // If localStorage had an old stale/false scraper mark that was repaired/removed on server, restore cleanly to pending
              if (p.verifiedBy === 'apple_maps_scraper' && p.hoursStatus === 'UNKNOWN' && !p.phone && p.rating == null) {
                changed = true;
                return enrichPharmacyWithOperatingHours({
                  ...p,
                  verifiedBy: undefined,
                  verificationStatus: 'UNVERIFIED',
                });
              }
              return p;
            }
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

      wipeAllPharmacyDetails: () =>
        set((state) => ({
          pharmacies: state.pharmacies.map((p) =>
            enrichPharmacyWithOperatingHours({
              ...p,
              phone: undefined,
              hoursRaw: undefined,
              hoursStatus: 'UNKNOWN',
              hoursConfidence: 'low',
              operatingCategory: 'unknown',
              dailyHoursDuration: 0,
              openTimeMinutes: undefined,
              closeTimeMinutes: undefined,
              rating: undefined,
              ratingCount: undefined,
              verificationStatus: 'UNVERIFIED',
              verifiedBy: undefined,
              verifiedAt: undefined,
              isBestPharmacy: false,
              lastUpdated: new Date().toISOString(),
            })
          ),
        })),

      removePharmacy: (id) => {
        set((state) => ({
          pharmacies: state.pharmacies.filter((p) => p.id !== id),
          selectedPharmacyId: state.selectedPharmacyId === id ? null : state.selectedPharmacyId,
          sparsePinnedIds: state.sparsePinnedIds.filter((x) => x !== id),
          sparseExcludedIds: state.sparseExcludedIds.filter((x) => x !== id),
        }));
        if (isSupabaseConfigured) {
          deletePharmaciesInSupabase([id]).catch(() => {});
        }
        if (isLocalDesktopRuntime()) {
          try {
            fetch('/api/delete-pharmacies', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ids: [id], mode: 'remove_pharmacies' }),
            }).catch(() => {});
          } catch {}
        }
      },

      removePharmacies: (ids, opts) => {
        if (!ids || ids.length === 0) return;
        const removeSet = new Set(ids);
        set((state) => ({
          pharmacies: state.pharmacies.filter((p) => !removeSet.has(p.id)),
          selectedPharmacyId:
            state.selectedPharmacyId && removeSet.has(state.selectedPharmacyId)
              ? null
              : state.selectedPharmacyId,
          sparsePinnedIds: state.sparsePinnedIds.filter((x) => !removeSet.has(x)),
          sparseExcludedIds: state.sparseExcludedIds.filter((x) => !removeSet.has(x)),
        }));
        if (!opts?.skipPersist && isSupabaseConfigured) {
          deletePharmaciesInSupabase(ids).catch(() => {});
        }
      },

      convertAllNewToExisting: () => {
        const updatedRecent: Pharmacy[] = [];
        set((state) => ({
          pharmacies: state.pharmacies.map((p) => {
            if (!p.isRecentlyAdded) return p;
            const next = { ...p, isRecentlyAdded: false, lastUpdated: new Date().toISOString() };
            updatedRecent.push(next);
            return next;
          }),
          filter: {
            ...state.filter,
            showRecentlyAddedOnly: false,
          },
        }));

        if (isSupabaseConfigured && updatedRecent.length > 0) {
          upsertPharmaciesInSupabase(updatedRecent).catch(() => {});
        }
        if (isLocalDesktopRuntime()) {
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
        }
      },

      setPharmacies: (pharmacies) => set({ pharmacies }),

      upsertFromRealtime: (incoming) =>
        set((state) => {
          const enriched = enrichPharmacyWithOperatingHours(incoming);
          const idx = state.pharmacies.findIndex((p) => p.id === enriched.id);
          if (idx >= 0) {
            const next = state.pharmacies.slice();
            next[idx] = enriched;
            return { pharmacies: next };
          }
          return { pharmacies: [...state.pharmacies, enriched] };
        }),

      initSupabaseSync: async () => {
        if (!isSupabaseConfigured) return () => {};
        set({ supabaseSyncStatus: 'loading' });
        try {
          const [remotePharmacies, remoteSettings] = await Promise.all([
            fetchAllPharmaciesFromSupabase(),
            fetchAppSettingsFromSupabase(),
          ]);
          set((state) => ({
            pharmacies: remotePharmacies.length > 0 ? remotePharmacies : state.pharmacies,
            sparsePinnedIds: remoteSettings ? remoteSettings.sparsePinnedIds : state.sparsePinnedIds,
            sparseExcludedIds: remoteSettings ? remoteSettings.sparseExcludedIds : state.sparseExcludedIds,
            supabaseSyncStatus: 'ready',
          }));
        } catch (err) {
          console.warn('Supabase sync notice:', err);
          set({ supabaseSyncStatus: 'error' });
        }

        const unsub = subscribeToSupabaseRealtime({
          onPharmacyUpsert: (pharmacy) => {
            get().upsertFromRealtime(pharmacy);
          },
          onPharmacyDelete: (id) => {
            get().removePharmacies([id], { skipPersist: true });
          },
          onSettingsUpdate: (pinned, excluded) => {
            set({ sparsePinnedIds: pinned, sparseExcludedIds: excluded });
          },
        });
        return unsub;
      },

      selectPharmacy: (id) =>
        set((state) => {
          if (id !== null && state.mapSettings.coverageCircleMode === 'selected') {
            const nextIds = new Set(state.mapSettings.selectedPharmacyIds);
            nextIds.add(id);
            return {
              selectedPharmacyId: id,
              showPharmacyDetail: true,
              mobileSheetDetent: 'peek',
              mapSettings: { ...state.mapSettings, selectedPharmacyIds: nextIds },
            };
          }
          return {
            selectedPharmacyId: id,
            showPharmacyDetail: id !== null,
            mobileSheetDetent: id !== null ? 'peek' : state.mobileSheetDetent,
          };
        }),

      togglePharmacyCircle: (id) =>
        set((state) => {
          const nextIds = new Set(state.mapSettings.selectedPharmacyIds);
          const turningOn = !nextIds.has(id);
          if (turningOn) {
            nextIds.add(id);
          } else {
            nextIds.delete(id);
          }
          return {
            mapSettings: {
              ...state.mapSettings,
              selectedPharmacyIds: nextIds,
              showCoverageCircles: turningOn ? true : state.mapSettings.showCoverageCircles,
              coverageCircleMode:
                turningOn && state.mapSettings.coverageCircleMode !== 'selected'
                  ? 'selected'
                  : state.mapSettings.coverageCircleMode,
            },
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
          const merged = { ...state.filter, ...newFilter };
          if ('zones' in newFilter && !('zone' in newFilter)) {
            const nextZones = merged.zones || [];
            merged.zone = nextZones.length === 1 ? nextZones[0] : 'all';
          } else if ('zone' in newFilter && !('zones' in newFilter)) {
            merged.zones =
              newFilter.zone && newFilter.zone !== 'all' ? [newFilter.zone] : [];
          }
          return { filter: merged };
        }),

      resetFilter: () =>
        set({
          filter: {
            ...DEFAULT_FILTER,
            operatingCategories: [...OPERATING_CATEGORIES],
            sparseTierSeeds: {},
            zones: [],
            zone: 'all',
            zoneMode: false,
          },
        }),

      toggleZoneSelection: (zoneId) =>
        set((state) => {
          const cur = getActiveZones(state.filter);
          const next = cur.includes(zoneId)
            ? cur.filter((id) => id !== zoneId)
            : [...cur, zoneId];
          return {
            filter: {
              ...state.filter,
              zones: next,
              zone: next.length === 1 ? next[0] : 'all',
            },
          };
        }),

      setZones: (zoneIds) =>
        set((state) => {
          const unique = Array.from(new Set(zoneIds.filter((z) => z && z !== ('all' as unknown as LahoreZone))));
          return {
            filter: {
              ...state.filter,
              zones: unique,
              zone: unique.length === 1 ? unique[0] : 'all',
            },
          };
        }),

      clearZones: () =>
        set((state) => ({
          filter: {
            ...state.filter,
            zones: [],
            zone: 'all',
          },
        })),

      setZoneMode: (enabled) =>
        set((state) => ({
          filter: {
            ...state.filter,
            zoneMode: enabled,
          },
        })),

      openEditPharmacy: (id) =>
        set({ selectedPharmacyId: id, editRequestedPharmacyId: id }),

      clearEditRequest: () => set({ editRequestedPharmacyId: null }),

      shuffleSparseTier: (category) =>
        set((state) => {
          if (!category) {
            return {
              filter: {
                ...state.filter,
                sparseSeed: (state.filter.sparseSeed || 0) + 1,
              },
            };
          }
          const prevSeeds = state.filter.sparseTierSeeds || {};
          return {
            filter: {
              ...state.filter,
              sparseTierSeeds: {
                ...prevSeeds,
                [category]: (prevSeeds[category] || 0) + 1,
              },
            },
          };
        }),

      resetSparseShuffle: () =>
        set((state) => ({
          filter: {
            ...state.filter,
            sparseSeed: 0,
            sparseTierSeeds: {},
          },
        })),

      addToSparseFilter: (id) => {
        set((state) => {
          const nextExcluded = state.sparseExcludedIds.filter((x) => x !== id);
          const nextPinned = state.sparsePinnedIds.includes(id)
            ? state.sparsePinnedIds
            : [...state.sparsePinnedIds, id];
          if (isSupabaseConfigured) {
            saveSparseOverridesInSupabase(nextPinned, nextExcluded).catch(() => {});
          }
          return { sparseExcludedIds: nextExcluded, sparsePinnedIds: nextPinned };
        });
      },

      removeFromSparseFilter: (id) => {
        set((state) => {
          const nextPinned = state.sparsePinnedIds.filter((x) => x !== id);
          const nextExcluded = state.sparseExcludedIds.includes(id)
            ? state.sparseExcludedIds
            : [...state.sparseExcludedIds, id];
          if (isSupabaseConfigured) {
            saveSparseOverridesInSupabase(nextPinned, nextExcluded).catch(() => {});
          }
          return { sparsePinnedIds: nextPinned, sparseExcludedIds: nextExcluded };
        });
      },

      resetPharmacySparseOverride: (id) => {
        set((state) => {
          const nextPinned = state.sparsePinnedIds.filter((x) => x !== id);
          const nextExcluded = state.sparseExcludedIds.filter((x) => x !== id);
          if (isSupabaseConfigured) {
            saveSparseOverridesInSupabase(nextPinned, nextExcluded).catch(() => {});
          }
          return { sparsePinnedIds: nextPinned, sparseExcludedIds: nextExcluded };
        });
      },

      clearSparseManualOverrides: () => {
        set({ sparsePinnedIds: [], sparseExcludedIds: [] });
        if (isSupabaseConfigured) {
          saveSparseOverridesInSupabase([], []).catch(() => {});
        }
      },

      getSparseFilterMemberStatus: (id) => {
        const { pharmacies, filter, sparsePinnedIds, sparseExcludedIds } = get();
        const target = pharmacies.find((p) => p.id === id);
        if (target?.isPartner) return 'partner_auto';
        if (sparseExcludedIds.includes(id)) return 'excluded';
        if (sparsePinnedIds.includes(id)) return 'pinned';
        const base = pharmacies.filter((p) => matchesPharmacyBaseFilter(p, filter));
        const sorted = sortPharmaciesForDisplay(base, filter.sortBy);
        const autoKept = filterSparseCoveragePharmacies(
          sorted,
          filter.sparseRadiusKm || 1.5,
          filter.sparseSeed || 0,
          true,
          filter.sparseTierSeeds
        );
        return autoKept.some((p) => p.id === id) ? 'auto_kept' : 'auto_hidden';
      },

      setSidebarTab: (tab) => set({ sidebarTab: tab }),
      setMobileSheetDetent: (detent) => set({ mobileSheetDetent: detent }),
      openMobileSheet: (tab, detent = 'half') =>
        set((state) => ({
          sidebarTab: tab ?? state.sidebarTab,
          mobileSheetDetent: detent,
          selectedPharmacyId: null,
          showPharmacyDetail: false,
        })),
      setActiveView: (view) => set({ activeView: view }),
      setShowPharmacyDetail: (val) => set({ showPharmacyDetail: val }),
      setCoverageMode: (mode) => set({ coverageMode: mode }),

      getFilteredPharmacies: () => {
        const { pharmacies, filter, sparsePinnedIds, sparseExcludedIds } = get();
        const base = pharmacies.filter((p) => matchesPharmacyBaseFilter(p, filter));
        const sorted = sortPharmaciesForDisplay(base, filter.sortBy);

        if (filter.sparseCoverageFilter) {
          const excludedSet = new Set(sparseExcludedIds);
          const pinnedSet = new Set(sparsePinnedIds);

          const autoKept = filterSparseCoveragePharmacies(
            sorted,
            filter.sparseRadiusKm || 1.5,
            filter.sparseSeed || 0,
            true,
            filter.sparseTierSeeds
          );

          const combined = autoKept.filter((p) => p.isPartner || !excludedSet.has(p.id));
          const presentIds = new Set(combined.map((p) => p.id));

          // Partner pharmacies always bypass 1.5 km spacing and manual exclusion restrictions
          for (const p of sorted) {
            if (p.isPartner && !presentIds.has(p.id)) {
              combined.push(p);
              presentIds.add(p.id);
            }
          }

          if (pinnedSet.size > 0) {
            const activeZones = getActiveZones(filter);
            const q = filter.searchQuery?.trim().toLowerCase() || '';
            for (const p of pharmacies) {
              if (!pinnedSet.has(p.id) || excludedSet.has(p.id) || presentIds.has(p.id)) continue;
              if (activeZones.length > 0 && !activeZones.includes(p.zone)) continue;
              if (q && !p.name.toLowerCase().includes(q) && !p.address.toLowerCase().includes(q)) continue;
              combined.push(p);
              presentIds.add(p.id);
            }
          }

          return combined;
        }

        return sorted;
      },

      getSelectedPharmacy: () => {
        const { pharmacies, selectedPharmacyId } = get();
        return pharmacies.find((p) => p.id === selectedPharmacyId);
      },
    }),
    {
      name: 'lahore-pharmacy-store-v22',
      // Don't persist transient UI state or set objects
      partialize: (state) => ({
        pharmacies: state.pharmacies,
        sparsePinnedIds: state.sparsePinnedIds,
        sparseExcludedIds: state.sparseExcludedIds,
        mapSettings: {
          ...state.mapSettings,
          selectedPharmacyIds: [],
        },
        coverageMode: state.coverageMode,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.sparsePinnedIds = Array.isArray(state.sparsePinnedIds) ? state.sparsePinnedIds : [];
          state.sparseExcludedIds = Array.isArray(state.sparseExcludedIds) ? state.sparseExcludedIds : [];
          // Immediately purge any non-pharmacy places and enrich with operating hours
          state.pharmacies = state.pharmacies
            .filter((p) => isValidPharmacyPlace(p.name))
            .map(enrichPharmacyWithOperatingHours);
          state.mapSettings.showMarkers = true;
          state.mapSettings.showZones = true;
          state.mapSettings.mapProvider = 'apple';
          if (DEFAULT_FILTER.sparseCoverageFilter) {
            state.mapSettings.showCoverageCircles = true;
          }
          state.mapSettings.selectedPharmacyIds = new Set(
            (state.mapSettings.selectedPharmacyIds as unknown as string[]) || []
          );

          const sampleMap = new Map(SAMPLE_PHARMACIES.map((p) => [p.id, p]));
          state.pharmacies = state.pharmacies.map((p) => {
            // Preserve authentic user-scraped Apple Maps records across reloads
            if (p.verifiedBy === 'apple_maps_scraper') {
              return enrichPharmacyWithOperatingHours(p);
            }

            // Sample map matching: keep authentic coordinates/zones & never re-inject old dummy phone/rating
            const updated = sampleMap.get(p.id);
            if (updated) {
              return enrichPharmacyWithOperatingHours({
                ...p,
                zone: updated.zone,
                hoursStatus: updated.hoursStatus,
                hoursRaw: updated.hoursRaw,
                phone: updated.phone,
                appleMapPlaceId: updated.appleMapPlaceId || p.appleMapPlaceId,
                lat: updated.lat || p.lat,
                lng: updated.lng || p.lng,
                operatingCategory: updated.operatingCategory,
                dailyHoursDuration: updated.dailyHoursDuration,
                openTimeMinutes: updated.openTimeMinutes,
                closeTimeMinutes: updated.closeTimeMinutes,
                rating: updated.rating,
                ratingCount: updated.ratingCount,
                verificationStatus: updated.verificationStatus,
              });
            }

            if ((p.zone as string) === 'green_town_bagrian') {
              return enrichPharmacyWithOperatingHours({
                ...p,
                zone: p.lat >= 31.430 ? 'green_town' : 'bagrian',
              });
            }
            return enrichPharmacyWithOperatingHours(p);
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
