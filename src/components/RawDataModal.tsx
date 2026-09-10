import React, { useState } from 'react';
import { TelemetryData } from '../types';
import { Code, Copy, Check, Send, ChevronDown, ChevronUp } from 'lucide-react';

interface RawDataModalProps {
  data: TelemetryData | null;
  onInjectData?: (customData: TelemetryData) => void;
}

export const RawDataModal: React.FC<RawDataModalProps> = ({ data, onInjectData }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manualJson, setManualJson] = useState('');
  const [injectError, setInjectError] = useState<string | null>(null);

  const copyJson = () => {
    if (data) {
      navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleInject = () => {
    try {
      setInjectError(null);
      const parsed = JSON.parse(manualJson);
      if (onInjectData) {
        onInjectData(parsed);
      }
      setManualJson('');
    } catch {
      setInjectError('Invalid JSON format. Please check syntax.');
    }
  };

  return (
    <div id="raw-data-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg">
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between cursor-pointer select-none"
      >
        <div className="flex items-center gap-2">
          <Code className="w-5 h-5 text-indigo-400" />
          <h2 className="text-base font-semibold text-slate-100">ESP32 Telemetry JSON Stream</h2>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-400 font-mono hidden sm:inline">
            JSON {data ? `${Object.keys(data).length} fields` : 'empty'}
          </span>
          {isOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </div>
      </div>

      {isOpen && (
        <div className="mt-4 pt-4 border-t border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">
              Raw packet received from ESP32 TCP port 5000:
            </span>
            <button
              onClick={copyJson}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition-colors border border-slate-700"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Copied' : 'Copy JSON'}
            </button>
          </div>

          {/* JSON Viewer */}
          <div className="bg-slate-950 p-3.5 rounded-lg border border-slate-800/90 font-mono text-xs text-emerald-400 max-h-64 overflow-y-auto">
            <pre className="whitespace-pre-wrap break-all">
              {data ? JSON.stringify(data, null, 2) : '/* No telemetry data received yet */'}
            </pre>
          </div>

          {/* Manual Packet Ingestion */}
          <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800">
            <label className="text-xs font-semibold text-slate-300 block mb-1">
              Inject Custom Telemetry Packet (Serial / Test)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualJson}
                onChange={(e) => setManualJson(e.target.value)}
                placeholder='{"lat": 19.076, "lon": 72.877, "rsrp": -86, "csq": 24, "rover": "MOVING"}'
                className="flex-1 bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono"
              />
              <button
                onClick={handleInject}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs font-medium transition-colors"
              >
                <Send className="w-3 h-3" />
                Inject
              </button>
            </div>
            {injectError && <p className="text-rose-400 text-xs mt-1.5">{injectError}</p>}
          </div>
        </div>
      )}
    </div>
  );
};
