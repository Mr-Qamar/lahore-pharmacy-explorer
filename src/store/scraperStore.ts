// Zustand store & live SSE bridge for the Apple Maps Batch & Multi-Select Scraper Engine

import { create } from 'zustand';
import { usePharmacyStore } from './pharmacyStore';
import { parseOperatingHours, getOpenInAppleMapsUrl } from '../utils/geoUtils';
import type { Pharmacy } from '../types';

export interface ScrapeRowResult {
  status: 'updated' | 'no_details' | 'error';
  durationMs?: number;
  phone?: string | null;
  hoursRaw?: string | null;
  rating?: number | null;
  ratingCount?: number | null;
  address?: string | null;
  placeId?: string | null;
  error?: string;
  scrapedAt?: string;
}

export interface ScrapeLogItem {
  id: string;
  timestamp: string;
  pharmacyId: string;
  pharmacyName: string;
  status: 'updated' | 'no_details' | 'error' | 'searching' | 'paused';
  durationMs?: number;
  message: string;
}

export interface ScraperCurrentItem {
  id: string;
  name: string;
  zone: string;
  placeId?: string | null;
  index: number;
  phase: string;
  startedAt?: string;
}

export interface ScraperStats {
  totalInQueue: number;
  done: number;
  updated: number;
  noDetails: number;
  failed: number;
  remaining: number;
  avgMs: number;
  etaSeconds: number;
  percent: number;
}

interface ScraperStore {
  initialized: boolean;
  sseConnected: boolean;
  status: 'idle' | 'running' | 'paused' | 'completed';
  mode: 'whole' | 'multi' | 'retry_failed' | 'retry_no_info' | 'missing_ids';
  queueIds: string[];
  currentIndex: number;
  currentItem: ScraperCurrentItem | null;
  delayMs: number;
  stealthJitter: boolean;
  stats: ScraperStats;
  results: Record<string, ScrapeRowResult>;
  logs: ScrapeLogItem[];
  selectedIds: Set<string>;
  singleBusyIds: Set<string>;

  initSync: () => void;
  toggleSelectId: (id: string) => void;
  selectMany: (ids: string[]) => void;
  deselectMany: (ids: string[]) => void;
  clearSelection: () => void;

  startScrape: (
    pharmacies: Pharmacy[],
    mode: 'whole' | 'multi' | 'retry_failed' | 'retry_no_info' | 'missing_ids',
    skipAlreadyScraped: boolean
  ) => Promise<void>;
  pauseScrape: () => Promise<void>;
  resumeScrape: () => Promise<void>;
  stopScrape: () => Promise<void>;
  updateConfig: (delayMs: number, stealthJitter: boolean) => Promise<void>;
  scrapeOnePharmacy: (pharmacy: Pharmacy, showWindow?: boolean) => Promise<void>;
  updatePharmacyDetails: (
    pharmacyId: string,
    updates: {
      name?: string;
      phone?: string;
      hoursRaw?: string;
      rating?: number;
      ratingCount?: number;
      address?: string;
    }
  ) => Promise<boolean>;
  deletePharmaciesByIds: (
    ids: string[],
    mode: 'remove_pharmacies' | 'clear_scraped_data_only'
  ) => Promise<void>;
  wipeAllDetails: () => Promise<void>;
}

const EMPTY_STATS: ScraperStats = {
  totalInQueue: 0,
  done: 0,
  updated: 0,
  noDetails: 0,
  failed: 0,
  remaining: 0,
  avgMs: 2000,
  etaSeconds: 0,
  percent: 0,
};

let eventSourceInstance: EventSource | null = null;

async function apiFetch(path: string, init?: RequestInit) {
  try {
    const res = await fetch(path, init);
    if (res.ok || res.status < 500) return res;
    throw new Error('Proxy fallback');
  } catch {
    return fetch(`http://localhost:3001${path}`, init);
  }
}

