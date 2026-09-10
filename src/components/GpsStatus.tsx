import React, { useState } from 'react';
import { TelemetryData } from '../types';
import { MapPin, Satellite, Check, Copy } from 'lucide-react';

interface GpsStatusProps {
  data: TelemetryData | null;
}

export const GpsStatus: React.FC<GpsStatusProps> = ({ data }) => {
  const [copied, setCopied] = useState(false);
  const lat = data?.lat;
  const lon = data?.lon;
  const sat = data?.sat ?? 0;
  const hasFix = lat !== null && lat !== undefined && lon !== null && lon !== undefined;

  const copyCoords = () => {
    if (hasFix) {
      navigator.clipboard.writeText(`${lat.toFixed(6)}, ${lon.toFixed(6)}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div id="gps-status-panel" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg">
      <div className="flex items-center justify-between mb-4 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <MapPin className="w-5 h-5 text-emerald-400" />
          <h2 className="text-base font-semibold text-slate-100">GPS Position</h2>
        </div>
        <div className="flex items-center gap-2">
          {hasFix ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
              GPS 3D FIX
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
              NO FIX
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Latitude */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <span className="text-xs text-slate-400 font-medium block">Latitude</span>
          <div className="text-xl font-bold font-mono text-white mt-1">
            {lat !== null && lat !== undefined ? lat.toFixed(6) : 'NO FIX'}
          </div>
        </div>

        {/* Longitude */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <span className="text-xs text-slate-400 font-medium block">Longitude</span>
          <div className="text-xl font-bold font-mono text-white mt-1">
            {lon !== null && lon !== undefined ? lon.toFixed(6) : 'NO FIX'}
          </div>
        </div>

        {/* Satellites */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400 font-medium block">Satellites in View</span>
            <div className="text-xl font-bold text-white mt-1 flex items-center gap-2">
              <Satellite className="w-4 h-4 text-emerald-400" />
              {sat}
            </div>
          </div>
          {hasFix && (
            <button
              onClick={copyCoords}
              title="Copy GPS coordinates"
              className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition-colors flex items-center gap-1 border border-slate-700"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
