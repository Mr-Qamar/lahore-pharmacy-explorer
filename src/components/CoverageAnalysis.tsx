// Coverage analysis panel

import { usePharmacyStore } from '../store/pharmacyStore';
import { computeCoverageStats, computeZoneCoverageSummary } from '../utils/geoUtils';
import { LAHORE_ZONES } from '../data/lahoreZones';

export function CoverageAnalysis() {
  const { pharmacies, coverageMode, setCoverageMode, setFilter } = usePharmacyStore();
  const stats = computeCoverageStats(pharmacies, coverageMode);

  const all = computeCoverageStats(pharmacies, 'all');
  const only247 = computeCoverageStats(pharmacies, '247_only');

  const zoneSummaries = LAHORE_ZONES.map((zone) => {
    return computeZoneCoverageSummary(zone.id, pharmacies, coverageMode);
  }).filter(Boolean);

  return (
    <div className="p-3 space-y-4">
      {/* Mode toggle */}
      <div>
        <p className="text-[10px] font-semibold text-gis-muted uppercase tracking-widest mb-2">Analysis Mode</p>
        <div className="flex gap-1">
          <button
            onClick={() => setCoverageMode('all')}
            className={`flex-1 py-1.5 rounded text-xs border transition-colors ${
              coverageMode === 'all'
                ? 'bg-gis-accent border-gis-accent text-white'
                : 'border-gis-border text-gis-muted hover:border-gis-muted'
            }`}
          >
            Mode A: All
          </button>
          <button
            onClick={() => setCoverageMode('247_only')}
            className={`flex-1 py-1.5 rounded text-xs border transition-colors ${
              coverageMode === '247_only'
                ? 'bg-green-700 border-green-600 text-white'
                : 'border-gis-border text-gis-muted hover:border-gis-muted'
            }`}
          >
            Mode B: 24/7 Only
          </button>
        </div>
      </div>

      {/* Coverage comparison */}
      <div className="grid grid-cols-2 gap-2">
        <StatBox label="All Pharmacies" value={`${all.coveragePercentage}%`} sub={`${all.coverageAreaKm2} km²`} color="text-gis-accent" />
        <StatBox label="24/7 Only" value={`${only247.coveragePercentage}%`} sub={`${only247.coverageAreaKm2} km²`} color="text-green-400" />
      </div>

      {/* Coverage bar */}
      <div>
        <div className="flex justify-between text-[10px] text-gis-muted mb-1">
          <span>Lahore Coverage ({coverageMode === '247_only' ? '24/7' : 'All'})</span>
          <span>{stats.coveragePercentage}%</span>
        </div>
        <div className="w-full h-3 bg-gis-bg rounded-full overflow-hidden border border-gis-border">
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{
              width: `${stats.coveragePercentage}%`,
              background: coverageMode === '247_only'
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

