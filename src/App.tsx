import { useState, useEffect, useRef, useCallback } from 'react';
import { TelemetryData, HistoryRecord, RoverDirection, NetworkFilter, NetworkRAT } from './types';
import { NetworkStatus } from './components/NetworkStatus';
import { GpsStatus } from './components/GpsStatus';
import { ImuStatus } from './components/ImuStatus';
import { SignalCharts } from './components/SignalCharts';
import { RoverMap } from './components/RoverMap';
import { OledEmulator } from './components/OledEmulator';
import { RoverControls } from './components/RoverControls';
import { NetworkComparison } from './components/NetworkComparison';
import { RawDataModal } from './components/RawDataModal';
import { ConnectionModal } from './components/ConnectionModal';
import { normalizeRat } from './utils/offlineMap';
import {
  Wifi,
  Download,
  Trash2,
  Settings,
  Usb,
  CheckCircle2,
  RefreshCw,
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
};

export function App() {
  const [data, setData] = useState<TelemetryData>(defaultTelemetry);
  const [hasReceivedPackets, setHasReceivedPackets] = useState<boolean>(false);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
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
  const [isRawModalOpen, setIsRawModalOpen] = useState<boolean>(false);
  const [serialNotice, setSerialNotice] = useState<string | null>(null);

  // Default IP and port
  const defaultIp = (import.meta as any).env?.VITE_ROVER_DEFAULT_IP || '192.168.4.1';
  const defaultPort = Number((import.meta as any).env?.VITE_ROVER_DEFAULT_PORT) || 5000;
  const [roverIp, setRoverIp] = useState<string>(defaultIp);
  const [roverPort, setRoverPort] = useState<number>(defaultPort);

  // Serial port ref
  const serialPortRef = useRef<any>(null);
  const serialReaderRef = useRef<any>(null);

  const isConnected = isSerialConnected || isTcpConnected || hasReceivedPackets;

  // Add data point to history with normalized RAT classification
  const appendHistory = useCallback((telemetry: TelemetryData) => {
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0];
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
      return updated.length > 150 ? updated.slice(-150) : updated;
    });
  }, []);

  // Handler for demo walk-test survey simulation at CMRIT Campus
  const handleInjectSimulatedPoint = useCallback(
    (simPoint: any) => {
      const now = new Date();
      const timeStr = now.toTimeString().split(' ')[0];

      const simTelemetry: TelemetryData = {
        ...data,
        lat: simPoint.lat,
        lon: simPoint.lon,
        sat: 8,
        rsrp: simPoint.rsrp,
        rsrq: simPoint.rsrq,
        csq: simPoint.csq,
        network: simPoint.network,
        band: simPoint.band,
        rover: 'SIMULATING',
      };

      setData(simTelemetry);

      const record: HistoryRecord = {
        time: timeStr,
        timestamp: now.getTime(),
        rsrp: simPoint.rsrp,
        rsrq: simPoint.rsrq,
        csq: simPoint.csq,
        lat: simPoint.lat,
        lon: simPoint.lon,
        network: simPoint.network,
        rat: simPoint.rat,
        band: simPoint.band,
      };

      setHistory((prev) => {
        const updated = [...prev, record];
        return updated.length > 150 ? updated.slice(-150) : updated;
      });

      setLastCommandFeedback(`[${timeStr}] RF Drive-Test Survey: ${simPoint.note} (${simPoint.rat})`);
    },
    [data]
  );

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

  // Only attempt auto-connect over TCP if running locally on localhost
  useEffect(() => {
    const isLocal =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    if (isLocal) {
      handleConnectRover(roverIp, roverPort);
    }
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
              // Only mark disconnected if serial is also not connected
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
            setHasReceivedPackets(true);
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

      const isRatCommand = command === '4' || command === '3' || command === '2' || command === 'A';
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
          : command === '3'
          ? 'LOCK 3G WCDMA'
          : command === '2'
          ? 'LOCK 2G GSM'
          : command === 'A'
          ? 'AUTO MULTI-RAT'
          : 'STOPPED';

      if (!isRatCommand) {
        setRoverStatus(directionLabel);
        setData((prev) => ({
          ...prev,
          command,
          rover: directionLabel,
        }));
      }

      const timeStr = new Date().toTimeString().split(' ')[0];

      // 1. Send via USB WebSerial if active
      if (serialPortRef.current && serialPortRef.current.writable) {
        try {
          const writer = serialPortRef.current.writable.getWriter();
          const encoder = new TextEncoder();
          await writer.write(encoder.encode(command + '\n'));
          writer.releaseLock();
          setLastCommandFeedback(`[${timeStr}] Sent '${command}' via USB Serial`);
        } catch (err: any) {
          console.error('Serial write failed:', err);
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
    setSerialNotice(null);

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
      alert('WebSerial is not supported in this browser. Please open in Google Chrome, Edge, or Opera.');
      return;
    }

    try {
      const port = await (navigator as any).serial.requestPort();
      await port.open({ baudRate: 115200 });
      serialPortRef.current = port;
      setIsSerialConnected(true);
      setHasReceivedPackets(true);
      setConnectionStatus('connected');
      setLastError(undefined);
      setSerialNotice('Connected via USB Serial (115200 baud). Live telemetry active!');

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
                const s = trimmed.indexOf('{');
                const e = trimmed.lastIndexOf('}');
                if (s >= 0 && e > s) {
                  try {
                    const jsonStr = trimmed.substring(s, e + 1);
                    const parsed: TelemetryData = JSON.parse(jsonStr);
                    if ('rover' in parsed || 'csq' in parsed || 'ax' in parsed || 'lat' in parsed) {
                      setData(parsed);
                      appendHistory(parsed);
                      setHasReceivedPackets(true);
                      if (parsed.command) setCurrentCommand(parsed.command as RoverDirection);
                      if (parsed.rover) setRoverStatus(parsed.rover);
                    }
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
    } catch (err: any) {
      console.error('Serial connection failed:', err);
      let errorMsg = err.message || 'Serial connection failed.';
      if (
        errorMsg.includes('Failed to open') ||
        errorMsg.includes('Access denied') ||
        errorMsg.includes('in use') ||
        errorMsg.includes('busy')
      ) {
        errorMsg =
          'COM Port is Busy! Please CLOSE the Arduino IDE Serial Monitor so Chrome can open the USB serial port.';
      }
      setLastError(errorMsg);
      setSerialNotice(errorMsg);
      alert(errorMsg);
    }
  };

  // Export history to CSV with cellular RAT metadata
  const exportCsv = () => {
    if (history.length === 0) return;
    const headers = ['time', 'rsrp_dbm', 'rsrq_db', 'csq', 'rat', 'network', 'band', 'cell_id', 'latitude', 'longitude'];
    const rows = history.map((h) => [
      h.time,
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
                  isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                }`}
              ></span>
              <span className="font-medium">
                {isSerialConnected
                  ? 'USB Serial Connected'
                  : isTcpConnected
                  ? `Wi-Fi AP: ${roverIp}`
                  : hasReceivedPackets
                  ? 'Receiving Telemetry'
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
              currentRsrp={data?.rsrp ?? 0}
              currentCsq={data?.csq ?? -1}
              networkFilter={selectedRatFilter}
              onFilterChange={setSelectedRatFilter}
              onInjectSimulatedPoint={handleInjectSimulatedPoint}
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

        {/* Multi-Network RAT Comparative Analysis & Hardware Modem Lock */}
        <NetworkComparison
          history={history}
          selectedRatFilter={selectedRatFilter}
          onSelectRatFilter={setSelectedRatFilter}
          onSendModemRatLock={handleSendCommand}
          currentNetwork={data.network}
        />

        {/* IMU Sensors: 3-Axis Accelerometer, Gyroscope & Temperature */}
        <ImuStatus data={data} />

        {/* Signal Quality Trends: RSRP, RSRQ & CSQ charts filtered by RAT */}
        <SignalCharts history={history} networkFilter={selectedRatFilter} />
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