export const useScraperStore = create<ScraperStore>((set, get) => ({
  initialized: false,
  sseConnected: false,
  status: 'idle',
  mode: 'whole',
  queueIds: [],
  currentIndex: 0,
  currentItem: null,
  delayMs: 1200,
  stealthJitter: true,
  stats: EMPTY_STATS,
  results: {},
  logs: [],
  selectedIds: new Set<string>(),
  singleBusyIds: new Set<string>(),

  initSync: () => {
    if (get().initialized) return;
    set({ initialized: true });

    const hydrateStatus = async () => {
      try {
        const res = await apiFetch('/api/scraper/status');
        const data = await res.json();
        set({
          status: data.status || 'idle',
          mode: data.mode || 'whole',
          queueIds: Array.isArray(data.queue) ? data.queue.map((q: { id: string }) => q.id) : [],
          currentIndex: data.currentIndex || 0,
          currentItem: data.currentItem || null,
          delayMs: data.delayMs || 1200,
          stealthJitter: data.stealthJitter ?? true,
          stats: data.stats || EMPTY_STATS,
          results: data.results || {},
          logs: data.logs || [],
        });
      } catch {}
    };

    hydrateStatus();

    const connectSse = () => {
      if (eventSourceInstance) {
        eventSourceInstance.close();
      }
      const es = new EventSource('/api/scraper/stream');
      eventSourceInstance = es;

      es.onopen = () => set({ sseConnected: true });
      es.onerror = () => {
        set({ sseConnected: false });
      };

      es.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);

          if (msg.type === 'connected' || msg.type === 'status' || msg.type === 'tick') {
            set((state) => ({
              status: msg.status ?? state.status,
              currentIndex: msg.currentIndex ?? state.currentIndex,
              currentItem: msg.currentItem !== undefined ? msg.currentItem : state.currentItem,
              stats: msg.stats ?? state.stats,
              logs: msg.logs ? msg.logs : state.logs,
            }));
          } else if (msg.type === 'phase') {
            set({
              currentIndex: msg.currentIndex,
              currentItem: msg.currentItem,
            });
          } else if (msg.type === 'item_done') {
            set((state) => {
              const nextResults = {
                ...state.results,
                ...(msg.pharmacyId && msg.result ? { [msg.pharmacyId]: msg.result } : {}),
              };
              const nextLogs = msg.log
                ? [...state.logs.slice(-199), msg.log]
                : state.logs;
              return {
                status: msg.status ?? state.status,
                currentIndex: msg.currentIndex ?? state.currentIndex,
                currentItem: msg.currentItem ?? null,
                stats: msg.stats ?? state.stats,
                results: nextResults,
                logs: nextLogs,
              };
            });

            // Sync live directly into the main PharmacyStore so map pins & cards update instantly
            if (msg.pharmacyId && msg.result) {
              const r = msg.result as ScrapeRowResult;
              const pharmacyStore = usePharmacyStore.getState();
              const existing = pharmacyStore.pharmacies.find((p) => p.id === msg.pharmacyId);
              if (existing) {
                const parsed = r.hoursRaw ? parseOperatingHours(r.hoursRaw) : null;
                pharmacyStore.updatePharmacy(msg.pharmacyId, {
                  verifiedBy: 'apple_maps_scraper',
                  verificationStatus: r.status === 'error' ? existing.verificationStatus : 'VERIFIED',
                  appleMapPlaceId: r.placeId || existing.appleMapPlaceId,
                  appleMapUrl: msg.override?.appleMapUrl || existing.appleMapUrl,
                  phone: r.phone || undefined,
                  rating: r.rating ?? undefined,
                  ratingCount: r.ratingCount ?? undefined,
                  address: r.address && r.address.length > 5 ? r.address : existing.address,
                  hoursRaw: r.hoursRaw || undefined,
                  hoursStatus: parsed ? parsed.hoursStatus : 'UNKNOWN',
                  operatingCategory: parsed ? parsed.category : 'unknown',
                  dailyHoursDuration: parsed ? parsed.dailyHoursDuration : 0,
                  openTimeMinutes: parsed?.openTimeMinutes,
                  closeTimeMinutes: parsed?.closeTimeMinutes,
                  hoursConfidence: parsed ? 'high' : 'low',
                });
              }
            }
          } else if (msg.type === 'deleted' && Array.isArray(msg.ids)) {
            const delSet = new Set<string>(msg.ids);
            set((state) => {
              const nextResults = { ...state.results };
              for (const id of delSet) delete nextResults[id];
              const nextSelected = new Set(state.selectedIds);
              for (const id of delSet) nextSelected.delete(id);
              return {
                status: msg.status ?? state.status,
                currentIndex: msg.currentIndex ?? state.currentIndex,
                stats: msg.stats ?? state.stats,
                queueIds: msg.mode === 'remove_pharmacies' ? state.queueIds.filter((id) => !delSet.has(id)) : state.queueIds,
                results: nextResults,
                selectedIds: nextSelected,
              };
            });
          } else if (msg.type === 'wiped') {
            set({
              status: 'idle',
              queueIds: [],
              currentIndex: 0,
              currentItem: null,
              stats: EMPTY_STATS,
              results: {},
              logs: [],
              selectedIds: new Set(),
            });
          }
        } catch {}
      };
    };

    connectSse();
  },

  toggleSelectId: (id) =>
    set((state) => {
      const next = new Set(state.selectedIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { selectedIds: next };
    }),

  selectMany: (ids) =>
    set((state) => {
      const next = new Set(state.selectedIds);
      for (const id of ids) next.add(id);
      return { selectedIds: next };
    }),

  deselectMany: (ids) =>
    set((state) => {
      const next = new Set(state.selectedIds);
      for (const id of ids) next.delete(id);
      return { selectedIds: next };
    }),

  clearSelection: () => set({ selectedIds: new Set() }),

  startScrape: async (pharmacies, mode, skipAlreadyScraped) => {
    const { delayMs, stealthJitter } = get();
    const res = await apiFetch('/api/scraper/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: pharmacies.map((p) => ({
          id: p.id,
          appleMapPlaceId: p.appleMapPlaceId,
          name: p.name,
          address: p.address,
          lat: p.lat,
          lng: p.lng,
          zone: p.zone,
        })),
        mode,
        skipAlreadyScraped,
        delayMs,
        stealthJitter,
      }),
    });
    const data = await res.json();
    if (data?.state) {
      set({
        status: data.state.status,
        mode: data.state.mode,
        queueIds: (data.state.queue || []).map((q: { id: string }) => q.id),
        currentIndex: data.state.currentIndex || 0,
        currentItem: data.state.currentItem || null,
        stats: data.stats || EMPTY_STATS,
        results: data.state.results || {},
        logs: data.state.logs || [],
      });
    }
  },

  pauseScrape: async () => {
    await apiFetch('/api/scraper/pause', { method: 'POST' });
  },

  resumeScrape: async () => {
    await apiFetch('/api/scraper/resume', { method: 'POST' });
  },

  stopScrape: async () => {
    await apiFetch('/api/scraper/stop', { method: 'POST' });
  },

  updateConfig: async (delayMs, stealthJitter) => {
    set({ delayMs, stealthJitter });
    await apiFetch('/api/scraper/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delayMs, stealthJitter }),
    });
  },

  scrapeOnePharmacy: async (pharmacy, showWindow = false) => {
    set((state) => {
      const next = new Set(state.singleBusyIds);
      next.add(pharmacy.id);
      return { singleBusyIds: next };
    });

    try {
      const targetUrl = getOpenInAppleMapsUrl(
        pharmacy.lat,
        pharmacy.lng,
        pharmacy.name,
        pharmacy.appleMapPlaceId,
        pharmacy.address,
        pharmacy.appleMapUrl
      );
      await apiFetch('/api/scrape-apple-maps-place', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pharmacyId: pharmacy.id,
          url: targetUrl,
          placeId: pharmacy.appleMapPlaceId,
          name: pharmacy.name,
          address: pharmacy.address,
          lat: pharmacy.lat,
          lng: pharmacy.lng,
          showWindow,
        }),
      });
    } finally {
      set((state) => {
        const next = new Set(state.singleBusyIds);
        next.delete(pharmacy.id);
        return { singleBusyIds: next };
      });
    }
  },

  updatePharmacyDetails: async (pharmacyId, updates) => {
    try {
      const res = await apiFetch('/api/scraper/update-pharmacy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pharmacyId, updates }),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  deletePharmaciesByIds: async (ids, mode) => {
    if (!ids || ids.length === 0) return;
    await apiFetch('/api/delete-pharmacies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, mode }),
    });
    const store = usePharmacyStore.getState();
    if (mode === 'remove_pharmacies') {
      store.removePharmacies(ids);
    } else {
      for (const id of ids) {
        store.updatePharmacy(id, {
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
        });
      }
    }
  },

  wipeAllDetails: async () => {
    await apiFetch('/api/scraper/wipe-details', { method: 'POST' });
    usePharmacyStore.getState().wipeAllPharmacyDetails();
  },
}));
