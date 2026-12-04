import { useEffect, useState } from 'react';
import type { Models } from 'appwrite';
import { useMapkitInit, clearCachedMapkitToken } from './hooks/useMapkitInit';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { MapView } from './components/MapView';
import { PharmacyDetail } from './components/PharmacyDetail';
import { Legend } from './components/Legend';
import { AddPharmacyModal } from './components/AddPharmacyModal';
import { AppleCredentialsModal } from './components/AppleCredentialsModal';
import { ScraperWorkspace } from './components/ScraperWorkspace';
import { LoginScreen } from './components/LoginScreen';
import { usePharmacyStore } from './store/pharmacyStore';
import { useScraperStore } from './store/scraperStore';
import {
  appwriteAccount,
  isLocalDesktopRuntime,
  isSupabaseConfigured,
} from './lib/supabaseClient';

function AuthenticatedWorkspace({ onSignOut }: { onSignOut: () => void }) {
  useMapkitInit();
  const initSupabaseSync = usePharmacyStore((s) => s.initSupabaseSync);
  const initScraperSync = useScraperStore((s) => s.initSync);
  const supabaseSyncStatus = usePharmacyStore((s) => s.supabaseSyncStatus);
  const pharmaciesCount = usePharmacyStore((s) => s.pharmacies.length);

  useEffect(() => {
    let cancelled = false;
    let cleanupRealtime = () => {};

    if (isSupabaseConfigured) {
      initSupabaseSync().then((unsub) => {
        if (cancelled) unsub();
        else cleanupRealtime = unsub;
      });
    }

    if (isLocalDesktopRuntime()) {
      initScraperSync();
    }

    return () => {
      cancelled = true;
      cleanupRealtime();
    };
  }, [initSupabaseSync, initScraperSync]);

  const { addModalCoords, setAddModalCoords, activeView } = usePharmacyStore();
  const showScraperWorkspace = activeView === 'scraper' && isLocalDesktopRuntime();

  return (
    <div className="flex flex-col h-screen supports-[height:100dvh]:h-[100dvh] w-full bg-gis-bg overflow-hidden">
      {/* Top header */}
      <Header onSignOut={onSignOut} />

      {isSupabaseConfigured && supabaseSyncStatus === 'loading' && pharmaciesCount === 0 && (
        <div className="bg-gis-accent/15 border-b border-gis-accent/40 px-4 py-1 text-xs text-blue-200 text-center">
          Syncing live pharmacy database…
        </div>
      )}

      {/* Main content: Map Explorer or Dedicated Scraper Center (local desktop only) */}
      {showScraperWorkspace ? (
        <ScraperWorkspace />
      ) : (
        <div className="flex flex-1 flex-col md:flex-row relative overflow-hidden">
          {/* Left sidebar on desktop; maps.apple.com dock + bottom sheet on mobile */}
          <Sidebar onSignOut={onSignOut} />

          {/* Map area */}
          <main className="flex-1 relative overflow-hidden w-full h-full">
            <MapView />
            <Legend />
            <PharmacyDetail />
          </main>
        </div>
      )}

      {/* Add Pharmacy Modal */}
      {addModalCoords && (
        <AddPharmacyModal
          lat={addModalCoords.lat}
          lng={addModalCoords.lng}
          onClose={() => setAddModalCoords(null)}
        />
      )}

      {/* Apple Developer Credentials Guide Modal */}
      <AppleCredentialsModal />
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<Models.User<Models.Preferences> | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;

    appwriteAccount
      .get()
      .then((user) => {
        if (!active) return;
        setSession(user);
        setAuthReady(true);
      })
      .catch(() => {
        if (!active) return;
        setSession(null);
        setAuthReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSignOut = () => {
    setSession(null);
    clearCachedMapkitToken();
    usePharmacyStore.getState().selectPharmacy(null);
    usePharmacyStore.getState().setPharmacies([]);
    try {
      localStorage.removeItem('lahore-pharmacy-store-v22');
    } catch {}
    void appwriteAccount.deleteSession({ sessionId: 'current' }).catch(() => {});
  };

  if (isSupabaseConfigured && !authReady) {
    return (
      <div className="min-h-screen supports-[min-height:100dvh]:min-h-[100dvh] w-full bg-gis-bg text-gis-muted flex items-center justify-center text-sm">
        Checking authentication…
      </div>
    );
  }

  if (isSupabaseConfigured && !session) {
    return (
      <LoginScreen
        onAuthenticated={() => {
          appwriteAccount.get().then(setSession).catch(() => {});
        }}
      />
    );
  }

  return <AuthenticatedWorkspace onSignOut={handleSignOut} />;
}
