import React from 'react';
import { HistoryRecord } from '../types';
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

interface SignalChartsProps {
  history: HistoryRecord[];
}

export const SignalCharts: React.FC<SignalChartsProps> = ({ history }) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* RSRP History */}
      <div id="rsrp-history-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg flex flex-col">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-100">Signal Strength History (RSRP)</h3>
          </div>
          <span className="text-xs text-slate-400 font-mono">
            {history.length > 0 ? `${history[history.length - 1].rsrp} dBm` : '--'}
          </span>
        </div>

        <div className="h-56 w-full mt-2">
          {history.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              Waiting for telemetry samples...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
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
                  formatter={(val: number) => [`${val} dBm`, 'RSRP']}
                />
                <Line
                  type="monotone"
                  dataKey="rsrp"
                  stroke="#10b981"
                  strokeWidth={2}
                  dot={{ r: 2, fill: '#10b981' }}
                  activeDot={{ r: 4 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* RSRQ History */}
      <div id="rsrq-history-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg flex flex-col">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-100">Signal Quality History (RSRQ)</h3>
          </div>
          <span className="text-xs text-slate-400 font-mono">
            {history.length > 0 ? `${history[history.length - 1].rsrq} dB` : '--'}
          </span>
        </div>

        <div className="h-56 w-full mt-2">
          {history.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              Waiting for telemetry samples...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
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
                  formatter={(val: number) => [`${val} dB`, 'RSRQ']}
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
