// Hook to initialize Apple MapKit JS with backend token
// Designed to run once without triggering re-render loops.

import { useEffect, useRef } from 'react';
import { usePharmacyStore } from '../store/pharmacyStore';

export function useMapkitInit() {
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current) return;

    const fetchToken = async (done: (token: string) => void) => {
      try {
        const res = await fetch('/api/map-token');
        const data = await res.json();

        if (data.mode === 'live' && data.token) {
          const store = usePharmacyStore.getState();
          if (store.mapkitStatus.mode !== 'live') {
            store.setMapkitStatus({ mode: 'live' });
          }
          if (store.mapSettings.mapProvider !== 'apple') {
            store.setMapSettings({ mapProvider: 'apple' });
          }
          done(data.token);
          return;
        }

        usePharmacyStore.getState().setMapkitStatus({
          mode: 'demo',
          message: data.message || 'Running in demo mode.',
        });
      } catch {
        usePharmacyStore.getState().setMapkitStatus({
          mode: 'demo',
          message: 'Backend token server offline. Running on GIS Tile Engine.',
        });
      }
    };

    // Load dynamically discovered pharmacies first, then apply persisted scraped Apple Maps overrides
    (async () => {
      try {
        const discRes = await fetch('/api/discovered-pharmacies');
        const discData = await discRes.json();
        if (Array.isArray(discData?.pharmacies) && discData.pharmacies.length > 0) {
          usePharmacyStore.getState().addPharmacies(discData.pharmacies);
        }
      } catch {}

      try {
        const delRes = await fetch('/api/deleted-pharmacies');
        const delData = await delRes.json();
        if (Array.isArray(delData?.deletedIds) && delData.deletedIds.length > 0) {
          usePharmacyStore.getState().removePharmacies(delData.deletedIds);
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

    // Only switch to Apple Maps automatically once BOTH token & Apple SDK are loaded
    fetch('/api/map-token')
      .then((r) => r.json())
      .then((data) => {
        if (data.mode === 'live' && data.token) {
          const store = usePharmacyStore.getState();
          if (store.mapkitStatus.mode !== 'live') {
            store.setMapkitStatus({ mode: 'live' });
          }
          if (typeof window !== 'undefined' && window.mapkit && typeof window.mapkit.Map === 'function') {
            if (store.mapSettings.mapProvider !== 'apple') {
              store.setMapSettings({ mapProvider: 'apple' });
            }
          }
        }
      })
      .catch(() => {});

    function tryInit() {
      if (initialized.current) return;
      if (typeof window !== 'undefined' && window.mapkit && typeof window.mapkit.init === 'function') {
        initialized.current = true;
        try {
          window.mapkit.init({
            authorizationCallback: fetchToken,
            language: 'en',
          });
          const store = usePharmacyStore.getState();
          if (store.mapkitStatus.mode === 'live' && typeof window.mapkit.Map === 'function') {
            store.setMapSettings({ mapProvider: 'apple' });
          }
        } catch (e) {
          console.warn('MapKit initialization notice:', e);
        }
      }
    }

    if (typeof window !== 'undefined' && window.mapkit && typeof window.mapkit.init === 'function') {
      tryInit();
    } else {
      const interval = setInterval(() => {
        if (typeof window !== 'undefined' && window.mapkit && typeof window.mapkit.init === 'function') {
          clearInterval(interval);
          tryInit();
        }
      }, 150);

      const timeout = setTimeout(() => clearInterval(interval), 15000);
      return () => {
        clearInterval(interval);
        clearTimeout(timeout);
      };
    }
  }, []);
}
