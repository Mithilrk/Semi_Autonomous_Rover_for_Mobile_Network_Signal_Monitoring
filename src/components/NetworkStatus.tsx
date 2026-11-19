import React from 'react';
import { TelemetryData } from '../types';
import { Radio, Signal, Cpu, Hash, CreditCard, CheckCircle2, Activity, Globe } from 'lucide-react';
import { detectSimProvider } from '../utils/simProvider';

interface NetworkStatusProps {
  data: TelemetryData | null;
}

export const NetworkStatus: React.FC<NetworkStatusProps> = ({ data }) => {
  const network = data?.network || '--';
  const registration = data?.registration || '--';
  const csq = data?.csq !== undefined && data.csq >= 0 && data.csq <= 31 ? data.csq : '--';
  const rsrq =
    data?.rsrq !== undefined && data.rsrq !== 0 && data.rsrq !== 255 ? `${data.rsrq} dB` : '--';
  const mccmnc = data?.mccmnc || '--';
  const cellId = data?.cell_id || '--';
  const band = data?.band || '--';

  // Identify SIM card inserted into the module
  const simInfo = detectSimProvider(network, mccmnc);

  // RSRP / RSSI signal quality evaluation (with 2G GSM fallback)
  let rsrpQuality = 'Unknown';
  let rsrpColor = 'text-slate-400';
  let displaySignalPower = '--';

  if (data?.rsrp !== undefined && data.rsrp !== 0 && data.rsrp !== 255) {
    displaySignalPower = `${data.rsrp} dBm`;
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
  } else if (data?.csq !== undefined && data.csq > 0 && data.csq <= 31) {
    // 2G GSM Mode RSSI derivation: RSSI = 2 * CSQ - 113 dBm
    const derivedRssi = -113 + 2 * data.csq;
    displaySignalPower = `${derivedRssi} dBm (2G)`;
    if (data.csq >= 20) {
      rsrpQuality = 'Good (2G)';
      rsrpColor = 'text-blue-400';
    } else if (data.csq >= 10) {
      rsrpQuality = 'Fair (2G)';
      rsrpColor = 'text-amber-400';
    } else {
      rsrpQuality = 'Poor (2G)';
      rsrpColor = 'text-rose-400';
    }
  }

  // Calculate eNodeB if decimal cell ID is available
  let enodebInfo = '';
  if (cellId && cellId !== '--') {
    const num = parseInt(cellId, 10);
    if (!isNaN(num) && num > 256) {
      const enb = Math.floor(num / 256);
      const sector = num % 256;
      enodebInfo = `eNB ${enb} · S${sector}`;
    }
  }

  return (
    <div
      id="network-status-panel"
      className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg h-full flex flex-col justify-between"
    >
      {/* Panel Header */}
      <div className="min-h-[44px] flex items-center justify-between gap-3 mb-4 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <Radio className="w-5 h-5 text-indigo-400" />
          <h2 className="text-base font-semibold text-slate-100">Cellular Radio Status</h2>
        </div>

        {/* Carrier Badge if Recognized */}
        {simInfo.isRecognized ? (
          <div
            className={`flex items-center gap-2 px-3 py-1 rounded-lg border text-xs font-semibold shadow-sm ${simInfo.badgeBg} ${simInfo.badgeBorder} ${simInfo.badgeText}`}
            title={`Carrier: ${simInfo.name}`}
          >
            <CreditCard className="w-3.5 h-3.5 shrink-0" />
            <span className="font-bold">{simInfo.name}</span>
          </div>
        ) : (
          <div className="text-xs text-slate-400 font-mono">SIMCOM A7670C</div>
        )}
      </div>

      {/* Symmetrical 2x4 Metric Grid with Pixel-Perfect Height Alignment */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
        {/* 1. Active Operator */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between min-h-[76px]">
          <div className="flex items-center justify-between h-4">
            <span className="text-xs text-slate-400 font-medium truncate">Operator</span>
            <Radio className="w-3.5 h-3.5 text-indigo-400/80 shrink-0" />
          </div>
          <div className="flex items-center gap-1.5 h-7">
            <span
              className="inline-block w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: simInfo.isRecognized ? simInfo.brandColor : '#6366f1' }}
            ></span>
            <span className="text-base font-bold text-white truncate">
              {simInfo.isRecognized ? simInfo.name : network}
            </span>
          </div>
        </div>

        {/* 2. Registration */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between min-h-[76px]">
          <div className="flex items-center justify-between h-4">
            <span className="text-xs text-slate-400 font-medium truncate">Registration</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400/80 shrink-0" />
          </div>
          <div className="flex items-center h-7">
            <span
              className={`text-base font-bold truncate ${
                registration === 'NO_MODEM' || registration === 'NO_SIM' || registration === 'DENIED'
                  ? 'text-rose-400'
                  : registration === 'SEARCHING' ||
                    registration === 'NO_SERVICE' ||
                    registration === 'SIM_LOCKED'
                  ? 'text-amber-400'
                  : registration === 'REGISTERED' ||
                    registration === 'ROAMING' ||
                    registration === 'Online'
                  ? 'text-emerald-400'
                  : 'text-white'
              }`}
              title={registration}
            >
              {registration}
            </span>
          </div>
        </div>

        {/* 3. CSQ Metric */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between min-h-[76px]">
          <div className="flex items-center justify-between h-4">
            <span className="text-xs text-slate-400 font-medium truncate">CSQ Metric</span>
            <Signal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
          <div className="flex items-center h-7 text-base font-bold text-white">
            <span>{csq}</span>
            <span className="text-xs font-normal text-slate-400 ml-1">/ 31</span>
          </div>
        </div>

        {/* 4. RSRP */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between min-h-[76px]">
          <div className="flex items-center justify-between h-4">
            <span className="text-xs text-slate-400 font-medium truncate">RSRP Power</span>
            <span className={`text-[10px] font-semibold uppercase ${rsrpColor}`}>{rsrpQuality}</span>
          </div>
          <div className={`flex items-center h-7 text-base font-bold ${rsrpColor} truncate`}>
            {displaySignalPower}
          </div>
        </div>

        {/* 5. RSRQ Quality */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between min-h-[76px]">
          <div className="flex items-center justify-between h-4">
            <span className="text-xs text-slate-400 font-medium truncate">RSRQ Quality</span>
            <Activity className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
          <div className="flex items-center h-7 text-base font-bold text-white truncate">
            {rsrq}
          </div>
        </div>

        {/* 6. MCC / MNC */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between min-h-[76px]">
          <div className="flex items-center justify-between h-4">
            <span className="text-xs text-slate-400 font-medium truncate">MCC / MNC</span>
            <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
          <div className="flex items-center h-7 text-base font-bold text-white font-mono truncate">
            {mccmnc}
          </div>
        </div>

        {/* 7. Cell ID */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between min-h-[76px]">
          <div className="flex items-center justify-between h-4">
            <span className="text-xs text-slate-400 font-medium truncate">Cell ID</span>
            <Hash className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between h-7 overflow-hidden">
            <span className="text-base font-bold text-white font-mono truncate" title={cellId}>
              {cellId}
            </span>
            {enodebInfo && (
              <span className="text-[10px] text-indigo-300 font-mono shrink-0 ml-1 hidden sm:inline" title="Derived eNodeB ID">
                {enodebInfo}
              </span>
            )}
          </div>
        </div>

        {/* 8. LTE Frequency Band */}
        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between min-h-[76px]">
          <div className="flex items-center justify-between h-4">
            <span className="text-xs text-slate-400 font-medium truncate">Frequency Band</span>
            <Cpu className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
          <div className="flex items-center h-7 text-base font-bold text-white truncate" title={band}>
            {band}
          </div>
        </div>
      </div>
    </div>
  );
};
