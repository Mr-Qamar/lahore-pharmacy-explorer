import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import type {
  ContactStatus,
  DataSource,
  HoursStatus,
  LahoreZone,
  OperatingCategory,
  Pharmacy,
} from '../types';
import { enrichPharmacyWithOperatingHours } from '../utils/geoUtils';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabasePublishableKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

/**
 * Returns true only when the app is served from local dev desktop (`localhost` / `127.0.0.1`),
 * where the local Express + Puppeteer server (`server/index.js`) is available.
 */
export function isLocalDesktopRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

/**
 * Maps a short login username (such as "admin") to its Supabase Auth email address.
 */
export function usernameToAdminEmail(username: string): string {
  const clean = username.trim().toLowerCase();
  if (!clean) return '';
  if (clean.includes('@')) return clean;
  return `${clean}@lahorepharmacy.app`;
}

export interface DbPharmacyRow {
  id: string;
  apple_map_place_id: string | null;
  apple_map_url: string | null;
  name: string;
  address: string;
  lat: number;
  lng: number;
  phone: string | null;
  website: string | null;
  rating: number | null;
  rating_count: number | null;
  hours_status: HoursStatus;
  hours_raw: string | null;
  hours_confidence: 'high' | 'medium' | 'low';
  operating_category: OperatingCategory;
  daily_hours_duration: number;
  open_time_minutes: number | null;
  close_time_minutes: number | null;
  verification_status: Pharmacy['verificationStatus'];
  verified_by: string | null;
  verified_at: string | null;
  data_source: DataSource;
  discovered_at: string;
  last_updated: string;
  contact_status: ContactStatus;
  notes: string | null;
  field_team_notes: string | null;
  zone: LahoreZone;
  is_partner: boolean;
  partner_since: string | null;
  partner_notes: string | null;
  is_best_pharmacy: boolean;
  is_recently_added: boolean;
}

export function rowToPharmacy(row: DbPharmacyRow): Pharmacy {
  return enrichPharmacyWithOperatingHours({
    id: row.id,
    appleMapPlaceId: row.apple_map_place_id ?? undefined,
    appleMapUrl: row.apple_map_url ?? undefined,
    name: row.name,
    address: row.address || 'Lahore',
    lat: Number(row.lat),
    lng: Number(row.lng),
    phone: row.phone ?? undefined,
    website: row.website ?? undefined,
    rating: row.rating != null ? Number(row.rating) : undefined,
    ratingCount: row.rating_count != null ? Number(row.rating_count) : undefined,
    hoursStatus: row.hours_status || 'UNKNOWN',
    hoursRaw: row.hours_raw ?? undefined,
    hoursConfidence: row.hours_confidence || 'low',
    operatingCategory: row.operating_category || 'unknown',
    dailyHoursDuration: row.daily_hours_duration != null ? Number(row.daily_hours_duration) : 0,
    openTimeMinutes: row.open_time_minutes != null ? Number(row.open_time_minutes) : undefined,
    closeTimeMinutes: row.close_time_minutes != null ? Number(row.close_time_minutes) : undefined,
    verificationStatus: row.verification_status || 'UNVERIFIED',
    verifiedBy: row.verified_by ?? undefined,
    verifiedAt: row.verified_at ?? undefined,
    dataSource: row.data_source || 'APPLE_MAPS_POI',
    discoveredAt: row.discovered_at || new Date().toISOString(),
    lastUpdated: row.last_updated || new Date().toISOString(),
    contactStatus: row.contact_status || 'NOT_CONTACTED',
    notes: row.notes ?? undefined,
    fieldTeamNotes: row.field_team_notes ?? undefined,
    zone: (row.zone || 'unknown') as LahoreZone,
    isPartner: Boolean(row.is_partner),
    partnerSince: row.partner_since ?? undefined,
    partnerNotes: row.partner_notes ?? undefined,
    isBestPharmacy: Boolean(row.is_best_pharmacy),
    isRecentlyAdded: Boolean(row.is_recently_added),
  });
}

export function pharmacyToRow(p: Pharmacy): DbPharmacyRow {
  return {
    id: p.id,
    apple_map_place_id: p.appleMapPlaceId || null,
    apple_map_url: p.appleMapUrl || null,
    name: p.name,
    address: p.address || 'Lahore',
    lat: p.lat,
    lng: p.lng,
    phone: p.phone || null,
    website: p.website || null,
    rating: p.rating ?? null,
    rating_count: p.ratingCount ?? null,
    hours_status: p.hoursStatus || 'UNKNOWN',
    hours_raw: p.hoursRaw || null,
    hours_confidence: p.hoursConfidence || 'low',
    operating_category: p.operatingCategory || 'unknown',
    daily_hours_duration: p.dailyHoursDuration ?? 0,
    open_time_minutes: p.openTimeMinutes ?? null,
    close_time_minutes: p.closeTimeMinutes ?? null,
    verification_status: p.verificationStatus || 'UNVERIFIED',
    verified_by: p.verifiedBy || null,
    verified_at: p.verifiedAt || null,
    data_source: p.dataSource || 'APPLE_MAPS_POI',
    discovered_at: p.discoveredAt || new Date().toISOString(),
    last_updated: p.lastUpdated || new Date().toISOString(),
    contact_status: p.contactStatus || 'NOT_CONTACTED',
    notes: p.notes || null,
    field_team_notes: p.fieldTeamNotes || null,
    zone: p.zone || 'unknown',
    is_partner: Boolean(p.isPartner),
    partner_since: p.partnerSince || null,
    partner_notes: p.partnerNotes || null,
    is_best_pharmacy: Boolean(p.isBestPharmacy),
    is_recently_added: Boolean(p.isRecentlyAdded),
  };
}

