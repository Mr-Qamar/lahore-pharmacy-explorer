// Left sidebar: filters, pharmacy list, settings

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, Filter, List, BarChart2, Upload, ChevronDown, ChevronUp,
  RefreshCw, Layers, Eye, EyeOff, Sliders, Target, Shuffle, CheckCheck, Zap, MapPin, X, LogOut
} from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import { isLocalDesktopRuntime, isSupabaseConfigured } from '../lib/supabaseClient';
import { usePharmacySearch } from '../hooks/usePharmacySearch';
import { LAHORE_ZONES } from '../data/lahoreZones';
import {
  MARKER_COLORS,
  MARKER_LABELS,
  getZoneName,
  computeMultiZoneCoverageSummary,
  getActiveZones,
  OPERATING_CATEGORIES,
  OPERATING_CATEGORY_CONFIG,
  getPharmacyOperatingInfo,
  matchesPharmacyBaseFilter,
  countPharmaciesByOperatingTier,
} from '../utils/geoUtils';
import { PharmacyList } from './PharmacyList';
import { CoverageAnalysis } from './CoverageAnalysis';
import { ImportExport } from './ImportExport';
import { TierBreakdownBadges } from './TierBreakdownBadges';
import type { HoursStatus, LahoreZone, OperatingCategory, PharmacyFilter } from '../types';

const HOURS_FILTERS: { status: HoursStatus; label: string }[] = [
  { status: 'VERIFIED_24_7', label: 'Verified 24/7' },
  { status: 'REPORTED_24_7', label: 'Reported 24/7' },
  { status: 'REGULAR_HOURS', label: 'Regular Hours' },
  { status: 'UNKNOWN', label: 'Hours Unknown' },
  { status: 'CLOSED', label: 'Closed' },
];

