import React, { useState, useEffect } from 'react';
import { TelemetryData } from '../types';
import { Monitor, RefreshCw } from 'lucide-react';

interface OledEmulatorProps {
  data: TelemetryData | null;
}

export const OledEmulator: React.FC<OledEmulatorProps> = ({ data }) => {
  const [page, setPage] = useState<0 | 1>(0);
  const [autoRotate, setAutoRotate] = useState<boolean>(true);

  useEffect(() => {
    if (!autoRotate) return;
    const interval = setInterval(() => {
      setPage((prev) => (prev === 0 ? 1 : 0));
    }, 4000);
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
  const hasGpsFix = data?.lat !== null && data?.lat !== undefined;
  const roverStatus = data?.rover || 'STOPPED';

  const network = data?.network || '--';
  const reg = data?.registration || '--';
  const csq = data?.csq !== undefined ? data.csq : -1;
  const rsrp = data?.rsrp !== undefined ? data.rsrp : 0;
  const rsrq = data?.rsrq !== undefined ? data.rsrq : 0;

  return (
    <div id="oled-emulator-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg flex flex-col justify-between">
      <div className="flex items-center justify-between mb-3 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <Monitor className="w-5 h-5 text-cyan-400" />
          <h2 className="text-base font-semibold text-slate-100">ESP32 OLED (SSD1306)</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPage((p) => (p === 0 ? 1 : 0))}
            className="text-xs px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 font-mono border border-slate-700 transition-colors flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" />
            Page {page + 1}/2
          </button>
        </div>
      </div>

      {/* OLED Screen Bezel & Monochrome Screen */}
      <div className="p-3 bg-zinc-950 rounded-lg border-2 border-zinc-800 shadow-inner flex flex-col items-center">
        <div className="text-[10px] uppercase font-mono tracking-widest text-zinc-600 mb-1">
          128×64 SSD1306 I2C OLED
        </div>
        <div
          className="w-full max-w-[280px] h-[140px] bg-[#020b12] border border-cyan-900/40 rounded p-2.5 font-mono text-[11px] leading-tight text-cyan-300 select-none shadow-[inset_0_0_12px_rgba(6,182,212,0.15)] flex flex-col justify-between"
          style={{ textShadow: '0 0 3px rgba(6,182,212,0.8)' }}
        >
          {page === 0 ? (
            /* Page 0: MPU6050 + GPS (code1.cpp line 802) */
            <div className="space-y-1">
              <div className="border-b border-cyan-900/50 pb-0.5 text-cyan-200 font-bold">
                MPU6050 + GPS
              </div>
              <div>
                A:{ax.toFixed(1)},{ay.toFixed(1)},{az.toFixed(1)}
              </div>
              <div>
                G:{gx.toFixed(0)},{gy.toFixed(0)},{gz.toFixed(0)}
              </div>
              <div>T:{temp.toFixed(1)}C</div>
              <div>{hasGpsFix ? `GPS FIX ${sat} SAT` : 'GPS NO FIX'}</div>
              <div className="text-cyan-200">R:{roverStatus}</div>
            </div>
          ) : (
            /* Page 1: LTE STATUS (code1.cpp line 875) */
            <div className="space-y-1">
              <div className="border-b border-cyan-900/50 pb-0.5 text-cyan-200 font-bold">
                LTE STATUS
              </div>
              <div>NET: {network}</div>
              <div>REG: {reg}</div>
              <div>CSQ: {csq}</div>
              <div>RSRP: {rsrp.toFixed(0)}dBm</div>
              <div>RSRQ: {rsrq.toFixed(1)}dB</div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
        <span>Display Mode: Dual-Page I2C</span>
        <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
          <input
            type="checkbox"
            checked={autoRotate}
            onChange={(e) => setAutoRotate(e.target.checked)}
            className="rounded border-slate-700 bg-slate-800 text-cyan-500 focus:ring-0"
          />
          Auto-cycle pages
        </label>
      </div>
    </div>
  );
};
