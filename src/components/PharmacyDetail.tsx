// Pharmacy detail card — shown when a marker is clicked

import { useState } from 'react';
import {
  X, MapPin, Phone, Clock, CheckCircle, AlertCircle, ExternalLink,
  Edit3, Save, XCircle, Trash2, Award, Star, Check, Sparkles, Loader2
} from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import {
  MARKER_COLORS,
  MARKER_LABELS,
  VERIFICATION_COLORS,
  VERIFICATION_LABELS,
  getPharmacyMarkerColor,
  getZoneName,
  getOpenInAppleMapsUrl,
  formatDistance,
  haversineDistance,
  getPharmacyOperatingInfo,
  OPERATING_CATEGORY_CONFIG,
  parseOperatingHours,
} from '../utils/geoUtils';
import type { Pharmacy, HoursStatus, ContactStatus, VerificationStatus } from '../types';

const HOURS_OPTIONS: HoursStatus[] = ['VERIFIED_24_7', 'REPORTED_24_7', 'REGULAR_HOURS', 'UNKNOWN', 'CLOSED'];
const VERIFICATION_OPTIONS: VerificationStatus[] = ['VERIFIED', 'VERIFIED_PLUS', 'UNVERIFIED', 'NEEDS_REVIEW'];
const CONTACT_OPTIONS: ContactStatus[] = ['NOT_CONTACTED', 'CONTACTED', 'INTERESTED', 'REGISTERED', 'NOT_INTERESTED'];

const CONTACT_LABELS: Record<ContactStatus, string> = {
  NOT_CONTACTED: 'Not Contacted',
  CONTACTED: 'Contacted',
  INTERESTED: 'Interested',
  REGISTERED: 'Registered',
  NOT_INTERESTED: 'Not Interested',
};

const CONTACT_COLORS: Record<ContactStatus, string> = {
  NOT_CONTACTED: 'text-gis-muted',
  CONTACTED: 'text-blue-400',
  INTERESTED: 'text-yellow-400',
  REGISTERED: 'text-green-400',
  NOT_INTERESTED: 'text-red-400',
};

