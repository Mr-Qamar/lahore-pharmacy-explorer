// Scrollable list of filtered pharmacies in sidebar

import { MapPin, Clock, ChevronRight } from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import { MARKER_COLORS, MARKER_LABELS, getZoneName } from '../utils/geoUtils';

export function PharmacyList() {
  const { getFilteredPharmacies, selectPharmacy, selectedPharmacyId } = usePharmacyStore();
  const pharmacies = getFilteredPharmacies();

  if (pharmacies.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
        <MapPin size={28} className="text-gis-border mb-3" />
        <p className="text-sm text-gis-muted">No pharmacies match current filters</p>
        <p className="text-xs text-gis-border mt-1">Try adjusting the filter settings</p>
      </div>
    );
  }

  return (
    <div className="py-2">
      <div className="px-3 py-1.5 text-[10px] text-gis-muted border-b border-gis-border">
        {pharmacies.length} pharmacies
      </div>
      {pharmacies.map((pharmacy) => {
        const color = MARKER_COLORS[pharmacy.hoursStatus];
        const isSelected = pharmacy.id === selectedPharmacyId;
        return (
          <button
            key={pharmacy.id}
            onClick={() => selectPharmacy(pharmacy.id)}
            className={`w-full text-left px-3 py-2.5 border-b border-gis-border/50 transition-colors hover:bg-gis-bg flex items-start gap-2.5 ${
              isSelected ? 'bg-gis-accent/10 border-l-2 border-l-gis-accent' : ''
            }`}
          >
            {/* Color dot */}
            <span
              className="w-2.5 h-2.5 rounded-full flex-shrink-0 mt-1"
              style={{ background: color }}
            />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-gis-text truncate leading-tight">{pharmacy.name}</p>
              <p className="text-[10px] text-gis-muted truncate mt-0.5 leading-tight">{pharmacy.address || getZoneName(pharmacy.zone)}</p>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="text-[9px] px-1.5 py-0.5 rounded-full border"
                  style={{ color, borderColor: color + '55', background: color + '15' }}>
                  {MARKER_LABELS[pharmacy.hoursStatus]}
                </span>
                {pharmacy.verificationStatus === 'VERIFIED' && (
                  <span className="text-[9px] text-green-400">✓</span>
                )}
              </div>
            </div>
            <ChevronRight size={12} className="text-gis-border flex-shrink-0 mt-1" />
          </button>
        );
      })}
    </div>
  );
}

