import React, { useState } from 'react';
import { Wifi, Usb, Cpu, HelpCircle, X, CheckCircle2, AlertCircle } from 'lucide-react';

interface ConnectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  roverIp: string;
  roverPort: number;
  onUpdateConfig: (ip: string, port: number) => void;
  isConnected: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  isSimulating: boolean;
  onToggleSimulator: (val: boolean) => void;
  onConnectSerial: () => void;
  isSerialConnected: boolean;
}

export const ConnectionModal: React.FC<ConnectionModalProps> = ({
  isOpen,
  onClose,
  roverIp,
  roverPort,
  onUpdateConfig,
  isConnected,
  onConnect,
  onDisconnect,
  isSimulating,
  onToggleSimulator,
  onConnectSerial,
  isSerialConnected,
}) => {
  const [ip, setIp] = useState(roverIp);
  const [port, setPort] = useState(roverPort.toString());

  if (!isOpen) return null;

  const handleSave = () => {
    onUpdateConfig(ip, parseInt(port, 10) || 5000);
  };

  const hasWebSerial = typeof navigator !== 'undefined' && 'serial' in navigator;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Wifi className="w-5 h-5 text-indigo-400" />
            <h2 className="text-base font-bold text-white">Rover Hardware Connection</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6 text-xs text-slate-300">
          {/* Simulation Toggle */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-emerald-400" />
                <span className="font-semibold text-slate-200">Built-in Hardware Simulator</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSimulating}
                  onChange={(e) => onToggleSimulator(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>
            <p className="text-slate-400 text-[11px] leading-relaxed">
              Generates continuous real-time telemetry matching ESP32 firmware output (A7670C LTE, TinyGPSPlus, MPU6050, and L298N movement dynamics).
            </p>
          </div>

          {/* Wi-Fi AP Mode configuration */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">ESP32 Wi-Fi Access Point (AP)</span>
              <span className="font-mono text-[11px] text-slate-400">SSID: ROVER_ESP32</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Rover IP</label>
                <input
                  type="text"
                  value={ip}
                  onChange={(e) => setIp(e.target.value)}
                  onBlur={handleSave}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">TCP Port</label>
                <input
                  type="number"
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  onBlur={handleSave}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              {!isConnected ? (
                <button
                  onClick={onConnect}
                  className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold py-2 rounded-lg text-xs transition-colors shadow-md"
                >
                  Connect to Rover
                </button>
              ) : (
                <button
                  onClick={onDisconnect}
                  className="flex-1 bg-rose-600 hover:bg-rose-500 text-white font-semibold py-2 rounded-lg text-xs transition-colors shadow-md"
                >
                  Disconnect Rover
                </button>
              )}
            </div>
          </div>

          {/* WebSerial USB option */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Usb className="w-4 h-4 text-blue-400" />
                <span className="font-semibold text-slate-200">Direct USB Serial (CP210x / 115200)</span>
              </div>
              {isSerialConnected && (
                <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Connected
                </span>
              )}
            </div>
            <p className="text-slate-400 text-[11px]">
              Directly connect to the ESP32 USB COM port via Chrome/Edge WebSerial API to read debug serial telemetry and send motor commands.
            </p>
            {hasWebSerial ? (
              <button
                onClick={onConnectSerial}
                className="mt-2 w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium border border-slate-700 transition-colors flex items-center justify-center gap-2"
              >
                <Usb className="w-3.5 h-3.5" />
                {isSerialConnected ? 'Disconnect Serial Port' : 'Select Serial / COM Port'}
              </button>
            ) : (
              <div className="text-[11px] text-amber-400/90 flex items-center gap-1.5 mt-1">
                <AlertCircle className="w-3.5 h-3.5" />
                WebSerial requires Google Chrome, Edge, or Opera.
              </div>
            )}
          </div>

          {/* Connection Steps from app.py */}
          <div className="border-t border-slate-800 pt-4">
            <div className="flex items-center gap-1.5 font-semibold text-slate-200 mb-2">
              <HelpCircle className="w-4 h-4 text-indigo-400" />
              <span>Hardware Connection Checklist</span>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-slate-400 text-[11px] pl-1">
              <li>Power the rover with 2S/3S Li-Po battery.</li>
              <li>Wait for ESP32 access point <code className="text-indigo-300">ROVER_ESP32</code> to broadcast.</li>
              <li>Connect your laptop Wi-Fi to <code className="text-indigo-300">ROVER_ESP32</code>.</li>
              <li>Enter Wi-Fi password: <code className="text-indigo-300">rover123</code>.</li>
              <li>The ESP32 streams sensor telemetry every 5,000 ms.</li>
            </ol>
          </div>
        </div>

        <div className="p-4 bg-slate-950 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-medium transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