export function Sidebar({ onSignOut }: { onSignOut?: () => void }) {
  const {
    pharmacies,
    sidebarTab, setSidebarTab,
    mobileDrawerOpen, setMobileDrawerOpen,
    selectedPharmacyId,
    filter, setFilter, resetFilter,
    mapSettings, setMapSettings,
    mapkitStatus, isSearching,
    coverageMode, setCoverageMode,
    selectPharmacy,
    getFilteredPharmacies,
    convertAllNewToExisting,
    shuffleSparseTier,
    resetSparseShuffle,
    sparsePinnedIds,
    sparseExcludedIds,
    clearSparseManualOverrides,
    setActiveView,
    toggleZoneSelection,
    clearZones,
    setZoneMode,
  } = usePharmacyStore();
  const { runCityWideSearch, runZoneSearch } = usePharmacySearch();
  const [mapControlsOpen, setMapControlsOpen] = useState(true);
  const [sheetDragOffsetY, setSheetDragOffsetY] = useState(0);
  const dragStartYRef = useRef<number | null>(null);

  const activeZones = useMemo(
    () => getActiveZones(filter),
    [filter.zone, filter.zones]
  );

  const selectedZoneSummary = useMemo(
    () =>
      activeZones.length > 0
        ? computeMultiZoneCoverageSummary(activeZones, pharmacies, coverageMode)
        : null,
    [activeZones, pharmacies, coverageMode]
  );

  const recentCount = useMemo(
    () => pharmacies.filter((p) => p.isRecentlyAdded).length,
    [pharmacies]
  );

  const filteredPharmacies = getFilteredPharmacies();

  const totalInScope = useMemo(
    () => pharmacies.filter((p) => matchesPharmacyBaseFilter(p, filter)).length,
    [pharmacies, filter]
  );

  const sparseHiddenCount = Math.max(0, totalInScope - filteredPharmacies.length);

  const filteredTierCounts = useMemo(
    () => countPharmaciesByOperatingTier(filteredPharmacies),
    [filteredPharmacies]
  );

  const trimmedQuery = filter.searchQuery.trim().toLowerCase();
  const allSearchMatches = trimmedQuery
    ? pharmacies.filter(
      (p) =>
        p.name.toLowerCase().includes(trimmedQuery) ||
        p.address.toLowerCase().includes(trimmedQuery) ||
        getZoneName(p.zone).toLowerCase().includes(trimmedQuery)
    )
    : [];

  const searchZoneBreakdown = (() => {
    if (!trimmedQuery) return [];
    const counts = new Map<LahoreZone, number>();
    for (const p of allSearchMatches) {
      counts.set(p.zone, (counts.get(p.zone) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([zoneId, count]) => {
        const zDef = LAHORE_ZONES.find((z) => z.id === zoneId);
        return {
          zoneId,
          name: zDef?.name || (zoneId === 'unknown' ? 'Other / Outer Lahore' : zoneId),
          color: zDef?.color || '#94a3b8',
          count,
        };
      })
      .sort((a, b) => b.count - a.count);
  })();

  const displayedSearchMatches = activeZones.length === 0
    ? allSearchMatches
    : allSearchMatches.filter((p) => activeZones.includes(p.zone));

  const tabs = [
    { id: 'filters' as const, icon: <Filter size={14} />, label: 'Filters' },
    { id: 'list' as const, icon: <List size={14} />, label: 'List' },
    { id: 'analysis' as const, icon: <BarChart2 size={14} />, label: 'Analysis' },
    { id: 'import' as const, icon: <Upload size={14} />, label: 'Import' },
  ];

  const toggleHoursFilter = (status: HoursStatus) => {
    const current = filter.hoursStatus;
    if (current.includes(status)) {
      setFilter({ hoursStatus: current.filter((s) => s !== status) });
    } else {
      setFilter({ hoursStatus: [...current, status] });
    }
  };

  const categoryCounts = useMemo(
    () => countPharmaciesByOperatingTier(pharmacies),
    [pharmacies]
  );

  const openClosedCounts = useMemo(() => {
    let open = 0;
    let closed = 0;
    for (const p of pharmacies) {
      const info = getPharmacyOperatingInfo(p);
      if (info.isOpenNow === true) open++;
      else if (info.isOpenNow === false) closed++;
    }
    return { open, closed };
  }, [pharmacies]);

  const toggleCategoryFilter = (cat: OperatingCategory) => {
    const current = filter.operatingCategories || [];
    if (current.includes(cat)) {
      setFilter({ operatingCategories: current.filter((c) => c !== cat) });
    } else {
      setFilter({ operatingCategories: [...current, cat] });
    }
  };

  const partnerCount = useMemo(
    () => pharmacies.filter((p) => Boolean(p.isPartner)).length,
    [pharmacies]
  );

  // Close mobile explorer sheet on Escape key
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileDrawerOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileDrawerOpen, setMobileDrawerOpen]);

  const handleSheetTouchStart = (e: React.TouchEvent) => {
    dragStartYRef.current = e.touches[0]?.clientY ?? null;
    setSheetDragOffsetY(0);
  };

  const handleSheetTouchMove = (e: React.TouchEvent) => {
    const startY = dragStartYRef.current;
    if (startY == null) return;
    const curY = e.touches[0]?.clientY;
    if (curY == null) return;
    const dy = curY - startY;
    if (dy > 0) setSheetDragOffsetY(Math.min(dy, 360));
  };

  const handleSheetTouchEnd = () => {
    const startY = dragStartYRef.current;
    dragStartYRef.current = null;
    if (startY != null && sheetDragOffsetY > 55) {
      setMobileDrawerOpen(false);
    }
    setSheetDragOffsetY(0);
  };

  return (
    <>
      {/* 1. Compact Apple Maps (maps.apple.com) Bottom Search Dock on Mobile when collapsed */}
      {!mobileDrawerOpen && !selectedPharmacyId && (
        <div
          id="mobile-apple-dock"
          className="md:hidden fixed inset-x-0 bottom-0 z-[1040] bg-[#161922]/92 backdrop-blur-2xl border-t border-white/10 rounded-t-[22px] shadow-[0_-10px_36px_rgba(0,0,0,0.65)] px-3.5 pt-2 safe-pb"
          onTouchStart={(e) => {
            dragStartYRef.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchEnd={(e) => {
            const startY = dragStartYRef.current;
            dragStartYRef.current = null;
            const endY = e.changedTouches[0]?.clientY;
            if (startY != null && endY != null && endY - startY < -24) {
              setMobileDrawerOpen(true);
            }
          }}
        >
          <button
            type="button"
            onClick={() => {
              setSidebarTab('filters');
              setMobileDrawerOpen(true);
            }}
            className="w-full flex items-center justify-center pb-1.5"
            aria-label="Open Lahore Pharmacy explorer sheet"
          >
            <span className="w-9 h-1 rounded-full bg-slate-500/80 block" />
          </button>

          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-sm font-bold text-white tracking-tight">Lahore Maps</span>
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border ${
                  mapkitStatus.mode === 'live'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-blue-500/15 border-blue-400/40 text-blue-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    mapkitStatus.mode === 'live' ? 'bg-emerald-400' : 'bg-blue-400'
                  }`}
                />
                {mapkitStatus.mode === 'live' ? 'Live' : 'Setup'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {partnerCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSidebarTab('list');
                    setFilter({
                      partnerFilter: filter.partnerFilter === 'partners_only' ? 'all' : 'partners_only',
                    });
                  }}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    filter.partnerFilter === 'partners_only'
                      ? 'bg-orange-600 border-amber-400 text-white'
                      : 'bg-orange-500/15 border-amber-400/40 text-amber-300'
                  }`}
                >
                  ✓{partnerCount} Partners
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSidebarTab('list');
                  setMobileDrawerOpen(true);
                }}
                className="px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/15 text-[10.5px] font-semibold text-slate-200 border border-white/10"
              >
                {filteredPharmacies.length} Hubs ▾
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 pb-1">
            <button
              type="button"
              onClick={() => {
                setSidebarTab('filters');
                setMobileDrawerOpen(true);
              }}
              className="flex-1 flex items-center gap-2 bg-black/45 hover:bg-black/55 border border-white/10 rounded-xl px-3 py-2 text-left text-xs text-slate-400 transition-colors"
            >
              <Search size={14} className="text-slate-400 shrink-0" />
              <span className="truncate">
                {filter.searchQuery ? filter.searchQuery : 'Search Lahore pharmacies & zones'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSidebarTab('filters');
                setMobileDrawerOpen(true);
              }}
              className="px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white shrink-0 flex items-center gap-1"
              aria-label="Open filters and analytics"
            >
              <Filter size={13} className="text-gis-accent" />
              <span>Menu</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. Interactive tap-outside backdrop when Mobile Explorer Sheet is open */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 bg-black/55 backdrop-blur-[2px] z-[1075] md:hidden animate-fadeIn"
          onClick={() => setMobileDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* 3. Desktop Permanent Left Sidebar (md+) & Mobile Pop-Up Sheet (< md when opened) */}
      <aside
        id="mobile-nav-drawer"
        aria-label="Filters and Explorer"
        style={
          mobileDrawerOpen && sheetDragOffsetY > 0
            ? { transform: `translateY(${sheetDragOffsetY}px)` }
            : undefined
        }
        className={`${
          mobileDrawerOpen
            ? 'translate-y-0 pointer-events-auto'
            : 'translate-y-full pointer-events-none md:translate-y-0 md:pointer-events-auto'
        } fixed inset-x-0 bottom-0 h-[84dvh] max-h-[84dvh] md:static md:h-auto md:max-h-none z-[1080] md:z-auto w-full md:w-72 flex-shrink-0 bg-[#161922]/98 md:bg-gis-panel backdrop-blur-2xl md:backdrop-blur-none border-t md:border-t-0 md:border-r border-white/15 md:border-gis-border rounded-t-3xl md:rounded-none shadow-[0_-16px_48px_rgba(0,0,0,0.85)] md:shadow-none flex flex-col overflow-hidden ${
          sheetDragOffsetY > 0 ? '' : 'transition-transform duration-300 ease-out'
        } safe-pb md:pb-0`}
      >
        {/* Mobile Explorer Sheet Grabber + Title + Sign Out / Done */}
        <div
          className="md:hidden flex-shrink-0 px-4 pt-2 pb-2 border-b border-white/10 select-none"
          onTouchStart={handleSheetTouchStart}
          onTouchMove={handleSheetTouchMove}
          onTouchEnd={handleSheetTouchEnd}
        >
          <div className="flex justify-center pb-1.5">
            <span className="w-10 h-1 rounded-full bg-slate-500/80 block" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-bold text-white truncate">Lahore Explorer</span>
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-mono font-bold text-emerald-300">
                {filteredPharmacies.length}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {isSupabaseConfigured && onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] font-semibold text-rose-300 hover:text-white flex items-center gap-1"
                  title="Sign out"
                >
                  <LogOut size={12} />
                  <span>Out</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-gis-accent text-white text-xs font-bold hover:bg-blue-600 transition-colors"
                aria-label="Close explorer sheet"
              >
                Done
              </button>
            </div>
          </div>
        </div>

        {/* Navigation Tab Bar */}
        <div className="flex border-b border-gis-border flex-shrink-0 bg-gis-panel">
          {tabs.map((tab) => {
            const isActive = sidebarTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setSidebarTab(tab.id)}
                className={`flex-1 flex flex-col items-center gap-0.5 py-2 min-h-[44px] md:min-h-0 justify-center text-[10px] transition-colors ${isActive
                  ? 'text-gis-accent border-b-2 border-gis-accent bg-gis-accent/10 md:bg-gis-accent/5 font-semibold'
                  : 'text-gis-muted hover:text-gis-text'
                  }`}
              >
                {tab.icon}
                <span>
                  {tab.id === 'list' ? `List (${filteredPharmacies.length})` : tab.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Tab Content */}
        <div className="flex-1 overflow-y-auto mobile-sheet-scroll">
          {sidebarTab === 'filters' && (
            <div className="p-3 space-y-4">
              {/* Newly Discovered Pharmacies Action Card */}
              {recentCount > 0 && (
                <div className="rounded-xl border border-cyan-500/50 bg-gradient-to-b from-cyan-950/40 to-gis-bg p-2.5 space-y-2 shadow-lg">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-cyan-400 font-bold text-xs">⚡ Newly Discovered</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-400/40">
                        {recentCount}
                      </span>
                    </div>
                  </div>
                  <p className="text-[10px] text-gis-muted leading-tight">
                    {recentCount} newly scanned pharmacies are currently highlighted with cyan markers.
                  </p>
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      onClick={() => setFilter({ showRecentlyAddedOnly: !filter.showRecentlyAddedOnly })}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition-all ${filter.showRecentlyAddedOnly
                        ? 'bg-cyan-500 text-black border-cyan-300 font-bold'
                        : 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300 hover:text-white hover:bg-cyan-900/60'
                        }`}
                    >
                      {filter.showRecentlyAddedOnly ? 'Show All' : 'Filter New'}
                    </button>
                    <button
                      onClick={() => convertAllNewToExisting()}
                      className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600/90 hover:bg-emerald-500 text-white border border-emerald-400/50 transition-all cursor-pointer shadow-sm active:scale-95"
                      title="Convert all newly discovered pharmacies into permanent existing ones and clear new discovery history"
                    >
                      <CheckCheck size={13} className="text-emerald-200" />
                      <span>Convert to Old</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Search */}
              <div className="space-y-2">
                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gis-muted" />
                  <input
                    className="w-full bg-gis-bg border border-gis-border rounded pl-8 pr-7 py-1.5 text-xs text-gis-text placeholder:text-gis-muted focus:border-gis-accent outline-none"
                    placeholder="Search pharmacy name, branch or area…"
                    value={filter.searchQuery}
                    onChange={(e) => setFilter({ searchQuery: e.target.value })}
                  />
                  {filter.searchQuery && (
                    <button
                      onClick={() => setFilter({ searchQuery: '' })}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gis-muted hover:text-white text-xs"
                      title="Clear search"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Multi-Branch & Zone-Wise Search Breakdown */}
                {trimmedQuery && (
                  <div className="p-2.5 rounded-lg bg-gis-bg border border-amber-500/40 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-amber-400">
                        {allSearchMatches.length} {allSearchMatches.length === 1 ? 'branch' : 'branches'} in {searchZoneBreakdown.length} zones
                      </span>
                      <button
                        onClick={() => setFilter({ searchQuery: '', zone: 'all' })}
                        className="text-[10px] text-gis-muted hover:text-white"
                      >
                        Clear
                      </button>
                    </div>

                    {/* Zone pills: Overall vs Zone-wise */}
                    {searchZoneBreakdown.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        <button
                          onClick={() => clearZones()}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors ${activeZones.length === 0
                            ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                            : 'bg-gis-panel border-gis-border text-gis-muted hover:text-white'
                            }`}
                        >
                          Overall ({allSearchMatches.length})
                        </button>
                        {searchZoneBreakdown.map((zb) => (
                          <button
                            key={zb.zoneId}
                            onClick={() => toggleZoneSelection(zb.zoneId as LahoreZone)}
                            className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors ${activeZones.includes(zb.zoneId as LahoreZone)
                              ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                              : 'bg-gis-panel border-gis-border text-gis-muted hover:text-white'
                              }`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: zb.color }} />
                            <span className="truncate max-w-[115px]">{zb.name}</span>
                            <span className="font-mono text-[9px] opacity-80">({zb.count})</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Matching branches list */}
                    {displayedSearchMatches.length > 0 ? (
                      <div className="max-h-40 overflow-y-auto space-y-1 pr-0.5">
                        {displayedSearchMatches.slice(0, 40).map((p) => {
                          const zColor = LAHORE_ZONES.find((z) => z.id === p.zone)?.color || '#94a3b8';
                          return (
                            <button
                              key={p.id}
                              onClick={() => selectPharmacy(p.id)}
                              className="w-full text-left p-1.5 rounded bg-gis-panel/80 hover:bg-gis-panel border border-gis-border/50 hover:border-amber-400/60 transition-colors"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[11px] font-medium text-white truncate">{p.name}</span>
                                <span
                                  className="text-[9px] px-1 py-0.2 rounded flex-shrink-0 font-medium"
                                  style={{ backgroundColor: `${zColor}22`, color: zColor, border: `1px solid ${zColor}55` }}
                                >
                                  {getZoneName(p.zone)}
                                </span>
                              </div>
                              <div className="text-[9px] text-gis-muted truncate mt-0.5">{p.address}</div>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-[10px] text-gis-muted">No matching branches in this zone.</p>
                    )}
                  </div>
                )}
              </div>

              {/* Live Open / Closed Quick Filter */}
              <div>
                <div className="flex items-center justify-between">
                  <SectionLabel>Live Status (PKT Time)</SectionLabel>
                  <span className="text-[10px] text-emerald-400 font-mono font-medium">PKT (UTC+5)</span>
                </div>
                <div className="grid grid-cols-3 gap-1 mt-1.5">
                  <button
                    onClick={() => setFilter({ openStatusFilter: 'all' })}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border text-center transition-all ${(!filter.openStatusFilter || filter.openStatusFilter === 'all')
                      ? 'bg-gis-accent text-white border-gis-accent font-semibold shadow-sm'
                      : 'bg-gis-bg border-gis-border text-gis-muted hover:text-white'
                      }`}
                  >
                    All ({pharmacies.length})
                  </button>
                  <button
                    onClick={() => setFilter({ openStatusFilter: 'open_now' })}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border text-center transition-all flex items-center justify-center gap-1 ${filter.openStatusFilter === 'open_now'
                      ? 'bg-emerald-600 text-white border-emerald-400 font-bold shadow-sm'
                      : 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300 hover:text-white'
                      }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Open ({openClosedCounts.open})</span>
                  </button>
                  <button
                    onClick={() => setFilter({ openStatusFilter: 'closed_now' })}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border text-center transition-all flex items-center justify-center gap-1 ${filter.openStatusFilter === 'closed_now'
                      ? 'bg-rose-600 text-white border-rose-400 font-bold shadow-sm'
                      : 'bg-rose-950/30 border-rose-500/30 text-rose-300 hover:text-white'
                      }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                    <span>Closed ({openClosedCounts.closed})</span>
                  </button>
                </div>
              </div>

              {/* Partner Network Filter */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <SectionLabel>Partner Network</SectionLabel>
                  <span className="text-[9px] font-mono text-amber-300 font-semibold">Auto on 1.5 km</span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    onClick={() => setFilter({ partnerFilter: 'all' })}
                    className={`py-1.5 px-1.5 rounded-lg text-[11px] font-medium border text-center transition-all ${!filter.partnerFilter || filter.partnerFilter === 'all'
                      ? 'bg-gis-accent text-white border-gis-accent font-semibold shadow-sm'
                      : 'bg-gis-bg border-gis-border text-gis-muted hover:text-white'
                      }`}
                  >
                    All ({pharmacies.length})
                  </button>
                  <button
                    onClick={() => setFilter({ partnerFilter: 'partners_only' })}
                    className={`py-1.5 px-1.5 rounded-lg text-[11px] font-medium border text-center transition-all ${filter.partnerFilter === 'partners_only'
                      ? 'bg-orange-600 text-white border-amber-400 font-bold shadow-sm'
                      : 'bg-orange-950/30 border-amber-500/35 text-amber-300 hover:text-white'
                      }`}
                  >
                    ✓ Partners ({pharmacies.filter((p) => Boolean(p.isPartner)).length})
                  </button>
                  <button
                    onClick={() => setFilter({ partnerFilter: 'non_partners' })}
                    className={`py-1.5 px-1.5 rounded-lg text-[11px] font-medium border text-center transition-all ${filter.partnerFilter === 'non_partners'
                      ? 'bg-slate-600 text-white border-slate-400 font-semibold shadow-sm'
                      : 'bg-gis-bg border-gis-border text-gis-muted hover:text-white'
                      }`}
                  >
                    Non-Partner
                  </button>
                </div>
              </div>

              {/* Operating Duration Categories (24h, 20h+, 15h+, 12h+, <12h, Unknown) */}
              <div>
                <div className="flex items-center justify-between">
                  <SectionLabel>Operating Hours Tier</SectionLabel>
                  {filter.operatingCategories && filter.operatingCategories.length < OPERATING_CATEGORIES.length && (
                    <button
                      onClick={() => setFilter({ operatingCategories: [...OPERATING_CATEGORIES] })}
                      className="text-[10px] text-gis-accent hover:underline"
                    >
                      Select All
                    </button>
                  )}
                </div>
                <div className="space-y-1.5 mt-1.5">
                  {OPERATING_CATEGORIES.map((cat) => {
                    const config = OPERATING_CATEGORY_CONFIG[cat];
                    const count = categoryCounts[cat] || 0;
                    const isSelected = filter.operatingCategories?.includes(cat);
                    return (
                      <label
                        key={cat}
                        className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer transition-all ${isSelected
                          ? `${config.bgClass} ${config.borderClass} border shadow-sm`
                          : 'bg-gis-bg/70 border-gis-border/60 hover:border-gis-muted'
                          }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleCategoryFilter(cat)}
                            className="accent-gis-accent rounded"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: config.color }} />
                              <span className={`text-xs font-semibold truncate ${isSelected ? 'text-white' : 'text-gis-text'}`}>
                                {config.shortLabel}
                              </span>
                            </div>
                            <span className="text-[10px] text-gis-muted block truncate">{config.description}</span>
                          </div>
                        </div>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-gis-panel border border-gis-border text-gis-muted font-bold ml-1.5">
                          {count}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Sort Pharmacies */}
              <div>
                <SectionLabel>Sort Pharmacies</SectionLabel>
                <select
                  className="w-full bg-gis-bg border border-gis-border rounded px-2 py-1.5 text-xs text-gis-text mt-1.5 focus:border-gis-accent outline-none font-medium"
                  value={filter.sortBy || 'operating_hours'}
                  onChange={(e) => setFilter({ sortBy: e.target.value as PharmacyFilter['sortBy'] })}
                >
                  <option value="operating_hours">⏱ Operating Duration (24h → 20h+ → 15h+ → 12h+ → &lt;12h)</option>
                  <option value="name">🔤 Pharmacy Name (A to Z)</option>
                  <option value="zone">📍 Lahore Zone</option>
                </select>
              </div>

              {/* Hours status filters */}
              <div>
                <SectionLabel>Status Tag</SectionLabel>
                <div className="space-y-1 mt-1.5">
                  {HOURS_FILTERS.map(({ status, label }) => (
                    <label key={status} className="flex items-center gap-2 cursor-pointer group">
                      <div
                        onClick={() => toggleHoursFilter(status)}
                        className={`w-3.5 h-3.5 rounded border-2 flex items-center justify-center cursor-pointer flex-shrink-0 transition-colors ${filter.hoursStatus.includes(status)
                          ? 'border-transparent'
                          : 'border-gis-border group-hover:border-gis-muted'
                          }`}
                        style={filter.hoursStatus.includes(status) ? { background: MARKER_COLORS[status] } : {}}
                      >
                        {filter.hoursStatus.includes(status) && (
                          <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
                            <path d="M1 4L3 6L7 2" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
                          </svg>
                        )}
                      </div>
                      <span className="flex items-center gap-1.5 text-xs text-gis-text flex-1 min-w-0">
                        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: MARKER_COLORS[status] }} />
                        {label}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Zone filter */}
              <div>
                <div className="flex items-center justify-between">
                  <SectionLabel>Lahore Zone</SectionLabel>
                  <button
                    onClick={() => setZoneMode(!filter.zoneMode)}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${filter.zoneMode
                      ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                      : 'bg-gis-bg border-gis-border text-gis-muted hover:text-white hover:border-amber-400/50'
                      }`}
                    title="Toggle Interactive Map Zone Mode: highlight zone name popups & double-click zones on map"
                  >
                    <MapPin size={10} />
                    <span>{filter.zoneMode ? 'Zone Mode: ON' : 'Zone Mode'}</span>
                  </button>
                </div>
                <select
                  className="w-full bg-gis-bg border border-gis-border rounded px-2 py-1.5 text-xs text-gis-text mt-1.5 focus:border-gis-accent outline-none"
                  value={activeZones.length === 0 ? 'all' : activeZones.length === 1 ? activeZones[0] : '__multi__'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== '__multi__') {
                      setFilter({ zone: val as LahoreZone | 'all' });
                    }
                  }}
                >
                  <option value="all">All Zones</option>
                  {activeZones.length > 1 && (
                    <option value="__multi__" disabled>
                      {activeZones.length} Zones Selected (multi-zone)
                    </option>
                  )}
                  {LAHORE_ZONES.map((z) => (
                    <option key={z.id} value={z.id}>{z.name}</option>
                  ))}
                  <option value="unknown">Other / Outer Lahore</option>
                </select>

                {activeZones.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 mt-1.5">
                    {activeZones.map((zid) => {
                      const zDef = LAHORE_ZONES.find((z) => z.id === zid);
                      return (
                        <button
                          key={zid}
                          onClick={() => toggleZoneSelection(zid)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-gis-bg border border-gis-border text-[10px] text-white hover:border-red-400/60"
                          title={`Remove ${zDef?.name || getZoneName(zid)}`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: zDef?.color || '#94a3b8' }} />
                          <span>{zDef?.name || getZoneName(zid)}</span>
                          <span className="text-gis-muted hover:text-red-300">✕</span>
                        </button>
                      );
                    })}
                    {activeZones.length > 1 && (
                      <button
                        onClick={() => clearZones()}
                        className="px-1.5 py-0.5 rounded text-[10px] text-gis-muted hover:text-white underline"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                )}

                {/* Zone Coverage Statistics Detail Card */}
                {selectedZoneSummary && (
                  <div className="mt-2.5 p-2.5 rounded-lg bg-gis-bg border border-gis-border text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: selectedZoneSummary.color }} />
                        <span className="font-semibold text-white text-[11px]">{selectedZoneSummary.zoneName}</span>
                      </div>
                      <span className={`text-[10px] font-mono font-bold ${selectedZoneSummary.coveragePercentage >= 80 ? 'text-emerald-400' : selectedZoneSummary.coveragePercentage >= 50 ? 'text-amber-400' : 'text-red-400'
                        }`}>
                        {selectedZoneSummary.coveragePercentage}% Covered
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                      <div className="bg-gis-panel p-1.5 rounded border border-gis-border/50">
                        <span className="text-gis-muted block">Total Area</span>
                        <span className="font-mono text-white font-bold">{selectedZoneSummary.totalAreaKm2} km²</span>
                      </div>
                      <div className="bg-gis-panel p-1.5 rounded border border-gis-border/50">
                        <span className="text-gis-muted block">Covered Area</span>
                        <span className="font-mono text-emerald-400 font-bold">{selectedZoneSummary.coveredAreaKm2} km²</span>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="space-y-1">
                      <div className="w-full h-1.5 bg-gis-panel rounded-full overflow-hidden border border-gis-border/50">
                        <div
                          className="h-full rounded-full transition-all duration-500 bg-gradient-to-r from-emerald-500 to-teal-400"
                          style={{ width: `${selectedZoneSummary.coveragePercentage}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[9px] text-gis-muted font-mono">
                        <span>Covered: {selectedZoneSummary.coveredAreaKm2} km²</span>
                        <span>Gap: {selectedZoneSummary.uncoveredAreaKm2} km²</span>
                      </div>
                    </div>

                    <div className="flex justify-between items-center text-[10px] text-gis-muted pt-1 border-t border-gis-border/40">
                      <span>{selectedZoneSummary.totalPharmacies} Pharmacies</span>
                      <span className="text-emerald-400 font-mono font-semibold">{selectedZoneSummary.verified247Count} Verified 24/7</span>
                    </div>

                    {/* Warning button if circles or pins are turned off */}
                    {(!mapSettings.showCoverageCircles || !mapSettings.showMarkers) && (
                      <div className="pt-1.5 border-t border-gis-border/40 flex flex-col gap-1">
                        {!mapSettings.showCoverageCircles && (
                          <button
                            onClick={() => setMapSettings({ showCoverageCircles: true })}
                            className="w-full py-1 text-[10px] text-blue-400 bg-blue-900/20 hover:bg-blue-900/40 border border-blue-700/40 rounded text-center transition-colors font-medium"
                          >
                            👁️ Show 1.5 km Coverage Circles
                          </button>
                        )}
                        {!mapSettings.showMarkers && (
                          <button
                            onClick={() => setMapSettings({ showMarkers: true })}
                            className="w-full py-1 text-[10px] text-emerald-400 bg-emerald-900/20 hover:bg-emerald-900/40 border border-emerald-700/40 rounded text-center transition-colors font-medium"
                          >
                            📍 Show Pharmacy Markers
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* ── 1.5 km Radius / 3 km Grid Sparse Coverage Filter ── */}
              <div className="rounded-xl border border-cyan-500/40 bg-gradient-to-b from-cyan-950/25 to-gis-bg p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Target size={13} className="text-cyan-400" />
                    <span className="text-xs font-bold text-white tracking-tight">1.5 km Circle Filter</span>
                  </div>
                  <Toggle
                    label=""
                    checked={filter.sparseCoverageFilter}
                    onChange={(v) => setFilter({ sparseCoverageFilter: v })}
                  />
                </div>

                <p className="text-[10px] text-gis-muted leading-tight">
                  Draws a <span className="text-cyan-300 font-semibold">1.5 km radius (3 km diameter)</span> circle prioritizing highest operating hours first (<span className="text-emerald-300 font-medium">24h → 20h+ → 15h+ → 12h+ → &lt;12h → Unknown</span>).
                </p>

                {filter.sparseCoverageFilter && (
                  <div className="pt-1.5 border-t border-cyan-500/20 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-gis-muted">Showing Hubs:</span>
                      <span className="font-mono font-bold text-emerald-400">{filteredPharmacies.length} pharmacies</span>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-gis-muted">Clustered Hidden:</span>
                      <span className="font-mono font-bold text-cyan-300">{sparseHiddenCount} pharmacies</span>
                    </div>
                    <div className="pt-1 border-t border-cyan-500/20 space-y-1">
                      <span className="block text-[9px] text-gis-muted">
                        Click any tier pill to shuffle independently:
                      </span>
                      <TierBreakdownBadges
                        counts={filteredTierCounts}
                        selectedCategories={filter.operatingCategories}
                        tierSeeds={filter.sparseTierSeeds}
                        globalSeed={filter.sparseSeed}
                        onShuffleTier={shuffleSparseTier}
                      />
                    </div>
                    <div className="flex items-center gap-1.5 mt-1">
                      <button
                        onClick={() => shuffleSparseTier()}
                        className="flex-1 py-1 px-2 rounded bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/50 text-[10px] font-semibold text-cyan-200 flex items-center justify-center gap-1.5 transition-colors"
                        title="Shuffle all operating tiers at once"
                      >
                        <Shuffle size={11} />
                        <span>Re-shuffle All Tiers</span>
                      </button>
                      {((filter.sparseSeed || 0) > 0 ||
                        Object.values(filter.sparseTierSeeds || {}).some((n) => (n || 0) > 0)) && (
                          <button
                            onClick={resetSparseShuffle}
                            className="py-1 px-2 rounded bg-gis-bg hover:bg-gis-border border border-gis-border text-[10px] font-semibold text-gis-muted hover:text-white transition-colors"
                            title="Reset shuffle back to default order"
                          >
                            ↺ Reset
                          </button>
                        )}
                    </div>
                    {(sparsePinnedIds.length > 0 || sparseExcludedIds.length > 0) && (
                      <div className="pt-1.5 border-t border-cyan-500/20 flex items-center justify-between gap-2 text-[9.5px]">
                        <span className="text-cyan-200 font-medium">
                          📌 {sparsePinnedIds.length > 0 ? `+${sparsePinnedIds.length} added` : ''}
                          {sparsePinnedIds.length > 0 && sparseExcludedIds.length > 0 ? ' • ' : ''}
                          {sparseExcludedIds.length > 0 ? `−${sparseExcludedIds.length} removed` : ''}
                        </span>
                        <button
                          onClick={clearSparseManualOverrides}
                          className="px-1.5 py-0.5 rounded bg-gis-bg hover:bg-gis-border border border-gis-border text-[9px] text-gis-muted hover:text-white transition-colors"
                          title="Clear all manually added or removed pharmacies from 1.5 km filter"
                        >
                          Clear Manual
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Verification filter */}
              <div>
                <SectionLabel>Verification Tier</SectionLabel>
                <div className="grid grid-cols-3 gap-1.5 mt-1.5">
                  {(['VERIFIED', 'VERIFIED_PLUS', 'UNVERIFIED'] as const).map((v) => (
                    <button
                      key={v}
                      onClick={() => {
                        const cur = filter.verificationStatus;
                        setFilter({
                          verificationStatus: cur.includes(v)
                            ? cur.filter((x) => x !== v)
                            : [...cur, v],
                        });
                      }}
                      className={`py-1 px-1.5 rounded text-[11px] font-semibold transition-colors border text-center ${filter.verificationStatus.includes(v)
                        ? v === 'VERIFIED'
                          ? 'bg-emerald-600/30 border-emerald-500 text-emerald-300'
                          : v === 'VERIFIED_PLUS'
                            ? 'bg-amber-500/30 border-amber-400 text-amber-300'
                            : 'bg-gis-accent border-gis-accent text-white'
                        : 'border-gis-border text-gis-muted hover:border-gis-muted'
                        }`}
                    >
                      {v === 'VERIFIED' ? '✓ Verified' : v === 'VERIFIED_PLUS' ? '★ Verified+' : 'Unverified'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reset */}
              {(filter.hoursStatus.length > 0 ||
                (filter.operatingCategories && filter.operatingCategories.length < OPERATING_CATEGORIES.length) ||
                (filter.openStatusFilter && filter.openStatusFilter !== 'all') ||
                (filter.partnerFilter && filter.partnerFilter !== 'all') ||
                filter.verificationStatus.length > 0 ||
                (activeZones.length > 0 || filter.zoneMode) ||
                filter.searchQuery ||
                !filter.sparseCoverageFilter ||
                (filter.sparseSeed || 0) > 0 ||
                Object.values(filter.sparseTierSeeds || {}).some((n) => (n || 0) > 0)) && (
                  <button
                    onClick={resetFilter}
                    className="w-full py-1.5 rounded border border-gis-border text-gis-muted hover:border-gis-accent hover:text-gis-accent text-xs transition-colors"
                  >
                    Reset All Filters
                  </button>
                )}

              {/* Map Controls */}
              <div className="border-t border-gis-border pt-3">
                <button
                  onClick={() => setMapControlsOpen(!mapControlsOpen)}
                  className="w-full flex items-center justify-between text-xs text-gis-muted hover:text-gis-text transition-colors"
                >
                  <span className="flex items-center gap-1.5"><Layers size={12} /> Map Controls</span>
                  {mapControlsOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>

                {mapControlsOpen && (
                  <div className="mt-2 space-y-2">
                    <Toggle
                      label="Coverage Circles"
                      checked={mapSettings.showCoverageCircles}
                      onChange={(v) => setMapSettings({ showCoverageCircles: v })}
                    />
                    {mapSettings.showCoverageCircles && (
                      <>
                        <div>
                          <span className="text-[10px] text-gis-muted">Circle Mode</span>
                          <select
                            className="w-full bg-gis-bg border border-gis-border rounded px-2 py-1 text-xs text-gis-text mt-1 focus:border-gis-accent outline-none"
                            value={mapSettings.coverageCircleMode}
                            onChange={(e) => setMapSettings({ coverageCircleMode: e.target.value as 'all' | 'verified_247' | 'partners' | 'selected' })}
                          >
                            <option value="all">All Pharmacies</option>
                            <option value="partners">Partners Only (Gold Ring)</option>
                            <option value="verified_247">24/7 Only</option>
                            <option value="selected">Selected Only</option>
                          </select>
                        </div>
                        <div>
                          <div className="flex justify-between text-[10px] text-gis-muted mb-1">
                            <span>Opacity</span>
                            <span>{Math.round(mapSettings.coverageOpacity * 100)}%</span>
                          </div>
                          <input
                            type="range" min={0} max={100} step={5}
                            value={Math.round(mapSettings.coverageOpacity * 100)}
                            onChange={(e) => setMapSettings({ coverageOpacity: parseInt(e.target.value) / 100 })}
                            className="w-full accent-gis-accent"
                          />
                        </div>
                      </>
                    )}
                    <Toggle
                      label="Pharmacy Markers"
                      checked={mapSettings.showMarkers}
                      onChange={(v) => setMapSettings({ showMarkers: v })}
                    />
                    <Toggle
                      label="Uncovered Areas"
                      checked={mapSettings.showUncoveredAreas}
                      onChange={(v) => setMapSettings({ showUncoveredAreas: v })}
                    />

                    {/* Coverage Mode */}
                    <div className="border-t border-gis-border pt-2">
                      <span className="text-[10px] text-gis-muted">Coverage Analysis Mode</span>
                      <div className="grid grid-cols-3 gap-1 mt-1">
                        <button
                          onClick={() => setCoverageMode('all')}
                          className={`py-1 rounded text-[10px] border transition-colors ${coverageMode === 'all'
                            ? 'bg-gis-accent border-gis-accent text-white'
                            : 'border-gis-border text-gis-muted'
                            }`}
                        >
                          All
                        </button>
                        <button
                          onClick={() => setCoverageMode('247_only')}
                          className={`py-1 rounded text-[10px] border transition-colors ${coverageMode === '247_only'
                            ? 'bg-green-700 border-green-600 text-white'
                            : 'border-gis-border text-gis-muted'
                            }`}
                        >
                          24/7
                        </button>
                        <button
                          onClick={() => setCoverageMode('partners_only')}
                          className={`py-1 rounded text-[10px] border transition-colors ${coverageMode === 'partners_only'
                            ? 'bg-orange-600 border-amber-400 text-white font-semibold'
                            : 'border-amber-500/40 text-amber-300'
                            }`}
                        >
                          Partners
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Discover buttons */}
              <div className="border-t border-gis-border pt-3 space-y-2">
                {selectedZoneSummary && (
                  <button
                    onClick={() => runZoneSearch(selectedZoneSummary.zoneId)}
                    disabled={isSearching || mapkitStatus.mode !== 'live'}
                    className={`w-full flex items-center justify-center gap-2 py-2 rounded text-xs font-medium transition-colors ${mapkitStatus.mode === 'live' && !isSearching
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-gis-bg border border-gis-border text-gis-muted cursor-not-allowed'
                      }`}
                  >
                    <RefreshCw size={12} className={isSearching ? 'animate-spin' : ''} />
                    {isSearching ? 'Scanning Zone…' : `Discover in ${selectedZoneSummary.zoneName}`}
                  </button>
                )}
                <button
                  onClick={runCityWideSearch}
                  disabled={isSearching || mapkitStatus.mode !== 'live'}
                  className={`w-full flex items-center justify-center gap-2 py-2 rounded text-xs font-medium transition-colors ${mapkitStatus.mode === 'live' && !isSearching
                    ? 'bg-gis-accent hover:bg-blue-500 text-white'
                    : 'bg-gis-bg border border-gis-border text-gis-muted cursor-not-allowed'
                    }`}
                >
                  <RefreshCw size={12} className={isSearching ? 'animate-spin' : ''} />
                  {isSearching ? 'Searching…' : 'Discover All Lahore'}
                </button>
                {isLocalDesktopRuntime() && (
                  <button
                    type="button"
                    onClick={() => setActiveView('scraper')}
                    className="w-full mt-1.5 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 transition-colors cursor-pointer"
                  >
                    <Zap size={12} className="text-amber-400" />
                    <span>Open Batch Scraper Center</span>
                  </button>
                )}
                {mapkitStatus.mode !== 'live' && (
                  <p className="text-[10px] text-gis-muted text-center mt-1.5">
                    Requires Apple Maps credentials
                  </p>
                )}
              </div>
            </div>
          )}

          {sidebarTab === 'list' && <PharmacyList />}
          {sidebarTab === 'analysis' && <CoverageAnalysis />}
          {sidebarTab === 'import' && <ImportExport />}
        </div>
      </aside>
    </>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-[10px] font-semibold text-gis-muted uppercase tracking-widest">{children}</p>;
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 cursor-pointer">
      <span className="text-xs text-gis-text">{checked ? <Eye size={11} className="inline mr-1 text-gis-muted" /> : <EyeOff size={11} className="inline mr-1 text-gis-muted" />}{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex items-center shrink-0 w-8 h-4 rounded-full overflow-hidden transition-colors ${checked ? 'bg-gis-accent' : 'bg-gis-border'}`}
      >
        <span
          className={`absolute left-0.5 top-0.5 w-3 h-3 bg-white rounded-full shadow transition-transform duration-150 ${checked ? 'translate-x-4' : 'translate-x-0'
            }`}
        />
      </button>
    </label>
  );
}
