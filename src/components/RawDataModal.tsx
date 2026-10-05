import React, { useState } from 'react';
import { TelemetryData } from '../types';
import { Code, Copy, Check, Send, X } from 'lucide-react';

interface RawDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: TelemetryData | null;
  onInjectData?: (customData: TelemetryData) => void;
}

export const RawDataModal: React.FC<RawDataModalProps> = ({
  isOpen,
  onClose,
  data,
  onInjectData,
}) => {
  const [copied, setCopied] = useState(false);
  const [manualJson, setManualJson] = useState('');
  const [injectError, setInjectError] = useState<string | null>(null);

  if (!isOpen) return null;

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Code className="w-5 h-5 text-indigo-400" />
            <h2 className="text-base font-bold text-white">ESP32 Telemetry JSON Stream</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">
              Raw JSON packet received from ESP32:
            </span>
            <button
              onClick={copyJson}
              disabled={!data}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-300 transition-colors border border-slate-700 cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Copied' : 'Copy JSON'}
            </button>
          </div>

          {/* JSON Viewer */}
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 font-mono text-xs text-emerald-400 max-h-80 overflow-y-auto">
            <pre className="whitespace-pre-wrap break-all">
              {data ? JSON.stringify(data, null, 2) : '/* No telemetry packets received yet */'}
            </pre>
          </div>

          {/* Manual Packet Ingestion */}
          <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-2">
            <label className="text-xs font-semibold text-slate-300 block">
              Inject Custom Packet (Hardware Test / Simulation)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualJson}
                onChange={(e) => setManualJson(e.target.value)}
                placeholder='{"lat": 19.076, "lon": 72.877, "rsrp": -86, "csq": 24, "rover": "FORWARD"}'
                className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono"
              />
              <button
                onClick={handleInject}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium transition-colors cursor-pointer"
              >
                <Send className="w-3 h-3" />
                Inject
              </button>
            </div>
            {injectError && <p className="text-rose-400 text-xs">{injectError}</p>}
          </div>
        </div>

        <div className="p-3 bg-slate-950 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-medium transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
