// Map legend overlay

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import { OPERATING_CATEGORY_CONFIG, PARTNER_MARKER_COLOR, PARTNER_CIRCLE_STROKE } from '../utils/geoUtils';

export function Legend() {
  const [open, setOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const { mapSettings, selectedPharmacyId, mobileSheetDetent } = usePharmacyStore();
  const isDarkMode = mapSettings.appleColorScheme !== 'light';
  const hideOnMobileSheet = Boolean(selectedPharmacyId) || mobileSheetDetent !== 'peek';

  return (
    <div
      className={`${
        hideOnMobileSheet ? 'hidden md:block' : 'block'
      } fixed md:absolute bottom-[132px] right-2.5 md:bottom-14 md:left-4 md:right-auto md:top-auto z-[990] md:z-20 bg-gis-panel/90 md:bg-gis-panel/95 backdrop-blur-xl md:backdrop-blur-sm border border-gis-border rounded-2xl md:rounded-lg shadow-xl md:min-w-[168px] max-w-[calc(100vw-20px)]`}
    >
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 md:py-2 text-xs font-semibold text-gis-muted hover:text-gis-text transition-colors"
        aria-expanded={open}
      >
        <span>Legend</span>
        {open ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-1.5 border-t border-gis-border max-h-[46dvh] md:max-h-none overflow-y-auto">
          <p className="text-[9px] text-gis-border uppercase tracking-widest pt-2 mb-2">Network &amp; Operating Tier</p>
          <div className="flex items-center gap-2 pb-1 border-b border-gis-border/50">
            <span
              className="w-4 h-4 rounded-full flex-shrink-0 shadow text-[8px] font-extrabold text-white flex items-center justify-center ring-1 ring-amber-300/70"
              style={{ background: PARTNER_MARKER_COLOR }}
            >
              ✓P
            </span>
            <span className="text-[10px] font-semibold text-amber-300">
              Partner <span className="text-[9px] font-normal text-amber-200/80">(No 1.5km Limit)</span>
            </span>
          </div>
          {[
            { label: '24 Hours Open', color: OPERATING_CATEGORY_CONFIG['24_hours'].color },
            { label: OPERATING_CATEGORY_CONFIG['20_hours'].shortLabel, color: OPERATING_CATEGORY_CONFIG['20_hours'].color },
            { label: OPERATING_CATEGORY_CONFIG['15_hours'].shortLabel, color: OPERATING_CATEGORY_CONFIG['15_hours'].color },
            { label: OPERATING_CATEGORY_CONFIG['12_hours'].shortLabel, color: OPERATING_CATEGORY_CONFIG['12_hours'].color },
            { label: OPERATING_CATEGORY_CONFIG.under_12.shortLabel, color: OPERATING_CATEGORY_CONFIG.under_12.color },
            { label: 'Hours Unknown', color: isDarkMode ? '#ffffff' : '#6b7280', isWhite: isDarkMode },
            { label: 'Closed', color: '#ef4444' },
          ].map((item) => (
            <div key={item.label} className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-full flex-shrink-0 shadow ${item.isWhite ? 'border border-slate-700' : ''}`}
                style={{ background: item.color }}
              />
              <span className="text-[10px] text-gis-muted">
                {item.label}
                {item.isWhite && <span className="text-white text-[9px] ml-1">(White Pin)</span>}
              </span>
            </div>
          ))}
          <div className="border-t border-gis-border pt-2 mt-2 space-y-1.5">
            <p className="text-[9px] text-gis-border uppercase tracking-widest mb-1.5">Coverage</p>
            <div className="flex items-center gap-2">
              <div
                className={`w-6 h-3 rounded flex-shrink-0 ${isDarkMode
                  ? 'border-2 border-white bg-white/20 shadow-[0_0_8px_rgba(255,255,255,0.4)]'
                  : 'border border-blue-400 bg-blue-400/15'
                  }`}
              />
              <span className="text-[10px] text-gis-muted">
                1.5 km radius {isDarkMode && <span className="text-white text-[9px] font-medium">(White Edge)</span>}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div
                className="w-6 h-3 rounded flex-shrink-0 border-2"
                style={{
                  borderColor: PARTNER_CIRCLE_STROKE,
                  backgroundColor: 'rgba(249, 115, 22, 0.30)',
                }}
              />
              <span className="text-[10px] text-amber-300 font-medium">
                Partner Circle <span className="text-[9px] text-amber-200/80">(Gold Edge)</span>
              </span>
            </div>
            {mapSettings.showUncoveredAreas && (
              <div className="flex items-center gap-2">
                <div className="w-6 h-3 rounded flex-shrink-0 border border-red-400/70 bg-red-500/30" />
                <span className="text-[10px] text-red-300">Uncovered Gap (&gt; 1.5 km)</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

