import { useMemo, useState } from 'react';
import {
  Map, Plus, Minus, Edit3, Trash2, Search, Radar, Maximize2, X, List, Loader2, Award
} from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import {
  getEffectiveOperatingCategory,
  getZoneName,
  OPERATING_CATEGORY_CONFIG,
  PARTNER_MARKER_COLOR,
} from '../utils/geoUtils';
import type { LahoreZone, MapSettings, Pharmacy, ZoneCoverageSummary } from '../types';

interface ZoneManagerHudProps {
  activeZones: LahoreZone[];
  zoneSummary: ZoneCoverageSummary | null;
  pharmacies: Pharmacy[];
  filtered: Pharmacy[];
  sparseCoverageFilter: boolean;
  mapSettings: MapSettings;
  isScanningApple: boolean;
  onToggleZone: (zoneId: LahoreZone) => void;
  onClearZones: () => void;
  onFitZones: () => void;
  onAddPharmacyInZone: () => void;
  onScanZone: () => void;
  onShowCircles: () => void;
  onShowMarkers: () => void;
}

/**
 * Compact top banner shown when Interactive Zone Mode is active before any zone
 * is selected, keeping the map center, Filter HUD, and Legend unobstructed.
 */
export function ZoneModeActiveBanner({ onExitZoneMode }: { onExitZoneMode: () => void }) {
  return (
    <div
      className="order-0 w-[calc(100%-52px)] md:w-fit md:max-w-full md:self-center pointer-events-auto bg-indigo-950/95 backdrop-blur-xl border border-indigo-400/70 rounded-xl md:rounded-full px-3 py-1.5 md:py-1 shadow-xl text-gis-text flex items-center justify-between md:justify-center gap-2"
      role="status"
      aria-label="Interactive Zone Mode Active"
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse shrink-0" />
        <Map size={12} className="text-indigo-300 shrink-0" />
        <span className="text-[11px] font-bold text-indigo-200 whitespace-nowrap">
          Interactive Zone Mode Active
        </span>
        <span className="hidden sm:inline text-[10px] text-slate-300 truncate">
          — Double-click map or click any zone label to filter/combine
        </span>
      </div>
      <button
        type="button"
        onClick={onExitZoneMode}
        className="px-2 py-0.5 rounded-full bg-indigo-500/20 hover:bg-indigo-500/40 border border-indigo-400/50 text-[10px] font-semibold text-indigo-100 hover:text-white transition-colors shrink-0 cursor-pointer"
        title="Exit Zone Mode"
      >
        ✕ Exit
      </button>
    </div>
  );
}

/**
 * Floating HUD panel for Interactive Multi-Zone Mode: displays combined area stats,
 * selected zone chips, and an inline View / Edit / Add / Remove pharmacy manager.
 */