export function PharmacyDetail() {
  const {
    getSelectedPharmacy,
    selectPharmacy,
    updatePharmacy,
    removePharmacy,
    mapSettings,
    togglePharmacyCircle,
  } = usePharmacyStore();
  const pharmacy = getSelectedPharmacy();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Partial<Pharmacy>>({});
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isSyncingApple, setIsSyncingApple] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

  if (!pharmacy) return null;

  const handleSyncAppleMaps = async () => {
    if (!window.mapkit?.Search) return;
    setIsSyncingApple(true);
    setSyncStatus('Querying Apple Maps for live details…');

    try {
      const region = new window.mapkit.CoordinateRegion(
        new window.mapkit.Coordinate(pharmacy.lat, pharmacy.lng),
        new window.mapkit.CoordinateSpan(0.008, 0.008)
      );

      const search = new window.mapkit.Search({
        region,
        includePointsOfInterest: true,
        includeAddresses: false,
      });

      const q = `${pharmacy.name} Lahore`;
      search.search(q, (err: unknown, data: { places: mapkit.Place[] }) => {
        setIsSyncingApple(false);
        if (err || !data?.places || data.places.length === 0) {
          setSyncStatus('No exact match found on Apple Maps.');
          setTimeout(() => setSyncStatus(null), 3500);
          return;
        }

        const match = data.places.find((p) => {
          const d = haversineDistance(pharmacy.lat, pharmacy.lng, p.coordinate.latitude, p.coordinate.longitude);
          return d < 1.0;
        }) || data.places[0];

        const raw = match as unknown as {
          phoneNumber?: string;
          telephone?: string;
          hours?: string | string[];
          openingHours?: string | string[];
          _originalResult?: { id?: string; phoneNumber?: string; telephone?: string; hours?: string | string[] };
        };

        const realPhone = raw.phoneNumber || raw.telephone || raw._originalResult?.phoneNumber || raw._originalResult?.telephone;
        const rawHours = raw.hours || raw.openingHours || raw._originalResult?.hours;
        const realHours = Array.isArray(rawHours) ? rawHours.join(', ') : rawHours ? String(rawHours) : undefined;
        const placeId = raw._originalResult?.id;

        const updates: Partial<Pharmacy> = {};
        if (realPhone) updates.phone = realPhone;
        if (realHours) {
          updates.hoursRaw = realHours;
          const parsed = parseOperatingHours(realHours);
          updates.hoursStatus = parsed.hoursStatus;
          updates.operatingCategory = parsed.category;
          updates.dailyHoursDuration = parsed.dailyHoursDuration;
          updates.openTimeMinutes = parsed.openTimeMinutes;
          updates.closeTimeMinutes = parsed.closeTimeMinutes;
        }
        if (placeId) updates.appleMapPlaceId = placeId;

        if (Object.keys(updates).length > 0) {
          updatePharmacy(pharmacy.id, updates);
          setSyncStatus('✅ Real Apple Maps details updated!');
          try {
            fetch('http://localhost:3001/api/save-discovered-pharmacies', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ pharmacies: [{ ...pharmacy, ...updates }] }),
            }).catch(() => {});
          } catch {}
        } else {
          setSyncStatus('Apple Maps details are already up to date.');
        }

        setTimeout(() => setSyncStatus(null), 4000);
      });
    } catch {
      setIsSyncingApple(false);
      setSyncStatus('Apple Maps query failed.');
      setTimeout(() => setSyncStatus(null), 3000);
    }
  };

  const startEdit = () => {
    setDraft({
      phone: pharmacy.phone,
      hoursRaw: pharmacy.hoursRaw,
      hoursStatus: pharmacy.hoursStatus,
      contactStatus: pharmacy.contactStatus,
      notes: pharmacy.notes,
      verificationStatus: pharmacy.verificationStatus,
      isBestPharmacy: pharmacy.isBestPharmacy,
    });
    setEditing(true);
  };

  const saveEdit = () => {
    let updates = { ...draft };
    if (draft.hoursRaw || draft.hoursStatus) {
      const parsed = parseOperatingHours(draft.hoursRaw, draft.hoursStatus);
      updates = {
        ...updates,
        hoursStatus: parsed.hoursStatus,
        operatingCategory: parsed.category,
        dailyHoursDuration: parsed.dailyHoursDuration,
        openTimeMinutes: parsed.openTimeMinutes,
        closeTimeMinutes: parsed.closeTimeMinutes,
      };
    }
    updatePharmacy(pharmacy.id, updates);
    setEditing(false);
    setDraft({});
  };

  const cancelEdit = () => { setEditing(false); setDraft({}); };

  const handleDelete = () => {
    removePharmacy(pharmacy.id);
    selectPharmacy(null);
  };

  const markerColor = MARKER_COLORS[pharmacy.hoursStatus];

  return (
    <div className="absolute bottom-4 right-4 z-30 w-80 bg-gis-panel border border-gis-border rounded-xl shadow-2xl overflow-hidden">
      {/* Header strip */}
      <div className="px-4 py-3 flex items-start justify-between gap-2"
        style={{ borderLeft: `4px solid ${markerColor}` }}>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-gis-text leading-tight truncate">{pharmacy.name}</h3>
          <p className="text-xs text-gis-muted mt-0.5 leading-tight">{pharmacy.address}</p>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button onClick={startEdit} title="Edit"
            className="p-1 text-gis-muted hover:text-gis-accent rounded transition-colors">
            <Edit3 size={13} />
          </button>
          <button onClick={() => selectPharmacy(null)} title="Close"
            className="p-1 text-gis-muted hover:text-gis-text rounded transition-colors">
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="px-4 pb-4 space-y-3 max-h-[65vh] overflow-y-auto">
        {/* Status badges */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {pharmacy.isBestPharmacy && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/50 shadow-sm animate-pulse">
              <Star size={10} className="fill-amber-400 text-amber-400" />
              Best 24/7 Pharmacy
            </span>
          )}
          <Badge color={markerColor}>{MARKER_LABELS[pharmacy.hoursStatus]}</Badge>
          <Badge color={VERIFICATION_COLORS[pharmacy.verificationStatus] || '#6b7280'}>
            {VERIFICATION_LABELS[pharmacy.verificationStatus] || pharmacy.verificationStatus}
          </Badge>
          <Badge color={CONTACT_COLORS[pharmacy.contactStatus].replace('text-', '#').replace('gis-muted', '6b7280').replace('blue-400', '60a5fa').replace('yellow-400', 'facc15').replace('green-400', '4ade80').replace('red-400', 'f87171')}>
            {CONTACT_LABELS[pharmacy.contactStatus]}
          </Badge>
        </div>

        {/* Live Operating Status Card */}
        {(() => {
          const opInfo = getPharmacyOperatingInfo(pharmacy);
          const catConfig = OPERATING_CATEGORY_CONFIG[opInfo.category];
          return (
            <div className="rounded-xl border border-gis-border/80 bg-gis-bg/90 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Clock size={12} className="text-gis-muted" />
                  <span className="text-[11px] font-bold text-white">Live Operating Status</span>
                </div>
                <span className="text-[9px] text-gis-muted font-mono">PKT Time (UTC+5)</span>
              </div>

              {/* Status pill */}
              <div
                className={`flex items-center gap-2 p-2 rounded-lg border ${
                  opInfo.isOpenNow === true
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : opInfo.isOpenNow === false
                    ? 'bg-rose-500/10 border-rose-500/30'
                    : 'bg-gray-500/10 border-gray-500/30'
                }`}
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                    opInfo.isOpenNow === true
                      ? 'bg-emerald-400 animate-pulse'
                      : opInfo.isOpenNow === false
                      ? 'bg-rose-400'
                      : 'bg-gray-400'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-xs font-bold ${
                      opInfo.isOpenNow === true
                        ? 'text-emerald-400'
                        : opInfo.isOpenNow === false
                        ? 'text-rose-400'
                        : 'text-gray-300'
                    }`}
                  >
                    {opInfo.statusLabel}
                  </div>
                  <div className="text-[10px] text-gis-muted truncate">
                    {opInfo.detailText}
                  </div>
                </div>
              </div>

              {/* Tier & Timing details */}
              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                <div className="bg-gis-panel p-1.5 rounded border border-gis-border/50">
                  <span className="text-[9px] text-gis-muted block">Duration Tier</span>
                  <span className={`font-semibold text-[11px] block ${catConfig.textClass}`}>
                    {catConfig.shortLabel}
                  </span>
                  {opInfo.durationHours > 0 && (
                    <span className="text-[9px] text-gis-muted font-mono block">
                      ~{opInfo.durationHours} hrs daily
                    </span>
                  )}
                </div>
                <div className="bg-gis-panel p-1.5 rounded border border-gis-border/50">
                  <span className="text-[9px] text-gis-muted block">Schedule</span>
                  <span className="text-white font-medium text-[11px] block truncate" title={pharmacy.hoursRaw || 'Hours not listed'}>
                    {pharmacy.hoursRaw || 'Not published'}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Individual 1.5 km Coverage Circle Control & Internal Details */}
        {(() => {
          const isGlobalOn = mapSettings.showCoverageCircles && mapSettings.coverageCircleMode === 'all';
          const isIndividuallyOn = mapSettings.selectedPharmacyIds.has(pharmacy.id);
          const isCircleActive = isGlobalOn || isIndividuallyOn;
          return (
            <div className="rounded-lg border border-gis-border/80 bg-gis-bg/70 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold text-gis-text">
                  1.5 km Coverage Circle
                </div>
                <button
                  type="button"
                  onClick={() => togglePharmacyCircle(pharmacy.id)}
                  disabled={isGlobalOn}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
                    isCircleActive
                      ? 'bg-emerald-600/25 border-emerald-500/60 text-emerald-300 hover:bg-emerald-600/40'
                      : 'bg-gis-panel border-gis-border text-gis-muted hover:text-white hover:border-gis-accent'
                  } ${isGlobalOn ? 'opacity-60 cursor-not-allowed' : ''}`}
                  title={isGlobalOn ? 'All circles are enabled globally' : 'Toggle 1.5 km circle for this pharmacy'}
                >
                  {isGlobalOn ? 'Global ON' : isIndividuallyOn ? 'Circle: ON' : 'Circle: OFF'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                <div className="rounded bg-gis-panel/80 border border-gis-border/50 px-1.5 py-1">
                  <div className="text-gis-muted">Radius</div>
                  <div className="font-mono font-semibold text-white">1.5 km</div>
                </div>
                <div className="rounded bg-gis-panel/80 border border-gis-border/50 px-1.5 py-1">
                  <div className="text-gis-muted">Diameter</div>
                  <div className="font-mono font-semibold text-white">3.0 km</div>
                </div>
                <div className="rounded bg-gis-panel/80 border border-gis-border/50 px-1.5 py-1">
                  <div className="text-gis-muted">Area</div>
                  <div className="font-mono font-semibold text-emerald-300">~7.07 km²</div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Coordinates */}
        <InfoRow icon={<MapPin size={12} />} label="Coordinates">
          <span className="font-mono text-xs">{pharmacy.lat.toFixed(6)}, {pharmacy.lng.toFixed(6)}</span>
        </InfoRow>

        {/* Phone */}
        {editing ? (
          <label className="block">
            <span className="text-xs text-gis-muted">Phone</span>
            <input
              className="w-full bg-gis-bg border border-gis-border rounded px-2 py-1 text-xs text-gis-text mt-0.5 focus:border-gis-accent outline-none"
              value={draft.phone || ''}
              onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))}
              placeholder="+92-42-XXXXXXX"
            />
          </label>
        ) : pharmacy.phone ? (
          <InfoRow icon={<Phone size={12} />} label="Phone">
            <a href={`tel:${pharmacy.phone}`} className="text-gis-accent hover:underline text-xs">
              {pharmacy.phone}
            </a>
          </InfoRow>
        ) : (
          <InfoRow icon={<Phone size={12} />} label="Phone">
            <span className="text-gis-muted text-xs italic">Not available</span>
          </InfoRow>
        )}

        {/* Hours */}
        {editing ? (
          <div className="space-y-1.5">
            <label className="block">
              <span className="text-xs text-gis-muted">Hours Status</span>
              <select
                className="w-full bg-gis-bg border border-gis-border rounded px-2 py-1 text-xs text-gis-text mt-0.5 focus:border-gis-accent outline-none"
                value={draft.hoursStatus}
                onChange={(e) => setDraft((d) => ({ ...d, hoursStatus: e.target.value as HoursStatus }))}
              >
                {HOURS_OPTIONS.map((h) => <option key={h} value={h}>{MARKER_LABELS[h]}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-gis-muted">Hours (text)</span>
              <input
                className="w-full bg-gis-bg border border-gis-border rounded px-2 py-1 text-xs text-gis-text mt-0.5 focus:border-gis-accent outline-none"
                value={draft.hoursRaw || ''}
                onChange={(e) => setDraft((d) => ({ ...d, hoursRaw: e.target.value }))}
                placeholder="e.g. Mon-Sat 8am-10pm"
              />
            </label>
          </div>
        ) : (
          <InfoRow icon={<Clock size={12} />} label="Hours">
            <span className="text-xs" style={{ color: markerColor }}>
              {pharmacy.hoursRaw || MARKER_LABELS[pharmacy.hoursStatus]}
            </span>
          </InfoRow>
        )}

        {/* Verification Status & Stack Verified */}
        {editing ? (
          <div className="space-y-2 pt-1 border-t border-gis-border/50">
            <label className="block">
              <span className="text-xs text-gis-muted font-medium">Verification Tier</span>
              <select
                className="w-full bg-gis-bg border border-gis-border rounded px-2 py-1 text-xs text-gis-text mt-0.5 focus:border-gis-accent outline-none"
                value={draft.verificationStatus || 'UNVERIFIED'}
                onChange={(e) => setDraft((d) => ({ ...d, verificationStatus: e.target.value as VerificationStatus }))}
              >
                <option value="VERIFIED">✓ Verified (Green Pin)</option>
                <option value="VERIFIED_PLUS">★ Verified+ (Yellow Pin)</option>
                <option value="UNVERIFIED">Unverified (Standard Color)</option>
                <option value="NEEDS_REVIEW">Needs Review</option>
              </select>
            </label>

            {/* Best 24/7 Pharmacy Status */}
            <label className="flex items-center gap-2 cursor-pointer bg-gis-bg/60 p-2 rounded border border-gis-border/50 hover:border-amber-500/50 transition-colors">
              <input
                type="checkbox"
                checked={!!draft.isBestPharmacy}
                onChange={(e) => setDraft((d) => ({
                  ...d,
                  isBestPharmacy: e.target.checked,
                  // If marked as best 24/7, auto-suggest 24/7 hours
                  ...(e.target.checked ? { hoursStatus: 'VERIFIED_24_7' } : {}),
                }))}
                className="accent-amber-400"
              />
              <div className="text-xs">
                <span className="font-semibold text-amber-300 flex items-center gap-1">
                  <Star size={11} className="fill-amber-400 text-amber-400" />
                  Best Pharmacy (Top 24/7 Open)
                </span>
                <span className="text-[10px] text-gis-muted block">Mark this pharmacy as a prime 24/7 healthcare hub</span>
              </div>
            </label>
          </div>
        ) : (
          <div className="space-y-1">
            <InfoRow icon={<CheckCircle size={12} />} label="Verification">
              <span className="text-xs font-semibold flex items-center gap-1" style={{ color: VERIFICATION_COLORS[pharmacy.verificationStatus] || '#94a3b8' }}>
                {VERIFICATION_LABELS[pharmacy.verificationStatus] || pharmacy.verificationStatus}
              </span>
            </InfoRow>
            {pharmacy.isBestPharmacy && (
              <div className="text-[11px] text-amber-300 font-medium flex items-center gap-1.5 pl-6">
                <span>★ Flagged as Top 24/7 Best Pharmacy Hub</span>
              </div>
            )}
          </div>
        )}

        {/* Contact status */}
        {editing ? (
          <label className="block">
            <span className="text-xs text-gis-muted">Contact Status</span>
            <select
              className="w-full bg-gis-bg border border-gis-border rounded px-2 py-1 text-xs text-gis-text mt-0.5 focus:border-gis-accent outline-none"
              value={draft.contactStatus}
              onChange={(e) => setDraft((d) => ({ ...d, contactStatus: e.target.value as ContactStatus }))}
            >
              {CONTACT_OPTIONS.map((c) => <option key={c} value={c}>{CONTACT_LABELS[c]}</option>)}
            </select>
          </label>
        ) : (
          <InfoRow icon={<CheckCircle size={12} />} label="Contact">
            <span className={`text-xs ${CONTACT_COLORS[pharmacy.contactStatus]}`}>
              {CONTACT_LABELS[pharmacy.contactStatus]}
            </span>
          </InfoRow>
        )}

        {/* Notes */}
        {editing ? (
          <label className="block">
            <span className="text-xs text-gis-muted">Notes</span>
            <textarea
              rows={3}
              className="w-full bg-gis-bg border border-gis-border rounded px-2 py-1 text-xs text-gis-text mt-0.5 focus:border-gis-accent outline-none resize-none"
              value={draft.notes || ''}
              onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
              placeholder="Field notes…"
            />
          </label>
        ) : pharmacy.notes ? (
          <div className="bg-gis-bg border border-gis-border rounded p-2">
            <p className="text-xs text-gis-muted leading-relaxed">{pharmacy.notes}</p>
          </div>
        ) : null}

        {/* Meta */}
        <div className="border-t border-gis-border pt-2 space-y-0.5">
          <MetaRow label="Zone" value={getZoneName(pharmacy.zone)} />
          <MetaRow label="Source" value={pharmacy.dataSource.replace(/_/g, ' ')} />
          <MetaRow label="Discovered" value={new Date(pharmacy.discoveredAt).toLocaleDateString()} />
          <MetaRow label="Confidence" value={pharmacy.hoursConfidence.toUpperCase()} />
        </div>

        {/* Actions */}
        {editing ? (
          <div className="flex gap-2 pt-1">
            <button onClick={saveEdit}
              className="flex-1 flex items-center justify-center gap-1.5 bg-gis-accent hover:bg-blue-500 text-white rounded py-1.5 text-xs font-medium transition-colors">
              <Save size={12} /> Save
            </button>
            <button onClick={cancelEdit}
              className="flex-1 flex items-center justify-center gap-1.5 bg-gis-bg border border-gis-border hover:border-gis-muted text-gis-muted rounded py-1.5 text-xs transition-colors">
              <XCircle size={12} /> Cancel
            </button>
          </div>
        ) : (
          <div className="space-y-2 pt-1">
            {/* Sync Live Apple Maps Info Button */}
            <button
              type="button"
              onClick={handleSyncAppleMaps}
              disabled={isSyncingApple}
              className="w-full py-1.5 px-3 rounded-lg bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-300 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 disabled:opacity-50 cursor-pointer"
              title="Query Apple Maps live API to pull exact phone number, hours, and place ID"
            >
              {isSyncingApple ? (
                <Loader2 size={13} className="animate-spin text-cyan-400" />
              ) : (
                <Sparkles size={13} className="text-cyan-400" />
              )}
              <span>{isSyncingApple ? 'Fetching Apple Maps…' : 'Sync Live Apple Maps Info'}</span>
            </button>
            {syncStatus && (
              <p className="text-[10px] text-center text-cyan-300 font-medium animate-pulse">
                {syncStatus}
              </p>
            )}

            <div className="flex gap-2">
              <a
                href={getOpenInAppleMapsUrl(pharmacy.lat, pharmacy.lng, pharmacy.name, pharmacy.appleMapPlaceId, pharmacy.address)}
                target="_blank" rel="noopener noreferrer"
                className="flex-1 flex items-center justify-center gap-1.5 bg-gis-bg border border-gis-border hover:border-gis-accent text-gis-muted hover:text-gis-accent rounded py-1.5 text-xs transition-colors"
                title="Open official Apple Maps place card in new tab"
              >
                <ExternalLink size={12} /> Open in Apple Maps
              </a>
              {showDeleteConfirm ? (
                <div className="flex gap-1">
                  <button onClick={handleDelete}
                    className="px-2 py-1.5 bg-red-700 hover:bg-red-600 text-white rounded text-xs transition-colors">
                    Confirm Delete
                  </button>
                  <button onClick={() => setShowDeleteConfirm(false)}
                    className="px-2 py-1.5 bg-gis-bg border border-gis-border text-gis-muted rounded text-xs transition-colors">
                    Cancel
                  </button>
                </div>
              ) : (
                <button onClick={() => setShowDeleteConfirm(true)}
                  className="p-1.5 text-gis-muted hover:text-gis-red rounded border border-gis-border hover:border-gis-red transition-colors">
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Badge({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border"
      style={{ color, borderColor: color + '55', background: color + '22' }}>
      {children}
    </span>
  );
}

function InfoRow({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <span className="text-gis-muted mt-0.5 flex-shrink-0">{icon}</span>
      <div className="min-w-0">
        <span className="text-[10px] text-gis-muted uppercase tracking-wide block">{label}</span>
        {children}
      </div>
    </div>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-[10px] text-gis-muted">{label}</span>
      <span className="text-[10px] text-gis-text font-mono">{value}</span>
    </div>
  );
}
