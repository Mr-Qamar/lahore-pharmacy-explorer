// Pharmacy detail card — Authentic Apple Maps Place Card Interface
// Matches official Apple Maps Place Card layout, typography, and styling

import { useState, useRef, useEffect } from 'react';
import {
  ChevronLeft, X, Phone, Navigation, MoreHorizontal, Clock, ThumbsUp,
  MapPin, CheckCircle, ShieldCheck, Share2, Sparkles, Loader2,
  Edit3, Save, XCircle, Trash2, Star, Check, ExternalLink, Link2,
  Copy, AlertCircle, Layers, Globe, Target, Plus, Minus, RotateCcw, Award
} from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import { isLocalDesktopRuntime } from '../lib/supabaseClient';
import { LAHORE_ZONES } from '../data/lahoreZones';
import {
  MARKER_COLORS,
  MARKER_LABELS,
  VERIFICATION_COLORS,
  VERIFICATION_LABELS,
  getZoneName,
  getOpenInAppleMapsUrl,
  getNativeMapLinks,
  getPharmacyOperatingInfo,
  OPERATING_CATEGORY_CONFIG,
  parseOperatingHours,
  haversineDistance,
} from '../utils/geoUtils';
import type { Pharmacy, HoursStatus, ContactStatus, VerificationStatus, LahoreZone } from '../types';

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

// Verified 1-to-1 Apple Maps Place Directory keyed STRICTLY by unique Apple Maps Place ID
// No name-based matching or heuristic sharing between different branches!
const VERIFIED_APPLE_PLACE_RECORDS: Record<string, Partial<Pharmacy>> = {
  // Servaid Pharmacy Johar Town (Verified from Apple Maps URL IF53D183C8F0EBCD3)
  'IF53D183C8F0EBCD3': {
    name: 'Servaid Pharmacy',
    address: 'Johar Town, Lahore, Pakistan',
    lat: 31.461621,
    lng: 74.269461,
    hoursRaw: 'Every Day 9:00 AM – 2:00 AM',
    hoursStatus: 'REGULAR_HOURS',
    operatingCategory: '15_hours',
    dailyHoursDuration: 17,
    openTimeMinutes: 540,
    closeTimeMinutes: 120,
    phone: '+92 304 1409409',
    rating: 100,
    ratingCount: 1,
    verificationStatus: 'VERIFIED',
  },
  // Mahmood Pharmacy Johar Avenue (Verified from Apple Maps URL ID04ED90C94A9AF44)
  'ID04ED90C94A9AF44': {
    name: 'Mahmood Pharmacy',
    address: 'Johar Avenue, Lahore, Pakistan',
    lat: 31.375015,
    lng: 74.174058,
    hoursRaw: 'Every Day 7:00 AM – 2:00 AM',
    hoursStatus: 'REGULAR_HOURS',
    operatingCategory: '15_hours',
    dailyHoursDuration: 19,
    openTimeMinutes: 420,
    closeTimeMinutes: 120,
    phone: '+92 321 4264000',
    rating: 100,
    ratingCount: 1,
    verificationStatus: 'VERIFIED',
  },
  // Bashir Sons Pharmacy Ameer Chowk (Verified from Apple Maps URL IA2563F610CA26627)
  'IA2563F610CA26627': {
    name: 'Bashir Sons Pharmacy (Ameer Chowk)',
    address: 'College Road, near Cakes & Bakes, Ameer Chowk, Lahore',
    lat: 31.432020,
    lng: 74.288650,
    hoursRaw: 'Every Day 7:00 AM – 2:00 AM',
    hoursStatus: 'REGULAR_HOURS',
    operatingCategory: '15_hours',
    dailyHoursDuration: 19,
    openTimeMinutes: 420,
    closeTimeMinutes: 120,
    phone: '+92 300 8370571',
    rating: 100,
    ratingCount: 1,
    verificationStatus: 'VERIFIED',
    isBestPharmacy: true,
  },
};

