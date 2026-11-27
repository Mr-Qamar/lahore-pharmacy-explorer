// Dedicated Apple Maps Pharmacy Scraper Workspace
// Supports Whole-Database Sequential Scraping, Multi-Select Queue Scraping,
// Single-Pharmacy Scraping, Pause/Resume across reloads, Live SSE Tracking, and Inline Record Editing.

import { useMemo, useState, useEffect } from 'react';
import {
  Play, Pause, Square, RotateCcw, RefreshCw, Zap, Search, CheckSquare,
  Edit3, MapPin, CheckCircle2, AlertTriangle, MinusCircle, Clock, Phone,
  ThumbsUp, Terminal, Sliders, Trash2, X, Save, ChevronLeft, ChevronRight,
  ExternalLink, ShieldCheck, ArrowLeft, Layers
} from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import { useScraperStore } from '../store/scraperStore';
import { LAHORE_ZONES } from '../data/lahoreZones';
import {
  getZoneName,
  getOpenInAppleMapsUrl,
  getPharmacyOperatingInfo,
  OPERATING_CATEGORY_CONFIG,
  parseOperatingHours,
} from '../utils/geoUtils';
import type { Pharmacy, LahoreZone } from '../types';

type RecordFilter = 'all' | 'pending' | 'updated' | 'no_details' | 'error' | 'active_queue';

