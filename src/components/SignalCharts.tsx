import React from 'react';
import { HistoryRecord, NetworkFilter } from '../types';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Activity, BarChart2 } from 'lucide-react';
import { normalizeRat, normalizeBand } from '../utils/offlineMap';

interface SignalChartsProps {
  history: HistoryRecord[];
  networkFilter?: NetworkFilter;
}

export const SignalCharts: React.FC<SignalChartsProps> = ({ history, networkFilter = 'ALL' }) => {
  // Filter history records if a specific RAT or LTE Band is selected
  const displayHistory = React.useMemo(() => {
    if (networkFilter === 'ALL') return history;
    if (networkFilter === '4G') {
      return history.filter((h) => (h.rat || normalizeRat(h.network)) === '4G');
    }
    if (networkFilter === '2G') {
      return history.filter((h) => (h.rat || normalizeRat(h.network)) === '2G');
    }
    // LTE Band filtering (B3, B5, B40)
    return history.filter((h) => normalizeBand(h.band) === networkFilter);
  }, [history, networkFilter]);

  const lineColor =
    networkFilter === 'B3'
      ? '#3b82f6'
      : networkFilter === 'B5'
      ? '#14b8a6'
      : networkFilter === 'B40'
      ? '#f59e0b'
      : networkFilter === '2G'
      ? '#f97316'
      : '#10b981';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
      {/* RSRP History */}
      <div id="rsrp-history-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg h-full flex flex-col justify-between">
        <div className="min-h-[44px] flex items-center justify-between mb-3 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <span>Signal Strength History (RSRP)</span>
              {networkFilter !== 'ALL' && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                  {networkFilter} Only
                </span>
              )}
            </h3>
          </div>
          <span className="text-xs text-slate-400 font-mono">
            {displayHistory.length > 0 ? `${displayHistory[displayHistory.length - 1].rsrp} dBm` : '--'}
          </span>
        </div>

        <div className="h-56 w-full mt-2">
          {displayHistory.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              {networkFilter !== 'ALL'
                ? `No survey samples collected under ${networkFilter} yet`
                : 'Waiting for telemetry samples...'}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={displayHistory} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 10 }} />
                <YAxis
                  domain={[-130, -60]}
                  stroke="#64748b"
                  tick={{ fontSize: 10 }}
                  unit=" dBm"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                  formatter={(val: number, name: string, item: any) => [
                    `${val} dBm (${item.payload.rat || normalizeRat(item.payload.network)})`,
                    'RSRP',
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="rsrp"
                  stroke={lineColor}
                  strokeWidth={2}
                  dot={{ r: 2, fill: lineColor }}
                  activeDot={{ r: 4 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* RSRQ History */}
      <div id="rsrq-history-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg h-full flex flex-col justify-between">
        <div className="min-h-[44px] flex items-center justify-between mb-3 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <span>Signal Quality History (RSRQ)</span>
              {networkFilter !== 'ALL' && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                  {networkFilter} Only
                </span>
              )}
            </h3>
          </div>
          <span className="text-xs text-slate-400 font-mono">
            {displayHistory.length > 0 ? `${displayHistory[displayHistory.length - 1].rsrq} dB` : '--'}
          </span>
        </div>

        <div className="h-56 w-full mt-2">
          {displayHistory.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              {networkFilter !== 'ALL'
                ? `No survey samples collected under ${networkFilter} yet`
                : 'Waiting for telemetry samples...'}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={displayHistory} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 10 }} />
                <YAxis
                  domain={[-22, -2]}
                  stroke="#64748b"
                  tick={{ fontSize: 10 }}
                  unit=" dB"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                  formatter={(val: number, name: string, item: any) => [
                    `${val} dB (${item.payload.rat || normalizeRat(item.payload.network)})`,
                    'RSRQ',
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="rsrq"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#3b82f6' }}
                  activeDot={{ r: 4 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
};
