import React from 'react';
import { TelemetryData } from '../types';
import { Compass, Thermometer, Activity } from 'lucide-react';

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

  return (
    <div id="imu-status-panel" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg">
      <div className="flex items-center justify-between mb-4 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <Compass className="w-5 h-5 text-amber-400" />
          <h2 className="text-base font-semibold text-slate-100">MPU6050 IMU & Gyroscope</h2>
        </div>
        <span className="text-xs px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-300 font-mono border border-amber-500/20">
          I2C 0x68
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Acceleration */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Acceleration</span>
            <Activity className="w-3.5 h-3.5 text-amber-400/80" />
          </div>
          <div className="space-y-1.5 font-mono text-xs">
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1.5 rounded">
              <span className="text-slate-400 font-bold">X:</span>
              <span className="text-white font-medium">{ax >= 0 ? `+${ax.toFixed(3)}` : ax.toFixed(3)} g</span>
            </div>
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1.5 rounded">
              <span className="text-slate-400 font-bold">Y:</span>
              <span className="text-white font-medium">{ay >= 0 ? `+${ay.toFixed(3)}` : ay.toFixed(3)} g</span>
            </div>
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1.5 rounded">
              <span className="text-slate-400 font-bold">Z:</span>
              <span className="text-white font-medium">{az >= 0 ? `+${az.toFixed(3)}` : az.toFixed(3)} g</span>
            </div>
          </div>
        </div>

        {/* Angular Velocity */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Angular Velocity</span>
            <Compass className="w-3.5 h-3.5 text-blue-400/80" />
          </div>
          <div className="space-y-1.5 font-mono text-xs">
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1.5 rounded">
              <span className="text-slate-400 font-bold">X:</span>
              <span className="text-white font-medium">{gx >= 0 ? `+${gx.toFixed(2)}` : gx.toFixed(2)} °/s</span>
            </div>
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1.5 rounded">
              <span className="text-slate-400 font-bold">Y:</span>
              <span className="text-white font-medium">{gy >= 0 ? `+${gy.toFixed(2)}` : gy.toFixed(2)} °/s</span>
            </div>
            <div className="flex items-center justify-between bg-slate-900/60 px-2 py-1.5 rounded">
              <span className="text-slate-400 font-bold">Z:</span>
              <span className="text-white font-medium">{gz >= 0 ? `+${gz.toFixed(2)}` : gz.toFixed(2)} °/s</span>
            </div>
          </div>
        </div>

        {/* Temperature */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">MPU Temperature</span>
            <Thermometer className="w-4 h-4 text-rose-400" />
          </div>
          <div className="my-auto py-2">
            <div className="text-3xl font-extrabold text-white font-mono flex items-baseline gap-1">
              {temp.toFixed(1)}
              <span className="text-sm font-medium text-slate-400">°C</span>
            </div>
            <div className="w-full bg-slate-800 rounded-full h-1.5 mt-3 overflow-hidden">
              <div
                className="bg-gradient-to-r from-blue-500 via-amber-500 to-rose-500 h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, ((temp - 20) / 40) * 100))}%` }}
              ></div>
            </div>
          </div>
          <div className="text-[11px] text-slate-400 flex justify-between">
            <span>20°C</span>
            <span>Sensor Nominal</span>
            <span>60°C</span>
          </div>
        </div>
      </div>
    </div>
  );
};
