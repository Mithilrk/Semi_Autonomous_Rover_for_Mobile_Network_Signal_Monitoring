import { useState, useEffect, useRef, useCallback } from 'react';
import { TelemetryData, HistoryRecord, RoverDirection } from './types';
import { RoverSimulator } from './services/simulator';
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
  Play,
  Pause,
  Radio,
} from 'lucide-react';

export function App() {
  const [data, setData] = useState<TelemetryData | null>(null);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [isConnected, setIsConnected] = useState<boolean>(true);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isConnModalOpen, setIsConnModalOpen] = useState<boolean>(false);
  const [roverIp, setRoverIp] = useState<string>('192.168.4.1');
  const [roverPort, setRoverPort] = useState<number>(5000);
  const [isSerialConnected, setIsSerialConnected] = useState<boolean>(false);

  // Serial port ref
  const serialPortRef = useRef<any>(null);
  const serialReaderRef = useRef<any>(null);

  // Simulator instance
  const simulatorRef = useRef<RoverSimulator>(new RoverSimulator());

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

  // Update loop for simulator
  useEffect(() => {
    if (!isSimulating || isPaused) return;

    // Immediately run one step
    const initial = simulatorRef.current.step(1.0);
    setData(initial);
    appendHistory(initial);

    const timer = setInterval(() => {
      const nextTelemetry = simulatorRef.current.step(1.0);
      setData(nextTelemetry);
      appendHistory(nextTelemetry);
    }, 1000);

    return () => clearInterval(timer);
  }, [isSimulating, isPaused, appendHistory]);

  // Network TCP bridge stream (when connected via Wi-Fi AP 192.168.4.1)
  useEffect(() => {
    if (isSimulating || isSerialConnected || !isConnected) return;

    // Trigger connection on backend
    fetch('/api/rover/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ host: roverIp, port: roverPort }),
    }).catch(() => {});

    // Listen to SSE stream
    const eventSource = new EventSource('/api/rover/stream');
    eventSource.onmessage = (e) => {
      try {
        const parsed = JSON.parse(e.data);
        if (parsed && !parsed._status) {
          setData(parsed as TelemetryData);
          appendHistory(parsed as TelemetryData);
        }
      } catch {
        // ignore parse error
      }
    };

    return () => {
      eventSource.close();
    };
  }, [isSimulating, isSerialConnected, isConnected, roverIp, roverPort, appendHistory]);

  // Send rover motor command
  const handleSendCommand = useCallback(
    async (command: RoverDirection) => {
      simulatorRef.current.setCommand(command);

      // If serial is connected, send command byte over serial
      if (serialPortRef.current && serialPortRef.current.writable) {
        try {
          const writer = serialPortRef.current.writable.getWriter();
          const encoder = new TextEncoder();
          await writer.write(encoder.encode(command + '\n'));
          writer.releaseLock();
        } catch (err) {
          console.error('Failed to send command over serial:', err);
        }
      }

      // If Wi-Fi bridge is active, dispatch to backend API
      if (!isSimulating && !isSerialConnected) {
        fetch('/api/rover/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command }),
        }).catch(() => {});
      }

      // Update current telemetry state immediately
      setData((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          command,
          rover: simulatorRef.current.getStatus(),
        };
      });
    },
    [isSimulating, isSerialConnected]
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
      alert('WebSerial is not supported in this browser. Use Chrome or Edge.');
      return;
    }

    try {
      const port = await (navigator as any).serial.requestPort();
      await port.open({ baudRate: 115200 });
      serialPortRef.current = port;
      setIsSerialConnected(true);
      setIsSimulating(false); // Switch from simulator to real serial stream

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

  // Clear history
  const clearHistory = () => {
    setHistory([]);
  };

  // Inject custom JSON packet
  const handleInjectData = (customData: TelemetryData) => {
    setData(customData);
    appendHistory(customData);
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
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                  v2.0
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
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                }`}
              ></span>
              <span className="font-medium">
                {isSerialConnected
                  ? 'USB Serial'
                  : isSimulating
                  ? 'Hardware Sim'
                  : `AP: ${roverIp}`}
              </span>
              <Settings className="w-3.5 h-3.5 text-slate-400 ml-1" />
            </button>

            {/* Play/Pause telemetry stream */}
            {isSimulating && (
              <button
                onClick={() => setIsPaused(!isPaused)}
                title={isPaused ? 'Resume stream' : 'Pause stream'}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 transition-colors"
              >
                {isPaused ? (
                  <Play className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Pause className="w-4 h-4 text-amber-400" />
                )}
              </button>
            )}

            {/* Export CSV */}
            <button
              onClick={exportCsv}
              disabled={history.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-xs font-medium text-slate-200 transition-colors shadow-sm"
              title="Export recorded telemetry data to CSV"
            >
              <Download className="w-3.5 h-3.5 text-indigo-400" />
              <span className="hidden md:inline">Export</span> CSV
            </button>

            {/* Clear History */}
            <button
              onClick={clearHistory}
              disabled={history.length === 0}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-slate-400 hover:text-rose-400 transition-colors"
              title="Clear telemetry history"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Dashboard Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Banner if no data */}
        {!data && (
          <div className="bg-indigo-950/40 border border-indigo-500/30 rounded-xl p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Radio className="w-5 h-5 text-indigo-400 animate-spin" />
              <div>
                <p className="text-sm font-semibold text-indigo-200">
                  Waiting for telemetry packets from ESP32...
                </p>
                <p className="text-xs text-indigo-300/80">
                  Ensure rover AP is connected at {roverIp}:{roverPort} or activate the hardware simulator.
                </p>
              </div>
            </div>
            <button
              onClick={() => setIsSimulating(true)}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium transition-colors"
            >
              Start Simulator
            </button>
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
              roverStatus={data?.rover ?? 'STOPPED'}
            />
          </div>

          <div className="space-y-6 flex flex-col justify-between">
            {/* L298N Motor Controls */}
            <RoverControls
              currentCommand={(data?.command as RoverDirection) || 'S'}
              roverStatus={data?.rover || 'STOPPED'}
              onSendCommand={handleSendCommand}
            />

            {/* SSD1306 OLED Display Emulator */}
            <OledEmulator data={data} />
          </div>
        </div>

        {/* IMU Sensors Grid */}
        <ImuStatus data={data} />

        {/* Signal Strength & Quality Charts */}
        <SignalCharts history={history} />

        {/* Raw Telemetry JSON Inspector */}
        <RawDataModal data={data} onInjectData={handleInjectData} />
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 py-4 px-6 text-center text-xs text-slate-400 bg-slate-950">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>Mobile Network Monitoring Rover &bull; ESP32 Dual-Core &bull; SIMCOM A7670C</span>
          <div className="flex items-center gap-4">
            <span>Samples recorded: {history.length}</span>
            <span>Update interval: 1000ms</span>
          </div>
        </div>
      </footer>

      {/* Connection Settings Modal */}
      <ConnectionModal
        isOpen={isConnModalOpen}
        onClose={() => setIsConnModalOpen(false)}
        roverIp={roverIp}
        roverPort={roverPort}
        onUpdateConfig={(ip, port) => {
          setRoverIp(ip);
          setRoverPort(port);
        }}
        isConnected={isConnected}
        onConnect={() => {
          setIsConnected(true);
          setIsConnModalOpen(false);
        }}
        onDisconnect={() => {
          setIsConnected(false);
          setIsConnModalOpen(false);
        }}
        isSimulating={isSimulating}
        onToggleSimulator={(val) => {
          setIsSimulating(val);
        }}
        onConnectSerial={handleConnectSerial}
        isSerialConnected={isSerialConnected}
      />
    </div>
  );
}

export default App;
