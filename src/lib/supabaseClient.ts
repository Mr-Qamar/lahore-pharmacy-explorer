import { Account, Client, Functions, Query, TablesDB } from 'appwrite';
import type { Pharmacy } from '../types';

const appwriteEndpoint =
  (import.meta.env.VITE_APPWRITE_ENDPOINT as string | undefined)?.trim() ||
  'https://sgp.cloud.appwrite.io/v1';
const appwriteProjectId =
  (import.meta.env.VITE_APPWRITE_PROJECT_ID as string | undefined)?.trim() ||
  '6b12a374002d2d1af9e5';

const DB_ID = 'lahore_pharmacy_db';
const PHARMACIES_TABLE = 'pharmacies';
const SETTINGS_TABLE = 'app_settings';

export const isSupabaseConfigured = Boolean(appwriteEndpoint && appwriteProjectId);

export const appwriteClient = new Client()
  .setEndpoint(appwriteEndpoint)
  .setProject(appwriteProjectId);

export const appwriteAccount = new Account(appwriteClient);
export const appwriteTablesDB = new TablesDB(appwriteClient);
export const appwriteFunctions = new Functions(appwriteClient);

/** Kept for compatibility with existing imports; null because Appwrite is active. */
export const supabase = null;

/**
 * True only when running the Vite dev server locally on a computer.
 * Production builds (Firebase Hosting / GitHub Pages) return false.
 */
export function isLocalDesktopRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return import.meta.env.DEV && (host === 'localhost' || host === '127.0.0.1');
}

export function usernameToAdminEmail(username: string): string {
  const clean = username.trim().toLowerCase();
  if (!clean) return '';
  if (clean.includes('@')) return clean;
  return `${clean}@lahorepharmacy.app`;
}

function toRowId(id: string): string {
  return String(id).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 36);
}

function parsePharmacyRow(row: Record<string, unknown>): Pharmacy | null {
  try {
    const raw = row.payload;
    if (typeof raw === 'string') {
      return JSON.parse(raw) as Pharmacy;
    }
    if (raw && typeof raw === 'object') {
      return raw as Pharmacy;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Fetches all pharmacies from Appwrite TablesDB in 500-row pages.
 */
export async function fetchAllPharmaciesFromSupabase(): Promise<Pharmacy[]> {
  if (!isSupabaseConfigured) return [];
  const pageSize = 500;
  let offset = 0;
  const all: Pharmacy[] = [];

  while (true) {
    const res = await appwriteTablesDB.listRows({
      databaseId: DB_ID,
      tableId: PHARMACIES_TABLE,
      queries: [Query.limit(pageSize), Query.offset(offset)],
    });
    const rows = (res.rows || []) as unknown as Array<Record<string, unknown>>;
    for (const row of rows) {
      const p = parsePharmacyRow(row);
      if (p) all.push(p);
    }
    if (rows.length < pageSize) break;
    offset += pageSize;
  }

  return all;
}

export async function upsertPharmaciesInSupabase(items: Pharmacy[]): Promise<void> {
  if (!isSupabaseConfigured || items.length === 0) return;
  const chunkSize = 20;
  for (let i = 0; i < items.length; i += chunkSize) {
    const slice = items.slice(i, i + chunkSize);
    await Promise.all(
      slice.map((p) =>
        appwriteTablesDB
          .upsertRow({
            databaseId: DB_ID,
            tableId: PHARMACIES_TABLE,
            rowId: toRowId(p.id),
            data: {
              payload: JSON.stringify(p),
              zone: p.zone,
              isPartner: Boolean(p.isPartner),
            },
          })
          .catch((err: unknown) => {
            console.warn('Appwrite upsert warning:', err);
          })
      )
    );
  }
}

export async function deletePharmaciesInSupabase(ids: string[]): Promise<void> {
  if (!isSupabaseConfigured || ids.length === 0) return;
  const chunkSize = 20;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const slice = ids.slice(i, i + chunkSize);
    await Promise.all(
      slice.map((id) =>
        appwriteTablesDB
          .deleteRow({
            databaseId: DB_ID,
            tableId: PHARMACIES_TABLE,
            rowId: toRowId(id),
          })
          .catch((err: unknown) => {
            console.warn('Appwrite delete warning:', err);
          })
      )
    );
  }
}

export async function fetchAppSettingsFromSupabase(): Promise<{
  sparsePinnedIds: string[];
  sparseExcludedIds: string[];
} | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const row = (await appwriteTablesDB.getRow({
      databaseId: DB_ID,
      tableId: SETTINGS_TABLE,
      rowId: 'global',
    })) as unknown as Record<string, unknown>;

    const pinned =
      typeof row.sparsePinnedIds === 'string'
        ? JSON.parse(row.sparsePinnedIds)
        : row.sparsePinnedIds;
    const excluded =
      typeof row.sparseExcludedIds === 'string'
        ? JSON.parse(row.sparseExcludedIds)
        : row.sparseExcludedIds;

    return {
      sparsePinnedIds: Array.isArray(pinned) ? pinned : [],
      sparseExcludedIds: Array.isArray(excluded) ? excluded : [],
    };
  } catch {
    return null;
  }
}

