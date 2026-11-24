import { useMapkitInit } from './hooks/useMapkitInit';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { MapView } from './components/MapView';
import { PharmacyDetail } from './components/PharmacyDetail';
import { Legend } from './components/Legend';
import { AddPharmacyModal } from './components/AddPharmacyModal';
import { AppleCredentialsModal } from './components/AppleCredentialsModal';
import { PharmacyScraper } from './components/PharmacyScraper';
import { usePharmacyStore } from './store/pharmacyStore';

export default function App() {
  useMapkitInit();
  const { addModalCoords, setAddModalCoords } = usePharmacyStore();

  return (
    <div className="flex flex-col h-screen bg-gis-bg overflow-hidden">
      {/* Top header */}
      <Header />

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left sidebar */}
        <Sidebar />

        {/* Map area */}
        <main className="flex-1 relative overflow-hidden">
          <MapView />
          <Legend />
          <PharmacyDetail />
        </main>
      </div>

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

      {/* Apple Maps Pharmacy Scraper & Detail Enricher Modal */}
      <PharmacyScraper />
    </div>
  );
}
