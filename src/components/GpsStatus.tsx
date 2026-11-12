import React, { useState } from 'react';
import { TelemetryData } from '../types';
import { MapPin, Satellite, Check, Copy, Navigation, Crosshair } from 'lucide-react';

interface GpsStatusProps {
  data: TelemetryData | null;
}

export const GpsStatus: React.FC<GpsStatusProps> = ({ data }) => {
  const [copied, setCopied] = useState(false);
  const lat = data?.lat;
  const lon = data?.lon;
  const sat = data?.sat ?? 0;
  const hasFix = lat !== null && lat !== undefined && lon !== null && lon !== undefined && lat !== 0 && lon !== 0;

  const copyCoords = () => {
    if (hasFix && lat !== null && lon !== null) {
      navigator.clipboard.writeText(`${lat.toFixed(6)}, ${lon.toFixed(6)}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div
      id="gps-status-panel"
      className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg h-full flex flex-col justify-between"
    >
      {/* Header */}
      <div className="min-h-[44px] flex items-center justify-between mb-4 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <MapPin className="w-5 h-5 text-emerald-400" />
          <h2 className="text-base font-semibold text-slate-100">GPS Navigation</h2>
        </div>
        <div className="flex items-center gap-2">
          {hasFix ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              GPS 3D FIX
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20 shadow-sm">
              SEARCHING...
            </span>
          )}
        </div>
      </div>

      {/* 2x2 Grid aligned perfectly with NetworkStatus 2-row layout */}
      <div className="grid grid-cols-2 gap-3 flex-1">
        {/* 1. Latitude */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between min-h-[76px]">
          <div className="flex items-center justify-between h-4">
            <span className="text-xs text-slate-400 font-medium truncate">Latitude</span>
            <MapPin className="w-3.5 h-3.5 text-emerald-400/80 shrink-0" />
          </div>
          <div className="flex items-center h-7 text-base font-bold font-mono text-white truncate">
            {hasFix && lat !== null ? `${lat.toFixed(5)}° N` : 'NO FIX'}
          </div>
        </div>

        {/* 2. Longitude */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between min-h-[76px]">
          <div className="flex items-center justify-between h-4">
            <span className="text-xs text-slate-400 font-medium truncate">Longitude</span>
            <Navigation className="w-3.5 h-3.5 text-blue-400/80 shrink-0" />
          </div>
          <div className="flex items-center h-7 text-base font-bold font-mono text-white truncate">
            {hasFix && lon !== null ? `${lon.toFixed(5)}° E` : 'NO FIX'}
          </div>
        </div>

        {/* 3. Satellites */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between min-h-[76px]">
          <div className="flex items-center justify-between h-4">
            <span className="text-xs text-slate-400 font-medium truncate">Satellites</span>
            <Satellite className="w-3.5 h-3.5 text-emerald-400/80 shrink-0" />
          </div>
          <div className="flex items-center h-7 text-base font-bold text-white truncate">
            <span>{sat}</span>
            <span className="text-xs font-normal text-slate-400 ml-1.5">locked</span>
          </div>
        </div>

        {/* 4. Fix Action / Coordinates */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between min-h-[76px]">
          <div className="flex items-center justify-between h-4">
            <span className="text-xs text-slate-400 font-medium truncate">Fix Status</span>
            <Crosshair className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
          <div className="flex items-center justify-between h-7">
            <span className={`text-xs font-bold font-mono ${hasFix ? 'text-emerald-400' : 'text-amber-400'}`}>
              {hasFix ? 'VALID LOCK' : 'NO SATELLITE'}
            </span>
            {hasFix && (
              <button
                type="button"
                onClick={copyCoords}
                title="Copy GPS coordinates"
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300 transition-colors flex items-center gap-1 border border-slate-700 cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