export async function saveSparseOverridesInSupabase(
  sparsePinnedIds: string[],
  sparseExcludedIds: string[]
): Promise<void> {
  if (!isSupabaseConfigured) return;
  try {
    await appwriteTablesDB.upsertRow({
      databaseId: DB_ID,
      tableId: SETTINGS_TABLE,
      rowId: 'global',
      data: {
        sparsePinnedIds: JSON.stringify(sparsePinnedIds),
        sparseExcludedIds: JSON.stringify(sparseExcludedIds),
        updatedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.warn('Appwrite settings save warning:', err);
  }
}

export async function fetchMapkitTokenFromSupabase(): Promise<{
  token: string | null;
  mode: 'live' | 'demo';
  message?: string;
}> {
  const supaKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim();
  const endpoints = [
    'https://mhslqdxuvmzzjscuphtr.supabase.co/functions/v1/map-token',
    'https://lahore-pharmacy-supabase-proxy.qamarzaman-dev1.workers.dev/functions/v1/map-token',
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: supaKey
          ? { apikey: supaKey, Authorization: `Bearer ${supaKey}` }
          : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as { token?: string; mode?: string };
        if (data.token) {
          return { token: data.token, mode: 'live' };
        }
      }
    } catch {
      // Try next endpoint
    }
  }

  const staticToken = (import.meta.env.VITE_MAPKIT_TOKEN as string | undefined)?.trim();
  if (staticToken) {
    return { token: staticToken, mode: 'live' };
  }
  return {
    token: null,
    mode: 'demo',
    message: 'MapKit token not configured',
  };
}

export function subscribeToSupabaseRealtime(callbacks: {
  onPharmacyUpsert: (pharmacy: Pharmacy) => void;
  onPharmacyDelete: (id: string) => void;
  onSettingsUpdate: (sparsePinnedIds: string[], sparseExcludedIds: string[]) => void;
}): () => void {
  if (!isSupabaseConfigured) return () => {};

  const unsubscribe = appwriteClient.subscribe(
    [
      `databases.${DB_ID}.tables.${PHARMACIES_TABLE}.rows`,
      `databases.${DB_ID}.tables.${SETTINGS_TABLE}.rows`,
    ],
    (response) => {
      const payload = response.payload as Record<string, unknown> | undefined;
      if (!payload) return;
      const events = response.events || [];
      const isDelete = events.some((e) => e.endsWith('.delete'));
      const isSettings = events.some((e) => e.includes(`.tables.${SETTINGS_TABLE}.`));

      if (isSettings) {
        try {
          const pinned =
            typeof payload.sparsePinnedIds === 'string'
              ? JSON.parse(payload.sparsePinnedIds)
              : payload.sparsePinnedIds;
          const excluded =
            typeof payload.sparseExcludedIds === 'string'
              ? JSON.parse(payload.sparseExcludedIds)
              : payload.sparseExcludedIds;
          callbacks.onSettingsUpdate(
            Array.isArray(pinned) ? pinned : [],
            Array.isArray(excluded) ? excluded : []
          );
        } catch {}
        return;
      }

      if (isDelete) {
        const id = String(payload.$id || '');
        if (id) callbacks.onPharmacyDelete(id);
        return;
      }

      const pharmacy = parsePharmacyRow(payload);
      if (pharmacy) callbacks.onPharmacyUpsert(pharmacy);
    }
  );

  return () => {
    try {
      unsubscribe();
    } catch {}
  };
}
