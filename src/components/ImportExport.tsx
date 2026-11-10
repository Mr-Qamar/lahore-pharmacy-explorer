// CSV Import / Export panel

import { useRef, useState } from 'react';
import { Upload, Download, FileText, AlertCircle, CheckCircle } from 'lucide-react';
import { useCSV } from '../hooks/useCSV';
import { LAHORE_ZONES } from '../data/lahoreZones';
import type { LahoreZone } from '../types';

const EXPORT_OPTIONS: { label: string; value: 'all' | '247' | 'verified' | 'not_contacted' | LahoreZone }[] = [
  { label: 'All Pharmacies', value: 'all' },
  { label: '24/7 Pharmacies', value: '247' },
  { label: 'Verified Only', value: 'verified' },
  { label: 'Not Yet Contacted', value: 'not_contacted' },
  ...LAHORE_ZONES.map((z) => ({ label: `Zone: ${z.name}`, value: z.id as LahoreZone })),
];

const CSV_TEMPLATE_HEADERS = [
  'pharmacy_name', 'address', 'latitude', 'longitude',
  'phone', 'opening_hours', 'is_24_7', 'verification_status', 'data_source', 'notes',
];

export function ImportExport() {
  const fileRef = useRef<HTMLInputElement>(null);
  const { importCSV, exportCSV } = useCSV();
  const [importResult, setImportResult] = useState<{ imported: number; errors: string[] } | null>(null);
  const [importing, setImporting] = useState(false);
  const [exportValue, setExportValue] = useState<typeof EXPORT_OPTIONS[0]['value']>('all');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportResult(null);
    const result = await importCSV(file);
    setImportResult(result);
    setImporting(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const downloadTemplate = () => {
    const csv = CSV_TEMPLATE_HEADERS.join(',') + '\n' +
      '"Al-Shifa Pharmacy","Main Blvd Gulberg, Lahore","31.5120","74.3380","+92-42-1234567","Mon-Sat 9am-11pm","no","UNVERIFIED","CSV_IMPORT","Example row"\n';
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pharmacy-import-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-3 space-y-4">
      {/* Import section */}
      <div>
        <p className="text-[10px] font-semibold text-gis-muted uppercase tracking-widest mb-2">
          Import CSV
        </p>

        <div
          onClick={() => fileRef.current?.click()}
          className="border-2 border-dashed border-gis-border hover:border-gis-accent rounded-lg p-4 text-center cursor-pointer transition-colors group"
        >
          <Upload size={20} className="mx-auto text-gis-border group-hover:text-gis-accent mb-2 transition-colors" />
          <p className="text-xs text-gis-muted group-hover:text-gis-text transition-colors">
            Click to select CSV file
          </p>
          <p className="text-[10px] text-gis-border mt-0.5">
            pharmacy_name, address, latitude, longitude…
          </p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".csv"
          className="hidden"
          onChange={handleFileChange}
        />

        {importing && (
          <div className="flex items-center gap-2 text-xs text-gis-muted mt-2">
            <div className="w-3 h-3 border border-gis-accent border-t-transparent rounded-full animate-spin" />
            Importing…
          </div>
        )}

        {importResult && (
          <div className={`mt-2 rounded p-2.5 text-xs border ${
            importResult.errors.length === 0
              ? 'bg-green-900/20 border-green-700 text-green-400'
              : 'bg-yellow-900/20 border-yellow-700 text-yellow-400'
          }`}>
            <div className="flex items-center gap-1.5 font-medium mb-1">
              {importResult.errors.length === 0
                ? <><CheckCircle size={12} /> {importResult.imported} pharmacies imported</>
                : <><AlertCircle size={12} /> {importResult.imported} imported, {importResult.errors.length} errors</>
              }
            </div>
            {importResult.errors.slice(0, 5).map((err, i) => (
              <p key={i} className="text-[10px] opacity-80 leading-tight">{err}</p>
            ))}
            {importResult.errors.length > 5 && (
              <p className="text-[10px] opacity-60">…and {importResult.errors.length - 5} more errors</p>
            )}
          </div>
        )}

        <button
          onClick={downloadTemplate}
          className="w-full mt-2 flex items-center justify-center gap-1.5 py-1.5 rounded border border-gis-border text-gis-muted hover:border-gis-accent hover:text-gis-accent text-xs transition-colors"
        >
          <FileText size={12} /> Download CSV Template
        </button>
      </div>

      {/* Export section */}
      <div className="border-t border-gis-border pt-3">
        <p className="text-[10px] font-semibold text-gis-muted uppercase tracking-widest mb-2">
          Export CSV
        </p>
        <select
          className="w-full bg-gis-bg border border-gis-border rounded px-2 py-1.5 text-xs text-gis-text mb-2 focus:border-gis-accent outline-none"
          value={exportValue}
          onChange={(e) => setExportValue(e.target.value as typeof exportValue)}
        >
          {EXPORT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
        <button
          onClick={() => exportCSV(exportValue)}
          className="w-full flex items-center justify-center gap-1.5 py-2 rounded bg-gis-accent hover:bg-blue-500 text-white text-xs font-medium transition-colors"
        >
          <Download size={12} /> Export CSV
        </button>
      </div>

      {/* Expected columns */}
      <div className="border-t border-gis-border pt-3">
        <p className="text-[10px] font-semibold text-gis-muted uppercase tracking-widest mb-2">
          Expected CSV Columns
        </p>
        <div className="bg-gis-bg border border-gis-border rounded p-2.5 space-y-0.5">
          {CSV_TEMPLATE_HEADERS.map((h) => (
            <p key={h} className="text-[10px] font-mono text-gis-muted">{h}</p>
          ))}
        </div>
        <p className="text-[10px] text-gis-border mt-2 leading-relaxed">
          <strong className="text-gis-muted">is_24_7:</strong> yes / no<br />
          <strong className="text-gis-muted">verification_status:</strong> VERIFIED / UNVERIFIED<br />
          <strong className="text-gis-muted">data_source:</strong> CSV_IMPORT / MANUAL_ENTRY / etc.
        </p>
      </div>
    </div>
  );
}

