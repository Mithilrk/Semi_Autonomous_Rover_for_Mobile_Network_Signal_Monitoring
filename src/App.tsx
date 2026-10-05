import { useState, useEffect, useRef, useCallback } from 'react';
import { TelemetryData, HistoryRecord, RoverDirection } from './types';
import { NetworkStatus } from './components/NetworkStatus';
import { GpsStatus } from './components/GpsStatus';
import { ImuStatus } from './components/ImuStatus';
import { SignalCharts } from './components/SignalCharts';
import { RoverMap } from './components/RoverMap';
import { OledEmulator } from './components/OledEmulator';
import { RoverControls } from './components/RoverControls';
import { RawDataModal } from './components/RawDataModal';
import { ConnectionModal } from './components/ConnectionModal';
import {
  Wifi,
  Download,
  Trash2,
  Settings,
  Radio,
  Usb,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react';

export function App() {
  const [data, setData] = useState<TelemetryData | null>(null);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [currentCommand, setCurrentCommand] = useState<RoverDirection>('S');
  const [roverStatus, setRoverStatus] = useState<string>('STOPPED');
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [connectionStatus, setConnectionStatus] = useState<
    'connected' | 'connecting' | 'disconnected' | 'error'
  >('disconnected');
  const [lastError, setLastError] = useState<string | undefined>(undefined);
  const [lastCommandFeedback, setLastCommandFeedback] = useState<string | undefined>(undefined);
  const [isConnModalOpen, setIsConnModalOpen] = useState<boolean>(false);
  const [isRawModalOpen, setIsRawModalOpen] = useState<boolean>(false);

  // Default IP and port
  const defaultIp = (import.meta as any).env?.VITE_ROVER_DEFAULT_IP || '192.168.4.1';
  const defaultPort = Number((import.meta as any).env?.VITE_ROVER_DEFAULT_PORT) || 5000;
  const [roverIp, setRoverIp] = useState<string>(defaultIp);
  const [roverPort, setRoverPort] = useState<number>(defaultPort);
  const [isSerialConnected, setIsSerialConnected] = useState<boolean>(false);

  // Serial port ref
  const serialPortRef = useRef<any>(null);
  const serialReaderRef = useRef<any>(null);

  // Add data point to history (keep last 100 points matching Streamlit app.py)
  const appendHistory = useCallback((telemetry: TelemetryData) => {
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0];

    const record: HistoryRecord = {
      time: timeStr,
      timestamp: now.getTime(),
      rsrp: telemetry.rsrp,
      rsrq: telemetry.rsrq,
      csq: telemetry.csq,
      lat: telemetry.lat,
      lon: telemetry.lon,
    };

    setHistory((prev) => {
      const updated = [...prev, record];
      return updated.length > 100 ? updated.slice(-100) : updated;
    });
  }, []);

  // Connect to ESP32 rover TCP socket
  const handleConnectRover = useCallback(
    async (hostToConnect = roverIp, portToConnect = roverPort) => {
      setConnectionStatus('connecting');
      setLastError(undefined);
      try {
        const resp = await fetch('/api/rover/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ host: hostToConnect, port: portToConnect }),
        });
        const resJson = await resp.json();
        if (resJson.error) {
          setConnectionStatus('error');
          setLastError(resJson.error);
        }
      } catch (err: any) {
        setConnectionStatus('error');
        setLastError(err.message || 'Failed to trigger TCP connect');
      }
    },
    [roverIp, roverPort]
  );

  // Disconnect from rover TCP socket
  const handleDisconnectRover = useCallback(async () => {
    try {
      await fetch('/api/rover/disconnect', { method: 'POST' });
    } catch {
      // ignore
    }
    setIsConnected(false);
    setConnectionStatus('disconnected');
  }, []);

  // Check initial connection status & auto-connect on startup
  useEffect(() => {
    handleConnectRover(roverIp, roverPort);
  }, []);

  // Listen to SSE stream from backend TCP bridge
  useEffect(() => {
    const eventSource = new EventSource('/api/rover/stream');

    eventSource.onmessage = (e) => {
      try {
        const parsed = JSON.parse(e.data);
        if (parsed) {
          if (parsed._status) {
            if (parsed._status === 'connected') {
              setIsConnected(true);
              setConnectionStatus('connected');
              setLastError(undefined);
            } else if (parsed._status === 'disconnected') {
              setIsConnected(false);
              setConnectionStatus('disconnected');
              if (parsed.error) {
                setLastError(parsed.error);
              }
            }
          } else {
            // Valid telemetry packet received from ESP32!
            setIsConnected(true);
            setConnectionStatus('connected');
            setData(parsed as TelemetryData);
            appendHistory(parsed as TelemetryData);

            if (parsed.command) {
              setCurrentCommand(parsed.command);
            }
            if (parsed.rover) {
              setRoverStatus(parsed.rover);
            }
          }
        }
      } catch {
        // ignore parse error
      }
    };

    eventSource.onerror = () => {
      // Stream error
    };

    return () => {
      eventSource.close();
    };
  }, [appendHistory]);

  // Send rover motor command
  const handleSendCommand = useCallback(
    async (command: RoverDirection) => {
      setCurrentCommand(command);
      const directionLabel =
        command === 'F'
          ? 'FORWARD'
          : command === 'B'
          ? 'BACKWARD'
          : command === 'L'
          ? 'LEFT'
          : command === 'R'
          ? 'RIGHT'
          : 'STOPPED';
      setRoverStatus(directionLabel);

      // Instantly reflect command and rover status in data
      setData((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          command,
          rover: directionLabel,
        };
      });

      const timeStr = new Date().toTimeString().split(' ')[0];

      // 1. Send via USB WebSerial if connected
      if (serialPortRef.current && serialPortRef.current.writable) {
        try {
          const writer = serialPortRef.current.writable.getWriter();
          const encoder = new TextEncoder();
          await writer.write(encoder.encode(command + '\n'));
          writer.releaseLock();
          setLastCommandFeedback(`[${timeStr}] Sent '${command}' via USB Serial`);
        } catch (err: any) {
          setLastCommandFeedback(`[${timeStr}] USB Serial error: ${err.message}`);
        }
      }

      // 2. Dispatch via TCP bridge to ESP32
      try {
        const resp = await fetch('/api/rover/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command }),
        });
        const resData = await resp.json();
        if (resData.success) {
          setLastCommandFeedback(
            `[${timeStr}] Dispatched '${command}' (${directionLabel}) to ${roverIp}:${roverPort}`
          );
        } else if (resData.warning) {
          setLastCommandFeedback(`[${timeStr}] TCP Warning: ${resData.warning}`);
        }
      } catch (err: any) {
        setLastCommandFeedback(`[${timeStr}] TCP Command failed: ${err.message}`);
      }
    },
    [roverIp, roverPort]
  );

  // Direct WebSerial connection for physical USB CP210x connection
  const handleConnectSerial = async () => {
    if (isSerialConnected && serialPortRef.current) {
      try {
        if (serialReaderRef.current) {
          await serialReaderRef.current.cancel();
        }
        await serialPortRef.current.close();
        serialPortRef.current = null;
        setIsSerialConnected(false);
      } catch (err) {
        console.error('Error disconnecting serial:', err);
      }
      return;
    }

    if (!('serial' in navigator)) {
      alert('WebSerial is not supported in this browser. Please use Chrome, Edge, or Opera.');
      return;
    }

    try {
      const port = await (navigator as any).serial.requestPort();
      await port.open({ baudRate: 115200 });
      serialPortRef.current = port;
      setIsSerialConnected(true);
      setIsConnected(true);
      setConnectionStatus('connected');

      // Read serial loop
      const textDecoder = new TextDecoderStream();
      port.readable.pipeTo(textDecoder.writable);
      const reader = textDecoder.readable.getReader();
      serialReaderRef.current = reader;

      let buffer = '';

      (async () => {
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) {
              buffer += value;
              const lines = buffer.split('\n');
              buffer = lines.pop() || '';

              for (const line of lines) {
                const trimmed = line.trim();
                if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                  try {
                    const parsed: TelemetryData = JSON.parse(trimmed);
                    setData(parsed);
                    appendHistory(parsed);
                    if (parsed.command) setCurrentCommand(parsed.command as RoverDirection);
                    if (parsed.rover) setRoverStatus(parsed.rover);
                  } catch {
                    // ignore malformed line
                  }
                }
              }
            }
          }
        } catch (readErr) {
          console.error('Serial read error:', readErr);
        } finally {
          reader.releaseLock();
        }
      })();
    } catch (err) {
      console.error('Serial connection failed:', err);
    }
  };

  // Export history to CSV matching Streamlit
  const exportCsv = () => {
    if (history.length === 0) return;
    const headers = ['time', 'rsrp', 'rsrq', 'csq', 'lat', 'lon'];
    const rows = history.map((h) => [
      h.time,
      h.rsrp,
      h.rsrq,
      h.csq,
      h.lat ?? '',
      h.lon ?? '',
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `rover_telemetry_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '_')}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const clearHistory = () => {
    setHistory([]);
  };

  const handleUpdateConfig = (ip: string, port: number) => {
    setRoverIp(ip);
    setRoverPort(port);
    handleConnectRover(ip, port);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-indigo-500/30 selection:text-indigo-200">
      {/* Top Navigation / App Bar */}
      <header className="sticky top-0 z-40 bg-slate-900/80 backdrop-blur-md border-b border-slate-800 px-4 lg:px-8 py-3">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Logo & Title */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center text-xl shadow-lg shadow-indigo-500/20">
              🚙
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold text-white tracking-tight">
                  Mobile Network Rover
                </h1>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  Sketch 2
                </span>
              </div>
              <p className="text-xs text-slate-400">
                ESP32 &bull; A7670C LTE &bull; TinyGPS &bull; MPU6050 &bull; SSD1306
              </p>
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Connection Status Pill */}
            <button
              onClick={() => setIsConnModalOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-750 border border-slate-700 text-xs text-slate-200 transition-colors cursor-pointer shadow-sm"
              title="Configure Rover Connection (IP / Serial)"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isConnected
                    ? 'bg-emerald-400 animate-pulse'
                    : connectionStatus === 'connecting'
                    ? 'bg-amber-400 animate-ping'
                    : 'bg-rose-400'
                }`}
              ></span>
              <span className="font-medium">
                {isSerialConnected
                  ? 'USB Serial'
                  : isConnected
                  ? `Connected: ${roverIp}`
                  : connectionStatus === 'connecting'
                  ? `Connecting to ${roverIp}...`
                  : `Disconnected (${roverIp})`}
              </span>
              <Settings className="w-3.5 h-3.5 text-slate-400 ml-1" />
            </button>

            {/* Quick Reconnect */}
            {!isConnected && !isSerialConnected && (
              <button
                onClick={() => handleConnectRover(roverIp, roverPort)}
                disabled={connectionStatus === 'connecting'}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors shadow-sm cursor-pointer"
                title="Retry connecting to ESP32 TCP socket"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    connectionStatus === 'connecting' ? 'animate-spin' : ''
                  }`}
                />
                <span>Retry</span>
              </button>
            )}

            {/* Direct USB Serial Quick Button */}
            {!isSerialConnected && typeof navigator !== 'undefined' && 'serial' in navigator && (
              <button
                onClick={handleConnectSerial}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition-colors shadow-sm cursor-pointer"
                title="Connect via USB cable (WebSerial / 115200)"
              >
                <Usb className="w-3.5 h-3.5 text-blue-400" />
                <span className="hidden md:inline">USB</span> Serial
              </button>
            )}

            {/* Export CSV */}
            <button
              onClick={exportCsv}
              disabled={history.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-xs font-medium text-slate-200 transition-colors shadow-sm cursor-pointer"
              title="Export recorded telemetry data to CSV"
            >
              <Download className="w-3.5 h-3.5 text-indigo-400" />
              <span className="hidden md:inline">Export</span> CSV
            </button>

            {/* Clear History */}
            <button
              onClick={clearHistory}
              disabled={history.length === 0}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
              title="Clear telemetry history"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Dashboard Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Hardware Connection Banner if no telemetry data yet */}
        {!data && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 shrink-0">
                  <Radio className="w-6 h-6 animate-pulse" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <span>Awaiting Telemetry Packets from ESP32</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-mono">
                      Rover_Main_Sketch2
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 max-w-2xl leading-relaxed">
                    The dashboard is ready to receive live telemetry from the ESP32 (A7670C LTE modem, TinyGPS NEO-6M, and MPU6050 IMU) and transmit motor drive commands.
                  </p>
                </div>
              </div>

              {/* Quick Config Inputs */}
              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                <input
                  type="text"
                  value={roverIp}
                  onChange={(e) => setRoverIp(e.target.value)}
                  placeholder="ESP32 IP (e.g. 192.168.43.120)"
                  className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500 min-w-[180px]"
                />
                <input
                  type="number"
                  value={roverPort}
                  onChange={(e) => setRoverPort(Number(e.target.value) || 5000)}
                  placeholder="5000"
                  className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono w-20 focus:outline-none focus:border-indigo-500"
                />
                <button
                  onClick={() => handleConnectRover(roverIp, roverPort)}
                  disabled={connectionStatus === 'connecting'}
                  className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      connectionStatus === 'connecting' ? 'animate-spin' : ''
                    }`}
                  />
                  <span>Connect</span>
                </button>
              </div>
            </div>

            {/* Guide steps */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80 text-xs">
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-indigo-600/30 text-indigo-400 font-bold text-[11px] flex items-center justify-center shrink-0">
                  1
                </span>
                <div>
                  <span className="font-semibold text-slate-200 block mb-0.5">
                    Check Wi-Fi Hotspot
                  </span>
                  <p className="text-[11px] text-slate-400">
                    In <code className="text-indigo-300">Rover_Main_Sketch2.ino</code>, ensure <code className="text-slate-300">WIFI_SSID</code> &amp; <code className="text-slate-300">WIFI_PASSWORD</code> match your phone/router hotspot.
                  </p>
                </div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-indigo-600/30 text-indigo-400 font-bold text-[11px] flex items-center justify-center shrink-0">
                  2
                </span>
                <div>
                  <span className="font-semibold text-slate-200 block mb-0.5">
                    Get IP from Serial Monitor
                  </span>
                  <p className="text-[11px] text-slate-400">
                    Open Arduino Serial Monitor (115200 baud). Find: <code className="text-indigo-300">Connect dashboard to: [IP]:5000</code>.
                  </p>
                </div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-indigo-600/30 text-indigo-400 font-bold text-[11px] flex items-center justify-center shrink-0">
                  3
                </span>
                <div>
                  <span className="font-semibold text-slate-200 block mb-0.5">
                    Direct USB WebSerial Option
                  </span>
                  <p className="text-[11px] text-slate-400">
                    Or simply plug the ESP32 via USB and click <strong>USB Serial</strong> above to stream and drive directly over cable.
                  </p>
                </div>
              </div>
            </div>

            {lastError && (
              <div className="bg-rose-950/30 border border-rose-800/40 rounded-lg p-2.5 text-xs text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Notice: {lastError}. If testing locally on the same Wi-Fi, run the dashboard on your laptop.</span>
              </div>
            )}
          </div>
        )}

        {/* Top Grid: LTE Network Status & GPS Status */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <NetworkStatus data={data} />
          </div>
          <div>
            <GpsStatus data={data} />
          </div>
        </div>

        {/* Middle Grid: Live GPS Map (2 cols) & Controls + OLED Display (1 col) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <RoverMap
              lat={data?.lat ?? null}
              lon={data?.lon ?? null}
              history={history}
              roverStatus={roverStatus}
            />
          </div>
          <div className="space-y-6">
            <RoverControls
              currentCommand={currentCommand}
              roverStatus={roverStatus}
              onSendCommand={handleSendCommand}
              lastCommandFeedback={lastCommandFeedback}
            />
            <OledEmulator data={data} />
          </div>
        </div>

        {/* IMU Sensors: 3-Axis Accelerometer, Gyroscope & Temperature */}
        <ImuStatus data={data} />

        {/* Signal Quality Trends: RSRP, RSRQ & CSQ charts */}
        <SignalCharts history={history} />
      </main>

      {/* Footer */}
      <footer className="bg-slate-900 border-t border-slate-800 py-4 px-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>ESP32 Mobile Network Monitoring Rover &bull; Firmware: Rover_Main_Sketch2.ino</span>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsRawModalOpen(true)}
              className="text-slate-400 hover:text-indigo-300 transition-colors underline cursor-pointer"
            >
              Raw Telemetry JSON
            </button>
            <button
              onClick={() => setIsConnModalOpen(true)}
              className="text-slate-400 hover:text-indigo-300 transition-colors underline cursor-pointer"
            >
              Connection Settings
            </button>
          </div>
        </div>
      </footer>

      {/* Raw Data & Packet Inspector Modal */}
      <RawDataModal
        isOpen={isRawModalOpen}
        onClose={() => setIsRawModalOpen(false)}
        data={data}
        onInjectData={(customData) => {
          setData(customData);
          appendHistory(customData);
        }}
      />

      {/* Connection & IP Settings Modal */}
      <ConnectionModal
        isOpen={isConnModalOpen}
        onClose={() => setIsConnModalOpen(false)}
        roverIp={roverIp}
        roverPort={roverPort}
        onUpdateConfig={handleUpdateConfig}
        isConnected={isConnected}
        connectionStatus={connectionStatus}
        lastError={lastError}
        onConnect={() => handleConnectRover(roverIp, roverPort)}
        onDisconnect={handleDisconnectRover}
        onConnectSerial={handleConnectSerial}
        isSerialConnected={isSerialConnected}
      />
    </div>
  );
}
export default App;
