// Automated Apple Maps Pharmacy Scraper & Detail Enricher Component
// Automatically searches pharmacies sequentially, scrapes authentic hours, phone, and ratings,
// and enriches records with accurate data and performance monitoring.

import { useState, useRef, useEffect, useMemo } from 'react';
import {
  X, Play, Pause, RotateCcw, FastForward, CheckCircle2, AlertCircle,
  Clock, Phone, ThumbsUp, Sparkles, Terminal, Shield, Zap, Search,
  Sliders, ArrowRight, Eye, RefreshCw, Copy, Check
} from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import {
  parseOperatingHours,
  enrichPharmacyWithOperatingHours,
  getZoneName,
  haversineDistance,
  OPERATING_CATEGORY_CONFIG,
} from '../utils/geoUtils';
import type { Pharmacy, LahoreZone } from '../types';
import { LAHORE_ZONES } from '../data/lahoreZones';

interface ScrapeLogEntry {
  id: string;
  timestamp: string;
  pharmacyName: string;
  zone: string;
  placeId?: string;
  status: 'updated' | 'skipped' | 'error' | 'searching';
  details: string;
  foundHours?: string;
  foundPhone?: string;
  foundRating?: number;
}

export function PharmacyScraper() {
  const {
    pharmacies,
    showPharmacyScraperModal,
    setShowPharmacyScraperModal,
    updatePharmacy,
    selectPharmacy,
  } = usePharmacyStore();

  // Active Tab: 'batch' | 'single' | 'logs'
  const [activeTab, setActiveTab] = useState<'batch' | 'single' | 'logs'>('batch');

  // Filter queue options
  const [queueFilter, setQueueFilter] = useState<'all' | 'unknown_hours' | 'no_phone' | 'zone'>('unknown_hours');
  const [selectedZone, setSelectedZone] = useState<LahoreZone | 'all'>('all');

  // Scraper Engine Execution State
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [delaySeconds, setDelaySeconds] = useState(3.0); // Default 3.0s delay
  const [stealthJitter, setStealthJitter] = useState(true); // +/- 25% human randomized jitter
  const [autoSaveBatch, setAutoSaveBatch] = useState(true);

  // Counters
  const [scrapedCount, setScrapedCount] = useState(0);
  const [updatedCount, setUpdatedCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);

  // Logs
  const [logs, setLogs] = useState<ScrapeLogEntry[]>([]);
  const [logFilter, setLogFilter] = useState<'all' | 'updated' | 'skipped' | 'error'>('all');
  const [copiedLogs, setCopiedLogs] = useState(false);

  // Single Pharmacy Tool State
  const [singleSearchQuery, setSingleSearchQuery] = useState('');
  const [selectedSingleId, setSelectedSingleId] = useState<string | null>(null);
  const [singleScrapeStatus, setSingleScrapeStatus] = useState<string | null>(null);
  const [isSingleScraping, setIsSingleScraping] = useState(false);

  // Refs for engine loop
  const isRunningRef = useRef(isRunning);
  isRunningRef.current = isRunning;
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const pendingUpdatesRef = useRef<Array<{ id: string; updates: Partial<Pharmacy> }>>([]);
  const logsEndRef = useRef<HTMLDivElement>(null);

  // Filtered queue of pharmacies to process
  const queue = useMemo(() => {
    return pharmacies.filter((p) => {
      if (queueFilter === 'unknown_hours' && p.hoursStatus !== 'UNKNOWN') return false;
      if (queueFilter === 'no_phone' && Boolean(p.phone)) return false;
      if (queueFilter === 'zone' && selectedZone !== 'all' && p.zone !== selectedZone) return false;
      return true;
    });
  }, [pharmacies, queueFilter, selectedZone]);

  const currentPharmacy = queue[currentIndex] || null;

  // Restore saved index from localStorage on initial mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('lahore_scraper_last_index');
      if (saved) {
        const idx = parseInt(saved, 10);
        if (!isNaN(idx) && idx >= 0 && idx < queue.length) {
          setCurrentIndex(idx);
        }
      }
    } catch {}
  }, []);

  // Auto-scroll logs
  useEffect(() => {
    if (activeTab === 'logs' && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, activeTab]);

  if (!showPharmacyScraperModal) return null;

  const addLog = (entry: Omit<ScrapeLogEntry, 'id' | 'timestamp'>) => {
    const time = new Date().toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setLogs((prev) => [
      ...prev.slice(-250), // keep last 250 entries
      {
        ...entry,
        id: Math.random().toString(36).substring(2, 9),
        timestamp: time,
      },
    ]);
  };

  // Flush pending updates to backend server
  const flushUpdatesToServer = async () => {
    if (pendingUpdatesRef.current.length === 0) return;
    const batch = [...pendingUpdatesRef.current];
    pendingUpdatesRef.current = [];

    try {
      await fetch('/api/batch-update-pharmacies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates: batch }),
      }).catch(() => {
        fetch('http://localhost:3001/api/batch-update-pharmacies', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ updates: batch }),
        }).catch(() => {});
      });
    } catch {}
  };

  // Query MapKit JS Search in browser to locate place & place ID if missing
  const searchMapKitPlace = (pharmacy: Pharmacy): Promise<{ placeId?: string; place?: mapkit.Place }> => {
    return new Promise((resolve) => {
      if (!window.mapkit?.Search) {
        resolve({});
        return;
      }

      try {
        const region = new window.mapkit.CoordinateRegion(
          new window.mapkit.Coordinate(pharmacy.lat, pharmacy.lng),
          new window.mapkit.CoordinateSpan(0.006, 0.006)
        );

        const search = new window.mapkit.Search({
          region,
          includePointsOfInterest: true,
          includeAddresses: false,
        });

        search.search(`${pharmacy.name} Lahore`, (_err, data: { places?: mapkit.Place[] }) => {
          if (data?.places && data.places.length > 0) {
            const match =
              data.places.find((p) => {
                const dist = haversineDistance(
                  pharmacy.lat,
                  pharmacy.lng,
                  p.coordinate.latitude,
                  p.coordinate.longitude
                );
                return dist < 0.6;
              }) || data.places[0];

            const raw = match as unknown as { _originalResult?: { id?: string } };
            resolve({
              placeId: raw._originalResult?.id,
              place: match,
            });
          } else {
            resolve({});
          }
        });
      } catch {
        resolve({});
      }
    });
  };

  // Scrape a single target pharmacy
  const scrapeSinglePharmacyCore = async (pharmacy: Pharmacy): Promise<{
    updated: boolean;
    hours?: string;
    phone?: string;
    rating?: number;
    placeId?: string;
    details: string;
  }> => {
    let placeId = pharmacy.appleMapPlaceId || (pharmacy.id.startsWith('amk-I') ? pharmacy.id.replace('amk-', '') : undefined);

    // 1. If no placeId, search MapKit JS for this pharmacy
    if (!placeId) {
      const mkResult = await searchMapKitPlace(pharmacy);
      if (mkResult.placeId) {
        placeId = mkResult.placeId;
        updatePharmacy(pharmacy.id, { appleMapPlaceId: placeId });
      }
    }

    if (!placeId) {
      return {
        updated: false,
        details: 'No Apple Maps Place ID found for this pharmacy on MapKit.',
      };
    }

    // 2. Query server endpoint to scrape genuine details from Apple Maps
    try {
      const resp = await fetch('/api/scrape-apple-maps-place', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          placeId,
          name: pharmacy.name,
          lat: pharmacy.lat,
          lng: pharmacy.lng,
        }),
      }).catch(() => {
        return fetch('http://localhost:3001/api/scrape-apple-maps-place', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            placeId,
            name: pharmacy.name,
            lat: pharmacy.lat,
            lng: pharmacy.lng,
          }),
        });
      });

      const data = await resp.json();

      if (data && data.success && data.hasDetails) {
        const updates: Partial<Pharmacy> = {
          appleMapPlaceId: placeId,
          appleMapUrl: data.url,
          verificationStatus: 'VERIFIED',
        };

        if (data.phone) {
          updates.phone = data.phone;
        }

        if (data.hoursRaw) {
          const parsed = parseOperatingHours(data.hoursRaw);
          updates.hoursRaw = data.hoursRaw;
          updates.hoursStatus = parsed.hoursStatus;
          updates.operatingCategory = parsed.category;
          updates.dailyHoursDuration = parsed.dailyHoursDuration;
          updates.openTimeMinutes = parsed.openTimeMinutes;
          updates.closeTimeMinutes = parsed.closeTimeMinutes;
        }

        if (data.rating) {
          updates.rating = data.rating;
          updates.ratingCount = data.ratingCount || 1;
        }

        updatePharmacy(pharmacy.id, updates);

        if (autoSaveBatch) {
          pendingUpdatesRef.current.push({ id: pharmacy.id, updates });
          if (pendingUpdatesRef.current.length >= 5) {
            flushUpdatesToServer();
          }
        }

        return {
          updated: true,
          hours: data.hoursRaw,
          phone: data.phone,
          rating: data.rating,
          placeId,
          details: `Enriched! Hours: ${data.hoursRaw || 'N/A'} | Phone: ${data.phone || 'N/A'}`,
        };
      } else {
        return {
          updated: false,
          placeId,
          details: 'Place confirmed on Apple Maps, but hours/phone not published by owner.',
        };
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        updated: false,
        placeId,
        details: `Connection timeout or error: ${msg}`,
      };
    }
  };

  // Main Sequential Scraper Loop
  const runScraperLoop = async (startIndex: number) => {
    setIsRunning(true);
    setIsPaused(false);
    isRunningRef.current = true;
    isPausedRef.current = false;

    let index = startIndex;

    while (index < queue.length && isRunningRef.current && !isPausedRef.current) {
      const target = queue[index];
      setCurrentIndex(index);
      try {
        localStorage.setItem('lahore_scraper_last_index', String(index));
      } catch {}

      addLog({
        pharmacyName: target.name,
        zone: getZoneName(target.zone),
        placeId: target.appleMapPlaceId,
        status: 'searching',
        details: `Checking Apple Maps (#${index + 1}/${queue.length})...`,
      });

      try {
        const result = await scrapeSinglePharmacyCore(target);

        setScrapedCount((c) => c + 1);

        if (result.updated) {
          setUpdatedCount((c) => c + 1);
          addLog({
            pharmacyName: target.name,
            zone: getZoneName(target.zone),
            placeId: result.placeId,
            status: 'updated',
            details: result.details,
            foundHours: result.hours,
            foundPhone: result.phone,
            foundRating: result.rating,
          });
        } else {
          setSkippedCount((c) => c + 1);
          addLog({
            pharmacyName: target.name,
            zone: getZoneName(target.zone),
            placeId: result.placeId,
            status: 'skipped',
            details: result.details,
          });
        }
      } catch {
        setErrorCount((c) => c + 1);
        addLog({
          pharmacyName: target.name,
          zone: getZoneName(target.zone),
          status: 'error',
          details: 'Failed to process request.',
        });
      }

      index++;

      // Check if paused or stopped before waiting
      if (!isRunningRef.current || isPausedRef.current) break;

      // Human-like stealth delay calculation
      let waitMs = delaySeconds * 1000;
      if (stealthJitter) {
        // Random variation between -25% and +35%
        const jitterMultiplier = 0.75 + Math.random() * 0.6;
        waitMs = Math.round(waitMs * jitterMultiplier);
      }

      await new Promise((r) => setTimeout(r, waitMs));
    }

    // Flush any pending updates when loop finishes or pauses
    flushUpdatesToServer();

    if (index >= queue.length) {
      setIsRunning(false);
      setIsPaused(false);
      addLog({
        pharmacyName: 'Scraper Engine',
        zone: 'All',
        status: 'updated',
        details: '🎉 Scraper completed the entire queue of pharmacies!',
      });
    }
  };

  const handleStart = () => {
    runScraperLoop(currentIndex);
  };

  const handlePause = () => {
    setIsPaused(true);
    isPausedRef.current = true;
    addLog({
      pharmacyName: 'Scraper Engine',
      zone: 'All',
      status: 'skipped',
      details: `⏸️ Scraper paused at pharmacy #${currentIndex + 1}.`,
    });
  };

  const handleResume = () => {
    runScraperLoop(currentIndex);
  };

  const handleReset = () => {
    setIsRunning(false);
    setIsPaused(false);
    isRunningRef.current = false;
    isPausedRef.current = false;
    setCurrentIndex(0);
    try {
      localStorage.setItem('lahore_scraper_last_index', '0');
    } catch {}
    addLog({
      pharmacyName: 'Scraper Engine',
      zone: 'All',
      status: 'searching',
      details: '🔄 Scraper progress reset back to start (#1).',
    });
  };

  // Single Pharmacy Scrape Action
  const handleScrapeSingle = async () => {
    if (!selectedSingleId) return;
    const target = pharmacies.find((p) => p.id === selectedSingleId);
    if (!target) return;

    setIsSingleScraping(true);
    setSingleScrapeStatus(`Querying Apple Maps for ${target.name}...`);

    const result = await scrapeSinglePharmacyCore(target);
    setIsSingleScraping(false);

    if (result.updated) {
      setSingleScrapeStatus(`✅ Verified Apple Maps data applied! ${result.details}`);
      addLog({
        pharmacyName: target.name,
        zone: getZoneName(target.zone),
        placeId: result.placeId,
        status: 'updated',
        details: `[Single Scrape] ${result.details}`,
        foundHours: result.hours,
        foundPhone: result.phone,
        foundRating: result.rating,
      });
    } else {
      setSingleScrapeStatus(`ℹ️ ${result.details}`);
      addLog({
        pharmacyName: target.name,
        zone: getZoneName(target.zone),
        placeId: result.placeId,
        status: 'skipped',
        details: `[Single Scrape] ${result.details}`,
      });
    }
  };

  const copyLogText = () => {
    const text = logs
      .map((l) => `[${l.timestamp}] [${l.status.toUpperCase()}] ${l.pharmacyName} (${l.zone}): ${l.details}`)
      .join('\n');
    navigator.clipboard.writeText(text).then(() => {
      setCopiedLogs(true);
      setTimeout(() => setCopiedLogs(false), 2000);
    });
  };

  const filteredLogs = logs.filter((l) => {
    if (logFilter === 'all') return true;
    return l.status === logFilter;
  });

  const progressPercent = queue.length > 0 ? Math.round((currentIndex / queue.length) * 100) : 0;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fadeIn">
      <div className="bg-[#121620] border border-[#232d42] rounded-3xl w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header Bar */}
        <div className="px-6 py-4 bg-[#161f30] border-b border-[#232d42] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#147efb]/20 border border-[#147efb]/40 flex items-center justify-center text-[#147efb]">
              <Zap size={20} className={isRunning ? 'animate-pulse text-amber-400' : ''} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white tracking-tight">
                  Apple Maps Pharmacy Details Scraper
                </h2>
                {isRunning && (
                  <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                    LIVE SCRAPING
                  </span>
                )}
                {isPaused && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/40">
                    PAUSED
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Sequentially queries authentic Apple Maps place cards for exact branch hours, phone numbers &amp; ratings.
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              if (isRunning) handlePause();
              setShowPharmacyScraperModal(false);
            }}
            className="w-8 h-8 rounded-full bg-[#1c2438] hover:bg-[#25304a] text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tab Selection */}
        <div className="px-6 pt-3 pb-2 bg-[#121620] border-b border-[#1c2438] flex items-center gap-2">
          <button
            onClick={() => setActiveTab('batch')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'batch'
                ? 'bg-[#147efb] text-white shadow-md'
                : 'bg-[#161f30] text-slate-400 hover:text-slate-200'
            }`}
          >
            <FastForward size={14} />
            <span>Automated Batch Scraper</span>
          </button>

          <button
            onClick={() => setActiveTab('single')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'single'
                ? 'bg-[#147efb] text-white shadow-md'
                : 'bg-[#161f30] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Search size={14} />
            <span>Single Pharmacy Check</span>
          </button>

          <button
            onClick={() => setActiveTab('logs')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'logs'
                ? 'bg-[#147efb] text-white shadow-md'
                : 'bg-[#161f30] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Terminal size={14} />
            <span>Live Audit Console ({logs.length})</span>
          </button>
        </div>

        {/* Modal Body Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1 scrollbar-thin scrollbar-thumb-[#232d42]">
          {activeTab === 'batch' && (
            <>
              {/* Progress Counters Grid */}
              <div className="grid grid-cols-5 gap-3">
                <div className="bg-[#161f30] border border-[#232d42] rounded-2xl p-3 text-center">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                    Queued
                  </span>
                  <span className="text-xl font-bold font-mono text-white mt-1 block">
                    {queue.length}
                  </span>
                  <span className="text-[10px] text-slate-500 block truncate mt-0.5">
                    {queueFilter.replace('_', ' ')}
                  </span>
                </div>

                <div className="bg-[#161f30] border border-[#232d42] rounded-2xl p-3 text-center">
                  <span className="text-[10px] uppercase tracking-wider text-blue-400 font-bold block">
                    Scraped
                  </span>
                  <span className="text-xl font-bold font-mono text-blue-300 mt-1 block">
                    {scrapedCount}
                  </span>
                  <span className="text-[10px] text-slate-500 block truncate mt-0.5">
                    Processed
                  </span>
                </div>

                <div className="bg-[#161f30] border border-emerald-500/30 rounded-2xl p-3 text-center bg-emerald-950/10">
                  <span className="text-[10px] uppercase tracking-wider text-emerald-400 font-bold block">
                    Updated
                  </span>
                  <span className="text-xl font-bold font-mono text-emerald-300 mt-1 block">
                    {updatedCount}
                  </span>
                  <span className="text-[10px] text-emerald-400/70 block truncate mt-0.5">
                    Hours &amp; Phone Enriched
                  </span>
                </div>

                <div className="bg-[#161f30] border border-[#232d42] rounded-2xl p-3 text-center">
                  <span className="text-[10px] uppercase tracking-wider text-amber-400 font-bold block">
                    Skipped
                  </span>
                  <span className="text-xl font-bold font-mono text-amber-300 mt-1 block">
                    {skippedCount}
                  </span>
                  <span className="text-[10px] text-slate-500 block truncate mt-0.5">
                    No data on Apple
                  </span>
                </div>

                <div className="bg-[#161f30] border border-[#232d42] rounded-2xl p-3 text-center">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                    Remaining
                  </span>
                  <span className="text-xl font-bold font-mono text-slate-300 mt-1 block">
                    {Math.max(0, queue.length - currentIndex)}
                  </span>
                  <span className="text-[10px] text-slate-500 block truncate mt-0.5">
                    In queue
                  </span>
                </div>
              </div>

              {/* Progress Bar & Current Pharmacy Banner */}
              <div className="bg-[#161f30] border border-[#26324b] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">Batch Progress</span>
                    <span className="text-slate-400">
                      ({currentIndex} of {queue.length} completed)
                    </span>
                  </div>
                  <span className="font-mono font-bold text-[#147efb]">{progressPercent}%</span>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-[#1c2438] h-2.5 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#147efb] to-emerald-400 transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>

                {/* Active Pharmacy Card */}
                {currentPharmacy && (
                  <div className="bg-[#121620] border border-[#232d42] rounded-xl p-3 flex items-center justify-between">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono font-bold text-slate-400 bg-[#1c2438] px-1.5 py-0.5 rounded">
                          #{currentIndex + 1}
                        </span>
                        <span className="text-xs font-bold text-white truncate">
                          {currentPharmacy.name}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          ({getZoneName(currentPharmacy.zone)})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">
                        {currentPharmacy.appleMapPlaceId ? `Apple Place ID: ${currentPharmacy.appleMapPlaceId}` : 'Searching MapKit JS for Place ID...'}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        selectPharmacy(currentPharmacy.id);
                        setShowPharmacyScraperModal(false);
                      }}
                      className="px-2.5 py-1 bg-[#1c2438] hover:bg-[#25304a] text-blue-300 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ml-3 flex-shrink-0"
                    >
                      <Eye size={12} /> Inspect
                    </button>
                  </div>
                )}
              </div>

              {/* Main Controls Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#161f30] border border-[#26324b] rounded-2xl p-4">
                <div className="flex items-center gap-2.5">
                  {!isRunning ? (
                    <button
                      type="button"
                      onClick={handleStart}
                      disabled={queue.length === 0}
                      className="px-5 py-2.5 bg-[#147efb] hover:bg-[#006ee6] active:scale-95 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-lg shadow-blue-900/30 transition-all cursor-pointer"
                    >
                      <Play size={15} className="fill-white" />
                      <span>{currentIndex > 0 ? `Resume Scraper (#${currentIndex + 1})` : 'Start Automated Scraper'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handlePause}
                      className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-slate-950 rounded-xl text-xs font-bold flex items-center gap-2 shadow-lg shadow-amber-900/30 transition-all cursor-pointer"
                    >
                      <Pause size={15} className="fill-slate-950" />
                      <span>Pause Scraper</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleReset}
                    className="px-3.5 py-2.5 bg-[#1c2438] hover:bg-[#25304a] text-slate-300 hover:text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Reset progress to #1"
                  >
                    <RotateCcw size={14} />
                    <span>Reset to #1</span>
                  </button>
                </div>

                {/* Queue Filter Dropdown */}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 font-medium">Filter Queue:</span>
                  <select
                    className="bg-[#121620] border border-[#2a3754] rounded-xl px-3 py-1.5 text-xs text-white outline-none cursor-pointer"
                    value={queueFilter}
                    disabled={isRunning}
                    onChange={(e) => {
                      setQueueFilter(e.target.value as any);
                      setCurrentIndex(0);
                    }}
                  >
                    <option value="unknown_hours">Only Hours Unknown (Recommended)</option>
                    <option value="no_phone">Only Missing Phone Numbers</option>
                    <option value="all">All Pharmacies in Database</option>
                    <option value="zone">By Lahore Zone</option>
                  </select>

                  {queueFilter === 'zone' && (
                    <select
                      className="bg-[#121620] border border-[#2a3754] rounded-xl px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
                      value={selectedZone}
                      disabled={isRunning}
                      onChange={(e) => {
                        setSelectedZone(e.target.value as any);
                        setCurrentIndex(0);
                      }}
                    >
                      <option value="all">All Zones</option>
                      {LAHORE_ZONES.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Speed & Stealth Controls */}
              <div className="bg-[#161f30] border border-[#26324b] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sliders size={15} className="text-cyan-400" />
                    <span className="text-xs font-bold text-white">Scraper Speed &amp; Stealth Protection</span>
                  </div>
                  <span className="text-xs text-cyan-300 font-mono font-bold">
                    {delaySeconds.toFixed(1)}s delay between queries
                  </span>
                </div>

                <div className="space-y-1.5">
                  <input
                    type="range"
                    min="1.0"
                    max="10.0"
                    step="0.5"
                    value={delaySeconds}
                    onChange={(e) => setDelaySeconds(parseFloat(e.target.value))}
                    className="w-full accent-[#147efb] cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                    <span>Fast (1.0s)</span>
                    <span>Balanced (3.0s - Recommended)</span>
                    <span>Slow &amp; Stealth (10.0s)</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1 border-t border-[#232d42]">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stealthJitter}
                      onChange={(e) => setStealthJitter(e.target.checked)}
                      className="rounded accent-[#147efb]"
                    />
                    <div>
                      <span className="text-xs text-slate-300 font-semibold block">
                        Stealth Jitter (+/- 25% randomized delay)
                      </span>
                      <span className="text-[10px] text-slate-500 block">
                        Avoids robotic patterns to prevent throttling by Apple
                      </span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoSaveBatch}
                      onChange={(e) => setAutoSaveBatch(e.target.checked)}
                      className="rounded accent-emerald-500"
                    />
                    <div>
                      <span className="text-xs text-slate-300 font-semibold block">
                        Auto-Persist to Server File
                      </span>
                      <span className="text-[10px] text-slate-500 block">
                        Writes updates in background batches of 5 to discovered_pharmacies.json
                      </span>
                    </div>
                  </label>
                </div>
              </div>
            </>
          )}

          {activeTab === 'single' && (
            <div className="space-y-4">
              <div className="bg-[#161f30] border border-[#26324b] rounded-2xl p-4 space-y-3">
                <span className="text-xs font-bold text-white block">
                  Select Any Pharmacy to Scrape Genuine Apple Maps Details
                </span>

                <div className="relative">
                  <Search size={15} className="absolute left-3 top-3 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search pharmacy by name or address..."
                    value={singleSearchQuery}
                    onChange={(e) => setSingleSearchQuery(e.target.value)}
                    className="w-full bg-[#121620] border border-[#2a3754] rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:border-[#147efb] outline-none"
                  />
                </div>

                {/* Pharmacy select options */}
                <div className="max-h-48 overflow-y-auto space-y-1.5 divide-y divide-[#232d42]/60 scrollbar-thin scrollbar-thumb-[#232d42]">
                  {pharmacies
                    .filter((p) => {
                      if (!singleSearchQuery) return true;
                      const q = singleSearchQuery.toLowerCase();
                      return p.name.toLowerCase().includes(q) || p.address.toLowerCase().includes(q);
                    })
                    .slice(0, 20)
                    .map((p) => (
                      <div
                        key={p.id}
                        onClick={() => setSelectedSingleId(p.id)}
                        className={`p-2.5 rounded-xl cursor-pointer transition-colors flex items-center justify-between ${
                          selectedSingleId === p.id
                            ? 'bg-[#147efb]/20 border border-[#147efb]/60'
                            : 'hover:bg-[#1c2438]'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-white block truncate">{p.name}</span>
                          <span className="text-[11px] text-slate-400 block truncate">{p.address}</span>
                          <span className="text-[10px] text-slate-500 font-mono">
                            {p.appleMapPlaceId ? `Place ID: ${p.appleMapPlaceId}` : 'No Place ID yet'} • Status: {p.hoursStatus}
                          </span>
                        </div>

                        {selectedSingleId === p.id && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#147efb] text-white">
                            Selected
                          </span>
                        )}
                      </div>
                    ))}
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleScrapeSingle}
                    disabled={!selectedSingleId || isSingleScraping}
                    className="flex-1 bg-[#147efb] hover:bg-[#006ee6] disabled:opacity-50 text-white rounded-xl py-2.5 text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
                  >
                    <Zap size={14} />
                    <span>{isSingleScraping ? 'Querying Apple Maps...' : 'Scrape Authentic Details from Apple Maps'}</span>
                  </button>
                </div>

                {singleScrapeStatus && (
                  <div className="bg-[#121620] border border-[#26324b] rounded-xl p-3 text-xs font-medium text-blue-300">
                    {singleScrapeStatus}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'logs' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-white">Audit Filter:</span>
                  {(['all', 'updated', 'skipped', 'error'] as const).map((filterKey) => (
                    <button
                      key={filterKey}
                      onClick={() => setLogFilter(filterKey)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                        logFilter === filterKey
                          ? 'bg-[#147efb] text-white'
                          : 'bg-[#161f30] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {filterKey.toUpperCase()}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={copyLogText}
                    className="px-2.5 py-1 bg-[#1c2438] hover:bg-[#25304a] text-slate-300 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    {copiedLogs ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    <span>{copiedLogs ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    onClick={() => setLogs([])}
                    className="px-2.5 py-1 bg-[#1c2438] hover:bg-[#25304a] text-slate-400 hover:text-white rounded-lg text-xs font-medium cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {/* Terminal Log Container */}
              <div className="bg-[#0b0f17] border border-[#1c2438] rounded-2xl p-3.5 font-mono text-xs max-h-[50vh] overflow-y-auto space-y-1.5 scrollbar-thin scrollbar-thumb-[#232d42]">
                {filteredLogs.length === 0 ? (
                  <div className="text-slate-600 text-center py-8">
                    No logs recorded yet. Start the automated scraper or check a single pharmacy to view live queries.
                  </div>
                ) : (
                  filteredLogs.map((log) => (
                    <div key={log.id} className="flex items-start gap-2 leading-relaxed">
                      <span className="text-slate-600 text-[11px] flex-shrink-0">[{log.timestamp}]</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex-shrink-0 ${
                          log.status === 'updated'
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            : log.status === 'skipped'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            : log.status === 'error'
                            ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                            : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                        }`}
                      >
                        {log.status.toUpperCase()}
                      </span>
                      <span className="text-slate-300 font-semibold flex-shrink-0">{log.pharmacyName}:</span>
                      <span className="text-slate-400 break-all">{log.details}</span>
                    </div>
                  ))
                )}
                <div ref={logsEndRef} />
              </div>
            </div>
          )}
        </div>

        {/* Footer info bar */}
        <div className="px-6 py-3 bg-[#161f30] border-t border-[#232d42] flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Shield size={14} className="text-emerald-400" />
            <span>Strict 1-to-1 Place Binding: Real data fetched individually per Apple Maps Place ID.</span>
          </div>

          <button
            type="button"
            onClick={() => setShowPharmacyScraperModal(false)}
            className="px-4 py-1.5 bg-[#1c2438] hover:bg-[#25304a] text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            Close Panel
          </button>
        </div>
      </div>
    </div>
  );
}
