// Header component — stats bar at the top of the dashboard

import { useMemo } from 'react';
import { Activity, Clock, HelpCircle, CheckCircle, Map, Zap } from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import { computeCoverageStats } from '../utils/geoUtils';

export function Header() {
  const pharmacies = usePharmacyStore((s) => s.pharmacies);
  const coverageMode = usePharmacyStore((s) => s.coverageMode);
  const mapkitStatus = usePharmacyStore((s) => s.mapkitStatus);
  const isSearching = usePharmacyStore((s) => s.isSearching);
  const searchProgress = usePharmacyStore((s) => s.searchProgress);
  const setShowAppleKeyModal = usePharmacyStore((s) => s.setShowAppleKeyModal);
  const setShowPharmacyScraperModal = usePharmacyStore((s) => s.setShowPharmacyScraperModal);

  const stats = useMemo(
    () => computeCoverageStats(pharmacies, coverageMode),
    [pharmacies, coverageMode]
  );

  return (
    <header className="bg-gis-panel border-b border-gis-border px-4 py-2 flex items-center justify-between flex-shrink-0 z-10">
      {/* Title */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-7 h-7 rounded bg-gis-accent flex items-center justify-center flex-shrink-0">
          <Map size={15} className="text-white" />
        </div>
        <div className="min-w-0">
          <h1 className="text-sm font-bold text-gis-text leading-tight truncate">
            Lahore Pharmacy Coverage Explorer
          </h1>
          <p className="text-xs text-gis-muted leading-tight">
            Pharmacy Distribution &amp; 24/7 Coverage Analysis
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
        <StatPill
          icon={<Activity size={12} />}
          label="Total"
          value={stats.totalPharmacies}
          color="text-gis-accent"
        />
        <StatPill
          icon={<Clock size={12} />}
          label="24/7"
          value={stats.verified247 + stats.reported247}
          color="text-gis-green"
          sub={`${stats.verified247} verified`}
        />
        <StatPill
          icon={<HelpCircle size={12} />}
          label="Unknown"
          value={stats.unknownHours}
          color="text-gis-gray"
        />
        <StatPill
          icon={<CheckCircle size={12} />}
          label="Verified"
          value={stats.verified}
          color="text-green-400"
        />
        <StatPill
          icon={<Map size={12} />}
          label="Coverage"
          value={`${stats.coveragePercentage}%`}
          color="text-gis-orange"
          sub={`${stats.coverageAreaKm2} km²`}
        />
      </div>

      {/* Mode Badge & Setup Trigger */}
      <div className="flex items-center gap-2 flex-shrink-0">
        {isSearching && (
          <div className="flex items-center gap-1.5 text-xs text-gis-muted bg-gis-bg px-2 py-1 rounded border border-gis-border max-w-xs truncate">
            <div className="w-1.5 h-1.5 rounded-full bg-gis-orange animate-pulse flex-shrink-0" />
            <span className="truncate">{searchProgress}</span>
          </div>
        )}

        <button
          onClick={() => setShowPharmacyScraperModal(true)}
          className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-[#147efb]/15 hover:bg-[#147efb]/25 text-[#147efb] border border-[#147efb]/40 shadow-sm transition-all active:scale-95 cursor-pointer"
          title="Open Apple Maps Pharmacy Details Scraper"
        >
          <Zap size={13} className="text-amber-400" />
          <span>Apple Maps Scraper</span>
        </button>

        <button
          onClick={() => setShowAppleKeyModal(true)}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs border transition-colors cursor-pointer ${
            mapkitStatus.mode === 'live'
              ? 'bg-green-900/30 border-green-700 text-green-400 hover:bg-green-900/50'
              : 'bg-gis-bg border-gis-border text-gis-muted hover:border-gis-accent hover:text-white'
          }`}
          title="Click to view Apple Maps connection guide"
        >
          <div
            className={`w-1.5 h-1.5 rounded-full ${
              mapkitStatus.mode === 'live' ? 'bg-green-400' : 'bg-gis-accent'
            }`}
          />
          {mapkitStatus.mode === 'live' ? 'Apple Maps Connected' : 'Apple MapKit Setup'}
        </button>
      </div>
    </header>
  );
}

function StatPill({
  icon,
  label,
  value,
  color,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  color: string;
  sub?: string;
}) {
  return (
    <div className="flex items-center gap-1.5 bg-gis-bg border border-gis-border rounded px-2.5 py-1.5 min-w-fit">
      <span className={`${color} flex-shrink-0`}>{icon}</span>
      <div>
        <div className={`text-sm font-mono font-bold ${color} leading-tight`}>{value}</div>
        <div className="text-[10px] text-gis-muted leading-tight">{sub ?? label}</div>
      </div>
    </div>
  );
}
