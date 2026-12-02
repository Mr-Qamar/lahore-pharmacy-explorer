// Search & Add Pharmacy Modal — search Apple Maps by name or add manually

import { useState, useMemo } from 'react';
import {
  X,
  MapPin,
  Plus,
  Search,
  Check,
  Loader2,
  Phone,
  Navigation,
  Sparkles,
} from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import { usePharmacySearch } from '../hooks/usePharmacySearch';
import {
  generateId,
  assignZone,
  haversineDistance,
  normalizePharmacyName,
  getZoneName,
  enrichPharmacyWithOperatingHours,
  getPharmacyOperatingInfo,
  OPERATING_CATEGORY_CONFIG,
} from '../utils/geoUtils';
import { LAHORE_ZONES } from '../data/lahoreZones';
import { isLocalDesktopRuntime } from '../lib/supabaseClient';
import type { HoursStatus, ContactStatus, Pharmacy } from '../types';

interface AddPharmacyModalProps {
  lat: number;
  lng: number;
  onClose: () => void;
}

const POPULAR_SUGGESTIONS = [
  'Servaid Johar Town',
  'Clinix DHA 5',
  'Fazal Din Gulberg',
  'Shaheen Chemist',
  'Mahmood Pharmacy Adda Plot',
  'DVAGO Model Town',
  'Wapda Town Pharmacy',
  'Bahria Town Pharmacy',
];

