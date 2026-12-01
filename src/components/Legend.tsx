// Map legend overlay

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import { OPERATING_CATEGORY_CONFIG } from '../utils/geoUtils';

export function Legend() {
  const [open, setOpen] = useState(true);
  const { mapSettings } = usePharmacyStore();
  const isDarkMode = mapSettings.appleColorScheme !== 'light';

  return (
    <div className="absolute bottom-4 left-4 z-20 bg-gis-panel/95 backdrop-blur-sm border border-gis-border rounded-lg shadow-xl min-w-[160px]">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-gis-muted hover:text-gis-text transition-colors"
      >
        <span>Legend</span>
        {open ? <ChevronDown size={11} /> : <ChevronUp size={11} />}
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-1.5 border-t border-gis-border">
          <p className="text-[9px] text-gis-border uppercase tracking-widest pt-2 mb-2">Operating Tier</p>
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
                className={`w-6 h-3 rounded flex-shrink-0 ${
                  isDarkMode
                    ? 'border-2 border-white bg-white/20 shadow-[0_0_8px_rgba(255,255,255,0.4)]'
                    : 'border border-blue-400 bg-blue-400/15'
                }`}
              />
              <span className="text-[10px] text-gis-muted">
                1.5 km radius {isDarkMode && <span className="text-white text-[9px] font-medium">(White Edge)</span>}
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

