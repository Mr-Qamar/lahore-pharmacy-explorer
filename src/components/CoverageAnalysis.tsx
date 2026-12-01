// Coverage analysis panel

import { usePharmacyStore } from '../store/pharmacyStore';
import {
  computeCoverageStats,
  computeZoneCoverageSummary,
  computePartnerCoverageSummary,
  OPERATING_CATEGORY_CONFIG,
  OPERATING_CATEGORIES,
  PARTNER_MARKER_COLOR,
} from '../utils/geoUtils';
import { LAHORE_ZONES } from '../data/lahoreZones';

export function CoverageAnalysis() {
  const { pharmacies, coverageMode, setCoverageMode, setFilter } = usePharmacyStore();
  const stats = computeCoverageStats(pharmacies, coverageMode);

  const all = computeCoverageStats(pharmacies, 'all');
  const only247 = computeCoverageStats(pharmacies, '247_only');
  const partnersStats = computeCoverageStats(pharmacies, 'partners_only');
  const partnerSummary = computePartnerCoverageSummary(pharmacies);

  const zoneSummaries = LAHORE_ZONES.map((zone) => {
    return computeZoneCoverageSummary(zone.id, pharmacies, coverageMode);
  }).filter(Boolean);

  return (
    <div className="p-3 space-y-4">
      {/* Mode toggle */}
      <div>
        <p className="text-[10px] font-semibold text-gis-muted uppercase tracking-widest mb-2">Analysis Mode</p>
        <div className="grid grid-cols-3 gap-1">
          <button
            onClick={() => setCoverageMode('all')}
            className={`py-1.5 px-1 rounded text-[11px] font-medium border transition-colors ${
              coverageMode === 'all'
                ? 'bg-gis-accent border-gis-accent text-white'
                : 'border-gis-border text-gis-muted hover:border-gis-muted'
            }`}
          >
            All ({all.totalPharmacies})
          </button>
          <button
            onClick={() => setCoverageMode('247_only')}
            className={`py-1.5 px-1 rounded text-[11px] font-medium border transition-colors ${
              coverageMode === '247_only'
                ? 'bg-green-700 border-green-600 text-white'
                : 'border-gis-border text-gis-muted hover:border-gis-muted'
            }`}
          >
            24/7 Only
          </button>
          <button
            onClick={() => setCoverageMode('partners_only')}
            className={`py-1.5 px-1 rounded text-[11px] font-medium border transition-colors ${
              coverageMode === 'partners_only'
                ? 'bg-orange-600 border-amber-400 text-white'
                : 'border-amber-500/40 text-amber-300/90 hover:border-amber-400'
            }`}
          >
            Partners ({partnerSummary.totalPartners})
          </button>
        </div>
      </div>

      {/* Coverage comparison */}
      <div className="grid grid-cols-3 gap-1.5">
        <StatBox label="All Pharms" value={`${all.coveragePercentage}%`} sub={`${all.coverageAreaKm2} km²`} color="text-gis-accent" />
        <StatBox label="24/7 Only" value={`${only247.coveragePercentage}%`} sub={`${only247.coverageAreaKm2} km²`} color="text-green-400" />
        <StatBox
          label={`Partners (${partnerSummary.totalPartners})`}
          value={`${partnersStats.coveragePercentage}%`}
          sub={`${partnersStats.coverageAreaKm2} km²`}
          color="text-amber-400"
        />
      </div>

      {/* Coverage bar */}
      <div>
        <div className="flex justify-between text-[10px] text-gis-muted mb-1">
          <span>
            Lahore Coverage ({coverageMode === 'partners_only' ? 'Partners Only' : coverageMode === '247_only' ? '24/7 Only' : 'All'})
          </span>
          <span>{stats.coveragePercentage}%</span>
        </div>
        <div className="w-full h-3 bg-gis-bg rounded-full overflow-hidden border border-gis-border">
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{
              width: `${stats.coveragePercentage}%`,
              background:
                coverageMode === 'partners_only'
                  ? `linear-gradient(90deg, ${PARTNER_MARKER_COLOR}, #fbbf24)`
                  : coverageMode === '247_only'
                    ? 'linear-gradient(90deg, #16a34a, #22c55e)'
                    : 'linear-gradient(90deg, #1d4ed8, #3b82f6)',
            }}
          />
        </div>
        <div className="flex justify-between text-[10px] text-gis-muted mt-1">
          <span>Covered: {stats.coverageAreaKm2} km²</span>
          <span>Uncovered: {stats.uncoveredAreaKm2} km²</span>
        </div>
      </div>

      {/* Partner Network Analytics */}
      <div className="rounded-xl border border-amber-500/35 bg-gradient-to-br from-orange-500/10 to-amber-500/5 p-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span
              className="w-4 h-4 rounded-full text-[9px] font-extrabold text-white flex items-center justify-center shadow"
              style={{ backgroundColor: PARTNER_MARKER_COLOR }}
            >
              ✓
            </span>
            <p className="text-[10px] font-bold text-amber-300 uppercase tracking-wider">
              Partner Network Analytics
            </p>
          </div>
          {partnerSummary.totalPartners > 0 && (
            <button
              type="button"
              onClick={() => setFilter({ partnerFilter: 'partners_only' })}
              className="px-2 py-0.5 rounded bg-orange-500/20 hover:bg-orange-500/35 border border-amber-400/50 text-[10px] font-semibold text-amber-200 transition-colors"
            >
              Focus Map
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-center">
          <div className="bg-gis-bg/80 border border-gis-border/70 rounded-lg py-1.5 px-1">
            <span className="text-[9px] text-gis-muted block">Active Partners</span>
            <span className="text-xs font-bold font-mono text-amber-300">
              {partnerSummary.totalPartners} ({partnerSummary.partnerSharePct}%)
            </span>
          </div>
          <div className="bg-gis-bg/80 border border-gis-border/70 rounded-lg py-1.5 px-1">
            <span className="text-[9px] text-gis-muted block">Partner Reach</span>
            <span className="text-xs font-bold font-mono text-emerald-400">
              {partnerSummary.coveredAreaKm2} km²
            </span>
          </div>
          <div className="bg-gis-bg/80 border border-gis-border/70 rounded-lg py-1.5 px-1">
            <span className="text-[9px] text-gis-muted block">Zone Footprint</span>
            <span className="text-xs font-bold font-mono text-cyan-300">
              {partnerSummary.zonesWithPartners}/{partnerSummary.totalZones}
            </span>
          </div>
        </div>

        {partnerSummary.totalPartners === 0 ? (
          <p className="text-[10px] text-amber-200/80 leading-relaxed">
            No Partner pharmacies tagged yet. Click any pharmacy marker and choose <strong>Mark as Partner</strong> (or tag directly in Zone Manager) to analyze partner reach and 1.5 km service overlaps.
          </p>
        ) : (
          <>
            <div className="space-y-1">
              <span className="text-[9px] font-semibold text-gis-muted uppercase tracking-wider block">
                Partner Hours Mix
              </span>
              <div className="flex flex-wrap gap-1">
                {OPERATING_CATEGORIES.filter((cat) => partnerSummary.tierCounts[cat] > 0).map((cat) => {
                  const cfg = OPERATING_CATEGORY_CONFIG[cat];
                  return (
                    <span
                      key={cat}
                      className={`text-[9px] px-1.5 py-0.5 rounded border font-mono ${cfg.bgClass} ${cfg.textClass} ${cfg.borderClass}`}
                    >
                      {cfg.shortLabel}: {partnerSummary.tierCounts[cat]}
                    </span>
                  );
                })}
              </div>
            </div>

            {partnerSummary.zoneBreakdown.length > 0 && (
              <div className="space-y-1">
                <span className="text-[9px] font-semibold text-gis-muted uppercase tracking-wider block">
                  Zones With Partners ({partnerSummary.zoneBreakdown.length})
                </span>
                <div className="max-h-28 overflow-y-auto space-y-1 pr-0.5">
                  {partnerSummary.zoneBreakdown.map((zb) => (
                    <button
                      key={zb.zoneId}
                      type="button"
                      onClick={() => setFilter({ zone: zb.zoneId })}
                      className="w-full flex items-center justify-between text-[10px] bg-gis-bg/75 hover:bg-gis-bg border border-gis-border/60 rounded px-2 py-1 text-left transition-colors"
                    >
                      <span className="text-gis-text truncate">{zb.zoneName}</span>
                      <span className="font-mono text-amber-300 font-semibold flex-shrink-0">
                        {zb.partnerCount}/{zb.totalCount} ({zb.partnerSharePct}%)
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {partnerSummary.zeroPartnerZones.length > 0 && (
              <div className="space-y-1">
                <span className="text-[9px] font-semibold text-rose-300 uppercase tracking-wider block">
                  Expansion Priority — 0 Partners ({partnerSummary.zeroPartnerZones.length} zones)
                </span>
                <div className="flex flex-wrap gap-1">
                  {partnerSummary.zeroPartnerZones.slice(0, 6).map((gz) => (
                    <button
                      key={gz.zoneId}
                      type="button"
                      onClick={() => setFilter({ zone: gz.zoneId, partnerFilter: 'all' })}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 transition-colors"
                      title={`${gz.totalCount} total pharmacies (${gz.hours24Count} 24/7) — click to inspect for partner onboarding`}
                    >
                      {gz.zoneName} ({gz.hours24Count}×24h)
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Pharmacy breakdown */}
      <div>
        <p className="text-[10px] font-semibold text-gis-muted uppercase tracking-widest mb-2">Breakdown</p>
        <div className="space-y-1.5">
          <BreakdownRow label="Verified 24/7" value={stats.verified247} total={stats.totalPharmacies} color="#22c55e" />
          <BreakdownRow label="Reported 24/7" value={stats.reported247} total={stats.totalPharmacies} color="#f97316" />
          <BreakdownRow label="Regular Hours" value={stats.regularHours} total={stats.totalPharmacies} color="#3b82f6" />
          <BreakdownRow label="Unknown Hours" value={stats.unknownHours} total={stats.totalPharmacies} color="#6b7280" />
          <BreakdownRow label="Closed" value={stats.closed} total={stats.totalPharmacies} color="#ef4444" />
        </div>
      </div>

      {/* Zone breakdown with area coverage metrics */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-[10px] font-semibold text-gis-muted uppercase tracking-widest">Zone Area & Coverage</p>
          <span className="text-[9px] text-gis-muted italic">Click to focus on map</span>
        </div>
        <div className="space-y-1.5">
          {zoneSummaries
            .sort((a, b) => b!.coveragePercentage - a!.coveragePercentage)
            .map((z) => {
              if (!z) return null;
              return (
                <div
                  key={z.zoneId}
                  onClick={() => setFilter({ zone: z.zoneId })}
                  className="p-1.5 rounded-lg bg-gis-bg/60 hover:bg-gis-bg border border-gis-border/50 hover:border-gis-accent cursor-pointer transition-all space-y-1"
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <div className="flex items-center gap-1.5 flex-1 truncate">
                      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: z.color }} />
                      <span className="text-gis-text font-medium truncate">{z.zoneName}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono flex-shrink-0">
                      <span className="text-gis-muted">{z.coveredAreaKm2}/{z.totalAreaKm2} km²</span>
                      <span className={`font-bold ${
                        z.coveragePercentage >= 80 ? 'text-emerald-400' : z.coveragePercentage >= 50 ? 'text-amber-400' : 'text-red-400'
                      }`}>
                        {z.coveragePercentage}%
                      </span>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="w-full h-1 bg-gis-panel rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${z.coveragePercentage}%`,
                        backgroundColor: z.color,
                      }}
                    />
                  </div>

                  <div className="flex justify-between text-[9px] text-gis-muted font-mono">
                    <span>{z.totalPharmacies} pharms</span>
                    <span className="text-emerald-400">{z.verified247Count > 0 ? `${z.verified247Count} 24/7` : ''}</span>
                    <span>Gap: {z.uncoveredAreaKm2} km²</span>
                  </div>
                </div>
              );
            })}
        </div>
      </div>

      <p className="text-[10px] text-gis-border italic leading-relaxed">
        Coverage uses grid-sampling with 200m resolution. 1.5 km radius circles. Overlapping areas counted once.
        Lahore study area ≈ 1,772 km².
      </p>
    </div>
  );
}

function StatBox({ label, value, sub, color }: { label: string; value: string; sub: string; color: string }) {
  return (
    <div className="bg-gis-bg border border-gis-border rounded-lg p-2.5 text-center">
      <p className="text-[10px] text-gis-muted">{label}</p>
      <p className={`text-lg font-mono font-bold ${color}`}>{value}</p>
      <p className="text-[10px] text-gis-muted">{sub}</p>
    </div>
  );
}

function BreakdownRow({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const pct = total > 0 ? (value / total) * 100 : 0;
  return (
    <div className="flex items-center gap-2">
      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
      <span className="text-[10px] text-gis-muted flex-1">{label}</span>
      <div className="w-16 h-1.5 bg-gis-bg rounded-full overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="text-[10px] font-mono text-gis-text w-5 text-right">{value}</span>
    </div>
  );
}

