import React from 'react';
import { HistoryRecord, NetworkFilter, RoverDirection } from '../types';
import { Radio, Signal, ShieldAlert, BarChart3, Lock, Zap, CheckCircle2 } from 'lucide-react';

interface NetworkComparisonProps {
  history: HistoryRecord[];
  selectedRatFilter: NetworkFilter;
  onSelectRatFilter: (filter: NetworkFilter) => void;
  onSendModemRatLock: (cmd: RoverDirection) => void;
  currentNetwork: string;
}

export const NetworkComparison: React.FC<NetworkComparisonProps> = ({
  history,
  selectedRatFilter,
  onSelectRatFilter,
  onSendModemRatLock,
  currentNetwork,
}) => {
  // Aggregate stats per RAT
  const stats = React.useMemo(() => {
    const total = history.length;
    const lteRecords = history.filter((h) => h.rat === '4G' || (h.network && h.network.toUpperCase().includes('LTE')));
    const wcdmaRecords = history.filter((h) => h.rat === '3G' || (h.network && (h.network.toUpperCase().includes('3G') || h.network.toUpperCase().includes('WCDMA'))));
    const gsmRecords = history.filter((h) => h.rat === '2G' || (h.network && (h.network.toUpperCase().includes('2G') || h.network.toUpperCase().includes('GSM'))));

    const calcStats = (records: HistoryRecord[]) => {
      if (records.length === 0) {
        return {
          count: 0,
          avgRsrp: 0,
          avgRsrq: 0,
          avgCsq: 0,
          deadZones: 0,
          goodZones: 0,
          minRsrp: 0,
          maxRsrp: 0,
        };
      }

      let rsrpSum = 0;
      let rsrqSum = 0;
      let csqSum = 0;
      let dead = 0;
      let good = 0;
      let minR = 0;
      let maxR = -200;

      records.forEach((r) => {
        if (r.rsrp !== 0) {
          rsrpSum += r.rsrp;
          if (r.rsrp < minR || minR === 0) minR = r.rsrp;
          if (r.rsrp > maxR) maxR = r.rsrp;
          if (r.rsrp < -105) dead++;
          else if (r.rsrp >= -90) good++;
        }
        if (r.rsrq !== 0) rsrqSum += r.rsrq;
        if (r.csq > 0) csqSum += r.csq;
      });

      const n = records.length;
      return {
        count: n,
        avgRsrp: rsrpSum ? Math.round(rsrpSum / n) : 0,
        avgRsrq: rsrqSum ? (rsrqSum / n).toFixed(1) : '0',
        avgCsq: csqSum ? Math.round(csqSum / n) : 0,
        deadZones: dead,
        goodZones: good,
        minRsrp: minR,
        maxRsrp: maxR === -200 ? 0 : maxR,
      };
    };

    return {
      total,
      '4G': calcStats(lteRecords),
      '3G': calcStats(wcdmaRecords),
      '2G': calcStats(gsmRecords),
    };
  }, [history]);

  return (
    <div id="network-rat-analysis-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <span>Multi-Network RAT Analysis</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                4G LTE / 3G / 2G Comparative
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              Filter survey samples by cellular technology &amp; send AT+CNMP mode lock to A7670C
            </p>
          </div>
        </div>

        {/* Network RAT Filter Tabs */}
        <div className="flex items-center bg-slate-950 p-1 rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={() => onSelectRatFilter('ALL')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
              selectedRatFilter === 'ALL'
                ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All ({stats.total})
          </button>
          <button
            type="button"
            onClick={() => onSelectRatFilter('4G')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer flex items-center gap-1 ${
              selectedRatFilter === '4G'
                ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            4G LTE ({stats['4G'].count})
          </button>
          <button
            type="button"
            onClick={() => onSelectRatFilter('3G')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer flex items-center gap-1 ${
              selectedRatFilter === '3G'
                ? 'bg-amber-600 text-white shadow-sm shadow-amber-600/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
            3G WCDMA ({stats['3G'].count})
          </button>
          <button
            type="button"
            onClick={() => onSelectRatFilter('2G')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer flex items-center gap-1 ${
              selectedRatFilter === '2G'
                ? 'bg-orange-600 text-white shadow-sm shadow-orange-600/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-orange-400"></span>
            2G GSM ({stats['2G'].count})
          </button>
        </div>
      </div>

      {/* Comparative Statistics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
        {/* 4G LTE Column */}
        <div
          className={`rounded-xl p-4 border transition-all ${
            selectedRatFilter === '4G' || selectedRatFilter === 'ALL'
              ? 'bg-slate-950/80 border-emerald-500/30 ring-1 ring-emerald-500/20'
              : 'bg-slate-950/30 border-slate-800/60 opacity-60'
          }`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50"></span>
              <span className="font-bold text-sm text-slate-100">4G LTE (Cat-1)</span>
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-800/40">
              {stats['4G'].count} samples
            </span>
          </div>

          <div className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between text-slate-400">
              <span>Avg RSRP (Power):</span>
              <span className="font-mono font-bold text-emerald-400">
                {stats['4G'].avgRsrp !== 0 ? `${stats['4G'].avgRsrp} dBm` : '--'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Avg RSRQ (Quality):</span>
              <span className="font-mono text-slate-200">
                {stats['4G'].avgRsrq !== '0' ? `${stats['4G'].avgRsrq} dB` : '--'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Avg CSQ:</span>
              <span className="font-mono text-slate-200">
                {stats['4G'].avgCsq > 0 ? `${stats['4G'].avgCsq}/31` : '--'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Dead Zones (&lt; -105 dBm):</span>
              <span className="font-mono font-semibold text-rose-400">
                {stats['4G'].deadZones} points
              </span>
            </div>
            <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-800/60 text-[11px]">
              <span>Coverage Reliability:</span>
              <span className="font-bold text-emerald-300">
                {stats['4G'].count > 0
                  ? `${Math.round(((stats['4G'].count - stats['4G'].deadZones) / stats['4G'].count) * 100)}%`
                  : '--'}
              </span>
            </div>
          </div>
        </div>

        {/* 3G WCDMA Column */}
        <div
          className={`rounded-xl p-4 border transition-all ${
            selectedRatFilter === '3G' || selectedRatFilter === 'ALL'
              ? 'bg-slate-950/80 border-amber-500/30 ring-1 ring-amber-500/20'
              : 'bg-slate-950/30 border-slate-800/60 opacity-60'
          }`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-sm shadow-amber-400/50"></span>
              <span className="font-bold text-sm text-slate-100">3G WCDMA / UMTS</span>
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-800/40">
              {stats['3G'].count} samples
            </span>
          </div>

          <div className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between text-slate-400">
              <span>Avg Signal Level:</span>
              <span className="font-mono font-bold text-amber-400">
                {stats['3G'].avgRsrp !== 0 ? `${stats['3G'].avgRsrp} dBm` : '--'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Avg Quality (Ec/Io):</span>
              <span className="font-mono text-slate-200">
                {stats['3G'].avgRsrq !== '0' ? `${stats['3G'].avgRsrq} dB` : '--'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Avg CSQ:</span>
              <span className="font-mono text-slate-200">
                {stats['3G'].avgCsq > 0 ? `${stats['3G'].avgCsq}/31` : '--'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Dead Zones:</span>
              <span className="font-mono font-semibold text-rose-400">
                {stats['3G'].deadZones} points
              </span>
            </div>
            <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-800/60 text-[11px]">
              <span>Coverage Reliability:</span>
              <span className="font-bold text-amber-300">
                {stats['3G'].count > 0
                  ? `${Math.round(((stats['3G'].count - stats['3G'].deadZones) / stats['3G'].count) * 100)}%`
                  : '--'}
              </span>
            </div>
          </div>
        </div>

        {/* 2G GSM Column */}
        <div
          className={`rounded-xl p-4 border transition-all ${
            selectedRatFilter === '2G' || selectedRatFilter === 'ALL'
              ? 'bg-slate-950/80 border-orange-500/30 ring-1 ring-orange-500/20'
              : 'bg-slate-950/30 border-slate-800/60 opacity-60'
          }`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-400 shadow-sm shadow-orange-400/50"></span>
              <span className="font-bold text-sm text-slate-100">2G GSM / EDGE</span>
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-orange-950/60 text-orange-300 border border-orange-800/40">
              {stats['2G'].count} samples
            </span>
          </div>

          <div className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between text-slate-400">
              <span>Avg RSSI:</span>
              <span className="font-mono font-bold text-orange-400">
                {stats['2G'].avgRsrp !== 0 ? `${stats['2G'].avgRsrp} dBm` : stats['2G'].avgCsq > 0 ? `CSQ ${stats['2G'].avgCsq}` : '--'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Carrier Band:</span>
              <span className="font-mono text-slate-200">GSM 900 / 1800</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Avg CSQ:</span>
              <span className="font-mono text-slate-200">
                {stats['2G'].avgCsq > 0 ? `${stats['2G'].avgCsq}/31` : '--'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Dead Zones:</span>
              <span className="font-mono font-semibold text-rose-400">
                {stats['2G'].deadZones} points
              </span>
            </div>
            <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-800/60 text-[11px]">
              <span>Coverage Reliability:</span>
              <span className="font-bold text-orange-300">
                {stats['2G'].count > 0
                  ? `${Math.round(((stats['2G'].count - stats['2G'].deadZones) / stats['2G'].count) * 100)}%`
                  : '--'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Reviewer Hardware Control: Force / Lock Modem RAT (AT+CNMP) */}
      <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-indigo-400 shrink-0" />
          <div>
            <div className="text-xs font-semibold text-slate-200 flex items-center gap-2">
              <span>Hardware Modem RAT Selection (A7670C)</span>
              <span className="text-[10px] text-slate-400 font-mono">Current: {currentNetwork}</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Send AT+CNMP preferred network mode commands directly over Wi-Fi / Serial to test cellular handoffs
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onSendModemRatLock('A')}
            className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
            title="Auto Multi-Mode (AT+CNMP=2)"
          >
            <Zap className="w-3 h-3 text-indigo-400" />
            <span>Auto Multi-RAT</span>
          </button>
          <button
            type="button"
            onClick={() => onSendModemRatLock('4')}
            className="px-2.5 py-1.5 rounded bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-800/50 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
            title="Force 4G LTE Only (AT+CNMP=38)"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span>Force 4G LTE</span>
          </button>
          <button
            type="button"
            onClick={() => onSendModemRatLock('3')}
            className="px-2.5 py-1.5 rounded bg-amber-950/60 hover:bg-amber-900/60 text-amber-300 border border-amber-800/50 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
            title="Force 3G WCDMA Only (AT+CNMP=14)"
          >
            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
            <span>Force 3G</span>
          </button>
          <button
            type="button"
            onClick={() => onSendModemRatLock('2')}
            className="px-2.5 py-1.5 rounded bg-orange-950/60 hover:bg-orange-900/60 text-orange-300 border border-orange-800/50 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
            title="Force 2G GSM Only (AT+CNMP=13)"
          >
            <span className="w-2 h-2 rounded-full bg-orange-400"></span>
            <span>Force 2G GSM</span>
          </button>
        </div>
      </div>
    </div>
  );
};
