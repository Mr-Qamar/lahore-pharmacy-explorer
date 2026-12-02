// Header component — stats bar at the top of the dashboard

import { useMemo } from 'react';
import { Activity, Clock, HelpCircle, CheckCircle, Map, Zap, LogOut, Award, Menu } from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import { useScraperStore } from '../store/scraperStore';
import { computeCoverageStats } from '../utils/geoUtils';
import { isLocalDesktopRuntime, isSupabaseConfigured } from '../lib/supabaseClient';

export function Header({ onSignOut }: { onSignOut?: () => void }) {
  const pharmacies = usePharmacyStore((s) => s.pharmacies);
  const coverageMode = usePharmacyStore((s) => s.coverageMode);
  const mapkitStatus = usePharmacyStore((s) => s.mapkitStatus);
  const isSearching = usePharmacyStore((s) => s.isSearching);
  const searchProgress = usePharmacyStore((s) => s.searchProgress);
  const setShowAppleKeyModal = usePharmacyStore((s) => s.setShowAppleKeyModal);
  const activeView = usePharmacyStore((s) => s.activeView);
  const setActiveView = usePharmacyStore((s) => s.setActiveView);
  const filter = usePharmacyStore((s) => s.filter);
  const setFilter = usePharmacyStore((s) => s.setFilter);
  const mobileDrawerOpen = usePharmacyStore((s) => s.mobileDrawerOpen);
  const toggleMobileDrawer = usePharmacyStore((s) => s.toggleMobileDrawer);

  const scraperStatus = useScraperStore((s) => s.status);
  const scraperStats = useScraperStore((s) => s.stats);

  const stats = useMemo(
    () => computeCoverageStats(pharmacies, coverageMode),
    [pharmacies, coverageMode]
  );
  const partnerCount = useMemo(
    () => pharmacies.filter((p) => Boolean(p.isPartner)).length,
    [pharmacies]
  );

  return (
    <header className="bg-gis-panel border-b border-gis-border px-2.5 md:px-4 py-1.5 md:py-2 flex items-center justify-between gap-2 flex-shrink-0 z-20 safe-pt">
      {/* Hamburger Menu (Mobile Drawer Trigger) + Brand Title */}
      <div className="flex items-center gap-2 md:gap-3 min-w-0">
        <button
          type="button"
          onClick={toggleMobileDrawer}
          className="md:hidden w-8 h-8 rounded-lg bg-gis-bg border border-gis-border hover:border-gis-accent flex items-center justify-center text-gis-text hover:text-white active:scale-95 transition-all shrink-0"
          aria-label={mobileDrawerOpen ? 'Close filters drawer' : 'Open filters and menu drawer'}
          aria-expanded={mobileDrawerOpen}
          aria-controls="mobile-nav-drawer"
          title="Filters & Pharmacy List"
        >
          <Menu size={17} />
        </button>
        <div className="w-7 h-7 rounded bg-gis-accent flex items-center justify-center flex-shrink-0">
          <Map size={15} className="text-white" />
        </div>
        <div className="min-w-0">
          <h1 className="text-xs sm:text-sm font-bold text-gis-text leading-tight truncate">
            <span className="md:hidden">Lahore Pharmacy</span>
            <span className="hidden md:inline">Lahore Pharmacy Coverage Explorer</span>
          </h1>
          <p className="hidden md:block text-xs text-gis-muted leading-tight">
            Pharmacy Distribution &amp; 24/7 Coverage Analysis
          </p>
        </div>
      </div>

      {/* Desktop KPI Stats (hidden on narrow phones; mobile summary lives cleanly in bottom sheet & header chips) */}
      <div className="hidden md:flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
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
          icon={<Award size={12} />}
          label="Partners"
          value={partnerCount}
          color="text-amber-400"
          sub={filter.partnerFilter === 'partners_only' ? 'Filtered ✓' : 'Partners'}
          active={filter.partnerFilter === 'partners_only'}
          onClick={() =>
            setFilter({
              partnerFilter: filter.partnerFilter === 'partners_only' ? 'all' : 'partners_only',
            })
          }
          title="Click to filter map to Partner pharmacies only"
        />
        <StatPill
          icon={<Map size={12} />}
          label="Coverage"
          value={`${stats.coveragePercentage}%`}
          color="text-gis-orange"
          sub={`${stats.coverageAreaKm2} km²`}
        />
      </div>

      {/* Mode Badge & Compact Mobile Quick Chips */}
      <div className="flex items-center gap-1.5 md:gap-2 flex-shrink-0">
        {/* Compact Mobile-Only Coverage & Partner Toggle Chips */}
        <button
          type="button"
          onClick={() =>
            setFilter({
              partnerFilter: filter.partnerFilter === 'partners_only' ? 'all' : 'partners_only',
            })
          }
          className={`md:hidden flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold border transition-colors ${
            filter.partnerFilter === 'partners_only'
              ? 'bg-orange-600 border-amber-400 text-white'
              : 'bg-gis-bg border-amber-500/40 text-amber-300'
          }`}
          title="Toggle Partner pharmacies filter"
        >
          <Award size={11} />
          <span>{partnerCount}</span>
        </button>

        <span className="md:hidden px-2 py-1 rounded-full bg-gis-bg border border-gis-border text-[11px] font-mono font-semibold text-gis-accent">
          {stats.totalPharmacies}
        </span>
        {isSearching && (
          <div className="flex items-center gap-1.5 text-xs text-gis-muted bg-gis-bg px-2 py-1 rounded border border-gis-border max-w-xs truncate">
            <div className="w-1.5 h-1.5 rounded-full bg-gis-orange animate-pulse flex-shrink-0" />
            <span className="truncate">{searchProgress}</span>
          </div>
        )}

        {/* View Switcher: Map Explorer <-> Batch Scraper Center (local desktop only) */}
        {isLocalDesktopRuntime() && (
          <div className="hidden md:flex items-center bg-gis-bg border border-gis-border rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setActiveView('map')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeView === 'map'
                  ? 'bg-[#147efb] text-white shadow'
                  : 'text-gis-muted hover:text-white'
              }`}
            >
              <Map size={12} />
              <span>Map</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('scraper')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeView === 'scraper'
                  ? 'bg-emerald-600 text-white shadow'
                  : scraperStatus === 'running'
                  ? 'text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25'
                  : scraperStatus === 'paused'
                  ? 'text-amber-300 bg-amber-500/15 hover:bg-amber-500/25'
                  : 'text-gis-muted hover:text-white'
              }`}
              title="Open Dedicated Apple Maps Scraper Workspace"
            >
              <Zap size={12} className={scraperStatus === 'running' ? 'text-amber-300 animate-pulse' : ''} />
              <span>
                {scraperStatus === 'running'
                  ? `Scraping ${scraperStats.done}/${scraperStats.totalInQueue}`
                  : scraperStatus === 'paused'
                  ? `Paused ${scraperStats.done}/${scraperStats.totalInQueue}`
                  : 'Batch Scraper'}
              </span>
            </button>
          </div>
        )}

        <button
          onClick={() => setShowAppleKeyModal(true)}
          className={`flex items-center gap-1.5 px-2 md:px-2.5 py-1 rounded-full md:rounded text-[11px] md:text-xs border transition-colors cursor-pointer whitespace-nowrap ${
            mapkitStatus.mode === 'live'
              ? 'bg-green-900/30 border-green-700 text-green-400 hover:bg-green-900/50'
              : 'bg-gis-bg border-gis-border text-gis-muted hover:border-gis-accent hover:text-white'
          }`}
          title="Click to view Apple Maps connection guide"
          aria-label={mapkitStatus.mode === 'live' ? 'Apple Maps Connected' : 'Apple MapKit Setup'}
        >
          <div
            className={`w-1.5 h-1.5 rounded-full ${
              mapkitStatus.mode === 'live' ? 'bg-green-400' : 'bg-gis-accent'
            }`}
          />
          <span className="md:hidden">{mapkitStatus.mode === 'live' ? 'Live' : 'Setup'}</span>
          <span className="hidden md:inline">
            {mapkitStatus.mode === 'live' ? 'Apple Maps Connected' : 'Apple MapKit Setup'}
          </span>
        </button>

        {isSupabaseConfigured && onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="flex items-center gap-1 px-2 md:px-2.5 py-1.5 md:py-1 rounded-full md:rounded text-xs border border-gis-border bg-gis-bg text-gis-muted hover:text-white hover:border-red-400/60 transition-colors cursor-pointer whitespace-nowrap"
            title="Sign out from admin session"
            aria-label="Sign out"
          >
            <LogOut size={13} />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        )}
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
  onClick,
  active,
  title,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  color: string;
  sub?: string;
  onClick?: () => void;
  active?: boolean;
  title?: string;
}) {
  const baseClass = `flex items-center gap-1.5 rounded px-2.5 py-1.5 min-w-fit border transition-colors ${
    active
      ? 'bg-orange-500/20 border-amber-400 shadow-sm'
      : 'bg-gis-bg border-gis-border'
  } ${onClick ? 'cursor-pointer hover:border-amber-400/70' : ''}`;

  const content = (
    <>
      <span className={`${color} flex-shrink-0`}>{icon}</span>
      <div className="text-left">
        <div className={`text-sm font-mono font-bold ${color} leading-tight`}>{value}</div>
        <div className="text-[10px] text-gis-muted leading-tight">{sub ?? label}</div>
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} title={title} className={baseClass}>
        {content}
      </button>
    );
  }
  return (
    <div title={title} className={baseClass}>
      {content}
    </div>
  );
}
