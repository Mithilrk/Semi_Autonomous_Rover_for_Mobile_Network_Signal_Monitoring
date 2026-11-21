import React from 'react';
import { HistoryRecord, NetworkFilter, RoverDirection } from '../types';
import { Radio, Zap, TowerControl } from 'lucide-react';
import { normalizeBand } from '../utils/offlineMap';

interface NetworkComparisonProps {
  history: HistoryRecord[];
  selectedRatFilter: NetworkFilter;
  onSelectRatFilter: (filter: NetworkFilter) => void;
  onSendModemRatLock: (cmd: RoverDirection) => void;
  currentNetwork: string;
  currentCellId?: string;
  currentModemMode?: string;
}

interface BandRow {
  key: NetworkFilter;
  name: string;
  sub: string;
  colorDot: string;
  activeBg: string;
  activeBorder: string;
}

const BANDS: BandRow[] = [
  {
    key: 'B3',
    name: 'Band 3',
    sub: '1800 MHz FDD',
    colorDot: 'bg-blue-400',
    activeBg: 'bg-blue-950/40',
    activeBorder: 'border-blue-500/50',
  },
  {
    key: 'B5',
    name: 'Band 5',
    sub: '850 MHz FDD',
    colorDot: 'bg-teal-400',
    activeBg: 'bg-teal-950/40',
    activeBorder: 'border-teal-500/50',
  },
  {
    key: 'B40',
    name: 'Band 40',
    sub: '2300 MHz TDD',
    colorDot: 'bg-amber-400',
    activeBg: 'bg-amber-950/40',
    activeBorder: 'border-amber-500/50',
  },
  {
    key: '2G',
    name: '2G GSM',
    sub: '900 / 1800 MHz',
    colorDot: 'bg-orange-400',
    activeBg: 'bg-orange-950/40',
    activeBorder: 'border-orange-500/50',
  },
];

