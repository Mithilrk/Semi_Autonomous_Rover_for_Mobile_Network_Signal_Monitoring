import React, { useState, useEffect } from 'react';
import { Wifi, Usb, HelpCircle, X, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';

interface ConnectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  roverIp: string;
  roverPort: number;
  onUpdateConfig: (ip: string, port: number) => void;
  isConnected: boolean;
  connectionStatus: 'connected' | 'connecting' | 'disconnected' | 'error';
  lastError?: string;
  onConnect: () => void;
  onDisconnect: () => void;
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
  connectionStatus,
  lastError,
  onConnect,
  onDisconnect,
  onConnectSerial,
  isSerialConnected,
}) => {
  const [ip, setIp] = useState(roverIp);
  const [port, setPort] = useState(roverPort.toString());

  useEffect(() => {
    setIp(roverIp);
    setPort(roverPort.toString());
  }, [roverIp, roverPort]);

  if (!isOpen) return null;

  const handleSaveAndConnect = () => {
    const parsedPort = parseInt(port, 10) || 5000;
    onUpdateConfig(ip.trim() || '192.168.4.1', parsedPort);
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
          {/* Sketch Info Banner */}
          <div className="bg-indigo-950/40 border border-indigo-500/30 rounded-xl p-3.5 flex items-start gap-3">
            <CheckCircle2 className="w-4 h-4 text-indigo-400 mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p className="font-semibold text-indigo-200">
                Rover Wi-Fi Access Point &amp; Socket Link
              </p>
              <p className="text-[11px] text-indigo-300/80 leading-relaxed">
                Connect your laptop or phone to the rover's Wi-Fi hotspot: <code className="text-white font-mono bg-slate-900 px-1 py-0.5 rounded">ROVER_ESP32</code> (Password: <code className="text-white font-mono bg-slate-900 px-1 py-0.5 rounded">rover123</code>). The rover serves telemetry on <code className="text-white font-mono bg-slate-900 px-1 py-0.5 rounded">192.168.4.1:5000</code>.
              </p>
            </div>
          </div>

          {/* Wi-Fi TCP configuration */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">TCP Socket Connection</span>
              <span className="font-mono text-[11px] text-slate-400">Default Port: 5000</span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">
                  Rover IP Address
                </label>
                <input
                  type="text"
                  value={ip}
                  onChange={(e) => setIp(e.target.value)}
                  placeholder="192.168.4.1"
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Port</label>
                <input
                  type="number"
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  placeholder="5000"
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Error or status message */}
            {lastError && (
              <div className="p-2.5 rounded bg-rose-950/40 border border-rose-800/60 text-rose-300 text-[11px] flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                <span>{lastError}</span>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              {!isConnected ? (
                <button
                  onClick={handleSaveAndConnect}
                  disabled={connectionStatus === 'connecting'}
                  className="flex-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold py-2 rounded-lg text-xs transition-colors shadow-md flex items-center justify-center gap-2"
                >
                  {connectionStatus === 'connecting' ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Connecting...
                    </>
                  ) : (
                    'Connect to Rover'
                  )}
                </button>
              ) : (
                <button
                  onClick={onDisconnect}
                  className="flex-1 bg-rose-600 hover:bg-rose-500 text-white font-semibold py-2 rounded-lg text-xs transition-colors shadow-md"
                >
                  Disconnect TCP Socket
                </button>
              )}
            </div>
          </div>

          {/* WebSerial USB option */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Usb className="w-4 h-4 text-blue-400" />
                <span className="font-semibold text-slate-200">
                  Direct USB Cable (WebSerial / 115200 Baud)
                </span>
              </div>
              {isSerialConnected && (
                <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Connected
                </span>
              )}
            </div>
            <p className="text-slate-400 text-[11px] leading-relaxed">
              If running in Chrome/Edge, you can plug the ESP32 USB cable directly into your computer. WebSerial streams telemetry and transmits WASD motor commands with zero network lag.
            </p>
            {hasWebSerial ? (
              <button
                onClick={onConnectSerial}
                className="mt-2 w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium border border-slate-700 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Usb className="w-3.5 h-3.5" />
                {isSerialConnected ? 'Disconnect Serial Port' : 'Select USB Serial / COM Port'}
              </button>
            ) : (
              <div className="text-[11px] text-amber-400/90 flex items-center gap-1.5 mt-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                WebSerial requires Google Chrome, Edge, or Opera.
              </div>
            )}
          </div>

          {/* Connection Steps */}
          <div className="border-t border-slate-800 pt-4">
            <div className="flex items-center gap-1.5 font-semibold text-slate-200 mb-2">
              <HelpCircle className="w-4 h-4 text-indigo-400" />
              <span>Step-by-Step Connection Guide:</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-slate-400 text-[11px] pl-1 leading-relaxed">
              <li>
                Power on the rover. The ESP32 broadcasts its standalone Wi-Fi hotspot: <strong className="text-white">ROVER_ESP32</strong> (Password: <strong className="text-white font-mono">rover123</strong>).
              </li>
              <li>
                On your laptop or phone, open Wi-Fi settings and join <strong className="text-white">ROVER_ESP32</strong>.
              </li>
              <li>
                <strong>Important:</strong> If your phone or computer prompts <em>"No internet access"</em>, choose <strong className="text-emerald-400">Keep Wi-Fi Connection</strong> / <strong className="text-emerald-400">Stay Connected</strong>.
              </li>
              <li>
                Confirm the IP above is set to <strong className="text-white font-mono">192.168.4.1</strong> and port <strong className="text-white font-mono">5000</strong>.
              </li>
              <li>
                Click <strong className="text-white">Connect to Rover</strong>. The dashboard will connect to the live TCP socket.
              </li>
              <li>
                <em>Alternative:</em> Connect a USB cable directly from the ESP32 to your laptop Chrome/Edge browser and click <strong className="text-white">Select USB Serial / COM Port</strong> at 115200 baud.
              </li>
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