function formatEta(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds <= 0) return '0s';
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function ScraperWorkspace() {
  const {
    pharmacies,
    setActiveView,
    selectPharmacy,
    updatePharmacy,
  } = usePharmacyStore();

  const {
    status,
    mode,
    queueIds,
    currentIndex,
    currentItem,
    delayMs,
    stealthJitter,
    stats,
    results,
    logs,
    selectedIds,
    singleBusyIds,
    sseConnected,
    toggleSelectId,
    selectMany,
    deselectMany,
    clearSelection,
    startScrape,
    pauseScrape,
    resumeScrape,
    stopScrape,
    updateConfig,
    scrapeOnePharmacy,
    updatePharmacyDetails,
    deletePharmaciesByIds,
    wipeAllDetails,
  } = useScraperStore();

  // Table Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState<LahoreZone | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<RecordFilter>('all');
  const [skipAlreadyScraped, setSkipAlreadyScraped] = useState(true);
  const [followActiveRow, setFollowActiveRow] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 50;

  // Wipe & Bulk Delete confirmation states
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [isWiping, setIsWiping] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{
    ids: string[];
    label: string;
    mode: 'remove_pharmacies' | 'clear_scraped_data_only';
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Inline Edit Modal State
  const [editingPharmacy, setEditingPharmacy] = useState<Pharmacy | null>(null);
  const [editForm, setEditForm] = useState({
    hoursRaw: '',
    phone: '',
    rating: '',
    ratingCount: '',
    address: '',
  });
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const queueIdSet = useMemo(() => new Set(queueIds), [queueIds]);

  // Helper: Resolve effective scrape status for a pharmacy across backend results & verified store state
  const getEffectiveStatus = (p: Pharmacy): 'updated' | 'no_details' | 'error' | 'pending' => {
    const r = results[p.id];
    if (r) return r.status;
    if (p.verifiedBy === 'apple_maps_scraper') {
      return p.hoursRaw || p.phone || p.rating != null ? 'updated' : 'no_details';
    }
    return 'pending';
  };

  // Global Dataset Counters
  const globalCounts = useMemo(() => {
    let updated = 0;
    let noDetails = 0;
    let error = 0;
    let pending = 0;
    for (const p of pharmacies) {
      const st = getEffectiveStatus(p);
      if (st === 'updated') updated++;
      else if (st === 'no_details') noDetails++;
      else if (st === 'error') error++;
      else pending++;
    }
    return {
      total: pharmacies.length,
      updated,
      noDetails,
      error,
      pending,
      scrapedTotal: updated + noDetails,
    };
  }, [pharmacies, results]);

  // Filtered rows
  const filteredPharmacies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pharmacies.filter((p) => {
      if (zoneFilter !== 'all' && p.zone !== zoneFilter) return false;
      const eff = getEffectiveStatus(p);
      if (statusFilter === 'pending' && eff !== 'pending') return false;
      if (statusFilter === 'updated' && eff !== 'updated') return false;
      if (statusFilter === 'no_details' && eff !== 'no_details') return false;
      if (statusFilter === 'error' && eff !== 'error') return false;
      if (statusFilter === 'active_queue' && !queueIdSet.has(p.id)) return false;

      if (q) {
        const matchName = p.name.toLowerCase().includes(q);
        const matchAddr = (p.address || '').toLowerCase().includes(q);
        const matchPid = (p.appleMapPlaceId || '').toLowerCase().includes(q);
        const matchPhone = (p.phone || '').toLowerCase().includes(q);
        if (!matchName && !matchAddr && !matchPid && !matchPhone) return false;
      }
      return true;
    });
  }, [pharmacies, zoneFilter, statusFilter, searchQuery, results, queueIdSet]);

  const totalPages = Math.max(1, Math.ceil(filteredPharmacies.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredPharmacies.slice(start, start + pageSize);
  }, [filteredPharmacies, safePage]);

  // Auto-jump table pagination to follow active pharmacy if enabled
  useEffect(() => {
    if (!followActiveRow || !currentItem || status !== 'running') return;
    const idx = filteredPharmacies.findIndex((p) => p.id === currentItem.id);
    if (idx !== -1) {
      const targetPage = Math.floor(idx / pageSize) + 1;
      if (targetPage !== safePage) {
        setPage(targetPage);
      }
    }
  }, [currentItem?.id, followActiveRow, status, filteredPharmacies]);

  const handleOpenEdit = (p: Pharmacy) => {
    setEditingPharmacy(p);
    setEditForm({
      hoursRaw: p.hoursRaw || '',
      phone: p.phone || '',
      rating: p.rating != null ? String(p.rating) : '',
      ratingCount: p.ratingCount != null ? String(p.ratingCount) : '',
      address: p.address || '',
    });
  };

  const handleSaveEdit = async () => {
    if (!editingPharmacy) return;
    setIsSavingEdit(true);
    const hoursTrimmed = editForm.hoursRaw.trim();
    const phoneTrimmed = editForm.phone.trim();
    const addrTrimmed = editForm.address.trim();
    const parsedRating = editForm.rating.trim() ? parseInt(editForm.rating.trim(), 10) : undefined;
    const parsedRatingCount = editForm.ratingCount.trim() ? parseInt(editForm.ratingCount.trim(), 10) : undefined;

    await updatePharmacyDetails(editingPharmacy.id, {
      name: editingPharmacy.name,
      hoursRaw: hoursTrimmed || undefined,
      phone: phoneTrimmed || undefined,
      rating: !isNaN(parsedRating as number) ? parsedRating : undefined,
      ratingCount: !isNaN(parsedRatingCount as number) ? parsedRatingCount : undefined,
      address: addrTrimmed || editingPharmacy.address,
    });

    const parsed = hoursTrimmed ? parseOperatingHours(hoursTrimmed) : null;
    updatePharmacy(editingPharmacy.id, {
      hoursRaw: hoursTrimmed || undefined,
      hoursStatus: parsed ? parsed.hoursStatus : 'UNKNOWN',
      operatingCategory: parsed ? parsed.category : 'unknown',
      dailyHoursDuration: parsed ? parsed.dailyHoursDuration : 0,
      openTimeMinutes: parsed?.openTimeMinutes,
      closeTimeMinutes: parsed?.closeTimeMinutes,
      hoursConfidence: parsed ? 'high' : 'low',
      phone: phoneTrimmed || undefined,
      rating: !isNaN(parsedRating as number) ? parsedRating : undefined,
      ratingCount: !isNaN(parsedRatingCount as number) ? parsedRatingCount : undefined,
      address: addrTrimmed || editingPharmacy.address,
      verifiedBy: 'apple_maps_scraper',
      verificationStatus: 'VERIFIED',
    });

    setIsSavingEdit(false);
    setEditingPharmacy(null);
  };

  const handleStartWhole = () => {
    startScrape(pharmacies, 'whole', skipAlreadyScraped);
  };

  const handleStartSelected = () => {
    const selectedList = pharmacies.filter((p) => selectedIds.has(p.id));
    if (selectedList.length === 0) return;
    startScrape(selectedList, 'multi', false);
  };

  const handleRetryFailed = () => {
    const failedList = pharmacies.filter((p) => getEffectiveStatus(p) === 'error');
    if (failedList.length === 0) return;
    startScrape(failedList, 'retry_failed', false);
  };

  const handleRetryNoInfo = () => {
    const noInfoList = pharmacies.filter((p) => getEffectiveStatus(p) === 'no_details');
    if (noInfoList.length === 0) return;
    startScrape(noInfoList, 'retry_no_info', false);
  };

  const handleWipeAll = async () => {
    setIsWiping(true);
    await wipeAllDetails();
    setConfirmWipe(false);
    setIsWiping(false);
  };

  const handleConfirmBulkDelete = async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);
    await deletePharmaciesByIds(pendingDelete.ids, pendingDelete.mode);
    setPendingDelete(null);
    setIsDeleting(false);
  };

  const previewParsedEdit = editForm.hoursRaw.trim()
    ? parseOperatingHours(editForm.hoursRaw.trim())
    : null;

  return (
    <div className="flex-1 flex flex-col bg-[#0d111a] text-slate-100 overflow-hidden select-none">
      {/* Top Bar: Command & Live Progress Dashboard */}
      <div className="bg-[#121620] border-b border-[#232d42] px-5 py-3.5 space-y-3 flex-shrink-0">
        {/* Title Row & Global Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveView('map')}
              className="px-3 py-1.5 rounded-xl bg-[#1c2438] hover:bg-[#25304a] border border-[#2a3754] text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>Back to Map</span>
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                  <Zap size={17} className="text-amber-400" />
                  <span>Apple Maps Batch Scraper &amp; Record Manager</span>
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    status === 'running'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 animate-pulse'
                      : status === 'paused'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                      : status === 'completed'
                      ? 'bg-blue-500/20 text-blue-300 border-blue-500/50'
                      : 'bg-slate-700/40 text-slate-300 border-slate-600/50'
                  }`}
                >
                  {status === 'running'
                    ? 'LIVE RUNNING'
                    : status === 'paused'
                    ? 'PAUSED (SAVED)'
                    : status === 'completed'
                    ? 'COMPLETED'
                    : 'IDLE'}
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    sseConnected ? 'text-emerald-400 bg-emerald-500/10' : 'text-rose-400 bg-rose-500/10'
                  }`}
                >
                  {sseConnected ? '● Live Sync ON' : '○ Reconnecting…'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Uses a single persistent Google Chrome session to verify real Apple Maps hours, phones &amp; ratings. Progress auto-saves every pharmacy.
              </p>
            </div>
          </div>

          {/* Primary Job Execution Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {status === 'running' ? (
              <>
                <button
                  type="button"
                  onClick={pauseScrape}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg transition-all cursor-pointer"
                >
                  <Pause size={14} className="fill-slate-950" />
                  <span>Pause Safely</span>
                </button>
                <button
                  type="button"
                  onClick={stopScrape}
                  className="px-3.5 py-2 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Square size={13} className="fill-white" />
                  <span>Stop</span>
                </button>
              </>
            ) : status === 'paused' ? (
              <>
                <button
                  type="button"
                  onClick={resumeScrape}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg transition-all cursor-pointer"
                >
                  <Play size={14} className="fill-slate-950" />
                  <span>Resume (#{currentIndex + 1} / {stats.totalInQueue})</span>
                </button>
                <button
                  type="button"
                  onClick={stopScrape}
                  className="px-3 py-2 rounded-xl bg-[#1c2438] hover:bg-rose-900/50 text-slate-300 hover:text-rose-300 border border-[#2a3754] font-semibold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Square size={12} />
                  <span>Cancel Queue</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleStartWhole}
                  className="px-4 py-2 rounded-xl bg-[#147efb] hover:bg-[#006ee6] text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-blue-900/30 transition-all cursor-pointer active:scale-95"
                >
                  <Play size={14} className="fill-white" />
                  <span>
                    {skipAlreadyScraped
                      ? `Scrape All Remaining (${globalCounts.pending + globalCounts.error})`
                      : `Re-Scrape Whole DB (${globalCounts.total})`}
                  </span>
                </button>

                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={handleStartSelected}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-lg transition-all cursor-pointer"
                  >
                    <CheckSquare size={14} />
                    <span>Scrape Selected ({selectedIds.size})</span>
                  </button>
                )}

                {globalCounts.error > 0 && (
                  <button
                    type="button"
                    onClick={handleRetryFailed}
                    className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 font-semibold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <RotateCcw size={13} />
                    <span>Retry Errors ({globalCounts.error})</span>
                  </button>
                )}

                {globalCounts.noDetails > 0 && (
                  <button
                    type="button"
                    onClick={handleRetryNoInfo}
                    className="px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-semibold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                    title="Re-scrape only pharmacies currently marked 'No Info' (preserves all Found Info)"
                  >
                    <RotateCcw size={13} />
                    <span>Re-Check No Info ({globalCounts.noDetails})</span>
                  </button>
                )}
              </>
            )}

            {/* Wipe All Details Control */}
            {!confirmWipe ? (
              <button
                type="button"
                onClick={() => setConfirmWipe(true)}
                disabled={status === 'running'}
                className="px-3 py-2 rounded-xl bg-[#1c2438] hover:bg-rose-950/60 text-slate-300 hover:text-rose-300 border border-[#2a3754] disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Delete all hours, phones & ratings to start fresh"
              >
                <Trash2 size={13} />
                <span>Reset All Details</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-rose-950/60 border border-rose-500/50 rounded-xl px-2.5 py-1">
                <span className="text-[11px] font-semibold text-rose-200">Wipe all details?</span>
                <button
                  type="button"
                  onClick={handleWipeAll}
                  disabled={isWiping}
                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                >
                  {isWiping ? 'Wiping…' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmWipe(false)}
                  className="px-2 py-0.5 rounded bg-[#1c2438] text-slate-300 text-[11px] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Summary Cards Row + Speed Controls */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
          <StatCard label="Total Database" value={globalCounts.total} sub="All Lahore pharmacies" color="text-white" />
          <StatCard
            label="Scraped Done"
            value={globalCounts.scrapedTotal}
            sub={`${Math.round((globalCounts.scrapedTotal / Math.max(1, globalCounts.total)) * 100)}% verified`}
            color="text-blue-400"
          />
          <StatCard label="Real Info Found" value={globalCounts.updated} sub="Hours / Phone / Rating" color="text-emerald-400" />
          <StatCard label="No Info on Apple" value={globalCounts.noDetails} sub="Verified empty card" color="text-amber-300" />
          <StatCard label="Remaining Left" value={globalCounts.pending} sub={`${globalCounts.error} failed`} color="text-slate-300" />

          {/* Speed & Options Mini Card */}
          <div className="bg-[#161f30] border border-[#26324b] rounded-2xl p-2.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase">
              <span className="flex items-center gap-1"><Sliders size={11} className="text-cyan-400" /> Speed Delay</span>
              <span className="text-cyan-300 font-mono">{(delayMs / 1000).toFixed(1)}s</span>
            </div>
            <input
              type="range"
              min="300"
              max="5000"
              step="200"
              value={delayMs}
              onChange={(e) => updateConfig(parseInt(e.target.value, 10), stealthJitter)}
              className="w-full accent-[#147efb] cursor-pointer my-1"
            />
            <div className="flex items-center justify-between text-[10px]">
              <label className="flex items-center gap-1 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stealthJitter}
                  onChange={(e) => updateConfig(delayMs, e.target.checked)}
                  className="accent-[#147efb] rounded"
                />
                <span>Jitter</span>
              </label>
              <label className="flex items-center gap-1 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipAlreadyScraped}
                  onChange={(e) => setSkipAlreadyScraped(e.target.checked)}
                  disabled={status === 'running'}
                  className="accent-emerald-500 rounded"
                />
                <span>Skip Done</span>
              </label>
            </div>
          </div>
        </div>

        {/* Active Queue Progress & Now-Fetching Banner */}
        {(status === 'running' || status === 'paused' || stats.totalInQueue > 0) && (
          <div className="bg-[#161f30] border border-[#2a3754] rounded-2xl p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                {currentItem ? (
                  <>
                    <RefreshCw size={14} className="text-cyan-400 animate-spin flex-shrink-0" />
                    <span className="font-bold text-white truncate">
                      Fetching #{currentItem.index + 1} / {stats.totalInQueue}: {currentItem.name}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#121620] text-slate-300 text-[10px] border border-[#232d42] flex-shrink-0">
                      {getZoneName(currentItem.zone as LahoreZone)}
                    </span>
                    <span className="text-cyan-300 font-medium text-[11px] truncate">
                      {currentItem.phase}
                    </span>
                  </>
                ) : (
                  <span className="font-semibold text-slate-300">
                    Queue ({mode.replace('_', ' ')}): {stats.done} done · {stats.remaining} remaining
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 text-[11px] font-mono text-slate-300 flex-shrink-0">
                <span>Done: <strong className="text-white">{stats.done}/{stats.totalInQueue}</strong></span>
                <span>Left: <strong className="text-amber-300">{stats.remaining}</strong></span>
                <span>Avg: <strong className="text-cyan-300">{(stats.avgMs / 1000).toFixed(1)}s</strong></span>
                {status === 'running' && stats.remaining > 0 && (
                  <span>ETA: <strong className="text-emerald-300">{formatEta(stats.etaSeconds)}</strong></span>
                )}
                <span className="text-[#147efb] font-bold">{stats.percent}%</span>
              </div>
            </div>

            <div className="w-full h-2 rounded-full bg-[#0d111a] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#147efb] via-cyan-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${stats.percent}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Main Split Workspace: Records Table (Left) + Live Sequential Logs (Right) */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: All Pharmacies Interactive Table */}
        <div className="flex-1 flex flex-col overflow-hidden border-r border-[#1c2438]">
          {/* Filter & Multi-Select Toolbar */}
          <div className="px-4 py-2.5 bg-[#121620]/70 border-b border-[#1c2438] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search name, phone, Place ID…"
                  className="bg-[#161f30] border border-[#2a3754] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white w-56 focus:border-[#147efb] outline-none"
                />
              </div>

              <select
                value={zoneFilter}
                onChange={(e) => {
                  setZoneFilter(e.target.value as LahoreZone | 'all');
                  setPage(1);
                }}
                className="bg-[#161f30] border border-[#2a3754] rounded-xl px-2.5 py-1.5 text-xs text-slate-200 outline-none cursor-pointer"
              >
                <option value="all">All Zones ({pharmacies.length})</option>
                {LAHORE_ZONES.map((z) => (
                  <option key={z.id} value={z.id}>{z.name}</option>
                ))}
                <option value="unknown">Other / Outer Lahore</option>
              </select>

              <div className="flex items-center gap-1 bg-[#161f30] p-1 rounded-xl border border-[#232d42]">
                {([
                  ['all', `All (${globalCounts.total})`],
                  ['pending', `Pending (${globalCounts.pending})`],
                  ['updated', `Found Info (${globalCounts.updated})`],
                  ['no_details', `No Info (${globalCounts.noDetails})`],
                  ['error', `Error (${globalCounts.error})`],
                  ...(queueIds.length > 0 ? [['active_queue', `Queue (${queueIds.length})`]] : []),
                ] as Array<[RecordFilter, string]>).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setStatusFilter(key);
                      setPage(1);
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      statusFilter === key
                        ? 'bg-[#147efb] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Multi-Select Tools */}
            <div className="flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => selectMany(pageRows.map((p) => p.id))}
                className="px-2 py-1 rounded-lg bg-[#1c2438] hover:bg-[#25304a] text-slate-200 border border-[#2a3754] cursor-pointer"
              >
                Select Page ({pageRows.length})
              </button>
              <button
                type="button"
                onClick={() => selectMany(filteredPharmacies.filter((p) => getEffectiveStatus(p) === 'pending').slice(0, 25).map((p) => p.id))}
                className="px-2 py-1 rounded-lg bg-[#1c2438] hover:bg-[#25304a] text-emerald-300 border border-[#2a3754] cursor-pointer"
              >
                +25 Unscraped
              </button>
              {zoneFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => selectMany(filteredPharmacies.map((p) => p.id))}
                  className="px-2 py-1 rounded-lg bg-[#1c2438] hover:bg-[#25304a] text-blue-300 border border-[#2a3754] cursor-pointer"
                >
                  Select Zone ({filteredPharmacies.length})
                </button>
              )}
              {selectedIds.size > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDelete({
                        ids: Array.from(selectedIds),
                        label: `Delete ${selectedIds.size} selected pharmacies permanently?`,
                        mode: 'remove_pharmacies',
                      })
                    }
                    className="px-2 py-1 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white font-semibold cursor-pointer flex items-center gap-1"
                    title="Permanently delete selected pharmacies from map & database"
                  >
                    <Trash2 size={11} />
                    <span>Delete ({selectedIds.size})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDelete({
                        ids: Array.from(selectedIds),
                        label: `Clear scraped details for ${selectedIds.size} selected back to Pending?`,
                        mode: 'clear_scraped_data_only',
                      })
                    }
                    className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 cursor-pointer"
                    title="Clear phone/hours/rating only (keeps pins on map)"
                  >
                    Clear Info ({selectedIds.size})
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="px-2 py-1 rounded-lg bg-[#1c2438] hover:bg-[#25304a] text-slate-300 border border-[#2a3754] cursor-pointer"
                  >
                    Uncheck
                  </button>
                </>
              )}
              {status !== 'running' && globalCounts.error > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setPendingDelete({
                      ids: pharmacies.filter((p) => getEffectiveStatus(p) === 'error').map((p) => p.id),
                      label: `Permanently delete all ${globalCounts.error} error-state pharmacies?`,
                      mode: 'remove_pharmacies',
                    })
                  }
                  className="px-2 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-500/40 cursor-pointer flex items-center gap-1"
                  title="Delete all error-state pharmacies (e.g. non-pharmacy coordinate pins)"
                >
                  <Trash2 size={11} />
                  <span>Delete Errors ({globalCounts.error})</span>
                </button>
              )}
              {status !== 'running' && statusFilter === 'no_details' && globalCounts.noDetails > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setPendingDelete({
                      ids: pharmacies.filter((p) => getEffectiveStatus(p) === 'no_details').map((p) => p.id),
                      label: `Permanently delete all ${globalCounts.noDetails} empty "No Info" pharmacies?`,
                      mode: 'remove_pharmacies',
                    })
                  }
                  className="px-2 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-500/40 cursor-pointer flex items-center gap-1"
                  title="Delete all empty-state pharmacies without Apple Maps hours/phone"
                >
                  <Trash2 size={11} />
                  <span>Delete Empty ({globalCounts.noDetails})</span>
                </button>
              )}
              {pendingDelete && (
                <div className="flex items-center gap-1.5 bg-rose-950/80 border border-rose-500/60 rounded-xl px-2.5 py-1">
                  <span className="text-[11px] font-semibold text-rose-200">{pendingDelete.label}</span>
                  <button
                    type="button"
                    onClick={handleConfirmBulkDelete}
                    disabled={isDeleting}
                    className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                  >
                    {isDeleting ? 'Deleting…' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(null)}
                    className="px-2 py-0.5 rounded bg-[#1c2438] text-slate-300 text-[11px] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
              <label className="flex items-center gap-1 text-slate-400 ml-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={followActiveRow}
                  onChange={(e) => setFollowActiveRow(e.target.checked)}
                  className="accent-[#147efb] rounded"
                />
                <span>Follow Active</span>
              </label>
            </div>
          </div>

          {/* Data Table */}
          <div className="flex-1 overflow-auto scrollbar-thin scrollbar-thumb-[#232d42]">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[#161f30] border-b border-[#232d42] text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2.5 pl-3 pr-2 w-8">
                    <input
                      type="checkbox"
                      checked={pageRows.length > 0 && pageRows.every((p) => selectedIds.has(p.id))}
                      onChange={(e) => {
                        const ids = pageRows.map((p) => p.id);
                        if (e.target.checked) selectMany(ids);
                        else deselectMany(ids);
                      }}
                      className="accent-[#147efb] rounded cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-2 w-12">#</th>
                  <th className="py-2.5 px-3">Pharmacy &amp; Place ID</th>
                  <th className="py-2.5 px-3 w-36">Scrape Status</th>
                  <th className="py-2.5 px-3">Hours (Apple Maps)</th>
                  <th className="py-2.5 px-3 w-36">Phone</th>
                  <th className="py-2.5 px-3 w-24">Rating</th>
                  <th className="py-2.5 px-3 text-right w-40">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1c2438] text-xs">
                {pageRows.map((p, idx) => {
                  const rowNum = (safePage - 1) * pageSize + idx + 1;
                  const eff = getEffectiveStatus(p);
                  const isActiveRow = currentItem?.id === p.id;
                  const isBusySingle = singleBusyIds.has(p.id);
                  const isInQueue = queueIdSet.has(p.id);
                  const resInfo = results[p.id];
                  const opInfo = getPharmacyOperatingInfo(p);
                  const catCfg = OPERATING_CATEGORY_CONFIG[opInfo.category];

                  return (
                    <tr
                      key={p.id}
                      className={`transition-colors ${
                        isActiveRow
                          ? 'bg-cyan-500/15 ring-1 ring-inset ring-cyan-400/50'
                          : selectedIds.has(p.id)
                          ? 'bg-[#147efb]/10'
                          : 'hover:bg-[#161f30]/60'
                      }`}
                    >
                      <td className="py-2.5 pl-3 pr-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(p.id)}
                          onChange={() => toggleSelectId(p.id)}
                          className="accent-[#147efb] rounded cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] text-slate-500">{rowNum}</td>
                      <td className="py-2.5 px-3 max-w-[260px]">
                        <div className="font-semibold text-white truncate">{p.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {getZoneName(p.zone)} · {p.address}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                          {p.appleMapPlaceId ? p.appleMapPlaceId : 'Lookup by coords'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        {isActiveRow || isBusySingle ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-400/50 animate-pulse">
                            <RefreshCw size={10} className="animate-spin" />
                            <span>Fetching…</span>
                          </span>
                        ) : eff === 'updated' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                            <CheckCircle2 size={10} />
                            <span>Updated</span>
                          </span>
                        ) : eff === 'no_details' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            <MinusCircle size={10} />
                            <span>No Info</span>
                          </span>
                        ) : eff === 'error' ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/40"
                            title={resInfo?.error || 'Failed'}
                          >
                            <AlertTriangle size={10} />
                            <span>Error</span>
                          </span>
                        ) : isInQueue ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/30">
                            <Clock size={10} />
                            <span>Queued</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-800 text-slate-400 border border-slate-700">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 max-w-[240px]">
                        {p.hoursRaw ? (
                          <div className="space-y-0.5">
                            <span className={`inline-block text-[9px] px-1.5 py-0.2 rounded-full border font-semibold ${catCfg.bgClass} ${catCfg.textClass} ${catCfg.borderClass}`}>
                              {catCfg.badge}
                            </span>
                            <div className="text-[11px] font-mono text-slate-200 truncate" title={p.hoursRaw}>
                              {p.hoursRaw}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-500 italic">Not provided</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        {p.phone ? (
                          <span className="text-slate-200">{p.phone}</span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[11px]">
                        {p.rating != null ? (
                          <span className="text-emerald-300 font-semibold">
                            👍 {p.rating}% {p.ratingCount ? `(${p.ratingCount})` : ''}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => scrapeOnePharmacy(p, false)}
                            disabled={isBusySingle}
                            className="px-2 py-1 rounded-lg bg-[#147efb]/20 hover:bg-[#147efb] text-blue-300 hover:text-white border border-[#147efb]/40 text-[10px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
                            title="Scrape this single pharmacy right now"
                          >
                            {isBusySingle ? '…' : 'Scrape'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(p)}
                            className="p-1.5 rounded-lg bg-[#1c2438] hover:bg-[#25304a] text-slate-300 hover:text-white border border-[#2a3754] transition-colors cursor-pointer"
                            title="Update / Edit Pharmacy Details"
                          >
                            <Edit3 size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              selectPharmacy(p.id);
                              setActiveView('map');
                            }}
                            className="p-1.5 rounded-lg bg-[#1c2438] hover:bg-[#25304a] text-emerald-300 border border-[#2a3754] transition-colors cursor-pointer"
                            title="Inspect on Map"
                          >
                            <MapPin size={12} />
                          </button>
                          <a
                            href={getOpenInAppleMapsUrl(p.lat, p.lng, p.name, p.appleMapPlaceId, p.address, p.appleMapUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg bg-[#1c2438] hover:bg-[#25304a] text-slate-400 hover:text-white border border-[#2a3754] transition-colors"
                            title="Open in Official Apple Maps"
                          >
                            <ExternalLink size={12} />
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                ids: [p.id],
                                label: `Delete "${p.name}"?`,
                                mode: 'remove_pharmacies',
                              })
                            }
                            className="p-1.5 rounded-lg bg-[#1c2438] hover:bg-rose-900/60 text-slate-400 hover:text-rose-300 border border-[#2a3754] transition-colors cursor-pointer"
                            title="Delete Pharmacy"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {pageRows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-500 text-xs">
                      No pharmacies match your current search/filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-4 py-2 bg-[#121620] border-t border-[#1c2438] flex items-center justify-between text-xs text-slate-400">
            <span>
              Showing {(safePage - 1) * pageSize + (pageRows.length > 0 ? 1 : 0)}–
              {(safePage - 1) * pageSize + pageRows.length} of {filteredPharmacies.length} records
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((n) => Math.max(1, n - 1))}
                className="px-2.5 py-1 rounded-lg bg-[#1c2438] hover:bg-[#25304a] disabled:opacity-40 text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft size={13} /> Prev
              </button>
              <span className="font-mono text-white px-2">
                Page {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((n) => Math.min(totalPages, n + 1))}
                className="px-2.5 py-1 rounded-lg bg-[#1c2438] hover:bg-[#25304a] disabled:opacity-40 text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                Next <ChevronRight size={13} />
              </button>
            </div>
          </div>
        </div>

        {/* Right Panel: Live Sequential Scrape Stream */}
        <div className="w-80 lg:w-96 flex flex-col bg-[#0b0f17] overflow-hidden flex-shrink-0">
          <div className="px-3.5 py-2.5 bg-[#121620] border-b border-[#1c2438] flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <Terminal size={14} className="text-cyan-400" />
              <span>Sequential Activity Log</span>
            </div>
            <span className="text-[10px] font-mono text-slate-400">{logs.length} events</span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2 font-mono text-[11px] scrollbar-thin scrollbar-thumb-[#232d42]">
            {logs.length === 0 ? (
              <div className="text-center text-slate-500 py-10 px-4 font-sans text-xs">
                Click <strong className="text-slate-300">Scrape All Remaining</strong>, pick multiple pharmacies with checkboxes, or click <strong className="text-slate-300">Scrape</strong> on any row to start collecting genuine Apple Maps details.
              </div>
            ) : (
              [...logs].reverse().map((log) => (
                <div
                  key={log.id}
                  className="bg-[#121620] border border-[#1c2438] rounded-xl p-2 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                        log.status === 'updated'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : log.status === 'no_details'
                          ? 'bg-amber-500/20 text-amber-300'
                          : log.status === 'error'
                          ? 'bg-rose-500/20 text-rose-300'
                          : log.status === 'paused'
                          ? 'bg-purple-500/20 text-purple-300'
                          : 'bg-blue-500/20 text-blue-300'
                      }`}
                    >
                      {log.status === 'updated'
                        ? 'FOUND'
                        : log.status === 'no_details'
                        ? 'EMPTY'
                        : log.status}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {log.durationMs ? `${(log.durationMs / 1000).toFixed(1)}s · ` : ''}
                      {log.timestamp}
                    </span>
                  </div>
                  <div className="text-xs font-sans font-semibold text-white truncate">
                    {log.pharmacyName}
                  </div>
                  <div className="text-[10px] text-slate-300 break-words leading-relaxed">
                    {log.message}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Inline Pharmacy Record Editor Modal */}
      {editingPharmacy && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="bg-[#121620] border border-[#2a3754] rounded-3xl w-full max-w-md p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">Update Pharmacy Details</h3>
                <p className="text-[11px] text-slate-400 truncate max-w-xs">{editingPharmacy.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPharmacy(null)}
                className="w-7 h-7 rounded-full bg-[#1c2438] hover:bg-[#25304a] text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-300 block mb-1">
                  Opening Hours (from Apple Maps)
                </span>
                <input
                  type="text"
                  value={editForm.hoursRaw}
                  onChange={(e) => setEditForm((f) => ({ ...f, hoursRaw: e.target.value }))}
                  placeholder="e.g. Every Day 9:00 AM – 2:00 AM  or  Open 24 Hours"
                  className="w-full bg-[#161f30] border border-[#2a3754] rounded-xl px-3 py-2 text-white focus:border-[#147efb] outline-none font-mono"
                />
                {previewParsedEdit && (
                  <span className="text-[10px] text-emerald-400 mt-1 block">
                    Detected category: {OPERATING_CATEGORY_CONFIG[previewParsedEdit.category].label} ({previewParsedEdit.dailyHoursDuration} hrs/day)
                  </span>
                )}
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold text-slate-300 block mb-1">
                  Phone Number
                </span>
                <input
                  type="text"
                  value={editForm.phone}
                  onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="e.g. +92 304 1409409"
                  className="w-full bg-[#161f30] border border-[#2a3754] rounded-xl px-3 py-2 text-white focus:border-[#147efb] outline-none font-mono"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Rating (%)
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={editForm.rating}
                    onChange={(e) => setEditForm((f) => ({ ...f, rating: e.target.value }))}
                    placeholder="e.g. 100"
                    className="w-full bg-[#161f30] border border-[#2a3754] rounded-xl px-3 py-2 text-white focus:border-[#147efb] outline-none font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Rating Count
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={editForm.ratingCount}
                    onChange={(e) => setEditForm((f) => ({ ...f, ratingCount: e.target.value }))}
                    placeholder="e.g. 1"
                    className="w-full bg-[#161f30] border border-[#2a3754] rounded-xl px-3 py-2 text-white focus:border-[#147efb] outline-none font-mono"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-[11px] font-semibold text-slate-300 block mb-1">
                  Address
                </span>
                <input
                  type="text"
                  value={editForm.address}
                  onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))}
                  className="w-full bg-[#161f30] border border-[#2a3754] rounded-xl px-3 py-2 text-white focus:border-[#147efb] outline-none"
                />
              </label>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={isSavingEdit}
                className="flex-1 bg-[#147efb] hover:bg-[#006ee6] text-white rounded-xl py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save size={14} />
                <span>{isSavingEdit ? 'Saving…' : 'Save & Update Store'}</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingPharmacy(null)}
                className="px-4 bg-[#1c2438] hover:bg-[#25304a] text-slate-300 rounded-xl py-2.5 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  color,
}: {
  label: string;
  value: number;
  sub: string;
  color: string;
}) {
  return (
    <div className="bg-[#161f30] border border-[#26324b] rounded-2xl p-2.5 flex flex-col justify-between">
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
        {label}
      </span>
      <span className={`text-lg font-bold font-mono leading-tight mt-0.5 ${color}`}>
        {value.toLocaleString()}
      </span>
      <span className="text-[10px] text-slate-500 truncate mt-0.5">{sub}</span>
    </div>
  );
}
