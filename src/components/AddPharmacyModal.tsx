// Add pharmacy modal — click on map to place a new pharmacy

import { useState } from 'react';
import { X, MapPin, Plus } from 'lucide-react';
import { usePharmacyStore } from '../store/pharmacyStore';
import { generateId, assignZone } from '../utils/geoUtils';
import type { HoursStatus, ContactStatus } from '../types';

interface AddPharmacyModalProps {
  lat: number;
  lng: number;
  onClose: () => void;
}

export function AddPharmacyModal({ lat, lng, onClose }: AddPharmacyModalProps) {
  const { addPharmacies } = usePharmacyStore();
  const [form, setForm] = useState({
    name: '',
    address: '',
    phone: '',
    hoursStatus: 'UNKNOWN' as HoursStatus,
    hoursRaw: '',
    notes: '',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;

    addPharmacies([{
      id: generateId('manual'),
      name: form.name.trim(),
      address: form.address.trim(),
      lat,
      lng,
      phone: form.phone.trim() || undefined,
      hoursStatus: form.hoursStatus,
      hoursRaw: form.hoursRaw.trim() || undefined,
      hoursConfidence: 'low',
      verificationStatus: 'UNVERIFIED',
      contactStatus: 'NOT_CONTACTED' as ContactStatus,
      dataSource: 'MANUAL_ENTRY',
      zone: assignZone(lat, lng),
      notes: form.notes.trim() || undefined,
      discoveredAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
    }]);

    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-gis-panel border border-gis-border rounded-xl shadow-2xl w-full max-w-sm">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gis-border">
          <div className="flex items-center gap-2">
            <Plus size={15} className="text-gis-accent" />
            <h2 className="text-sm font-semibold text-gis-text">Add Pharmacy Manually</h2>
          </div>
          <button onClick={onClose} className="text-gis-muted hover:text-gis-text p-1 rounded transition-colors">
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          <div className="flex items-center gap-2 bg-gis-bg border border-gis-border rounded px-3 py-2">
            <MapPin size={12} className="text-gis-accent flex-shrink-0" />
            <span className="text-xs font-mono text-gis-muted">
              {lat.toFixed(6)}, {lng.toFixed(6)}
            </span>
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

          <Field label="Notes">
            <textarea
              rows={2}
              className="field-input resize-none"
              placeholder="Field notes…"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </Field>

          <div className="flex gap-2 pt-1">
            <button type="submit"
              className="flex-1 py-2 bg-gis-accent hover:bg-blue-500 text-white rounded text-xs font-medium transition-colors">
              Add Pharmacy
            </button>
            <button type="button" onClick={onClose}
              className="flex-1 py-2 bg-gis-bg border border-gis-border text-gis-muted rounded text-xs transition-colors hover:border-gis-muted">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[10px] text-gis-muted uppercase tracking-wide">{label}</span>
      <div className="mt-0.5">{children}</div>
    </label>
  );
}

