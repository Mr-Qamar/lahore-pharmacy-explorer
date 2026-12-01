// Scrollable list of filtered pharmacies in sidebar

import { MapPin, Clock, ChevronRight } from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import {
  MARKER_COLORS,
  PARTNER_MARKER_COLOR,
  getZoneName,
  getPharmacyOperatingInfo,
  OPERATING_CATEGORY_CONFIG,
} from '../utils/geoUtils';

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
      <div className="px-3 py-1.5 text-[10px] text-gis-muted border-b border-gis-border flex items-center justify-between">
        <span>{pharmacies.length} pharmacies in view</span>
        <span className="font-mono text-[9px] text-emerald-400">Live PKT status</span>
      </div>
      {pharmacies.map((pharmacy) => {
        const color = MARKER_COLORS[pharmacy.hoursStatus];
        const isSelected = pharmacy.id === selectedPharmacyId;
        const opInfo = getPharmacyOperatingInfo(pharmacy);
        const catConfig = OPERATING_CATEGORY_CONFIG[opInfo.category];

        return (
          <button
            key={pharmacy.id}
            onClick={() => selectPharmacy(pharmacy.id)}
            className={`w-full text-left px-3 py-2.5 border-b border-gis-border/50 transition-colors hover:bg-gis-bg flex items-start gap-2.5 ${
              isSelected
                ? 'bg-gis-accent/10 border-l-2 border-l-gis-accent'
                : pharmacy.isPartner
                  ? 'bg-orange-500/[0.06] border-l-2 border-l-amber-400'
                  : ''
            }`}
          >
            {/* Color dot */}
            <span
              className={`w-2.5 h-2.5 rounded-full flex-shrink-0 mt-1 ${pharmacy.isPartner ? 'ring-2 ring-amber-400/70' : ''}`}
              style={{
                background: pharmacy.isPartner
                  ? PARTNER_MARKER_COLOR
                  : opInfo.isOpenNow === true
                    ? '#22c55e'
                    : opInfo.isOpenNow === false
                      ? '#ef4444'
                      : color,
              }}
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-1">
                <p className="text-xs font-semibold text-gis-text truncate leading-tight">
                  {pharmacy.isPartner && <span className="text-amber-300 mr-1">✓</span>}
                  {pharmacy.name}
                </p>
                {/* Live Open / Closed indicator */}
                {opInfo.isOpenNow === true ? (
                  <span className="text-[9px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-1 rounded flex-shrink-0">
                    OPEN
                  </span>
                ) : opInfo.isOpenNow === false ? (
                  <span className="text-[9px] font-bold text-rose-400 bg-rose-500/10 border border-rose-500/30 px-1 rounded flex-shrink-0">
                    CLOSED
                  </span>
                ) : null}
              </div>

              <p className="text-[10px] text-gis-muted truncate mt-0.5 leading-tight">{pharmacy.address || getZoneName(pharmacy.zone)}</p>

              {/* Operating tier & hours info */}
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                {/* Duration category badge */}
                <span
                  className={`text-[9px] px-1.5 py-0.5 rounded-full font-medium border ${catConfig.bgClass} ${catConfig.textClass} ${catConfig.borderClass}`}
                >
                  {catConfig.badge}
                </span>

                {pharmacy.isPartner && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full font-bold bg-orange-500/20 border border-amber-400/50 text-amber-300">
                    ✓ Partner
                  </span>
                )}

                {/* Rating badge (only if real rating exists) */}
                {pharmacy.rating != null && (
                  <span className="text-[9px] text-slate-200 font-medium flex items-center gap-0.5 bg-[#1c2438] px-1.5 py-0.5 rounded border border-[#2a3754]">
                    <span>👍</span>
                    <span>{pharmacy.rating}%</span>
                  </span>
                )}

                {/* Timing cues */}
                {pharmacy.hoursRaw && (
                  <span className="text-[9px] text-gis-muted truncate max-w-[120px]">
                    {pharmacy.hoursRaw}
                  </span>
                )}

                {pharmacy.verificationStatus === 'VERIFIED' && (
                  <span className="text-[9px] text-emerald-400 font-semibold ml-auto">✓ Verified</span>
                )}
              </div>
            </div>
            <ChevronRight size={12} className="text-gis-border flex-shrink-0 mt-1.5" />
          </button>
        );
      })}
    </div>
  );
}

