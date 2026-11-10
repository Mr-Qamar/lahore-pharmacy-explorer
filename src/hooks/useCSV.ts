// Hook for CSV import and export

import { useCallback } from 'react';
import Papa from 'papaparse';
import { usePharmacyStore } from '../store/pharmacyStore';
import { csvRowToPharmacy, pharmacyToCSVRow } from '../utils/geoUtils';
import type { Pharmacy, LahoreZone } from '../types';

export function useCSV() {
  const { pharmacies, addPharmacies } = usePharmacyStore();

  const importCSV = useCallback((file: File): Promise<{ imported: number; errors: string[] }> => {
    return new Promise((resolve) => {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          const errors: string[] = [];
          const imported: Pharmacy[] = [];

          for (const [i, row] of (results.data as Record<string, string>[]).entries()) {
            try {
              const p = csvRowToPharmacy(row);
              if (!p.name) { errors.push(`Row ${i + 2}: missing pharmacy_name`); continue; }
              if (!p.lat || !p.lng) { errors.push(`Row ${i + 2}: invalid coordinates`); continue; }
              imported.push(p);
            } catch (err) {
              errors.push(`Row ${i + 2}: ${String(err)}`);
            }
          }

          addPharmacies(imported);
          resolve({ imported: imported.length, errors });
        },
        error: (err) => {
          resolve({ imported: 0, errors: [err.message] });
        },
      });
    });
  }, [addPharmacies]);

  const exportCSV = useCallback((
    subset: 'all' | '247' | 'verified' | 'not_contacted' | LahoreZone
  ) => {
    let data = pharmacies;

    if (subset === '247') {
      data = pharmacies.filter((p) => p.hoursStatus === 'VERIFIED_24_7' || p.hoursStatus === 'REPORTED_24_7');
    } else if (subset === 'verified') {
      data = pharmacies.filter((p) => p.verificationStatus === 'VERIFIED');
    } else if (subset === 'not_contacted') {
      data = pharmacies.filter((p) => p.contactStatus === 'NOT_CONTACTED');
    } else if (subset !== 'all') {
      data = pharmacies.filter((p) => p.zone === subset);
    }

    const rows = data.map(pharmacyToCSVRow);
    const csv = Papa.unparse(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lahore-pharmacies-${subset}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [pharmacies]);

  return { importCSV, exportCSV };
}

