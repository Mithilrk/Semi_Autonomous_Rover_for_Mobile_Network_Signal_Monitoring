import React, { useState, useEffect } from 'react';
import { TelemetryData } from '../types';
import { Monitor, RefreshCw } from 'lucide-react';

interface OledEmulatorProps {
  data: TelemetryData | null;
}

export const OledEmulator: React.FC<OledEmulatorProps> = ({ data }) => {
  const [page, setPage] = useState<0 | 1>(0);
  const [autoRotate, setAutoRotate] = useState<boolean>(true);

  // Auto-cycle pages every 3 seconds matching ESP32 firmware
  useEffect(() => {
    if (!autoRotate) return;
    const interval = setInterval(() => {
      setPage((prev) => (prev === 0 ? 1 : 0));
    }, 3000);
    return () => clearInterval(interval);
  }, [autoRotate]);

  const ax = data?.ax ?? 0;
  const ay = data?.ay ?? 0;
  const az = data?.az ?? 0;
  const gx = data?.gx ?? 0;
  const gy = data?.gy ?? 0;
  const gz = data?.gz ?? 0;
  const temp = data?.temperature ?? 0;
  const sat = data?.sat ?? 0;
  const hasGpsFix = Boolean(data?.lat && data?.lon && data.lat !== 0 && data.lon !== 0);
  const roverStatus = data?.rover || 'STOPPED';
  const roverCmd = data?.command || (data?.rover ? data.rover.charAt(0) : 'S');

  const network = data?.network || '--';
  const reg = data?.registration || '--';
  const band = data?.band || '--';
  const csq = data?.csq !== undefined ? data.csq : -1;
  const rsrp = data?.rsrp !== undefined ? data.rsrp : 0;
  const rsrq = data?.rsrq !== undefined ? data.rsrq : 0;

  return (
    <div id="oled-emulator-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg h-full flex flex-col justify-between">
      <div className="min-h-[44px] flex items-center justify-between mb-4 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <Monitor className="w-5 h-5 text-cyan-400" />
          <h2 className="text-base font-semibold text-slate-100">ESP32 OLED Display</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPage((p) => (p === 0 ? 1 : 0))}
            className="text-xs px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 font-mono border border-slate-700 transition-colors flex items-center gap-1 cursor-pointer"
            title="Click to toggle between Page 1 and Page 2"
          >
            <RefreshCw className="w-3 h-3" />
            Page {page + 1}/2
          </button>
        </div>
      </div>

      {/* OLED Screen Bezel & Monochrome Screen */}
      <div className="p-3 bg-zinc-950 rounded-lg border-2 border-zinc-800 shadow-inner flex flex-col items-center">
        <div className="text-[10px] uppercase font-mono tracking-widest text-zinc-600 mb-1">
          128×64 Dual-Page Display
        </div>
        <div
          className="w-full max-w-[280px] h-[145px] bg-[#020b12] border border-cyan-900/40 rounded p-2.5 font-mono text-[11px] leading-tight text-cyan-300 select-none shadow-[inset_0_0_12px_rgba(6,182,212,0.15)] flex flex-col justify-between"
          style={{ textShadow: '0 0 3px rgba(6,182,212,0.8)' }}
        >
          {page === 0 ? (
            /* PAGE 1: MPU6050 & GPS */
            <div className="space-y-1">
              <div className="border-b border-cyan-900/50 pb-0.5 text-cyan-200 font-bold text-center">
                --- MPU6050 &amp; GPS ---
              </div>
              <div className="flex justify-between">
                <span>A:{ax.toFixed(1)},{ay.toFixed(1)},{az.toFixed(1)}</span>
              </div>
              <div className="flex justify-between">
                <span>G:{gx.toFixed(0)},{gy.toFixed(0)},{gz.toFixed(0)}</span>
              </div>
              <div className="flex justify-between">
                <span>T:{temp.toFixed(1)}C</span>
                <span className="text-cyan-200 font-bold">ROV:{roverStatus}</span>
              </div>
              <div className="truncate">
                {hasGpsFix && data?.lat && data?.lon
                  ? `L:${data.lat.toFixed(4)},${data.lon.toFixed(4)}`
                  : 'GPS: SEARCHING...'}
              </div>
              <div className="flex justify-between text-[10px] text-cyan-400/80 pt-0.5 border-t border-cyan-950">
                <span>SAT: {sat}</span>
                <span className="font-bold">[P1/2: Motion]</span>
              </div>
            </div>
          ) : (
            /* PAGE 2: 4G LTE STATUS */
            <div className="space-y-1">
              <div className="border-b border-cyan-900/50 pb-0.5 text-cyan-200 font-bold text-center">
                --- 4G LTE STATUS ---
              </div>
              <div className="flex justify-between">
                <span>NET: {network} {reg}</span>
              </div>
              <div className="flex justify-between">
                <span>CSQ: {csq}</span>
                <span>B: {band !== '--' ? band : 'B3'}</span>
              </div>
              <div>RSRP: {rsrp.toFixed(0)} dBm</div>
              <div className="flex justify-between">
                <span>RSRQ: {rsrq.toFixed(1)} dB</span>
                <span className="text-cyan-200 font-bold">{roverStatus}</span>
              </div>
              <div className="flex justify-between text-[10px] text-cyan-400/80 pt-0.5 border-t border-cyan-950">
                <span>AP:ROVER_ESP32</span>
                <span className="font-bold">[P2/2: Modem]</span>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
        <span>Hardware Display Mirror</span>
        <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
          <input
            type="checkbox"
            checked={autoRotate}
            onChange={(e) => setAutoRotate(e.target.checked)}
            className="rounded border-slate-700 bg-slate-800 text-cyan-500 focus:ring-0"
          />
          Auto-cycle pages (3s)
        </label>
      </div>
    </div>
  );
};