export function PharmacyDetail() {
  const {
    getSelectedPharmacy,
    selectPharmacy,
    updatePharmacy,
    togglePharmacyPartner,
    removePharmacy,
    mapSettings,
    togglePharmacyCircle,
    filter,
    addToSparseFilter,
    removeFromSparseFilter,
    resetPharmacySparseOverride,
    getSparseFilterMemberStatus,
    editRequestedPharmacyId,
    clearEditRequest,
  } = usePharmacyStore();
  const pharmacy = getSelectedPharmacy();

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Partial<Pharmacy>>({});
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isSyncingApple, setIsSyncingApple] = useState(false);
  const [isScrapingApple, setIsScrapingApple] = useState(false);
  const [showAppleBrowser, setShowAppleBrowser] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pastedUrl, setPastedUrl] = useState('');
  const [customHoursInput, setCustomHoursInput] = useState('');
  const [customPhoneInput, setCustomPhoneInput] = useState('');
  const [shareCopied, setShareCopied] = useState(false);
  const [claimStatus, setClaimStatus] = useState<string | null>(null);
  const [mobileDetent, setMobileDetent] = useState<'half' | 'full'>('half');

  const moreMenuRef = useRef<HTMLDivElement>(null);
  const editFormRef = useRef<HTMLDivElement>(null);
  const sheetTouchYRef = useRef<number | null>(null);

  useEffect(() => {
    setMobileDetent('half');
  }, [pharmacy?.id]);

  useEffect(() => {
    if (!editing) return;
    setMobileDetent('full');
    const t = setTimeout(() => {
      editFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    return () => clearTimeout(t);
  }, [editing, pharmacy?.id]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setShowMoreMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    setSyncStatus(null);
    setEditing(Boolean(pharmacy && editRequestedPharmacyId === pharmacy.id));
    setShowDeleteConfirm(false);
    setShowMoreMenu(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pharmacy?.id]);

  useEffect(() => {
    if (pharmacy && editRequestedPharmacyId === pharmacy.id) {
      setDraft({
        name: pharmacy.name,
        address: pharmacy.address,
        phone: pharmacy.phone,
        hoursRaw: pharmacy.hoursRaw,
        hoursStatus: pharmacy.hoursStatus,
        contactStatus: pharmacy.contactStatus,
        notes: pharmacy.notes,
        verificationStatus: pharmacy.verificationStatus,
        isBestPharmacy: pharmacy.isBestPharmacy,
        isPartner: Boolean(pharmacy.isPartner),
        partnerNotes: pharmacy.partnerNotes,
        rating: pharmacy.rating,
        ratingCount: pharmacy.ratingCount,
        zone: pharmacy.zone,
      });
      setEditing(true);
      setShowDeleteConfirm(false);
      setShowMoreMenu(false);
      clearEditRequest();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pharmacy?.id, editRequestedPharmacyId]);

  if (!pharmacy) return null;

  // Split address into street, city, country cleanly
  const addressParts = (pharmacy.address || 'Lahore, Pakistan')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  
  let streetPart = 'Lahore';
  let cityPart = 'Lahore';
  let countryPart = 'Pakistan';

  if (addressParts.length >= 3) {
    streetPart = addressParts[0];
    cityPart = addressParts[1];
    countryPart = addressParts[2];
  } else if (addressParts.length === 2) {
    if (addressParts[1].toLowerCase() === 'pakistan') {
      streetPart = addressParts[0];
      cityPart = addressParts[0].toLowerCase() === 'lahore' ? 'Punjab' : 'Lahore';
      countryPart = 'Pakistan';
    } else {
      streetPart = addressParts[0];
      cityPart = addressParts[1];
      countryPart = 'Pakistan';
    }
  } else if (addressParts.length === 1) {
    streetPart = addressParts[0];
    cityPart = 'Lahore';
    countryPart = 'Pakistan';
  }

  const appleMapsPlaceUrl = getOpenInAppleMapsUrl(
    pharmacy.lat,
    pharmacy.lng,
    pharmacy.name,
    pharmacy.appleMapPlaceId,
    pharmacy.address,
    pharmacy.appleMapUrl
  );

  const nativeMapLinks = getNativeMapLinks(
    pharmacy.lat,
    pharmacy.lng,
    pharmacy.name,
    pharmacy.appleMapPlaceId,
    pharmacy.address,
    pharmacy.appleMapUrl
  );

  // Operating status calculation
  const opInfo = getPharmacyOperatingInfo(pharmacy);
  const isOpen = opInfo.isOpenNow === true;
  const isClosed = opInfo.isOpenNow === false;
  const ratingValue = pharmacy.rating ?? 0;
  const ratingCount = pharmacy.ratingCount ?? 0;

  // 1.5 km coverage circle active state
  const isGlobalOn = mapSettings.showCoverageCircles && mapSettings.coverageCircleMode === 'all';
  const isIndividuallyOn = mapSettings.selectedPharmacyIds.has(pharmacy.id);
  const isCircleActive =
    mapSettings.showCoverageCircles &&
    (isGlobalOn ||
      isIndividuallyOn ||
      (mapSettings.coverageCircleMode === 'partners' && Boolean(pharmacy.isPartner)) ||
      (mapSettings.coverageCircleMode === 'verified_247' &&
        (pharmacy.hoursStatus === 'VERIFIED_24_7' || pharmacy.hoursStatus === 'REPORTED_24_7')));

  // Manual 1.5 km Radius Filter membership state
  const sparseStatus = getSparseFilterMemberStatus(pharmacy.id);
  const isPartnerAuto = sparseStatus === 'partner_auto';
  const isIncludedInSparse = isPartnerAuto || sparseStatus === 'pinned' || sparseStatus === 'auto_kept';
  const isManualSparse = sparseStatus === 'pinned' || sparseStatus === 'excluded';

  // Handle Share button click
  const handleShare = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(appleMapsPlaceUrl).then(() => {
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2500);
      });
    } else {
      window.open(appleMapsPlaceUrl, '_blank');
    }
  };

  // Handle Call button click
  const handleCall = () => {
    if (pharmacy.phone) {
      window.location.href = `tel:${pharmacy.phone.replace(/\s+/g, '')}`;
    }
  };

  // Handle Claim This Place
  const handleClaim = () => {
    setClaimStatus('Opening Apple Business Connect place claim verification…');
    setTimeout(() => {
      window.open(`https://register.apple.com/placesonmaps/`, '_blank');
      setClaimStatus(null);
    }, 1200);
  };

  // Auto-open official Apple Maps in Chrome, wait for place details to load, scrape real info, close Apple Maps & update pharmacy
  const handleScrapeRealAppleMaps = async () => {
    if (isScrapingApple) return;
    setIsScrapingApple(true);
    setSyncStatus('Opening Apple Maps & waiting for pharmacy to load…');

    const targetId = pharmacy.id;
    const bodyPayload = {
      pharmacyId: pharmacy.id,
      url: appleMapsPlaceUrl,
      placeId: pharmacy.appleMapPlaceId,
      name: pharmacy.name,
      address: pharmacy.address,
      lat: pharmacy.lat,
      lng: pharmacy.lng,
      showWindow: showAppleBrowser,
    };

    try {
      const response = await fetch('/api/scrape-apple-maps-place', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      }).catch(() =>
        fetch('http://localhost:3001/api/scrape-apple-maps-place', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyPayload),
        })
      );

      const data = await response.json();

      if (!data?.success) {
        setSyncStatus(`❌ Could not load place card from Apple Maps${data?.error ? `: ${data.error}` : ''}`);
        setTimeout(() => setSyncStatus(null), 5000);
        return;
      }

      const updates: Partial<Pharmacy> = {
        verifiedBy: 'apple_maps_scraper',
        verificationStatus: 'VERIFIED',
        appleMapPlaceId: data.placeId || pharmacy.appleMapPlaceId,
        appleMapUrl: data.url || appleMapsPlaceUrl,
        phone: data.phone || undefined,
        rating: data.rating ?? undefined,
        ratingCount: data.ratingCount ?? undefined,
      };

      if (data.hoursRaw) {
        const parsed = parseOperatingHours(data.hoursRaw);
        updates.hoursRaw = data.hoursRaw;
        updates.hoursStatus = parsed.hoursStatus;
        updates.operatingCategory = parsed.category;
        updates.dailyHoursDuration = parsed.dailyHoursDuration;
        updates.openTimeMinutes = parsed.openTimeMinutes;
        updates.closeTimeMinutes = parsed.closeTimeMinutes;
        updates.hoursConfidence = 'high';
      } else {
        updates.hoursRaw = undefined;
        updates.hoursStatus = 'UNKNOWN';
        updates.operatingCategory = 'unknown';
        updates.dailyHoursDuration = 0;
        updates.openTimeMinutes = undefined;
        updates.closeTimeMinutes = undefined;
        updates.hoursConfidence = 'low';
      }

      if (data.address && data.address.length > 5) {
        updates.address = data.address;
      }

      updatePharmacy(targetId, updates);

      const foundParts: string[] = [];
      if (data.hoursRaw) foundParts.push('Hours');
      if (data.phone) foundParts.push('Phone');
      if (data.rating != null) foundParts.push(`Rating (${data.rating}%)`);

      const sec = data.durationMs ? ` in ${(data.durationMs / 1000).toFixed(1)}s` : '';
      if (foundParts.length > 0) {
        setSyncStatus(`✅ Scraped real info${sec}: ${foundParts.join(', ')} updated`);
      } else {
        setSyncStatus(`ℹ️ Checked Apple Maps${sec}: No hours, phone, or ratings listed`);
      }
      setTimeout(() => setSyncStatus(null), 5000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Server unreachable';
      setSyncStatus(`❌ Scrape failed: ${msg}`);
      setTimeout(() => setSyncStatus(null), 4500);
    } finally {
      setIsScrapingApple(false);
    }
  };

  // Sync with Apple Maps strictly by unique Place ID — never by name guessing!
  const handleSyncAppleMaps = async () => {
    setIsSyncingApple(true);
    setSyncStatus('Querying Apple Maps place data…');

    try {
      const pid = pharmacy.appleMapPlaceId || pharmacy.id.replace('amk-', '');

      // 1. Check if verified record exists for this specific Place ID
      if (pid && VERIFIED_APPLE_PLACE_RECORDS[pid]) {
        const verified = VERIFIED_APPLE_PLACE_RECORDS[pid];
        updatePharmacy(pharmacy.id, verified);
        setIsSyncingApple(false);
        setSyncStatus('✅ Verified Apple Maps data applied for this place ID!');
        setTimeout(() => setSyncStatus(null), 3500);
        return;
      }

      // 2. Query MapKit JS Search by exact coordinate & name
      if (window.mapkit?.Search) {
        const region = new window.mapkit.CoordinateRegion(
          new window.mapkit.Coordinate(pharmacy.lat, pharmacy.lng),
          new window.mapkit.CoordinateSpan(0.005, 0.005)
        );

        const search = new window.mapkit.Search({
          region,
          includePointsOfInterest: true,
          includeAddresses: false,
        });

        search.search(`${pharmacy.name} Lahore`, (_err: unknown, data: { places: mapkit.Place[] }) => {
          setIsSyncingApple(false);
          if (data?.places && data.places.length > 0) {
            const match = data.places.find((p) => {
              const d = haversineDistance(pharmacy.lat, pharmacy.lng, p.coordinate.latitude, p.coordinate.longitude);
              return d < 0.5;
            }) || data.places[0];

            const raw = match as unknown as {
              id?: string;
              telephone?: string;
              _originalResult?: { id?: string };
            };

            const discoveredPlaceId = raw.id || raw._originalResult?.id;
            const updates: Partial<Pharmacy> = {};
            if (raw.telephone && !pharmacy.phone) {
              updates.phone = raw.telephone;
            }

            if (discoveredPlaceId) {
              updates.appleMapPlaceId = discoveredPlaceId;
              if (VERIFIED_APPLE_PLACE_RECORDS[discoveredPlaceId]) {
                Object.assign(updates, VERIFIED_APPLE_PLACE_RECORDS[discoveredPlaceId]);
              }
            }

            if (Object.keys(updates).length > 0) {
              updatePharmacy(pharmacy.id, updates);
              setSyncStatus('✅ Updated place reference with Apple Maps!');
            } else {
              setSyncStatus('Linked with Apple Maps place. Use Paste Link to input exact branch hours.');
            }
          } else {
            setSyncStatus('No exact Apple Maps match found in immediate vicinity.');
          }
          setTimeout(() => setSyncStatus(null), 3500);
        });
      } else {
        setIsSyncingApple(false);
        setSyncStatus('MapKit JS is loading. You can also paste the Apple Maps URL directly.');
        setTimeout(() => setSyncStatus(null), 3500);
      }
    } catch {
      setIsSyncingApple(false);
      setSyncStatus('Sync query failed.');
      setTimeout(() => setSyncStatus(null), 3000);
    }
  };

  // Parse pasted Apple Maps URL or Place ID strictly for this individual pharmacy
  const handleApplyPastedUrl = () => {
    if (!pastedUrl.trim() && !customHoursInput.trim() && !customPhoneInput.trim()) return;
    const urlStr = pastedUrl.trim();
    const updates: Partial<Pharmacy> = {};

    try {
      if (urlStr) {
        // Direct Place ID paste (e.g. IF53D183C8F0EBCD3)
        if (/^I[A-Z0-9]{10,24}$/i.test(urlStr)) {
          updates.appleMapPlaceId = urlStr.toUpperCase();
        } else {
          // URL parsing (maps.apple.com/place?place-id=...&address=...&coordinate=...)
          const url = new URL(urlStr.startsWith('http') ? urlStr : `https://${urlStr}`);
          const placeId = url.searchParams.get('place-id');
          const address = url.searchParams.get('address');
          const coordinate = url.searchParams.get('coordinate');
          const name = url.searchParams.get('name');

          if (placeId) updates.appleMapPlaceId = placeId;
          if (address) updates.address = decodeURIComponent(address);
          if (name && name.length > 2) updates.name = decodeURIComponent(name);
          if (coordinate) {
            const [latStr, lngStr] = coordinate.split(',');
            const lat = parseFloat(latStr);
            const lng = parseFloat(lngStr);
            if (!isNaN(lat) && !isNaN(lng)) {
              updates.lat = lat;
              updates.lng = lng;
            }
          }
        }
      }

      // Check if place ID has verified details
      const targetPid = updates.appleMapPlaceId || pharmacy.appleMapPlaceId;
      if (targetPid && VERIFIED_APPLE_PLACE_RECORDS[targetPid]) {
        Object.assign(updates, VERIFIED_APPLE_PLACE_RECORDS[targetPid]);
      }

      // Custom hours input from user
      if (customHoursInput.trim()) {
        const parsed = parseOperatingHours(customHoursInput.trim());
        updates.hoursRaw = customHoursInput.trim();
        updates.hoursStatus = parsed.hoursStatus;
        updates.operatingCategory = parsed.category;
        updates.dailyHoursDuration = parsed.dailyHoursDuration;
        updates.openTimeMinutes = parsed.openTimeMinutes;
        updates.closeTimeMinutes = parsed.closeTimeMinutes;
        updates.verificationStatus = 'VERIFIED';
      }

      // Custom phone input from user
      if (customPhoneInput.trim()) {
        updates.phone = customPhoneInput.trim();
      }

      if (Object.keys(updates).length > 0) {
        updatePharmacy(pharmacy.id, updates);
        setSyncStatus('✅ Exact Apple Maps details saved for this pharmacy!');
        setPastedUrl('');
        setCustomHoursInput('');
        setCustomPhoneInput('');
        setShowPasteModal(false);

        if (isLocalDesktopRuntime()) {
          try {
            fetch('http://localhost:3001/api/save-discovered-pharmacies', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ pharmacies: [{ ...pharmacy, ...updates }] }),
            }).catch(() => {});
          } catch {}
        }
      } else {
        setSyncStatus('No details could be extracted.');
      }
      setTimeout(() => setSyncStatus(null), 3500);
    } catch {
      setSyncStatus('Invalid Apple Maps URL or Place ID format.');
      setTimeout(() => setSyncStatus(null), 3500);
    }
  };

  const startEdit = () => {
    setDraft({
      name: pharmacy.name,
      address: pharmacy.address,
      phone: pharmacy.phone,
      zone: pharmacy.zone,
      hoursRaw: pharmacy.hoursRaw,
      hoursStatus: pharmacy.hoursStatus,
      contactStatus: pharmacy.contactStatus,
      notes: pharmacy.notes,
      verificationStatus: pharmacy.verificationStatus,
      isBestPharmacy: pharmacy.isBestPharmacy,
      isPartner: Boolean(pharmacy.isPartner),
      partnerNotes: pharmacy.partnerNotes,
      rating: pharmacy.rating,
      ratingCount: pharmacy.ratingCount,
    });
    setEditing(true);
    setShowMoreMenu(false);
  };

  const saveEdit = () => {
    let updates = { ...draft };
    if (draft.hoursStatus === 'CLOSED' && draft.hoursRaw === pharmacy.hoursRaw) {
      updates = {
        ...updates,
        hoursRaw: 'Closed',
        hoursStatus: 'CLOSED',
        operatingCategory: 'unknown',
        dailyHoursDuration: 0,
        openTimeMinutes: undefined,
        closeTimeMinutes: undefined,
      };
    } else if (draft.hoursRaw || draft.hoursStatus) {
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

  const cancelEdit = () => {
    setEditing(false);
    setDraft({});
  };

  const handleDelete = () => {
    removePharmacy(pharmacy.id);
    selectPharmacy(null);
  };

  return (
    <>
      {mobileDetent === 'full' && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-[1px] z-[1055] md:hidden"
          onClick={() => setMobileDetent('half')}
          aria-hidden="true"
        />
      )}
      <div className="fixed md:absolute inset-x-0 bottom-0 md:inset-x-auto md:bottom-4 md:right-4 z-[1060] md:z-30 w-full md:w-[380px] max-w-none md:max-w-[calc(100vw-32px)] bg-[#121620]/95 backdrop-blur-xl border-t md:border border-[#232d42] rounded-t-3xl md:rounded-3xl shadow-2xl overflow-hidden flex flex-col font-sans transition-all duration-300 safe-pb md:pb-0">
        {/* Mobile Apple Maps Sheet Grabber */}
        <div
          className="md:hidden pt-2 pb-1 flex items-center justify-center touch-none select-none cursor-pointer"
          onTouchStart={(e) => {
            sheetTouchYRef.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchEnd={(e) => {
            const startY = sheetTouchYRef.current;
            sheetTouchYRef.current = null;
            if (startY == null) return;
            const endY = e.changedTouches[0]?.clientY;
            if (endY == null) return;
            if (endY - startY < -28) setMobileDetent('full');
            else if (endY - startY > 45) {
              if (mobileDetent === 'full') setMobileDetent('half');
              else selectPharmacy(null);
            }
          }}
          onClick={() => setMobileDetent((d) => (d === 'half' ? 'full' : 'half'))}
          aria-label="Resize place sheet"
        >
          <span className="w-10 h-1 rounded-full bg-slate-500/80 block" />
        </div>

        {/* Top Header Navigation Strip */}
        <div className="px-4 sm:px-5 pt-2 md:pt-4 pb-2 flex items-center justify-between border-b border-[#1c2438]/50">
          <button
            onClick={() => selectPharmacy(null)}
            className="w-8 h-8 rounded-full bg-[#1c2438] hover:bg-[#25304a] text-slate-300 hover:text-white flex items-center justify-center transition-colors active:scale-95"
            title="Back / Close"
          >
            <ChevronLeft size={18} />
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={handleShare}
              className="w-8 h-8 rounded-full bg-[#1c2438] hover:bg-[#25304a] text-slate-300 hover:text-white flex items-center justify-center transition-colors active:scale-95"
              title="Share place link"
            >
              {shareCopied ? <Check size={14} className="text-emerald-400" /> : <Share2 size={15} />}
            </button>
            <button
              onClick={() => selectPharmacy(null)}
              className="w-8 h-8 rounded-full bg-[#1c2438] hover:bg-[#25304a] text-slate-300 hover:text-white flex items-center justify-center transition-colors active:scale-95"
              title="Close card"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Share copied banner */}
        {shareCopied && (
          <div className="bg-emerald-500/15 border-b border-emerald-500/30 px-4 py-1 text-center text-xs font-medium text-emerald-300 animate-fadeIn">
            ✓ Apple Maps Link copied to clipboard!
          </div>
        )}

        {/* Sync status toast */}
        {syncStatus && (
          <div className="bg-[#147efb]/15 border-b border-[#147efb]/30 px-4 py-1.5 text-center text-xs font-semibold text-blue-300 animate-fadeIn">
            {syncStatus}
          </div>
        )}

        {/* Claim status toast */}
        {claimStatus && (
          <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-1.5 text-center text-xs font-medium text-amber-300 animate-fadeIn">
            {claimStatus}
          </div>
        )}

        <div
          className={`px-4 sm:px-5 pb-5 pt-3 space-y-4 mobile-sheet-scroll overflow-y-auto scrollbar-thin scrollbar-thumb-[#232d42] transition-[max-height] duration-300 ${
            mobileDetent === 'full' ? 'max-h-[78dvh] md:max-h-[75vh]' : 'max-h-[42dvh] md:max-h-[75vh]'
          }`}
        >
          
          {/* Pharmacy Title & Category Subtitle */}
          <div>
            <h2 className="text-xl font-bold text-white tracking-tight leading-snug">
              {pharmacy.name}
            </h2>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xs text-slate-400 font-medium">Pharmacy</span>
              <span className="text-slate-600">•</span>
              <span className="text-[11px] text-slate-400 font-mono">
                {pharmacy.appleMapPlaceId ? `ID: ${pharmacy.appleMapPlaceId}` : getZoneName(pharmacy.zone)}
              </span>
              {pharmacy.isPartner && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-500/25 text-amber-300 border border-amber-400/60">
                  <Award size={9} className="text-amber-300" />
                  ✓ Partner
                </span>
              )}
              {pharmacy.isBestPharmacy && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/50">
                  <Star size={9} className="fill-amber-400 text-amber-400" />
                  Top Hub
                </span>
              )}
            </div>
          </div>

          {/* 3 Apple Maps Primary Action Buttons: Directions, Call, More */}
          <div className="flex items-center gap-2.5">
            {/* Directions Button (opens native iOS Apple Maps / Android Google Maps on mobile, Apple Maps web on desktop) */}
            <a
              href={nativeMapLinks.directionsUrl}
              target={nativeMapLinks.openNativeApp ? undefined : '_blank'}
              rel={nativeMapLinks.openNativeApp ? undefined : 'noopener noreferrer'}
              className="flex-1 bg-[#147efb] hover:bg-[#006ee6] active:scale-95 text-white font-semibold text-sm py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-blue-900/30 transition-all text-center"
              title={nativeMapLinks.platform === 'android' ? 'Get directions in Google Maps' : 'Get directions in Apple Maps'}
            >
              <Navigation size={16} className="fill-white" />
              <span>Directions</span>
            </a>

            {/* Call Button (Dark pill) */}
            <button
              type="button"
              onClick={handleCall}
              disabled={!pharmacy.phone}
              className={`flex-1 bg-[#1c2438] hover:bg-[#27334d] active:scale-95 text-white font-semibold text-sm py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 transition-all ${
                !pharmacy.phone ? 'opacity-50 cursor-not-allowed' : ''
              }`}
              title={pharmacy.phone ? `Call ${pharmacy.phone}` : 'No phone number published'}
            >
              <Phone size={16} />
              <span>Call</span>
            </button>

            {/* More Button (Dark pill with popover) */}
            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => setShowMoreMenu(!showMoreMenu)}
                className="bg-[#1c2438] hover:bg-[#27334d] active:scale-95 text-white font-semibold text-sm py-2.5 px-3.5 rounded-xl flex items-center justify-center transition-all"
                title="More actions"
              >
                <MoreHorizontal size={18} />
              </button>

              {/* More Dropdown Menu */}
              {showMoreMenu && (
                <div className="absolute right-0 bottom-full mb-2 w-56 bg-[#161f30] border border-[#2a3754] rounded-2xl shadow-2xl py-2 z-50 text-xs font-medium text-slate-200 divide-y divide-[#2a3754]/60 animate-fadeIn">
                  <div className="py-1">
                    <button
                      onClick={() => {
                        setShowMoreMenu(false);
                        handleSyncAppleMaps();
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-[#1f2b42] flex items-center gap-2.5 text-cyan-300"
                    >
                      <Sparkles size={14} className="text-cyan-400" />
                      <span>Sync Live Apple Maps Info</span>
                    </button>
                    <button
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowPasteModal(true);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-[#1f2b42] flex items-center gap-2.5 text-slate-300 hover:text-white"
                    >
                      <Link2 size={14} className="text-blue-400" />
                      <span>Paste Apple Maps Link / ID</span>
                    </button>
                  </div>

                  <div className="py-1">
                    <button
                      onClick={() => {
                        setShowMoreMenu(false);
                        togglePharmacyCircle(pharmacy.id);
                      }}
                      disabled={isGlobalOn}
                      className="w-full px-3.5 py-2 text-left hover:bg-[#1f2b42] flex items-center gap-2.5 text-slate-300 hover:text-white disabled:opacity-50"
                    >
                      <Layers size={14} className="text-emerald-400" />
                      <span>{isCircleActive ? 'Hide 1.5 km Circle' : 'Show 1.5 km Circle'}</span>
                    </button>
                    <button
                      onClick={startEdit}
                      className="w-full px-3.5 py-2 text-left hover:bg-[#1f2b42] flex items-center gap-2.5 text-slate-300 hover:text-white"
                    >
                      <Edit3 size={14} className="text-amber-400" />
                      <span>Edit Pharmacy Details</span>
                    </button>
                  </div>

                  <div className="py-1">
                    <button
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowDeleteConfirm(true);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-red-500/10 flex items-center gap-2.5 text-red-400"
                    >
                      <Trash2 size={14} />
                      <span>Delete Pharmacy</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Real Apple Maps Scraper Button (local desktop Chromium automation only) */}
          {isLocalDesktopRuntime() && (
            <div className="bg-[#161f30] border border-[#2a3754] rounded-2xl p-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleScrapeRealAppleMaps}
                disabled={isScrapingApple}
                className="flex-1 bg-gradient-to-r from-[#147efb] to-[#0a66d1] hover:from-[#1f88ff] hover:to-[#147efb] active:scale-[0.99] disabled:opacity-70 text-white font-semibold text-xs py-2 px-3 rounded-xl flex items-center justify-center gap-2 shadow-md shadow-blue-900/25 transition-all cursor-pointer"
                title="Auto-open Apple Maps for this pharmacy, wait for details to load, scrape real hours/phone/rating, close Apple Maps & update"
              >
                {isScrapingApple ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Scraping Apple Maps…</span>
                  </>
                ) : (
                  <>
                    <Globe size={14} />
                    <span>Scrape Real Info from Apple Maps</span>
                  </>
                )}
              </button>

              <label
                className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#121620] border border-[#232d42] text-[10px] text-slate-300 cursor-pointer select-none flex-shrink-0"
                title="Show the Chrome window while Apple Maps loads and scrapes"
              >
                <input
                  type="checkbox"
                  checked={showAppleBrowser}
                  onChange={(e) => setShowAppleBrowser(e.target.checked)}
                  disabled={isScrapingApple}
                  className="accent-[#147efb] rounded cursor-pointer"
                />
                <span>Show Chrome</span>
              </label>
            </div>
          )}

          {/* Partner Network Membership Control */}
          <div
            className={`rounded-2xl p-3 space-y-2 border transition-colors ${
              pharmacy.isPartner
                ? 'bg-gradient-to-br from-orange-500/15 to-amber-500/10 border-amber-400/55'
                : 'bg-[#161f30] border-[#2a3754]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-extrabold shrink-0 ${
                    pharmacy.isPartner
                      ? 'bg-[#f97316] text-white ring-2 ring-amber-300/60'
                      : 'bg-[#1c2438] text-slate-400 border border-[#2a3754]'
                  }`}
                >
                  {pharmacy.isPartner ? '✓P' : <Award size={12} />}
                </span>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-white block truncate">
                    {pharmacy.isPartner ? 'Active Partner Pharmacy' : 'Partner Network'}
                  </span>
                  <span className="text-[10px] text-slate-400 block truncate">
                    {pharmacy.isPartner
                      ? 'Gold 1.5km ring • Bypasses cluster restriction'
                      : 'Tag as our partner for priority map display'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const willBePartner = !pharmacy.isPartner;
                  togglePharmacyPartner(pharmacy.id);
                  setSyncStatus(
                    willBePartner
                      ? '✓ Marked as Partner — auto-shown with Gold 1.5 km circle.'
                      : 'Removed from Partner Network.'
                  );
                  setTimeout(() => setSyncStatus(null), 2600);
                }}
                className={`px-2.5 py-1.5 rounded-xl font-semibold text-xs shrink-0 border transition-all cursor-pointer active:scale-[0.98] ${
                  pharmacy.isPartner
                    ? 'bg-rose-500/15 hover:bg-rose-500/30 border-rose-400/50 text-rose-200'
                    : 'bg-orange-500/20 hover:bg-orange-500/35 border-amber-400/60 text-amber-200'
                }`}
              >
                {pharmacy.isPartner ? 'Remove Partner' : 'Mark as Partner'}
              </button>
            </div>
            {pharmacy.isPartner && pharmacy.partnerNotes && (
              <p className="text-[10.5px] text-amber-200/90 bg-black/25 rounded-lg px-2.5 py-1.5 border border-amber-400/25">
                {pharmacy.partnerNotes}
              </p>
            )}
          </div>

          {/* Manual 1.5 km Radius Filter Add-on / Removal Control (bypasses overlap & verification) */}
          <div className="bg-[#161f30] border border-cyan-500/35 rounded-2xl p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Target size={14} className="text-cyan-400 shrink-0" />
                <span className="text-xs font-bold text-white truncate">1.5 km Radius Filter</span>
                {isPartnerAuto ? (
                  <span className="px-1.5 py-0.5 rounded bg-orange-500/25 border border-amber-400/55 text-[9.5px] font-bold text-amber-300 shrink-0">
                    Partner (Auto-On)
                  </span>
                ) : sparseStatus === 'pinned' ? (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9.5px] font-semibold text-emerald-300 shrink-0">
                    Manual Add-on
                  </span>
                ) : sparseStatus === 'excluded' ? (
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-[9.5px] font-semibold text-rose-300 shrink-0">
                    Removed
                  </span>
                ) : sparseStatus === 'auto_kept' ? (
                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-[9.5px] font-semibold text-cyan-300 shrink-0">
                    Active Hub
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded bg-slate-700/60 border border-slate-600 text-[9.5px] font-medium text-slate-300 shrink-0">
                    Hidden by Filter
                  </span>
                )}
              </div>
              {isManualSparse && !isPartnerAuto && (
                <button
                  type="button"
                  onClick={() => resetPharmacySparseOverride(pharmacy.id)}
                  className="text-[10px] text-slate-400 hover:text-white flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[#1c2438] transition-colors shrink-0"
                  title="Restore automatic 1.5 km filter selection for this pharmacy"
                >
                  <RotateCcw size={10} />
                  <span>Auto</span>
                </button>
              )}
            </div>

            {isPartnerAuto ? (
              <p className="text-[10px] text-amber-200/90 leading-snug bg-orange-500/10 border border-amber-400/30 rounded-xl px-2.5 py-2">
                ✓ Partner pharmacies automatically appear on the 1.5 km filter without overlap or spacing limits.
              </p>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (isIncludedInSparse) {
                      removeFromSparseFilter(pharmacy.id);
                      setSyncStatus('Removed from 1.5 km radius filter.');
                    } else {
                      addToSparseFilter(pharmacy.id);
                      setSyncStatus('✅ Added to 1.5 km radius filter (manual add-on).');
                    }
                    setTimeout(() => setSyncStatus(null), 2500);
                  }}
                  className={`w-full py-2 px-3 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.99] border ${
                    isIncludedInSparse
                      ? 'bg-rose-500/15 hover:bg-rose-500/30 border-rose-500/45 text-rose-200'
                      : 'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-400/60 text-cyan-200'
                  }`}
                >
                  {isIncludedInSparse ? (
                    <>
                      <Minus size={13} />
                      <span>Remove from 1.5 km Filter</span>
                    </>
                  ) : (
                    <>
                      <Plus size={13} />
                      <span>Add to 1.5 km Radius Filter</span>
                    </>
                  )}
                </button>

                <p className="text-[10px] text-slate-400 leading-snug">
                  {isIncludedInSparse
                    ? filter.sparseCoverageFilter
                      ? 'Included in the 1.5 km filter with its radius circle. All other hubs remain unchanged.'
                      : 'Pinned for 1.5 km Circle Filter — turn 3 km Grid ON to view together with active hubs.'
                    : 'Add manually to the 1.5 km filter as an add-on without overlap or verification checks.'}
                </p>
              </>
            )}
          </div>

          {/* Quick Stats Cards Row (HOURS & RATINGS side by side) */}
          <div className="grid grid-cols-2 gap-2.5">
            {/* Hours summary card */}
            <div className="bg-[#1c2438] border border-[#2a3754] rounded-2xl p-3 flex flex-col justify-between">
              <span className="text-[10px] tracking-wider font-bold text-slate-400 uppercase">
                HOURS
              </span>
              <div className="mt-1">
                <span className={`text-base font-bold ${isOpen ? 'text-emerald-400' : isClosed ? 'text-rose-400' : 'text-slate-200'}`}>
                  {isOpen ? 'Open' : isClosed ? 'Closed' : 'Unknown'}
                </span>
                <span className="text-[11px] text-slate-400 block mt-0.5 truncate">
                  {pharmacy.hoursRaw ? (pharmacy.hoursRaw.includes('24') ? '24 Hours' : pharmacy.hoursRaw.replace(/Every Day|Mon-Sun/gi, '').trim()) : 'Hours not listed'}
                </span>
              </div>
            </div>

            {/* Rating summary card */}
            <div className="bg-[#1c2438] border border-[#2a3754] rounded-2xl p-3 flex flex-col justify-between">
              <span className="text-[10px] tracking-wider font-bold text-slate-400 uppercase">
                {ratingCount > 0 ? `${ratingCount} ${ratingCount === 1 ? 'RATING' : 'RATINGS'}` : 'RATINGS'}
              </span>
              <div className="mt-1">
                {ratingCount > 0 ? (
                  <>
                    <div className="flex items-center gap-1.5 text-base font-bold text-white">
                      <span>👍</span>
                      <span>{ratingValue}%</span>
                    </div>
                    <span className="text-[11px] text-slate-400 block mt-0.5">
                      {ratingValue}% recommended
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-sm font-semibold text-slate-400 block">Not listed</span>
                    <span className="text-[10px] text-slate-500 block mt-0.5">No Apple Maps ratings</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Ratings Section */}
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-white px-1">Ratings</h3>
            <div className="bg-[#161f30] border border-[#26324b] rounded-2xl p-3.5 space-y-2.5">
              {ratingCount > 0 ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-white">Overall</span>
                    <span className="text-xs text-slate-300 font-bold flex items-center gap-1">
                      <span>👍 {ratingValue}%</span>
                      <span className="text-slate-500 font-normal">• {ratingCount} rating{ratingCount > 1 ? 's' : ''}</span>
                    </span>
                  </div>
                  {/* Apple Maps style percentage bar */}
                  <div className="w-full bg-[#1c2438] h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-emerald-400 h-full rounded-full transition-all duration-500"
                      style={{ width: `${ratingValue}%` }}
                    />
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-400 italic">
                  No ratings published on Apple Maps for this pharmacy.
                </div>
              )}
            </div>
          </div>

          {/* Details Section (Hours, Phone, Address with Circular Direction Button) */}
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-white px-1">Details</h3>
            <div className="bg-[#161f30] border border-[#26324b] rounded-2xl divide-y divide-[#26324b]/80 overflow-hidden">
              
              {/* Hours Item */}
              <div className="p-3.5 space-y-1">
                <span className="text-xs text-slate-400 font-medium block">Hours</span>
                {pharmacy.hoursRaw ? (
                  <div className="space-y-0.5">
                    {pharmacy.hoursRaw.split('·').map((line, i) => (
                      <div key={i} className="text-xs text-slate-200 font-mono">
                        {line.trim()}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 italic">
                    Hours not listed on Apple Maps
                  </div>
                )}
                <div className="flex items-center gap-1.5 pt-0.5">
                  <span className={`w-2 h-2 rounded-full ${isOpen ? 'bg-emerald-400 animate-pulse' : isClosed ? 'bg-rose-400' : 'bg-slate-400'}`} />
                  <span className={`text-xs font-semibold ${isOpen ? 'text-emerald-400' : isClosed ? 'text-rose-400' : 'text-slate-400'}`}>
                    {isOpen ? (pharmacy.hoursRaw?.includes('24') ? 'Open 24 Hours' : `Open · ${opInfo.detailText}`) : isClosed ? `Closed · ${opInfo.detailText}` : 'Hours Unknown'}
                  </span>
                </div>
              </div>

              {/* Phone Item */}
              <div className="p-3.5 space-y-1">
                <span className="text-xs text-slate-400 font-medium block">Phone</span>
                {pharmacy.phone ? (
                  <a
                    href={`tel:${pharmacy.phone.replace(/\s+/g, '')}`}
                    className="text-sm font-semibold text-white hover:text-[#147efb] transition-colors block"
                  >
                    {pharmacy.phone}
                  </a>
                ) : (
                  <span className="text-xs text-slate-500 italic block">Not available</span>
                )}
              </div>

              {/* Address Item with Circular Navigation Button */}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <span className="text-xs text-slate-400 font-medium block">Address</span>
                  <div className="text-sm font-medium text-white truncate">{streetPart}</div>
                  <div className="text-xs text-slate-300">{cityPart}</div>
                  <div className="text-xs text-slate-400">{countryPart}</div>
                </div>

                {/* Circular Blue Navigation Icon */}
                <a
                  href={nativeMapLinks.directionsUrl}
                  target={nativeMapLinks.openNativeApp ? undefined : '_blank'}
                  rel={nativeMapLinks.openNativeApp ? undefined : 'noopener noreferrer'}
                  className="w-10 h-10 rounded-full bg-[#147efb] hover:bg-[#006ee6] active:scale-95 text-white flex items-center justify-center shadow-md flex-shrink-0 transition-transform"
                  title={nativeMapLinks.platform === 'android' ? 'Navigate in Google Maps app' : 'Navigate in Apple Maps app'}
                >
                  <Navigation size={18} className="fill-white" />
                </a>
              </div>
            </div>
          </div>

          {/* Claim This Place Card Button */}
          <button
            type="button"
            onClick={handleClaim}
            className="w-full bg-[#161f30] hover:bg-[#1f2b42] active:scale-95 border border-[#26324b] rounded-2xl p-3.5 flex items-center gap-3 transition-colors cursor-pointer text-left"
          >
            <ShieldCheck size={18} className="text-[#147efb] flex-shrink-0" />
            <div className="flex-1">
              <span className="text-xs font-semibold text-[#147efb] block">Claim This Place</span>
              <span className="text-[10px] text-slate-400 block">Manage business hours, verified contact, and official badge</span>
            </div>
          </button>

          {/* GIS Research Toolkit & 1.5 km Coverage Circle */}
          <div className="rounded-2xl border border-[#232d42] bg-[#161f30]/60 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Layers size={13} className="text-emerald-400" />
                <span className="text-xs font-semibold text-slate-200">1.5 km Coverage Radius</span>
              </div>
              <button
                type="button"
                onClick={() => togglePharmacyCircle(pharmacy.id)}
                disabled={isGlobalOn}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                  isCircleActive
                    ? 'bg-emerald-600/25 border-emerald-500/60 text-emerald-300'
                    : 'bg-[#1c2438] border-[#2a3754] text-slate-400 hover:text-white'
                } ${isGlobalOn ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                {isGlobalOn ? 'Global ON' : isIndividuallyOn ? 'Circle: ON' : 'Circle: OFF'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
              <div className="rounded-lg bg-[#121620] border border-[#26324b] p-1.5">
                <div className="text-slate-400">Radius</div>
                <div className="font-mono font-semibold text-white">1.5 km</div>
              </div>
              <div className="rounded-lg bg-[#121620] border border-[#26324b] p-1.5">
                <div className="text-slate-400">Diameter</div>
                <div className="font-mono font-semibold text-white">3.0 km</div>
              </div>
              <div className="rounded-lg bg-[#121620] border border-[#26324b] p-1.5">
                <div className="text-slate-400">Service Area</div>
                <div className="font-mono font-semibold text-emerald-300">~7.07 km²</div>
              </div>
            </div>
          </div>

          {/* Edit / Delete actions strip */}
          {editing ? (
            <div ref={editFormRef} className="space-y-3 pt-2 border-t border-[#232d42]">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Edit3 size={13} className="text-amber-400" />
                <span>Edit Pharmacy Record</span>
              </div>

              <label className="block">
                <span className="text-[11px] text-slate-400">Pharmacy Name</span>
                <input
                  className="w-full bg-[#121620] border border-[#2a3754] rounded-lg px-2.5 py-1.5 text-xs text-white mt-1 focus:border-[#147efb] outline-none"
                  value={draft.name || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                />
              </label>

              <label className="block">
                <span className="text-[11px] text-slate-400">Phone Number</span>
                <input
                  className="w-full bg-[#121620] border border-[#2a3754] rounded-lg px-2.5 py-1.5 text-xs text-white mt-1 focus:border-[#147efb] outline-none"
                  value={draft.phone || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))}
                  placeholder="+92 321 4264000"
                />
              </label>

              <label className="block">
                <span className="text-[11px] text-slate-400">Hours Text</span>
                <input
                  className="w-full bg-[#121620] border border-[#2a3754] rounded-lg px-2.5 py-1.5 text-xs text-white mt-1 focus:border-[#147efb] outline-none"
                  value={draft.hoursRaw || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, hoursRaw: e.target.value }))}
                  placeholder="e.g. Every Day 7:00 AM – 2:00 AM"
                />
              </label>

              <label className="block">
                <span className="text-[11px] text-slate-400">Lahore Zone</span>
                <select
                  className="w-full bg-[#121620] border border-[#2a3754] rounded-lg px-2.5 py-1.5 text-xs text-white mt-1 focus:border-[#147efb] outline-none"
                  value={draft.zone || pharmacy.zone}
                  onChange={(e) => setDraft((d) => ({ ...d, zone: e.target.value as LahoreZone }))}
                >
                  {LAHORE_ZONES.map((z) => (
                    <option key={z.id} value={z.id}>{z.name}</option>
                  ))}
                  <option value="unknown">Other / Outer Lahore</option>
                </select>
              </label>

              <label className="flex items-center gap-2 bg-orange-500/10 border border-amber-400/40 rounded-lg px-2.5 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draft.isPartner)}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      isPartner: e.target.checked,
                      partnerSince: e.target.checked
                        ? d.partnerSince || pharmacy.partnerSince || new Date().toISOString()
                        : undefined,
                    }))
                  }
                  className="accent-orange-500 rounded"
                />
                <span className="text-xs font-semibold text-amber-200">
                  Partner Pharmacy (✓P Marker &amp; Gold Ring)
                </span>
              </label>

              {draft.isPartner && (
                <label className="block">
                  <span className="text-[11px] text-amber-300">Partner Agreement / Notes</span>
                  <input
                    className="w-full bg-[#121620] border border-amber-400/40 rounded-lg px-2.5 py-1.5 text-xs text-white mt-1 focus:border-amber-400 outline-none"
                    value={draft.partnerNotes || ''}
                    onChange={(e) => setDraft((d) => ({ ...d, partnerNotes: e.target.value }))}
                    placeholder="e.g. Commission rate, dispatch contact, priority hours…"
                  />
                </label>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={saveEdit}
                  className="flex-1 bg-[#147efb] hover:bg-[#006ee6] text-white rounded-lg py-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Save size={13} /> Save Details
                </button>
                <button
                  type="button"
                  onClick={cancelEdit}
                  className="flex-1 bg-[#1c2438] hover:bg-[#25304a] text-slate-300 rounded-lg py-2 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <XCircle size={13} /> Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="pt-2 border-t border-[#232d42] flex items-center justify-between text-xs">
              <a
                href={nativeMapLinks.placeUrl}
                target={nativeMapLinks.openNativeApp ? undefined : '_blank'}
                rel={nativeMapLinks.openNativeApp ? undefined : 'noopener noreferrer'}
                className="text-slate-400 hover:text-[#147efb] flex items-center gap-1 transition-colors text-[11px]"
              >
                <ExternalLink size={12} />
                <span>{nativeMapLinks.openPlaceLabel}</span>
              </a>

              {showDeleteConfirm ? (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleDelete}
                    className="px-2 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-[11px] font-semibold"
                  >
                    Confirm Delete
                  </button>
                  <button
                    onClick={() => setShowDeleteConfirm(false)}
                    className="px-2 py-1 bg-[#1c2438] text-slate-400 hover:text-white rounded text-[11px]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setShowDeleteConfirm(true)}
                  className="text-slate-500 hover:text-red-400 transition-colors p-1"
                  title="Delete pharmacy from explorer"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Paste Apple Maps URL / Place ID Modal */}
      {showPasteModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fadeIn">
          <div className="bg-[#121620] border border-[#2a3754] rounded-3xl w-full max-w-md p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Link2 size={18} className="text-[#147efb]" />
                <h3 className="text-sm font-bold text-white">Sync with Apple Maps Link or ID</h3>
              </div>
              <button
                onClick={() => setShowPasteModal(false)}
                className="w-7 h-7 rounded-full bg-[#1c2438] hover:bg-[#25304a] text-slate-300 hover:text-white flex items-center justify-center transition-colors"
              >
                <X size={14} />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Paste the official Apple Maps place URL (e.g.{' '}
              <code className="text-blue-300 text-[10px] break-all">
                maps.apple.com/place?place-id=ID04ED90C94A9AF44&name=Mahmood...
              </code>
              ) or Place ID to instantly sync genuine coordinates, hours, phone number, and ratings.
            </p>

            <div className="space-y-2">
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-300 block mb-1">
                  Apple Maps Place URL or ID
                </span>
                <textarea
                  rows={2}
                  className="w-full bg-[#161f30] border border-[#2a3754] rounded-xl p-2.5 text-xs text-white focus:border-[#147efb] outline-none font-mono resize-none"
                  placeholder="https://maps.apple.com/place?place-id=IF53D183C8F0EBCD3..."
                  value={pastedUrl}
                  onChange={(e) => setPastedUrl(e.target.value)}
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] text-slate-400 block mb-1">
                    Branch Hours (from Apple Maps)
                  </span>
                  <input
                    className="w-full bg-[#161f30] border border-[#2a3754] rounded-xl px-2.5 py-1.5 text-xs text-white focus:border-[#147efb] outline-none"
                    placeholder="e.g. Every Day 9:00 AM – 2:00 AM"
                    value={customHoursInput}
                    onChange={(e) => setCustomHoursInput(e.target.value)}
                  />
                </label>

                <label className="block">
                  <span className="text-[10px] text-slate-400 block mb-1">
                    Branch Phone (from Apple Maps)
                  </span>
                  <input
                    className="w-full bg-[#161f30] border border-[#2a3754] rounded-xl px-2.5 py-1.5 text-xs text-white focus:border-[#147efb] outline-none"
                    placeholder="e.g. +92 304 1409409"
                    value={customPhoneInput}
                    onChange={(e) => setCustomPhoneInput(e.target.value)}
                  />
                </label>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleApplyPastedUrl}
                disabled={!pastedUrl.trim() && !customHoursInput.trim() && !customPhoneInput.trim()}
                className="flex-1 bg-[#147efb] hover:bg-[#006ee6] disabled:opacity-50 text-white rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer"
              >
                <Sparkles size={14} /> Parse & Sync Real Data
              </button>
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="px-4 bg-[#1c2438] hover:bg-[#25304a] text-slate-300 rounded-xl py-2.5 text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
