import React from 'react';
import { TelemetryData } from '../types';
import { Navigation, Thermometer, Activity, Gauge } from 'lucide-react';

interface ImuStatusProps {
  data: TelemetryData | null;
}

export const ImuStatus: React.FC<ImuStatusProps> = ({ data }) => {
  const ax = data?.ax ?? 0;
  const ay = data?.ay ?? 0;
  const az = data?.az ?? 0;
  const gx = data?.gx ?? 0;
  const gy = data?.gy ?? 0;
  const gz = data?.gz ?? 0;
  const temp = data?.temperature ?? 0;

  // Approximate tilt angle calculation from accelerometer gravity vector
  const pitch = Math.atan2(ax, Math.sqrt(ay * ay + az * az)) * (180 / Math.PI);
  const roll = Math.atan2(ay, Math.sqrt(ax * ax + az * az)) * (180 / Math.PI);

  return (
    <div id="imu-status-panel" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg h-full flex flex-col justify-between">
      <div className="min-h-[44px] flex items-center justify-between mb-4 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <Navigation className="w-5 h-5 text-amber-400" />
          <h2 className="text-base font-semibold text-slate-100">Inertial Measurement Unit (IMU)</h2>
        </div>
        <span className="text-xs text-slate-400 font-mono">MPU6050 6-DOF</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 flex-1">
        {/* 3-Axis Acceleration */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Acceleration</span>
            <Activity className="w-3.5 h-3.5 text-amber-400/80" />
          </div>
          <div className="space-y-1.5 font-mono text-xs">
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1.5 rounded">
              <span className="text-slate-400 font-bold">X-Axis:</span>
              <span className="text-white font-medium">{ax >= 0 ? `+${ax.toFixed(3)}` : ax.toFixed(3)} g</span>
            </div>
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1.5 rounded">
              <span className="text-slate-400 font-bold">Y-Axis:</span>
              <span className="text-white font-medium">{ay >= 0 ? `+${ay.toFixed(3)}` : ay.toFixed(3)} g</span>
            </div>
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1.5 rounded">
              <span className="text-slate-400 font-bold">Z-Axis:</span>
              <span className="text-white font-medium">{az >= 0 ? `+${az.toFixed(3)}` : az.toFixed(3)} g</span>
            </div>
          </div>
        </div>

        {/* 3-Axis Angular Velocity */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Angular Velocity</span>
            <Gauge className="w-3.5 h-3.5 text-blue-400/80" />
          </div>
          <div className="space-y-1.5 font-mono text-xs">
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1.5 rounded">
              <span className="text-slate-400 font-bold">Pitch (Gx):</span>
              <span className="text-white font-medium">{gx >= 0 ? `+${gx.toFixed(2)}` : gx.toFixed(2)} °/s</span>
            </div>
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1.5 rounded">
              <span className="text-slate-400 font-bold">Roll (Gy):</span>
              <span className="text-white font-medium">{gy >= 0 ? `+${gy.toFixed(2)}` : gy.toFixed(2)} °/s</span>
            </div>
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1.5 rounded">
              <span className="text-slate-400 font-bold">Yaw (Gz):</span>
              <span className="text-white font-medium">{gz >= 0 ? `+${gz.toFixed(2)}` : gz.toFixed(2)} °/s</span>
            </div>
          </div>
        </div>

        {/* Estimated Orientation & Tilt */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Estimated Tilt &amp; Yaw</span>
            <Navigation className="w-3.5 h-3.5 text-indigo-400/80" />
          </div>
          <div className="space-y-1.5 font-mono text-xs">
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1 rounded">
              <span className="text-slate-400">Pitch Tilt:</span>
              <span className="text-slate-200 font-medium">{pitch.toFixed(1)}°</span>
            </div>
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1 rounded">
              <span className="text-slate-400">Roll Tilt:</span>
              <span className="text-slate-200 font-medium">{roll.toFixed(1)}°</span>
            </div>
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1 rounded">
              <span className="text-slate-400">Yaw Rate:</span>
              <span className="text-slate-200 font-medium">{gz.toFixed(1)} °/s</span>
            </div>
          </div>
        </div>

        {/* IMU Chip Temperature (Internal Die Temp) */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 block">IMU Chip Temperature</span>
              <span className="text-[10px] text-slate-500 font-mono">(Internal die temp)</span>
            </div>
            <Thermometer className="w-4 h-4 text-rose-400" />
          </div>
          <div className="my-auto py-1">
            <div className="text-2xl font-extrabold text-white font-mono flex items-baseline gap-1">
              {temp.toFixed(1)}
              <span className="text-sm font-medium text-slate-400">°C</span>
            </div>
            <div className="w-full bg-slate-800 rounded-full h-1.5 mt-2 overflow-hidden">
              <div
                className="bg-gradient-to-r from-blue-500 via-amber-500 to-rose-500 h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, ((temp - 20) / 40) * 100))}%` }}
              ></div>
            </div>
          </div>
          <div className="text-[10px] text-slate-400 flex justify-between">
            <span>20°C</span>
            <span>Nominal Die Temp</span>
            <span>60°C</span>
          </div>
        </div>
      </div>
    </div>
  );
};