export function ZoneManagerHud({
  activeZones,
  zoneSummary,
  pharmacies,
  filtered,
  sparseCoverageFilter,
  mapSettings,
  isScanningApple,
  onToggleZone,
  onClearZones,
  onFitZones,
  onAddPharmacyInZone,
  onScanZone,
  onShowCircles,
  onShowMarkers,
}: ZoneManagerHudProps) {
  const {
    selectPharmacy,
    openEditPharmacy,
    togglePharmacyPartner,
    removePharmacy,
    addToSparseFilter,
    removeFromSparseFilter,
    sparsePinnedIds,
    sparseExcludedIds,
  } = usePharmacyStore();

  const [manageOpen, setManageOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [zoneSearch, setZoneSearch] = useState('');
  const [scopeTab, setScopeTab] = useState<'all' | 'active' | 'partners' | 'hidden'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeZoneSet = useMemo(() => new Set(activeZones), [activeZones]);
  const filteredIdSet = useMemo(() => new Set(filtered.map((p) => p.id)), [filtered]);
  const pinnedSet = useMemo(() => new Set(sparsePinnedIds), [sparsePinnedIds]);
  const excludedSet = useMemo(() => new Set(sparseExcludedIds), [sparseExcludedIds]);

  const zonePharmacies = useMemo(() => {
    if (activeZones.length === 0) return [];
    const q = zoneSearch.trim().toLowerCase();
    return pharmacies
      .filter((p) => activeZoneSet.has(p.zone))
      .filter((p) => {
        if (scopeTab === 'active' && !filteredIdSet.has(p.id)) return false;
        if (scopeTab === 'partners' && !p.isPartner) return false;
        if (scopeTab === 'hidden' && filteredIdSet.has(p.id)) return false;
        if (q && !p.name.toLowerCase().includes(q) && !p.address.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const aP = a.isPartner ? 1 : 0;
        const bP = b.isPartner ? 1 : 0;
        if (bP !== aP) return bP - aP;
        const aIn = filteredIdSet.has(a.id) ? 1 : 0;
        const bIn = filteredIdSet.has(b.id) ? 1 : 0;
        if (bIn !== aIn) return bIn - aIn;
        return a.name.localeCompare(b.name);
      });
  }, [activeZones, activeZoneSet, pharmacies, zoneSearch, scopeTab, filteredIdSet]);

  const zoneActiveHubsCount = useMemo(
    () => filtered.filter((p) => activeZoneSet.has(p.zone)).length,
    [filtered, activeZoneSet]
  );
  const zonePartnerCount = useMemo(
    () => pharmacies.filter((p) => activeZoneSet.has(p.zone) && Boolean(p.isPartner)).length,
    [pharmacies, activeZoneSet]
  );

  if (activeZones.length === 0 || !zoneSummary) return null;

  const selectedDefs = zoneSummary.selectedZones || [];

  return (
    <>
      {/* Mobile Compact Zone Summary Pill */}
      <div className="order-3 flex md:hidden items-center justify-between gap-2 pointer-events-auto bg-gis-panel/95 backdrop-blur-md border border-indigo-500/60 rounded-xl px-2.5 py-1.5 shadow-xl">
        <button
          type="button"
          onClick={() => setMobileExpanded((v) => !v)}
          className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: zoneSummary.color }}
          />
          <span className="text-[11px] font-bold text-white truncate">
            {activeZones.length === 1 ? zoneSummary.zoneName : `${activeZones.length} Zones`}
          </span>
          <span className="text-[10px] font-mono text-cyan-300 shrink-0">
            {zoneActiveHubsCount}/{zoneSummary.totalPharmacies}
          </span>
          <span className="text-[10px] font-mono text-emerald-400 shrink-0">
            {zoneSummary.coveragePercentage}%
          </span>
          <span className="text-[10px] text-gis-muted">{mobileExpanded ? '▴' : '▾'}</span>
        </button>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onFitZones}
            className="px-1.5 py-1 rounded bg-indigo-500/20 border border-indigo-400/50 text-[10px] font-semibold text-indigo-200"
          >
            Fit
          </button>
          <button
            type="button"
            onClick={onClearZones}
            className="px-1.5 py-1 rounded bg-gis-bg border border-gis-border text-[10px] text-gis-muted hover:text-white"
            aria-label="Reset zones"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Full Zone HUD Card (always visible on md+, expandable on mobile) */}
      <div
        className={`order-3 pointer-events-auto bg-gis-panel/95 backdrop-blur-md border border-indigo-500/50 rounded-xl p-3 shadow-2xl text-gis-text transition-all ${mobileExpanded ? 'flex' : 'hidden md:flex'
          } flex-col gap-2 overflow-y-auto ${sparseCoverageFilter ? 'max-h-[42dvh] md:max-h-[340px]' : 'max-h-[52dvh] md:max-h-[460px]'
          }`}
      >
        {/* Header + Action Buttons */}
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-gis-border/60">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 animate-pulse"
              style={{ backgroundColor: zoneSummary.color }}
            />
            <h3 className="font-bold text-xs text-white truncate">
              {activeZones.length === 1 ? zoneSummary.zoneName : `${activeZones.length} Active Zones`}
            </h3>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={onFitZones}
              className="px-1.5 py-0.5 rounded bg-indigo-500/20 hover:bg-indigo-500/40 border border-indigo-400/50 text-[10px] font-semibold text-indigo-200 flex items-center gap-1 transition-colors"
              title="Zoom to fit selected zone(s)"
            >
              <Maximize2 size={10} />
              <span>Fit</span>
            </button>
            <button
              onClick={onClearZones}
              className="text-gis-muted hover:text-white px-1.5 py-0.5 rounded bg-gis-bg border border-gis-border text-[10px] transition-colors"
              title="Reset to All Zones"
            >
              ✕ All
            </button>
          </div>
        </div>

        {/* Multi-Zone Chips (removable individually) */}
        <div className="flex flex-wrap items-center gap-1">
          {selectedDefs.length > 0
            ? selectedDefs.map((z) => (
              <button
                key={z.id}
                onClick={() => onToggleZone(z.id)}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-semibold text-white hover:brightness-125 transition-all"
                style={{
                  backgroundColor: `${z.color}25`,
                  borderColor: `${z.color}88`,
                }}
                title={`Remove ${z.name} from selection`}
              >
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: z.color }} />
                <span>{z.name}</span>
                <X size={9} className="opacity-75" />
              </button>
            ))
            : activeZones.map((zid) => (
              <button
                key={zid}
                onClick={() => onToggleZone(zid)}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-gis-border bg-gis-bg text-[9.5px] font-semibold text-white"
              >
                <span>{getZoneName(zid)}</span>
                <X size={9} />
              </button>
            ))}
        </div>
        <div className="text-[9.5px] text-indigo-300/90 leading-tight">
          Tip: Double-click any neighboring zone on the map to add/remove it.
        </div>

        {/* Compact Metrics Strip */}
        <div className="grid grid-cols-4 gap-1.5 text-center">
          <div className="bg-gis-bg/80 border border-gis-border/50 rounded-lg px-1.5 py-1">
            <span className="text-[9px] text-gis-muted block">Area</span>
            <span className="text-[11px] font-bold text-white font-mono">{zoneSummary.totalAreaKm2}km²</span>
          </div>
          <div className="bg-gis-bg/80 border border-gis-border/50 rounded-lg px-1.5 py-1">
            <span className="text-[9px] text-gis-muted block">Covered</span>
            <span className="text-[11px] font-bold text-emerald-400 font-mono">{zoneSummary.coveredAreaKm2}km²</span>
          </div>
          <div className="bg-gis-bg/80 border border-gis-border/50 rounded-lg px-1.5 py-1">
            <span className="text-[9px] text-gis-muted block">Level</span>
            <span
              className={`text-[11px] font-bold font-mono ${zoneSummary.coveragePercentage >= 80
                ? 'text-emerald-400'
                : zoneSummary.coveragePercentage >= 50
                  ? 'text-amber-400'
                  : 'text-red-400'
                }`}
            >
              {zoneSummary.coveragePercentage}%
            </span>
          </div>
          <div className="bg-gis-bg/80 border border-gis-border/50 rounded-lg px-1.5 py-1">
            <span className="text-[9px] text-gis-muted block">Hubs/All</span>
            <span className="text-[11px] font-bold text-cyan-300 font-mono">
              {zoneActiveHubsCount}/{zoneSummary.totalPharmacies}
            </span>
          </div>
        </div>

        {/* Zone Action Strip: Manage Pharmacies, Add Pharmacy in Zone, Scan Apple Maps */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setManageOpen(!manageOpen)}
            className={`flex-1 py-1.5 px-2 rounded-lg border text-[10px] font-semibold flex items-center justify-center gap-1 transition-colors ${manageOpen
              ? 'bg-indigo-600 border-indigo-400 text-white'
              : 'bg-gis-bg hover:bg-gis-border border-gis-border text-gis-text'
              }`}
            title="View, edit, add, or remove pharmacies in the selected zone(s)"
          >
            <List size={11} />
            <span>{manageOpen ? 'Hide List' : `Manage (${zoneSummary.totalPharmacies})`}</span>
          </button>
          <button
            onClick={onAddPharmacyInZone}
            className="py-1.5 px-2 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/45 border border-emerald-500/50 text-[10px] font-semibold text-emerald-200 flex items-center gap-1 transition-colors"
            title="Add a new pharmacy inside the selected zone"
          >
            <Plus size={11} />
            <span>Add Here</span>
          </button>
          <button
            onClick={onScanZone}
            disabled={isScanningApple}
            className="py-1.5 px-2 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/45 text-[10px] font-semibold text-cyan-200 flex items-center gap-1 transition-colors disabled:opacity-60"
            title="Scan Apple Maps inside the selected zone view"
          >
            {isScanningApple ? <Loader2 size={11} className="animate-spin" /> : <Radar size={11} />}
            <span>Scan</span>
          </button>
        </div>

        {/* Interactive Zone Pharmacy Manager (View / Edit / Add / Remove) */}
        {manageOpen && (
          <div className="pt-2 border-t border-gis-border/60 space-y-1.5">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-gis-muted" />
                <input
                  type="text"
                  value={zoneSearch}
                  onChange={(e) => setZoneSearch(e.target.value)}
                  placeholder="Filter pharmacies in zone..."
                  className="w-full bg-gis-bg border border-gis-border rounded-md pl-6 pr-2 py-1 text-[10px] text-white placeholder:text-gis-muted outline-none focus:border-indigo-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1 text-[9.5px]">
              {(
                [
                  ['all', `All (${zoneSummary.totalPharmacies})`],
                  ['active', `Filter (${zoneActiveHubsCount})`],
                  ['partners', `Partners (${zonePartnerCount})`],
                  ['hidden', `Hidden (${Math.max(0, zoneSummary.totalPharmacies - zoneActiveHubsCount)})`],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  onClick={() => setScopeTab(k)}
                  className={`py-1 rounded border font-semibold transition-colors ${scopeTab === k
                    ? 'bg-indigo-600/30 border-indigo-400 text-indigo-200'
                    : 'bg-gis-bg border-gis-border text-gis-muted hover:text-white'
                    }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="max-h-[145px] overflow-y-auto space-y-1 pr-0.5">
              {zonePharmacies.length === 0 ? (
                <div className="text-[10px] text-gis-muted text-center py-3">
                  No pharmacies match inside selected zone(s).
                </div>
              ) : (
                zonePharmacies.map((p) => {
                  const cat = getEffectiveOperatingCategory(p);
                  const cfg = OPERATING_CATEGORY_CONFIG[cat];
                  const isShown = filteredIdSet.has(p.id);
                  const isPinned = pinnedSet.has(p.id);
                  const isExcluded = excludedSet.has(p.id);

                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-1.5 p-1.5 rounded-lg bg-gis-bg/90 border border-gis-border/60 hover:border-indigo-400/50 transition-colors"
                    >
                      <button
                        onClick={() => selectPharmacy(p.id)}
                        className="flex-1 min-w-0 text-left flex items-center gap-1.5"
                        title={`View ${p.name}`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${p.isPartner ? 'ring-2 ring-amber-400/70' : ''}`}
                          style={{ backgroundColor: p.isPartner ? PARTNER_MARKER_COLOR : cfg.color }}
                        />
                        <div className="min-w-0">
                          <div className="text-[10.5px] font-semibold text-white truncate">
                            {p.isPartner && <span className="text-amber-300 mr-1">✓</span>}
                            {p.name}
                          </div>
                          <div className="text-[9px] text-gis-muted truncate flex items-center gap-1">
                            <span>{cfg.shortLabel}</span>
                            {p.isPartner && <span className="text-amber-300 font-bold">• Partner</span>}
                            {isPinned && !p.isPartner && <span className="text-emerald-400 font-semibold">• Manual</span>}
                            {isExcluded && !p.isPartner && <span className="text-rose-400 font-semibold">• Removed</span>}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => togglePharmacyPartner(p.id)}
                          className={`p-1 rounded border transition-colors ${p.isPartner
                            ? 'bg-orange-500/30 border-amber-400 text-amber-300'
                            : 'bg-gis-panel hover:bg-orange-500/20 border-gis-border text-gis-muted hover:text-amber-300'
                            }`}
                          title={p.isPartner ? 'Remove Partner tag' : 'Mark as Partner Pharmacy'}
                        >
                          <Award size={10} />
                        </button>
                        {sparseCoverageFilter && !p.isPartner && (
                          <button
                            onClick={() =>
                              isShown ? removeFromSparseFilter(p.id) : addToSparseFilter(p.id)
                            }
                            className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold transition-colors flex items-center gap-0.5 ${isShown
                              ? 'bg-rose-500/15 hover:bg-rose-500/30 border-rose-500/40 text-rose-300'
                              : 'bg-cyan-500/15 hover:bg-cyan-500/35 border-cyan-400/50 text-cyan-200'
                              }`}
                            title={
                              isShown
                                ? 'Remove from 1.5 km filter'
                                : 'Add manually to 1.5 km filter'
                            }
                          >
                            {isShown ? <Minus size={9} /> : <Plus size={9} />}
                            <span>1.5km</span>
                          </button>
                        )}
                        <button
                          onClick={() => openEditPharmacy(p.id)}
                          className="p-1 rounded bg-gis-panel hover:bg-gis-border border border-gis-border text-amber-300 transition-colors"
                          title="Edit pharmacy details & zone"
                        >
                          <Edit3 size={10} />
                        </button>
                        {confirmDeleteId === p.id ? (
                          <button
                            onClick={() => {
                              removePharmacy(p.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-1.5 py-0.5 rounded bg-red-600 hover:bg-red-500 text-[9px] font-bold text-white"
                            title="Confirm permanent delete"
                          >
                            Del
                          </button>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteId(p.id)}
                            className="p-1 rounded bg-gis-panel hover:bg-red-950/60 border border-gis-border text-gis-muted hover:text-red-400 transition-colors"
                            title="Delete pharmacy"
                          >
                            <Trash2 size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Visibility Warning Helpers */}
        {(!mapSettings.showCoverageCircles || !mapSettings.showMarkers) && (
          <div className="pt-1 border-t border-gis-border/50 flex flex-col gap-1">
            {!mapSettings.showCoverageCircles && (
              <button
                onClick={onShowCircles}
                className="w-full py-1 px-2 rounded bg-blue-600/30 hover:bg-blue-600/50 border border-blue-500/50 text-[10px] font-medium text-blue-300 transition-colors"
              >
                👁️ Show 1.5 km Coverage Circles
              </button>
            )}
            {!mapSettings.showMarkers && (
              <button
                onClick={onShowMarkers}
                className="w-full py-1 px-2 rounded bg-emerald-600/30 hover:bg-emerald-600/50 border border-emerald-500/50 text-[10px] font-medium text-emerald-300 transition-colors"
              >
                📍 Show Pharmacy Markers
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
