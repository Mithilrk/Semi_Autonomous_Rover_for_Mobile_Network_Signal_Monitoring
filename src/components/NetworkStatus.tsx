import React from 'react';
import { TelemetryData } from '../types';
import { Radio, Signal, Cpu, Hash } from 'lucide-react';

interface NetworkStatusProps {
  data: TelemetryData | null;
}

export const NetworkStatus: React.FC<NetworkStatusProps> = ({ data }) => {
  const network = data?.network || '--';
  const registration = data?.registration || '--';
  const csq = data?.csq !== undefined && data?.csq !== -1 ? data.csq : '--';
  const rsrp = data?.rsrp !== undefined ? `${data.rsrp} dBm` : '--';
  const rsrq = data?.rsrq !== undefined ? `${data.rsrq} dB` : '--';
  const mccmnc = data?.mccmnc || '--';
  const cellId = data?.cell_id || '--';
  const band = data?.band || '--';

  // RSRP evaluation
  let rsrpQuality = 'Unknown';
  let rsrpColor = 'text-slate-400';
  if (data?.rsrp !== undefined && data.rsrp !== 0) {
    if (data.rsrp >= -80) {
      rsrpQuality = 'Excellent';
      rsrpColor = 'text-emerald-400';
    } else if (data.rsrp >= -90) {
      rsrpQuality = 'Good';
      rsrpColor = 'text-blue-400';
    } else if (data.rsrp >= -100) {
      rsrpQuality = 'Fair';
      rsrpColor = 'text-amber-400';
    } else {
      rsrpQuality = 'Poor';
      rsrpColor = 'text-rose-400';
    }
  }

  return (
    <div id="network-status-panel" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg">
      <div className="flex items-center justify-between mb-4 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <Radio className="w-5 h-5 text-indigo-400" />
          <h2 className="text-base font-semibold text-slate-100">LTE Network Status</h2>
        </div>
        <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-300 font-mono border border-indigo-500/20">
          SIMCOM A7670C
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Network */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <span className="text-xs text-slate-400 font-medium block">Network</span>
          <div className="text-lg font-bold text-white mt-1 flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            {network}
          </div>
        </div>

        {/* Registration */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <span className="text-xs text-slate-400 font-medium block">Registration</span>
          <div className="text-lg font-bold text-white mt-1">{registration}</div>
        </div>

        {/* CSQ */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium block">CSQ</span>
            <Signal className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="text-lg font-bold text-white mt-1">
            {csq} <span className="text-xs font-normal text-slate-400">/ 31</span>
          </div>
        </div>

        {/* RSRP */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium block">RSRP</span>
            <span className={`text-[10px] font-semibold uppercase ${rsrpColor}`}>{rsrpQuality}</span>
          </div>
          <div className={`text-lg font-bold mt-1 ${rsrpColor}`}>{rsrp}</div>
        </div>

        {/* RSRQ */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <span className="text-xs text-slate-400 font-medium block">RSRQ</span>
          <div className="text-lg font-bold text-white mt-1">{rsrq}</div>
        </div>

        {/* MCC/MNC */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <span className="text-xs text-slate-400 font-medium block">MCC / MNC</span>
          <div className="text-lg font-bold text-white mt-1 font-mono">{mccmnc}</div>
        </div>

        {/* Cell ID */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium block">Cell ID</span>
            <Hash className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="text-lg font-bold text-white mt-1 font-mono truncate">{cellId}</div>
        </div>

        {/* Band */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium block">LTE Band</span>
            <Cpu className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="text-sm font-semibold text-white mt-1.5 truncate" title={band}>
            {band}
          </div>
        </div>
      </div>
    </div>
  );
};