/**
 * Fetches all pharmacies from Supabase in 1,000-row pages so PostgREST's
 * default 1,000-row cap never truncates the 1,600+ pharmacy dataset.
 */
export async function fetchAllPharmaciesFromSupabase(): Promise<Pharmacy[]> {
  if (!supabase) return [];
  const pageSize = 1000;
  let offset = 0;
  const all: Pharmacy[] = [];

  while (true) {
    const { data, error } = await supabase
      .from('pharmacies')
      .select('*')
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw error;
    }
    const batch = (data as DbPharmacyRow[] | null) || [];
    for (const row of batch) {
      all.push(rowToPharmacy(row));
    }
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return all;
}

export async function upsertPharmaciesInSupabase(items: Pharmacy[]): Promise<void> {
  if (!supabase || items.length === 0) return;
  const rows = items.map(pharmacyToRow);
  const chunkSize = 200;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const { error } = await supabase
      .from('pharmacies')
      .upsert(rows.slice(i, i + chunkSize), { onConflict: 'id' });
    if (error) {
      console.warn('Supabase upsert warning:', error.message);
    }
  }
}

export async function deletePharmaciesInSupabase(ids: string[]): Promise<void> {
  if (!supabase || ids.length === 0) return;
  const { error } = await supabase.from('pharmacies').delete().in('id', ids);
  if (error) {
    console.warn('Supabase delete warning:', error.message);
  }
}

export async function fetchAppSettingsFromSupabase(): Promise<{
  sparsePinnedIds: string[];
  sparseExcludedIds: string[];
} | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('app_settings')
    .select('sparse_pinned_ids, sparse_excluded_ids')
    .eq('id', 'global')
    .maybeSingle();

  if (error || !data) return null;
  return {
    sparsePinnedIds: Array.isArray(data.sparse_pinned_ids) ? data.sparse_pinned_ids : [],
    sparseExcludedIds: Array.isArray(data.sparse_excluded_ids) ? data.sparse_excluded_ids : [],
  };
}

export async function saveSparseOverridesInSupabase(
  sparsePinnedIds: string[],
  sparseExcludedIds: string[]
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('app_settings').upsert(
    {
      id: 'global',
      sparse_pinned_ids: sparsePinnedIds,
      sparse_excluded_ids: sparseExcludedIds,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  if (error) {
    console.warn('Supabase settings save warning:', error.message);
  }
}

export async function fetchMapkitTokenFromSupabase(): Promise<{
  token: string | null;
  mode: 'live' | 'demo';
  message?: string;
}> {
  if (!supabase) {
    return { token: null, mode: 'demo', message: 'Supabase not configured' };
  }

  let { data: sessionData } = await supabase.auth.getSession();
  let session = sessionData.session;
  const nowSec = Math.floor(Date.now() / 1000);

  if (!session?.access_token || (session.expires_at ?? 0) <= nowSec + 60) {
    const refreshed = await supabase.auth.refreshSession();
    session = refreshed.data.session ?? session;
  }

  let accessToken = session?.access_token;
  if (!accessToken) {
    return { token: null, mode: 'demo', message: 'Not authenticated' };
  }

  const callEdgeToken = (jwt: string) =>
    fetch(`${supabaseUrl}/functions/v1/map-token`, {
      method: 'POST',
      headers: {
        apikey: supabasePublishableKey,
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
    });

  let res = await callEdgeToken(accessToken);
  if (res.status === 401 || res.status === 403) {
    const refreshed = await supabase.auth.refreshSession();
    const freshJwt = refreshed.data.session?.access_token;
    if (freshJwt) {
      res = await callEdgeToken(freshJwt);
    }
  }

  if (!res.ok) {
    return { token: null, mode: 'demo', message: `MapKit token HTTP ${res.status}` };
  }
  return res.json();
}

export function subscribeToSupabaseRealtime(callbacks: {
  onPharmacyUpsert: (pharmacy: Pharmacy) => void;
  onPharmacyDelete: (id: string) => void;
  onSettingsUpdate: (sparsePinnedIds: string[], sparseExcludedIds: string[]) => void;
}): () => void {
  if (!supabase) return () => {};

  const channel: RealtimeChannel = supabase
    .channel('lahore-pharmacy-sync')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'pharmacies' },
      (payload) => {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          if (payload.new && typeof (payload.new as DbPharmacyRow).id === 'string') {
            callbacks.onPharmacyUpsert(rowToPharmacy(payload.new as DbPharmacyRow));
          }
        } else if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string } | null)?.id;
          if (oldId) callbacks.onPharmacyDelete(oldId);
        }
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'app_settings', filter: 'id=eq.global' },
      (payload) => {
        const rec = payload.new as {
          sparse_pinned_ids?: string[];
          sparse_excluded_ids?: string[];
        } | null;
        if (rec) {
          callbacks.onSettingsUpdate(
            Array.isArray(rec.sparse_pinned_ids) ? rec.sparse_pinned_ids : [],
            Array.isArray(rec.sparse_excluded_ids) ? rec.sparse_excluded_ids : []
          );
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
