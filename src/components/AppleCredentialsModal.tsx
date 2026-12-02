import { X, Key, ShieldCheck, ExternalLink, HelpCircle, Copy, Check } from 'lucide-react';
import { useState } from 'react';
import { usePharmacyStore } from '../store/pharmacyStore';

export function AppleCredentialsModal() {
  const { showAppleKeyModal, setShowAppleKeyModal, mapkitStatus } = usePharmacyStore();
  const [copied, setCopied] = useState(false);

  if (!showAppleKeyModal) return null;

  const envSample = `APPLE_TEAM_ID=DEF1234567
APPLE_KEY_ID=ABC1234XYZ
APPLE_PRIVATE_KEY_PATH=./server/AuthKey_ABC1234XYZ.p8
PORT=3001`;

  const copyEnv = () => {
    navigator.clipboard.writeText(envSample);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-gis-panel border-t sm:border border-gis-border rounded-t-3xl sm:rounded-xl shadow-2xl w-full max-w-2xl max-h-[92dvh] sm:max-h-[90vh] overflow-y-auto mobile-sheet-scroll safe-pb sm:pb-0">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gis-border sticky top-0 bg-gis-panel z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <Key size={16} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-gis-text">Apple MapKit JS Integration Guide</h2>
              <p className="text-xs text-gis-muted">How to connect official Apple Maps to this dashboard</p>
            </div>
          </div>
          <button
            onClick={() => setShowAppleKeyModal(false)}
            className="text-gis-muted hover:text-gis-text p-1.5 rounded transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 text-xs text-gis-text leading-relaxed">
          {/* Bundle ID vs Maps ID Clarification */}
          <div className="bg-blue-950/40 border border-blue-800/60 rounded-lg p-4">
            <div className="flex items-start gap-2.5">
              <HelpCircle size={16} className="text-blue-400 flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="font-semibold text-blue-200 text-xs">
                  "Do I need an iOS App Bundle ID?"
                </h3>
                <p className="text-gis-muted mt-1 leading-normal">
                  In iOS app development, Xcode uses a <strong className="text-gis-text">Bundle ID</strong> (e.g. <code className="text-blue-300">com.company.meddelivery</code>). 
                  However, for web browsers (<strong className="text-gis-text">Apple MapKit JS</strong>), Apple uses a web-specific credential set:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2.5">
                  <div className="bg-gis-bg/60 p-2.5 rounded border border-blue-900/40">
                    <span className="font-mono text-blue-300 font-bold block">1. Maps Identifier</span>
                    <span className="text-[11px] text-gis-muted">Starts with <code className="text-amber-300">maps.</code> (e.g. <code className="text-amber-300">maps.com.company.meddelivery</code>)</span>
                  </div>
                  <div className="bg-gis-bg/60 p-2.5 rounded border border-blue-900/40">
                    <span className="font-mono text-blue-300 font-bold block">2. Private Key (.p8 file)</span>
                    <span className="text-[11px] text-gis-muted">A downloadable secret certificate used to sign JWT web tokens</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Step by Step Guide */}
          <div>
            <h4 className="font-bold text-gis-text uppercase tracking-wider text-[11px] mb-3 text-gis-accent">
              4 Steps to enable official Apple Maps:
            </h4>

            <ol className="space-y-3 list-decimal list-inside text-gis-muted">
              <li className="bg-gis-bg p-3 rounded border border-gis-border">
                <strong className="text-gis-text">Create a Maps Identifier:</strong>
                <p className="mt-1 text-[11px] ml-4">
                  Log into your <a href="https://developer.apple.com/account/resources/identifiers/list" target="_blank" rel="noreferrer" className="text-gis-accent hover:underline inline-flex items-center gap-0.5">Apple Developer Portal <ExternalLink size={10} /></a> &rarr; <strong>Certificates, Identifiers &amp; Profiles</strong> &rarr; <strong>Identifiers</strong> &rarr; Click <strong>+</strong> &rarr; Select <strong>Maps IDs</strong>. (e.g. <code className="text-yellow-300">maps.com.meddelivery.lahore</code>).
                </p>
              </li>

              <li className="bg-gis-bg p-3 rounded border border-gis-border">
                <strong className="text-gis-text">Generate a MapKit JS Key:</strong>
                <p className="mt-1 text-[11px] ml-4">
                  Go to <strong>Keys</strong> &rarr; Click <strong>+</strong> &rarr; Check <strong>MapKit JS</strong> &rarr; Configure it with your new Maps ID and whitelist your domain (e.g. <code className="text-yellow-300">localhost</code>) &rarr; Download the <code className="text-emerald-400">AuthKey_XXXXXXXXXX.p8</code> file.
                </p>
              </li>

              <li className="bg-gis-bg p-3 rounded border border-gis-border">
                <strong className="text-gis-text">Save the Key File in this Project:</strong>
                <p className="mt-1 text-[11px] ml-4">
                  Place the downloaded <code className="text-emerald-400">.p8</code> file into the project's <code className="text-gis-text">server/</code> directory.
                </p>
              </li>

              <li className="bg-gis-bg p-3 rounded border border-gis-border">
                <strong className="text-gis-text">Update the .env Configuration:</strong>
                <p className="mt-1 text-[11px] ml-4">
                  Edit <code className="text-gis-text">lahore-pharmacy-explorer/.env</code> with your credentials:
                </p>
                <div className="relative mt-2 ml-4">
                  <pre className="bg-gis-panel p-2.5 rounded font-mono text-[10px] text-green-300 overflow-x-auto border border-gis-border">
                    {envSample}
                  </pre>
                  <button
                    onClick={copyEnv}
                    className="absolute right-2 top-2 p-1.5 rounded bg-gis-bg border border-gis-border text-gis-muted hover:text-white transition-colors"
                    title="Copy sample"
                  >
                    {copied ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
                  </button>
                </div>
              </li>
            </ol>
          </div>

          {/* Current Status */}
          <div className="flex items-center justify-between p-3 rounded bg-gis-bg border border-gis-border">
            <div className="flex items-center gap-2">
              <ShieldCheck size={14} className={mapkitStatus.mode === 'live' ? 'text-green-400' : 'text-amber-400'} />
              <span className="text-[11px]">
                Current status: <strong className={mapkitStatus.mode === 'live' ? 'text-green-400' : 'text-amber-400'}>
                  {mapkitStatus.mode === 'live' ? 'Apple Maps Connected' : 'Connecting to Apple Maps…'}
                </strong>
              </span>
            </div>
            <button
              onClick={() => setShowAppleKeyModal(false)}
              className="px-3 py-1 bg-gis-accent hover:bg-blue-600 text-white rounded text-xs transition-colors font-medium"
            >
              Close &amp; View Map
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

