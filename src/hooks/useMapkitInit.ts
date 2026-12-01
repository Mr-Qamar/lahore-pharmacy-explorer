// Hook to initialize Apple MapKit JS reliably (prevents reload race conditions and double mapkit.init calls).

import { useEffect } from 'react';
import { usePharmacyStore } from '../store/pharmacyStore';
import {
  isSupabaseConfigured,
  fetchMapkitTokenFromSupabase,
} from '../lib/supabaseClient';

let mapkitSdkInitialized = false;
let cachedToken: { value: string; fetchedAt: number } | null = null;
let inFlightTokenPromise: Promise<{ token: string | null; mode: 'live' | 'demo'; message?: string }> | null = null;

async function requestMapkitTokenWithRetry(
  retries = 3
): Promise<{ token: string | null; mode: 'live' | 'demo'; message?: string }> {
  if (inFlightTokenPromise) return inFlightTokenPromise;

  inFlightTokenPromise = (async () => {
    let lastErrorMessage = 'Backend token server offline.';
    for (let attempt = 0; attempt < retries; attempt++) {
      try {
        const data = isSupabaseConfigured
          ? await fetchMapkitTokenFromSupabase()
          : await (await fetch('/api/map-token')).json();

        if (data?.mode === 'live' && data?.token) {
          cachedToken = { value: data.token, fetchedAt: Date.now() };
          return data;
        }
        lastErrorMessage = data?.message || 'Running in demo mode.';
      } catch (err) {
        lastErrorMessage = err instanceof Error ? err.message : lastErrorMessage;
      }
      if (attempt < retries - 1) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
      }
    }
    return { token: null, mode: 'demo', message: lastErrorMessage };
  })();

  try {
    return await inFlightTokenPromise;
  } finally {
    inFlightTokenPromise = null;
  }
}

export function clearCachedMapkitToken() {
  cachedToken = null;
}

export function useMapkitInit() {
  useEffect(() => {
    let cancelled = false;

    const applyLiveStatus = () => {
      const store = usePharmacyStore.getState();
      if (store.mapkitStatus.mode !== 'live') {
        store.setMapkitStatus({ mode: 'live' });
      }
      if (store.mapSettings.mapProvider !== 'apple') {
        store.setMapSettings({ mapProvider: 'apple' });
      }
    };

    const fetchTokenCallback = async (done: (token: string) => void) => {
      // Return freshly pre-fetched token immediately when still well within its 30m lifetime
      if (cachedToken && Date.now() - cachedToken.fetchedAt < 120_000) {
        applyLiveStatus();
        done(cachedToken.value);
        return;
      }

      const data = await requestMapkitTokenWithRetry(3);
      if (cancelled) return;
      if (data.mode === 'live' && data.token) {
        applyLiveStatus();
        done(data.token);
      } else {
        usePharmacyStore.getState().setMapkitStatus({
          mode: 'demo',
          message: data.message || 'Running in demo mode.',
        });
      }
    };

    // Hydrate from local JSON server endpoints only when running without Supabase Postgres
    if (!isSupabaseConfigured) {
      (async () => {
        try {
          const discRes = await fetch('/api/discovered-pharmacies');
          const discData = await discRes.json();
          if (Array.isArray(discData?.pharmacies) && discData.pharmacies.length > 0) {
            usePharmacyStore.getState().addPharmacies(discData.pharmacies, { skipPersist: true });
          }
        } catch {}

        try {
          const delRes = await fetch('/api/deleted-pharmacies');
          const delData = await delRes.json();
          if (Array.isArray(delData?.deletedIds) && delData.deletedIds.length > 0) {
            usePharmacyStore.getState().removePharmacies(delData.deletedIds, { skipPersist: true });
          }
        } catch {}

        try {
          const ovRes = await fetch('/api/scraped-overrides');
          const ovData = await ovRes.json();
          if (ovData?.overrides) {
            usePharmacyStore.getState().applyScrapedOverrides(ovData.overrides);
          }
        } catch {}
      })();
    }

    const waitForSdkAndInit = async () => {
      usePharmacyStore.getState().setMapkitStatus({ mode: 'loading' });

      // Start token fetch immediately in parallel with Apple CDN script load
      const tokenPromise = requestMapkitTokenWithRetry(3);

      // Wait up to 15s for window.mapkit SDK script to load cleanly
      const sdkReady = await new Promise<boolean>((resolve) => {
        if (typeof window !== 'undefined' && window.mapkit && typeof window.mapkit.init === 'function') {
          resolve(true);
          return;
        }
        const start = Date.now();
        const interval = setInterval(() => {
          if (cancelled) {
            clearInterval(interval);
            resolve(false);
            return;
          }
          if (typeof window !== 'undefined' && window.mapkit && typeof window.mapkit.init === 'function') {
            clearInterval(interval);
            resolve(true);
            return;
          }
          if (Date.now() - start > 15000) {
            clearInterval(interval);
            resolve(false);
          }
        }, 100);
      });

      const tokenData = await tokenPromise;
      if (cancelled) return;

      if (sdkReady && !mapkitSdkInitialized) {
        mapkitSdkInitialized = true;
        try {
          window.mapkit.init({
            authorizationCallback: fetchTokenCallback,
            language: 'en',
          });
        } catch (e) {
          console.warn('MapKit initialization notice:', e);
        }
      }

      if (tokenData.mode === 'live' && tokenData.token) {
        applyLiveStatus();
      } else {
        usePharmacyStore.getState().setMapkitStatus({
          mode: 'demo',
          message: tokenData.message || 'Running in demo mode.',
        });
      }
    };

    waitForSdkAndInit();

    return () => {
      cancelled = true;
    };
  }, []);
}