export function AddPharmacyModal({ lat, lng, onClose }: AddPharmacyModalProps) {
  const { pharmacies, addPharmacies, selectPharmacy } = usePharmacyStore();
  const { searchAppleMapsByName } = usePharmacySearch();

  const [activeTab, setActiveTab] = useState<'search' | 'manual'>('search');

  // ── Search State ───────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<Pharmacy[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());

  // ── Manual Form State ──────────────────────────────────────
  const [form, setForm] = useState({
    name: '',
    address: '',
    phone: '',
    hoursStatus: 'UNKNOWN' as HoursStatus,
    hoursRaw: '',
    notes: '',
    isPartner: false,
    partnerNotes: '',
  });

  // Handle Search Submission
  const handlePerformSearch = async (termToSearch?: string) => {
    const query = (termToSearch !== undefined ? termToSearch : searchQuery).trim();
    if (!query) return;

    if (termToSearch !== undefined) {
      setSearchQuery(termToSearch);
    }

    setIsSearching(true);
    setHasSearched(true);
    try {
      const results = await searchAppleMapsByName(query);
      setSearchResults(results);
    } catch (err) {
      console.error('Apple Maps search error:', err);
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  // Check if a result already exists in the local map store
  const findExistingPharmacy = (place: Pharmacy): Pharmacy | undefined => {
    return pharmacies.find((p) => {
      if (place.appleMapPlaceId && p.appleMapPlaceId && p.appleMapPlaceId === place.appleMapPlaceId) {
        return true;
      }
      const dist = haversineDistance(p.lat, p.lng, place.lat, place.lng);
      if (dist < 0.05) return true; // within 50 meters
      if (dist < 0.3 && normalizePharmacyName(p.name) === normalizePharmacyName(place.name)) {
        return true;
      }
      return false;
    });
  };

  // Add a discovered pharmacy from search to the map
  const handleAddSearchResult = (place: Pharmacy) => {
    addPharmacies([place]);
    setAddedIds((prev) => new Set([...prev, place.id]));

    // Persist discovered pharmacy to local desktop server when running locally
    if (isLocalDesktopRuntime()) {
      try {
        fetch('http://localhost:3001/api/save-discovered-pharmacies', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pharmacies: [place] }),
        }).catch(() => {});
      } catch {}
    }
  };

  // Fly to pharmacy on map
  const handleViewOnMap = (pharmacyId: string) => {
    selectPharmacy(pharmacyId);
    onClose();
  };

  // Manual Form Submit
  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;

    const newPharmacy: Pharmacy = enrichPharmacyWithOperatingHours({
      id: generateId('manual'),
      name: form.name.trim(),
      address: form.address.trim() || 'Lahore',
      lat,
      lng,
      phone: form.phone.trim() || undefined,
      hoursStatus: form.hoursStatus,
      hoursRaw: form.hoursRaw.trim() || undefined,
      hoursConfidence: form.hoursRaw.trim() ? 'medium' : 'low',
      verificationStatus: 'UNVERIFIED',
      contactStatus: 'NOT_CONTACTED' as ContactStatus,
      dataSource: 'MANUAL_ENTRY',
      zone: assignZone(lat, lng),
      notes: form.notes.trim() || undefined,
      isPartner: form.isPartner,
      partnerSince: form.isPartner ? new Date().toISOString() : undefined,
      partnerNotes: form.isPartner ? form.partnerNotes.trim() || undefined : undefined,
      discoveredAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      isRecentlyAdded: true,
    });

    addPharmacies([newPharmacy]);

    if (isLocalDesktopRuntime()) {
      try {
        fetch('http://localhost:3001/api/save-discovered-pharmacies', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pharmacies: [newPharmacy] }),
        }).catch(() => {});
      } catch {}
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-gis-panel border-t sm:border border-gis-border rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[90vh] relative z-10 safe-pb sm:pb-0">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-gis-border bg-gis-bg/60">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gis-accent/15 border border-gis-accent/30 flex items-center justify-center text-gis-accent">
              <Search size={16} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight">Add Pharmacy to Map</h2>
              <p className="text-[11px] text-gis-muted">Search live Apple Maps by name or add custom coordinates</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-gis-muted hover:text-white p-1.5 rounded-lg hover:bg-gis-border/40 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-gis-border bg-gis-bg/40 px-5 pt-2 gap-2">
          <button
            onClick={() => setActiveTab('search')}
            className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'search'
                ? 'border-gis-accent text-gis-accent'
                : 'border-transparent text-gis-muted hover:text-gis-text'
            }`}
          >
            <Search size={14} />
            <span>Search Apple Maps</span>
          </button>
          <button
            onClick={() => setActiveTab('manual')}
            className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'manual'
                ? 'border-gis-accent text-gis-accent'
                : 'border-transparent text-gis-muted hover:text-gis-text'
            }`}
          >
            <MapPin size={14} />
            <span>Manual Coordinates</span>
          </button>
        </div>

        {/* Modal Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'search' ? (
            <div className="space-y-4">
              
              {/* Search Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handlePerformSearch();
                }}
                className="space-y-2"
              >
                <div className="relative flex items-center">
                  <Search size={16} className="absolute left-3 text-gis-muted pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by pharmacy name or area (e.g. Servaid Johar Town, Clinix DHA 5)..."
                    className="w-full bg-gis-bg border border-gis-border focus:border-gis-accent rounded-xl pl-9 pr-24 py-2.5 text-xs text-gis-text placeholder:text-gis-muted/70 outline-none transition-all shadow-inner"
                    autoFocus
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-20 text-gis-muted hover:text-white p-1 text-xs"
                      title="Clear"
                    >
                      ✕
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isSearching || !searchQuery.trim()}
                    className="absolute right-1.5 px-3 py-1.5 bg-gis-accent hover:bg-blue-600 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 shadow"
                  >
                    {isSearching ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
                    <span>Search</span>
                  </button>
                </div>

                {/* Popular Search Suggestions */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] text-gis-muted uppercase tracking-wider font-semibold">Quick:</span>
                  {POPULAR_SUGGESTIONS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => handlePerformSearch(item)}
                      className="text-[10px] px-2 py-0.5 rounded-md bg-gis-bg border border-gis-border hover:border-gis-accent hover:text-white text-gis-muted transition-colors"
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </form>

              {/* Search Results Area */}
              {isSearching ? (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                  <Loader2 size={28} className="animate-spin text-gis-accent" />
                  <div>
                    <p className="text-xs font-semibold text-gis-text">Searching Apple Maps API...</p>
                    <p className="text-[11px] text-gis-muted mt-0.5">Looking for registered pharmacies across Lahore</p>
                  </div>
                </div>
              ) : hasSearched ? (
                searchResults.length > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-gis-muted px-1 pb-1">
                      <span>Found <strong className="text-gis-text">{searchResults.length}</strong> matching places on Apple Maps</span>
                    </div>

                    <div className="space-y-2 max-h-[48vh] overflow-y-auto pr-1">
                      {searchResults.map((place) => {
                        const existing = findExistingPharmacy(place);
                        const isAddedJustNow = addedIds.has(place.id);
                        const isOnMap = Boolean(existing) || isAddedJustNow;
                        const existingId = existing ? existing.id : place.id;
                        const zoneObj = LAHORE_ZONES.find((z) => z.id === place.zone);
                        const zoneColor = zoneObj?.color || '#38bdf8';
                        const opInfo = getPharmacyOperatingInfo(place);
                        const catConfig = OPERATING_CATEGORY_CONFIG[opInfo.category];

                        return (
                          <div
                            key={place.id}
                            className={`p-3 rounded-xl border transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                              isOnMap
                                ? 'bg-gis-bg/60 border-gis-border/70'
                                : 'bg-gradient-to-r from-gis-bg to-gis-panel border-cyan-500/30 hover:border-cyan-400/60 shadow-sm'
                            }`}
                          >
                            <div className="space-y-1 flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-bold text-white tracking-tight leading-snug">
                                  {place.name}
                                </span>
                                <span
                                  className="text-[9px] px-1.5 py-0.5 rounded-full font-semibold border"
                                  style={{
                                    backgroundColor: `${zoneColor}18`,
                                    borderColor: `${zoneColor}44`,
                                    color: zoneColor,
                                  }}
                                >
                                  {getZoneName(place.zone)}
                                </span>
                                <span
                                  className={`text-[9px] px-1.5 py-0.5 rounded-full font-medium border ${catConfig.bgClass} ${catConfig.textClass} ${catConfig.borderClass}`}
                                >
                                  {catConfig.badge}
                                </span>
                                {opInfo.isOpenNow === true ? (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                    <span>Open</span>
                                  </span>
                                ) : opInfo.isOpenNow === false ? (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                                    <span>Closed</span>
                                  </span>
                                ) : null}
                                {isOnMap && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-semibold flex items-center gap-1">
                                    <Check size={9} />
                                    <span>Already on Map</span>
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1 text-[11px] text-gis-muted truncate">
                                <MapPin size={11} className="text-gis-accent flex-shrink-0" />
                                <span className="truncate">{place.address}</span>
                              </div>

                              {place.phone && (
                                <div className="flex items-center gap-1 text-[10px] text-slate-400 font-mono">
                                  <Phone size={10} className="text-slate-400 flex-shrink-0" />
                                  <span>{place.phone}</span>
                                </div>
                              )}
                              {place.hoursRaw && (
                                <div className="text-[10px] text-gis-muted font-medium">
                                  ⏱ {place.hoursRaw}
                                </div>
                              )}
                            </div>

                            {/* Action Buttons */}
                            <div className="flex items-center gap-2 flex-shrink-0 self-end sm:self-center">
                              {isOnMap ? (
                                <button
                                  type="button"
                                  onClick={() => handleViewOnMap(existingId)}
                                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gis-bg hover:bg-gis-border text-xs font-semibold text-gis-text border border-gis-border transition-all hover:text-white"
                                  title="View on Map"
                                >
                                  <Navigation size={12} className="text-gis-accent" />
                                  <span>View on Map</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleAddSearchResult(place)}
                                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shadow-md shadow-cyan-900/30 transition-all border border-cyan-400/40 active:scale-95"
                                  title="Add this pharmacy to the map"
                                >
                                  <Plus size={13} />
                                  <span>Add to Map</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="py-10 text-center space-y-2 bg-gis-bg/40 border border-gis-border/60 rounded-xl p-4">
                    <p className="text-xs font-semibold text-gis-text">No pharmacies found matching "{searchQuery}"</p>
                    <p className="text-[11px] text-gis-muted max-w-sm mx-auto">
                      Apple Maps didn't find registered medical stores under this exact name. Try checking the spelling, searching just the main branch name, or switch to the <strong>Manual Coordinates</strong> tab.
                    </p>
                  </div>
                )
              ) : (
                <div className="py-10 text-center space-y-2 bg-gis-bg/30 border border-gis-border/40 rounded-xl p-6">
                  <div className="w-10 h-10 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 mx-auto flex items-center justify-center">
                    <Sparkles size={18} />
                  </div>
                  <h3 className="text-xs font-bold text-white">Live Apple Maps Pharmacy Discovery</h3>
                  <p className="text-[11px] text-gis-muted max-w-md mx-auto leading-relaxed">
                    Type any pharmacy name, chain (e.g. <em>Fazal Din</em>, <em>Servaid</em>, <em>Clinix</em>), or area to inspect registered pharmacies from Apple Maps and add them to your map in one click.
                  </p>
                </div>
              )}
            </div>
          ) : (
            /* ── Manual Coordinates Form ── */
            <form onSubmit={handleManualSubmit} className="space-y-3">
              <div className="flex items-center gap-2 bg-gis-bg border border-gis-border rounded-xl px-3 py-2 text-gis-muted text-xs">
                <MapPin size={13} className="text-gis-accent flex-shrink-0" />
                <span>Selected Coordinates:</span>
                <span className="font-mono text-white font-medium">
                  {lat.toFixed(6)}, {lng.toFixed(6)}
                </span>
                <span className="text-[10px] text-gis-muted">({getZoneName(assignZone(lat, lng))})</span>
              </div>

              <Field label="Pharmacy Name *">
                <input
                  required
                  className="field-input"
                  placeholder="e.g. Al-Shifa Medical Store"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                />
              </Field>

              <Field label="Address">
                <input
                  className="field-input"
                  placeholder="Street, Area, Lahore"
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                />
              </Field>

              <Field label="Phone">
                <input
                  className="field-input"
                  placeholder="+92-42-XXXXXXX"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                />
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Hours Status">
                  <select
                    className="field-input"
                    value={form.hoursStatus}
                    onChange={(e) => setForm((f) => ({ ...f, hoursStatus: e.target.value as HoursStatus }))}
                  >
                    <option value="UNKNOWN">Unknown</option>
                    <option value="VERIFIED_24_7">Verified 24/7</option>
                    <option value="REPORTED_24_7">Reported 24/7</option>
                    <option value="REGULAR_HOURS">Regular Hours</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </Field>

                <Field label="Hours (text)">
                  <input
                    className="field-input"
                    placeholder="e.g. Mon–Sat 8am–10pm"
                    value={form.hoursRaw}
                    onChange={(e) => setForm((f) => ({ ...f, hoursRaw: e.target.value }))}
                  />
                </Field>
              </div>

              <Field label="Notes">
                <textarea
                  rows={2}
                  className="field-input resize-none"
                  placeholder="Field notes…"
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                />
              </Field>

              <label className="flex items-center gap-2.5 bg-orange-500/10 border border-amber-400/40 rounded-xl px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isPartner}
                  onChange={(e) => setForm((f) => ({ ...f, isPartner: e.target.checked }))}
                  className="accent-orange-500 rounded"
                />
                <div className="min-w-0">
                  <span className="text-xs font-bold text-amber-200 block">
                    Mark as Partner Pharmacy (✓P)
                  </span>
                  <span className="text-[10px] text-amber-200/75 block">
                    Tangerine-gold pin + Gold 1.5 km circle, auto-shown regardless of radius filters
                  </span>
                </div>
              </label>

              {form.isPartner && (
                <Field label="Partner Agreement / Notes (Optional)">
                  <input
                    className="field-input"
                    placeholder="e.g. Primary DHA partner, 24/7 dispatch…"
                    value={form.partnerNotes}
                    onChange={(e) => setForm((f) => ({ ...f, partnerNotes: e.target.value }))}
                  />
                </Field>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-gis-accent hover:bg-blue-600 text-white rounded-xl text-xs font-bold transition-all shadow"
                >
                  Save Pharmacy to Map
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="py-2.5 px-5 bg-gis-bg border border-gis-border text-gis-muted hover:text-white rounded-xl text-xs font-semibold transition-all"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[10px] text-gis-muted uppercase tracking-wider font-semibold">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
