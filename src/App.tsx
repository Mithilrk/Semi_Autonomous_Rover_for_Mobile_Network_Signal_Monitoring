import { useState, useEffect, useRef, useCallback } from 'react';
import { TelemetryData, HistoryRecord, RoverDirection, NetworkFilter } from './types';
import { NetworkStatus } from './components/NetworkStatus';
import { GpsStatus } from './components/GpsStatus';
import { ImuStatus } from './components/ImuStatus';
import { SignalCharts } from './components/SignalCharts';
import { RoverMap } from './components/RoverMap';
import { OledEmulator } from './components/OledEmulator';
import { RoverControls } from './components/RoverControls';
import { NetworkComparison } from './components/NetworkComparison';
import { ConnectionModal } from './components/ConnectionModal';
import { normalizeRat } from './utils/offlineMap';
import {
  Wifi,
  Download,
  Trash2,
  Settings,
  Usb,
  AlertCircle,
} from 'lucide-react';

const defaultTelemetry: TelemetryData = {
  lat: 0,
  lon: 0,
  sat: 0,
  network: '--',
  registration: '--',
  mccmnc: '--',
  cell_hex: '--',
  cell_id: '--',
  band: '--',
  earfcn: '--',
  csq: -1,
  rsrp: 0,
  rsrq: 0,
  ax: 0,
  ay: 0,
  az: 0,
  gx: 0,
  gy: 0,
  gz: 0,
  temperature: 0,
  rover: 'STOPPED',
  command: 'S',
  mode: undefined,
};

const STORAGE_KEY = 'rover_survey_history_v2';
const MAX_HISTORY_SAMPLES = 2000;

function loadStoredHistory(): HistoryRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.slice(-MAX_HISTORY_SAMPLES);
      }
    }
  } catch (err) {
    console.warn('Failed to load stored survey history:', err);
  }
  return [];
}