export const NetworkComparison: React.FC<NetworkComparisonProps> = ({
  history,
  selectedRatFilter,
  onSelectRatFilter,
  onSendModemRatLock,
  currentCellId = '--',
  currentModemMode,
}) => {
  // Aggregate stats across supported bands
  const { stats, towerCount, cellChanges } = React.useMemo(() => {
    const total = history.length;
    const b3Records = history.filter((h) => normalizeBand(h.band) === 'B3');
    const b5Records = history.filter((h) => normalizeBand(h.band) === 'B5');
    const b40Records = history.filter((h) => normalizeBand(h.band) === 'B40');
    const gsmRecords = history.filter(
      (h) => h.rat === '2G' || (h.network && h.network.toUpperCase().includes('GSM'))
    );

    // Count unique cell towers (eNodeBs) and cell handover changes
    const uniqueTowers = new Set<string>();
    let changes = 0;
    let lastValidCell: string | null = null;

    history.forEach((h) => {
      if (h.cellId && h.cellId !== '--' && h.cellId !== '0') {
        const num = parseInt(h.cellId, 10);
        if (!isNaN(num) && num > 0) {
          const enodeb = Math.floor(num / 256);
          uniqueTowers.add(String(enodeb));
        }
        if (lastValidCell !== null && lastValidCell !== h.cellId) {
          changes++;
        }
        lastValidCell = h.cellId;
      }
    });

    const calcStats = (records: HistoryRecord[]) => {
      if (records.length === 0) {
        return {
          count: 0,
          avgRsrp: 0,
          avgRsrq: '0',
          deadZones: 0,
        };
      }

      let rsrpSum = 0;
      let rsrqSum = 0;
      let dead = 0;

      records.forEach((r) => {
        if (r.rsrp !== 0) {
          rsrpSum += r.rsrp;
          if (r.rsrp < -110) dead++;
        } else if (r.csq >= 0 && r.csq < 5) {
          dead++;
        }
        if (r.rsrq !== 0) rsrqSum += r.rsrq;
      });

      const n = records.length;
      return {
        count: n,
        avgRsrp: rsrpSum ? Math.round(rsrpSum / n) : 0,
        avgRsrq: rsrqSum ? (rsrqSum / n).toFixed(1) : '0',
        deadZones: dead,
      };
    };

    return {
      towerCount: uniqueTowers.size,
      cellChanges: changes,
      stats: {
        total,
        B3: calcStats(b3Records),
        B5: calcStats(b5Records),
        B40: calcStats(b40Records),
        GSM: calcStats(gsmRecords),
      },
    };
  }, [history]);

  // Current active eNodeB calculation
  const activeEnodeb = React.useMemo(() => {
    if (!currentCellId || currentCellId === '--' || currentCellId === '0') return '--';
    const num = parseInt(currentCellId, 10);
    return isNaN(num) || num <= 0 ? '--' : String(Math.floor(num / 256));
  }, [currentCellId]);

  const handleRowClick = (bandKey: NetworkFilter) => {
    if (selectedRatFilter === bandKey) {
      onSelectRatFilter('ALL');
    } else {
      onSelectRatFilter(bandKey);
    }
  };

  return (
    <div id="network-rat-analysis-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 border-b border-slate-800/80 pb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
            <Radio className="w-5 h-5 text-indigo-400" />
            <span>Band comparison</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Per-band statistics for this survey run. Click a row to filter.
          </p>
        </div>

        {/* Counter Metadata: Towers seen & Cell changes */}
        <div className="flex items-center gap-3 text-xs bg-slate-950/70 border border-slate-800 px-3 py-1.5 rounded-lg font-mono">
          <span className="text-slate-300">
            Towers seen: <strong className="text-indigo-400 font-bold">{towerCount}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-300">
            Cell changes: <strong className="text-emerald-400 font-bold">{cellChanges}</strong>
          </span>
          {selectedRatFilter !== 'ALL' && (
            <>
              <span className="text-slate-600">·</span>
              <button
                type="button"
                onClick={() => onSelectRatFilter('ALL')}
                className="text-[11px] text-amber-400 hover:text-amber-300 underline cursor-pointer"
                title="Reset filter to all bands"
              >
                Clear filter ({selectedRatFilter})
              </button>
            </>
          )}
        </div>
      </div>

      {/* Band Statistics Interactive Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-800/80 bg-slate-950/60 mb-4">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400 uppercase text-[11px] font-semibold tracking-wider bg-slate-900/60">
              <th className="py-3 px-4">Band</th>
              <th className="py-3 px-4 text-center">Samples</th>
              <th className="py-3 px-4 text-center">Avg RSRP</th>
              <th className="py-3 px-4 text-center">Avg RSRQ</th>
              <th className="py-3 px-4 text-center">Dead zones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 font-mono">
            {BANDS.map((b) => {
              const data = b.key === '2G' ? stats.GSM : (stats as any)[b.key];
              const isSelected = selectedRatFilter === b.key;

              return (
                <tr
                  key={b.key}
                  onClick={() => handleRowClick(b.key)}
                  className={`cursor-pointer transition-colors ${
                    isSelected
                      ? `${b.activeBg} font-semibold text-white`
                      : 'hover:bg-slate-850/80 text-slate-200'
                  }`}
                  title={`Click to filter dashboard by ${b.name}`}
                >
                  {/* Band Column with Name & Frequency */}
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${b.colorDot}`}></span>
                      <div>
                        <div className="font-bold font-sans text-white flex items-center gap-1.5">
                          <span>{b.name}</span>
                          {isSelected && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                              Active Filter
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 font-sans">{b.sub}</div>
                      </div>
                    </div>
                  </td>

                  {/* Samples Column */}
                  <td className="py-3 px-4 text-center text-slate-300 text-sm font-bold">
                    {data.count}
                  </td>

                  {/* Avg RSRP Column */}
                  <td className="py-3 px-4 text-center">
                    <span
                      className={`text-sm font-bold ${
                        data.avgRsrp !== 0
                          ? data.avgRsrp >= -85
                            ? 'text-emerald-400'
                            : data.avgRsrp >= -100
                            ? 'text-blue-400'
                            : 'text-amber-400'
                          : 'text-slate-500'
                      }`}
                    >
                      {data.avgRsrp !== 0 ? `${data.avgRsrp} dBm` : '--'}
                    </span>
                  </td>

                  {/* Avg RSRQ Column */}
                  <td className="py-3 px-4 text-center text-slate-300">
                    {data.avgRsrq !== '0' ? `${data.avgRsrq} dB` : '--'}
                  </td>

                  {/* Dead Zones Column */}
                  <td className="py-3 px-4 text-center">
                    <span
                      className={`font-bold ${
                        data.deadZones > 0 ? 'text-rose-400' : 'text-slate-500'
                      }`}
                    >
                      {data.deadZones}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Footer Strip: Active eNodeB info & Hardware RAT lock */}
      <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <TowerControl className="w-4 h-4 text-indigo-400 shrink-0" />
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-slate-400">Active eNodeB:</span>
            <span className="font-mono font-bold text-indigo-300 bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-800/50">
              {activeEnodeb}
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-400">Total Samples:</span>
            <span className="font-mono font-bold text-white">
              {stats.total}
            </span>
          </div>
        </div>

        {/* Hardware RAT lock buttons (highlights real AT+CNMP? mode from modem) */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-slate-500 text-[11px] hidden md:inline">Modem RAT:</span>
          <button
            type="button"
            onClick={() => onSendModemRatLock('A')}
            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer border ${
              currentModemMode === 'A'
                ? 'bg-indigo-600/30 text-indigo-200 border-indigo-400 ring-1 ring-indigo-400/50 font-semibold'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
            title="Auto Multi-Mode (4G + 2G)"
          >
            <Zap className="w-3 h-3 text-indigo-400" />
            <span>Auto</span>
          </button>
          <button
            type="button"
            onClick={() => onSendModemRatLock('4')}
            className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer border ${
              currentModemMode === '4'
                ? 'bg-emerald-600/30 text-emerald-200 border-emerald-400 ring-1 ring-emerald-400/50'
                : 'bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border-emerald-800/50'
            }`}
            title="Force 4G LTE Only"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            <span>Force 4G</span>
          </button>
          <button
            type="button"
            onClick={() => onSendModemRatLock('2')}
            className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer border ${
              currentModemMode === '2'
                ? 'bg-orange-600/30 text-orange-200 border-orange-400 ring-1 ring-orange-400/50'
                : 'bg-orange-950/60 hover:bg-orange-900/60 text-orange-300 border-orange-800/50'
            }`}
            title="Force 2G GSM Only"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-orange-400"></span>
            <span>Force 2G</span>
          </button>
        </div>
      </div>
    </div>
  );
};
