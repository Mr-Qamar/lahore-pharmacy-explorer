// Map legend overlay

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { MARKER_COLORS, MARKER_LABELS } from '../utils/geoUtils';
import type { HoursStatus } from '../types';

const LEGEND_ITEMS: HoursStatus[] = ['VERIFIED_24_7', 'REPORTED_24_7', 'REGULAR_HOURS', 'UNKNOWN', 'CLOSED'];

export function Legend() {
  const [open, setOpen] = useState(true);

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
          <p className="text-[9px] text-gis-border uppercase tracking-widest pt-2 mb-2">Pharmacy Status</p>
          {LEGEND_ITEMS.map((status) => (
            <div key={status} className="flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-full flex-shrink-0 shadow"
                style={{ background: MARKER_COLORS[status] }}
              />
              <span className="text-[10px] text-gis-muted">{MARKER_LABELS[status]}</span>
            </div>
          ))}
          <div className="border-t border-gis-border pt-2 mt-2">
            <p className="text-[9px] text-gis-border uppercase tracking-widest mb-1.5">Coverage</p>
            <div className="flex items-center gap-2">
              <div className="w-6 h-3 rounded border border-blue-400 bg-blue-400/15 flex-shrink-0" />
              <span className="text-[10px] text-gis-muted">1.5 km radius</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