export function App() {
  const [data, setData] = useState<TelemetryData>(defaultTelemetry);
  const [history, setHistory] = useState<HistoryRecord[]>(loadStoredHistory);
  const [selectedRatFilter, setSelectedRatFilter] = useState<NetworkFilter>('ALL');
  const [currentCommand, setCurrentCommand] = useState<RoverDirection>('S');
  const [roverStatus, setRoverStatus] = useState<string>('STOPPED');
  const [isTcpConnected, setIsTcpConnected] = useState<boolean>(false);
  const [isSerialConnected, setIsSerialConnected] = useState<boolean>(false);
  const [connectionStatus, setConnectionStatus] = useState<
    'connected' | 'connecting' | 'disconnected' | 'error'
  >('disconnected');
  const [lastError, setLastError] = useState<string | undefined>(undefined);
  const [lastCommandFeedback, setLastCommandFeedback] = useState<string | undefined>(undefined);
  const [isConnModalOpen, setIsConnModalOpen] = useState<boolean>(false);
  const [serialNotice, setSerialNotice] = useState<string | null>(null);

  // Sync history to localStorage across reloads
  useEffect(() => {
    try {
      if (history.length > 0) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (err) {
      console.warn('Failed to persist history to localStorage:', err);
    }
  }, [history]);

  // Default IP and port
  const defaultIp = (import.meta as any).env?.VITE_ROVER_DEFAULT_IP || '192.168.4.1';
  const defaultPort = Number((import.meta as any).env?.VITE_ROVER_DEFAULT_PORT) || 5000;
  const [roverIp, setRoverIp] = useState<string>(defaultIp);
  const [roverPort, setRoverPort] = useState<number>(defaultPort);

  // Serial port ref
  const serialPortRef = useRef<any>(null);
  const serialReaderRef = useRef<any>(null);

  const isConnected = isSerialConnected || isTcpConnected;

  // Add data point to history with single standard timestamp (YYYY-MM-DD HH:mm:ss) up to 2000 samples
  const appendHistory = useCallback((telemetry: TelemetryData) => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const timeStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    const rat = normalizeRat(telemetry.network);

    const record: HistoryRecord = {
      time: timeStr,
      timestamp: now.getTime(),
      rsrp: telemetry.rsrp,
      rsrq: telemetry.rsrq,
      csq: telemetry.csq,
      lat: telemetry.lat,
      lon: telemetry.lon,
      network: telemetry.network,
      rat: rat,
      band: telemetry.band,
      cellId: telemetry.cell_id,
    };

    setHistory((prev) => {
      const updated = [...prev, record];
      return updated.length > MAX_HISTORY_SAMPLES ? updated.slice(-MAX_HISTORY_SAMPLES) : updated;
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
    setIsTcpConnected(false);
    if (!isSerialConnected) {
      setConnectionStatus('disconnected');
    }
  }, [isSerialConnected]);

  // Sync bridge status and auto-connect over TCP when running locally
  useEffect(() => {
    const isLocal =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    fetch('/api/rover/status')
      .then((r) => r.json())
      .then((status) => {
        if (status?.connected) {
          setIsTcpConnected(true);
          setConnectionStatus('connected');
        } else if (isLocal) {
          handleConnectRover(roverIp, roverPort);
        }
      })
      .catch(() => {
        if (isLocal) {
          handleConnectRover(roverIp, roverPort);
        }
      });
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
              setIsTcpConnected(true);
              setConnectionStatus('connected');
              setLastError(undefined);
            } else if (parsed._status === 'disconnected') {
              setIsTcpConnected(false);
              if (!serialPortRef.current) {
                setConnectionStatus('disconnected');
              }
              if (parsed.error) {
                setLastError(parsed.error);
              }
            }
          } else {
            // Valid telemetry packet received from ESP32 via TCP bridge!
            setIsTcpConnected(true);
            setConnectionStatus('connected');
            setData(parsed as TelemetryData);
            appendHistory(parsed as TelemetryData);

            if (parsed.command) {
              setCurrentCommand(parsed.command as RoverDirection);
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

    return () => {
      eventSource.close();
    };
  }, [appendHistory]);

  // Send rover motor command or modem RAT lock command
  const handleSendCommand = useCallback(
    async (command: RoverDirection) => {
      setCurrentCommand(command);

      const isRatCommand = command === '4' || command === '2' || command === 'A';
      const directionLabel =
        command === 'F'
          ? 'MOVING FWD'
          : command === 'B'
          ? 'MOVING REV'
          : command === 'L'
          ? 'TURNING L'
          : command === 'R'
          ? 'TURNING R'
          : command === 'H'
          ? 'HORN'
          : command === '4'
          ? 'LOCK 4G LTE'
          : command === '2'
          ? 'LOCK 2G GSM'
          : command === 'A'
          ? 'AUTO 4G/2G'
          : 'STOPPED';

      if (!isRatCommand) {
        setRoverStatus(directionLabel);
        setData((prev) => ({
          ...prev,
          command,
          rover: directionLabel,
        }));
      }

      // If connected via WebSerial
      if (serialPortRef.current && isSerialConnected) {
        try {
          const writer = serialPortRef.current.writable.getWriter();
          const encoder = new TextEncoder();
          await writer.write(encoder.encode(command + '\n'));
          writer.releaseLock();
          setLastCommandFeedback(`[WebSerial] Sent: ${command} (${directionLabel})`);
          return;
        } catch (err: any) {
          console.error('Failed to write command to WebSerial:', err);
        }
      }

      // Otherwise send over TCP API bridge
      try {
        const resp = await fetch('/api/rover/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command }),
        });
        const resJson = await resp.json();
        if (resJson.success) {
          setLastCommandFeedback(`[TCP Bridge] Sent: ${command} (${directionLabel})`);
        } else {
          setLastCommandFeedback(resJson.warning || `Failed: ${resJson.error || 'Not connected'}`);
        }
      } catch {
        // ignore
      }
    },
    [isSerialConnected]
  );

  // WebSerial Handler
  const handleConnectSerial = async () => {
    if (isSerialConnected && serialPortRef.current) {
      try {
        if (serialReaderRef.current) {
          await serialReaderRef.current.cancel();
          serialReaderRef.current = null;
        }
        await serialPortRef.current.close();
        serialPortRef.current = null;
        setIsSerialConnected(false);
        if (!isTcpConnected) {
          setConnectionStatus('disconnected');
        }
        setLastCommandFeedback('Disconnected from USB Serial.');
      } catch (err: any) {
        setLastError(err.message || 'Failed to disconnect USB Serial');
      }
      return;
    }

    if (!('serial' in navigator)) {
      setSerialNotice(
        'WebSerial is not supported in this browser. Please use Google Chrome or Microsoft Edge.'
      );
      return;
    }

    try {
      setConnectionStatus('connecting');
      setSerialNotice(null);

      const port = await (navigator as any).serial.requestPort();
      await port.open({ baudRate: 115200 });
      serialPortRef.current = port;
      setIsSerialConnected(true);
      setConnectionStatus('connected');
      setLastCommandFeedback('Connected to ESP32 via USB Serial (115200 baud)');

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
                    const parsed = JSON.parse(trimmed);
                    setData(parsed as TelemetryData);
                    appendHistory(parsed as TelemetryData);
                    if (parsed.command) {
                      setCurrentCommand(parsed.command as RoverDirection);
                    }
                    if (parsed.rover) {
                      setRoverStatus(parsed.rover);
                    }
                  } catch {
                    // ignore JSON parse error
                  }
                }
              }
            }
          }
        } catch {
          // ignore stream error
        } finally {
          setIsSerialConnected(false);
          serialPortRef.current = null;
        }
      })();
    } catch (err: any) {
      setIsSerialConnected(false);
      let errorMsg = err.message || 'Serial connection failed.';
      if (
        errorMsg.includes('Failed to open') ||
        errorMsg.includes('Access denied') ||
        errorMsg.includes('in use') ||
        errorMsg.includes('busy')
      ) {
        errorMsg =
          'COM Port is Busy! Please close the Arduino IDE Serial Monitor so Chrome can open the USB serial port.';
      }
      setLastError(errorMsg);
      setSerialNotice(errorMsg);
    }
  };

  // Export history to CSV with single, unified standard timestamp
  const exportCsv = () => {
    if (history.length === 0) return;
    const headers = ['timestamp', 'rsrp_dbm', 'rsrq_db', 'csq', 'rat', 'network', 'band', 'cell_id', 'latitude', 'longitude'];
    const rows = history.map((h) => [
      `"${h.time}"`,
      h.rsrp,
      h.rsrq,
      h.csq,
      h.rat ?? normalizeRat(h.network),
      `"${h.network || ''}"`,
      `"${h.band || ''}"`,
      `"${h.cellId || ''}"`,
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
      `rover_telemetry_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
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
              <h1 className="text-lg font-bold text-white tracking-tight">
                Mobile Network Monitoring Rover
              </h1>
              <p className="text-xs text-slate-400">
                Real-Time Cellular Signal &amp; Environmental Telemetry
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
                  isConnected ? 'bg-emerald-400' : 'bg-rose-400'
                }`}
              ></span>
              <span className="font-medium">
                {isSerialConnected
                  ? 'USB Serial Connected'
                  : isTcpConnected
                  ? `Wi-Fi AP: ${roverIp}`
                  : connectionStatus === 'connecting'
                  ? `Connecting (${roverIp})...`
                  : `Disconnected (${roverIp})`}
              </span>
              <Settings className="w-3.5 h-3.5 text-slate-400 ml-1" />
            </button>

            {/* Direct Wi-Fi Connect Button */}
            {!isTcpConnected ? (
              <button
                onClick={() => handleConnectRover(roverIp, roverPort)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-200 text-xs font-semibold transition-colors shadow-sm cursor-pointer"
                title="Connect wirelessly via Wi-Fi AP (192.168.4.1:5000)"
              >
                <Wifi className="w-3.5 h-3.5 text-cyan-400" />
                <span>Connect Wi-Fi</span>
              </button>
            ) : (
              <button
                onClick={handleDisconnectRover}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/20 text-emerald-300 text-xs font-semibold transition-colors shadow-sm cursor-pointer hover:bg-emerald-600/30"
                title="Wi-Fi connected. Click to disconnect."
              >
                <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                <span>Wi-Fi Online</span>
              </button>
            )}

            {/* Direct USB Serial Quick Button */}
            {typeof navigator !== 'undefined' && 'serial' in navigator && (
              <button
                onClick={handleConnectSerial}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors shadow-sm cursor-pointer ${
                  isSerialConnected
                    ? 'bg-emerald-600/30 text-emerald-300 border-emerald-500/40 hover:bg-emerald-600/40'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500'
                }`}
                title={
                  isSerialConnected
                    ? 'Click to disconnect USB serial'
                    : 'Connect directly to ESP32 COM port over USB cable'
                }
              >
                <Usb className="w-3.5 h-3.5" />
                <span>{isSerialConnected ? 'Disconnect USB' : 'Connect USB Serial'}</span>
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

      {/* Notice Banner if COM port busy or error */}
      {serialNotice && (
        <div className="bg-amber-950/40 border-b border-amber-800/50 px-4 py-2 text-xs text-amber-200 flex items-center justify-between">
          <div className="max-w-7xl mx-auto flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{serialNotice}</span>
          </div>
          <button
            onClick={() => setSerialNotice(null)}
            className="text-amber-400 hover:text-white ml-2 text-sm"
          >
            &times;
          </button>
        </div>
      )}

      {/* Main Dashboard Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Row 1: Cellular Network Radio Status (2 cols) & GPS Navigation (1 col) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          <div className="lg:col-span-2 flex flex-col">
            <NetworkStatus data={data} />
          </div>
          <div className="lg:col-span-1 flex flex-col">
            <GpsStatus data={data} />
          </div>
        </div>

        {/* Row 2: Live Heatmap Field Map (2 cols) & Directional Rover Controls (1 col) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          <div className="lg:col-span-2 flex flex-col">
            <RoverMap
              lat={data?.lat ?? null}
              lon={data?.lon ?? null}
              history={history}
              roverStatus={roverStatus}
              currentRsrp={data?.rsrp ?? 0}
              currentCsq={data?.csq ?? -1}
              networkFilter={selectedRatFilter}
              onFilterChange={setSelectedRatFilter}
            />
          </div>
          <div className="lg:col-span-1 flex flex-col">
            <RoverControls
              currentCommand={currentCommand}
              roverStatus={roverStatus}
              onSendCommand={handleSendCommand}
              lastCommandFeedback={lastCommandFeedback}
            />
          </div>
        </div>

        {/* Row 3: Multi-Network RAT Comparative Matrix & Hardware Lock (Full Width) */}
        <NetworkComparison
          history={history}
          selectedRatFilter={selectedRatFilter}
          onSelectRatFilter={setSelectedRatFilter}
          onSendModemRatLock={handleSendCommand}
          currentNetwork={data.network}
          currentCellId={data.cell_id}
          currentModemMode={data.mode}
        />

        {/* Row 4: MPU6050 IMU Telemetry (2 cols) & SSD1306 Hardware OLED Mirror (1 col) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          <div className="lg:col-span-2 flex flex-col">
            <ImuStatus data={data} />
          </div>
          <div className="lg:col-span-1 flex flex-col">
            <OledEmulator data={data} />
          </div>
        </div>

        {/* Row 5: RF Signal Quality Trends: RSRP & CSQ Charts (Full Width) */}
        <SignalCharts history={history} networkFilter={selectedRatFilter} />
      </main>

      {/* Footer */}
      <footer className="bg-slate-900 border-t border-slate-800 py-4 px-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>Mobile Network Monitoring Rover</span>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsConnModalOpen(true)}
              className="text-slate-400 hover:text-indigo-300 transition-colors underline cursor-pointer"
            >
              Connection Settings
            </button>
          </div>
        </div>
      </footer>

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
