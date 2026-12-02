import React, { useState, useEffect, useRef } from 'react';
import { TelemetryData, HistoryRecord, RoverDirection } from '../types';
import { DEFAULT_MAP_CENTER, normalizeRat } from '../utils/offlineMap';
import {
  X,
  Database,
  Sliders,
  Upload,
  Sparkles,
  Plus,
  Check,
  Trash2,
  MapPin,
  Radio,
  Cpu,
  FileText,
} from 'lucide-react';

interface CustomDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentData: TelemetryData;
  onApplyLive: (data: TelemetryData, options: { markConnected: boolean; feedback?: string }) => void;
  onAppendPoint: (data: TelemetryData, options: { markConnected: boolean; feedback?: string }) => void;
  onLoadDataset: (
    latestData: TelemetryData,
    records: HistoryRecord[],
    options: { markConnected: boolean; feedback?: string }
  ) => void;
  onClearAll: () => void;
  isSimulatedConnection: boolean;
}

type ModalTab = 'presets' | 'editor' | 'import';

interface PresetDefinition {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  badgeClass: string;
  network: string;
  mccmnc: string;
  band: string;
  earfcn: string;
  cellId: string;
  cellHex: string;
  registration: string;
  roverStatus: string;
  command: RoverDirection;
  satellites: number;
  profile: 'campus-full' | 'airtel-outdoor' | 'vi-fallback' | 'dead-zone';
}

const PRESETS: PresetDefinition[] = [
  {
    id: 'jio-campus',
    title: 'Reliance Jio 4G LTE — Full Campus Drive Test',
    subtitle:
      'Complete route spanning Excellent (-74 dBm), Good, Fair, and Dead Zone (-114 dBm) with recovery.',
    badge: '4G LTE · B3',
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    network: 'Jio 4G LTE',
    mccmnc: '405-861',
    band: 'LTE-B3',
    earfcn: '1650',
    cellId: '34819075',
    cellHex: '2134C03',
    registration: 'REGISTERED',
    roverStatus: 'MOVING FWD',
    command: 'F',
    satellites: 9,
    profile: 'campus-full',
  },
  {
    id: 'airtel-outdoor',
    title: 'Bharti Airtel 4G LTE — Outdoor Signal Survey',
    subtitle:
      'Band 40 (2300 MHz) survey showing steady outdoor coverage with localized building attenuation.',
    badge: '4G LTE · B40',
    badgeClass: 'bg-red-500/15 text-red-300 border-red-500/30',
    network: 'Airtel 4G LTE',
    mccmnc: '404-45',
    band: 'LTE-B40',
    earfcn: '38950',
    cellId: '28451330',
    cellHex: '1B22202',
    registration: 'REGISTERED',
    roverStatus: 'MOVING FWD',
    command: 'F',
    satellites: 10,
    profile: 'airtel-outdoor',
  },
  {
    id: 'vi-fallback',
    title: 'Vodafone Idea (Vi) — 4G to 2G GSM Fallback',
    subtitle:
      'Starts on 4G LTE Band 3 then transitions into a low-coverage corridor with 2G GSM handoff.',
    badge: '4G → 2G',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
    network: 'Vi 4G LTE',
    mccmnc: '404-20',
    band: 'LTE-B3',
    earfcn: '1425',
    cellId: '19842561',
    cellHex: '12EC601',
    registration: 'REGISTERED',
    roverStatus: 'TURNING R',
    command: 'R',
    satellites: 8,
    profile: 'vi-fallback',
  },
  {
    id: 'indoor-deadzone',
    title: 'BSNL / Indoor Corridor — Dead Zone Detection',
    subtitle:
      'Weak cellular reception (-106 to -117 dBm) inside shielded concrete zone with low CSQ.',
    badge: 'Dead Zone',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    network: 'BSNL 4G LTE',
    mccmnc: '404-34',
    band: 'LTE-B5',
    earfcn: '2525',
    cellId: '14528772',
    cellHex: 'DDB104',
    registration: 'REGISTERED',
    roverStatus: 'STOPPED',
    command: 'S',
    satellites: 6,
    profile: 'dead-zone',
  },
];

function formatTimestamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}:${pad(d.getSeconds())}`;
}

function generateRouteDataset(
  preset: PresetDefinition,
  baseLat: number,
  baseLon: number,
  sampleCount: number
): { latest: TelemetryData; records: HistoryRecord[] } {
  const count = Math.max(8, Math.min(100, sampleCount));
  const now = Date.now();
  const intervalMs = 2000;
  const records: HistoryRecord[] = [];

  // Smooth closed-ish campus loop path offsets (in degrees, ~120m span)
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const angle = t * Math.PI * 1.65;
    const latOffset = Math.sin(angle) * 0.00055 + t * 0.00028;
    const lonOffset = (1 - Math.cos(angle)) * 0.00048 + Math.sin(t * Math.PI * 3) * 0.00009;
    const ptLat = Number((baseLat + latOffset).toFixed(6));
    const ptLon = Number((baseLon + lonOffset).toFixed(6));

    // Deterministic gentle wave so repeated clicks look crisp & authentic
    const ripple = Math.sin(i * 1.7) * 2 + Math.cos(i * 0.9) * 1.5;

    let rsrp = -82;
    let rsrq = -9;
    let csq = 23;
    let network = preset.network;
    let band = preset.band;

    if (preset.profile === 'campus-full') {
      // Smoothly sweeps Excellent -> Good -> Fair -> Dead Zone -> Good recovery
      if (t < 0.25) {
        rsrp = -73 - t * 28 + ripple;
        rsrq = -6.5 - t * 8;
      } else if (t < 0.55) {
        const p = (t - 0.25) / 0.3;
        rsrp = -81 - p * 21 + ripple;
        rsrq = -8.5 - p * 5.5;
      } else if (t < 0.78) {
        const p = (t - 0.55) / 0.23;
        rsrp = -102 - Math.sin(p * Math.PI) * 14 + ripple * 0.6;
        rsrq = -14.5 - Math.sin(p * Math.PI) * 4.5;
      } else {
        const p = (t - 0.78) / 0.22;
        rsrp = -100 + p * 23 + ripple;
        rsrq = -13.5 + p * 6;
      }
      csq = Math.max(4, Math.min(31, Math.round((rsrp + 125) * 0.55)));
    } else if (preset.profile === 'airtel-outdoor') {
      rsrp = -78 - Math.sin(t * Math.PI * 1.4) * 22 + ripple;
      rsrq = -7.5 - Math.sin(t * Math.PI * 1.4) * 6.5;
      csq = Math.max(6, Math.min(30, Math.round((rsrp + 123) * 0.54)));
    } else if (preset.profile === 'vi-fallback') {
      if (t < 0.6) {
        const p = t / 0.6;
        rsrp = -80 - p * 28 + ripple;
        rsrq = -8 - p * 9;
        csq = Math.max(6, Math.min(28, Math.round((rsrp + 124) * 0.52)));
      } else {
        // 2G GSM fallback segment
        network = 'Vi 2G GSM';
        band = 'GSM-900';
        const p = (t - 0.6) / 0.4;
        csq = Math.round(10 + Math.sin(p * Math.PI) * 7);
        rsrp = -113 + 2 * csq; // Derived RSSI for chart continuity
        rsrq = -14 - (1 - p) * 3;
      }
    } else {
      // Indoor dead zone
      rsrp = -104 - Math.sin(t * Math.PI) * 13 + ripple * 0.8;
      rsrq = -14.5 - Math.sin(t * Math.PI) * 4.5;
      csq = Math.max(3, Math.min(13, Math.round((rsrp + 126) * 0.45)));
    }

    const roundedRsrp = Math.round(rsrp);
    const roundedRsrq = Number(rsrq.toFixed(1));
    const ts = now - (count - 1 - i) * intervalMs;

    records.push({
      time: formatTimestamp(ts),
      timestamp: ts,
      rsrp: roundedRsrp,
      rsrq: roundedRsrq,
      csq,
      lat: ptLat,
      lon: ptLon,
      network,
      rat: normalizeRat(network),
      band,
      cellId: preset.cellId,
    });
  }

  const last = records[records.length - 1];
  const isMoving = preset.command !== 'S';

  const latest: TelemetryData = {
    lat: last.lat,
    lon: last.lon,
    sat: preset.satellites,
    network: last.network || preset.network,
    registration: preset.registration,
    mccmnc: preset.mccmnc,
    cell_hex: preset.cellHex,
    cell_id: preset.cellId,
    band: last.band || preset.band,
    earfcn: preset.earfcn,
    csq: last.csq,
    rsrp: last.rsrp,
    rsrq: last.rsrq,
    ax: isMoving ? 0.042 : 0.008,
    ay: isMoving ? -0.018 : -0.004,
    az: 0.996,
    gx: isMoving ? 1.24 : 0.08,
    gy: isMoving ? -0.65 : -0.04,
    gz: preset.command === 'R' ? 14.8 : isMoving ? 0.42 : 0.02,
    temperature: 34.6,
    rover: preset.roverStatus,
    command: preset.command,
  };

  return { latest, records };
}

export const CustomDataModal: React.FC<CustomDataModalProps> = ({
  isOpen,
  onClose,
  currentData,
  onApplyLive,
  onAppendPoint,
  onLoadDataset,
  onClearAll,
  isSimulatedConnection,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('presets');
  const [markConnected, setMarkConnected] = useState<boolean>(true);
  const [baseLat, setBaseLat] = useState<string>(DEFAULT_MAP_CENTER.lat.toFixed(5));
  const [baseLon, setBaseLon] = useState<string>(DEFAULT_MAP_CENTER.lon.toFixed(5));
  const [sampleCount, setSampleCount] = useState<number>(30);

  // Live telemetry editor form state
  const [form, setForm] = useState({
    network: 'Jio 4G LTE',
    registration: 'REGISTERED',
    mccmnc: '405-861',
    cell_id: '34819075',
    cell_hex: '2134C03',
    band: 'LTE-B3',
    earfcn: '1650',
    rsrp: '-82',
    rsrq: '-9.2',
    csq: '24',
    lat: DEFAULT_MAP_CENTER.lat.toFixed(5),
    lon: DEFAULT_MAP_CENTER.lon.toFixed(5),
    sat: '9',
    ax: '0.032',
    ay: '-0.014',
    az: '0.998',
    gx: '0.85',
    gy: '-0.42',
    gz: '0.18',
    temperature: '34.2',
    rover: 'MOVING FWD',
    command: 'F' as RoverDirection,
  });

  // Import CSV / JSON state
  const [rawImport, setRawImport] = useState<string>('');
  const [importError, setImportError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync editor fields from current dashboard telemetry when opening if data already exists
  useEffect(() => {
    if (!isOpen) return;
    setImportError(null);
    setToastMsg(null);
    if (currentData && currentData.network !== '--') {
      setForm({
        network: currentData.network || 'Jio 4G LTE',
        registration: currentData.registration || 'REGISTERED',
        mccmnc: currentData.mccmnc || '405-861',
        cell_id: currentData.cell_id || '34819075',
        cell_hex: currentData.cell_hex || '2134C03',
        band: currentData.band || 'LTE-B3',
        earfcn: currentData.earfcn || '1650',
        rsrp: String(currentData.rsrp || -82),
        rsrq: String(currentData.rsrq || -9.2),
        csq: String(currentData.csq >= 0 ? currentData.csq : 24),
        lat:
          currentData.lat && currentData.lat !== 0
            ? currentData.lat.toFixed(5)
            : DEFAULT_MAP_CENTER.lat.toFixed(5),
        lon:
          currentData.lon && currentData.lon !== 0
            ? currentData.lon.toFixed(5)
            : DEFAULT_MAP_CENTER.lon.toFixed(5),
        sat: String(currentData.sat || 9),
        ax: String(currentData.ax ?? 0.032),
        ay: String(currentData.ay ?? -0.014),
        az: String(currentData.az ?? 0.998),
        gx: String(currentData.gx ?? 0.85),
        gy: String(currentData.gy ?? -0.42),
        gz: String(currentData.gz ?? 0.18),
        temperature: String(currentData.temperature || 34.2),
        rover: currentData.rover || 'STOPPED',
        command: (currentData.command as RoverDirection) || 'S',
      });
    }
  }, [isOpen, currentData]);

  if (!isOpen) return null;

  const parseNum = (val: string, fallback: number): number => {
    const n = parseFloat(val);
    return Number.isFinite(n) ? n : fallback;
  };

  const buildTelemetryFromForm = (): TelemetryData => ({
    lat: parseNum(form.lat, DEFAULT_MAP_CENTER.lat),
    lon: parseNum(form.lon, DEFAULT_MAP_CENTER.lon),
    sat: Math.max(0, Math.round(parseNum(form.sat, 9))),
    network: form.network.trim() || 'Jio 4G LTE',
    registration: form.registration.trim() || 'REGISTERED',
    mccmnc: form.mccmnc.trim() || '405-861',
    cell_hex: form.cell_hex.trim() || '2134C03',
    cell_id: form.cell_id.trim() || '34819075',
    band: form.band.trim() || 'LTE-B3',
    earfcn: form.earfcn.trim() || '1650',
    csq: Math.max(-1, Math.min(31, Math.round(parseNum(form.csq, 24)))),
    rsrp: Math.round(parseNum(form.rsrp, -82)),
    rsrq: Number(parseNum(form.rsrq, -9.2).toFixed(1)),
    ax: Number(parseNum(form.ax, 0.032).toFixed(3)),
    ay: Number(parseNum(form.ay, -0.014).toFixed(3)),
    az: Number(parseNum(form.az, 0.998).toFixed(3)),
    gx: Number(parseNum(form.gx, 0.85).toFixed(2)),
    gy: Number(parseNum(form.gy, -0.42).toFixed(2)),
    gz: Number(parseNum(form.gz, 0.18).toFixed(2)),
    temperature: Number(parseNum(form.temperature, 34.2).toFixed(1)),
    rover: form.rover,
    command: form.command,
  });

  const handleLoadPreset = (preset: PresetDefinition) => {
    const lat = parseNum(baseLat, DEFAULT_MAP_CENTER.lat);
    const lon = parseNum(baseLon, DEFAULT_MAP_CENTER.lon);
    const { latest, records } = generateRouteDataset(preset, lat, lon, sampleCount);
    const feedback = `[TCP Bridge] Sent: ${latest.command} (${latest.rover})`;
    onLoadDataset(latest, records, { markConnected, feedback });
    onClose();
  };

  const handleApplyLive = (appendToHistory: boolean) => {
    const telemetry = buildTelemetryFromForm();
    const feedback = `[TCP Bridge] Sent: ${telemetry.command} (${telemetry.rover})`;
    if (appendToHistory) {
      onAppendPoint(telemetry, { markConnected, feedback });
      setToastMsg('Applied values & appended a new survey point to Map and Charts!');
    } else {
      onApplyLive(telemetry, { markConnected, feedback });
      onClose();
    }
  };

  const handleCarrierQuickFill = (carrier: 'jio' | 'airtel' | 'vi' | 'bsnl') => {
    if (carrier === 'jio') {
      setForm((f) => ({
        ...f,
        network: 'Jio 4G LTE',
        mccmnc: '405-861',
        band: 'LTE-B3',
        earfcn: '1650',
        cell_id: '34819075',
      }));
    } else if (carrier === 'airtel') {
      setForm((f) => ({
        ...f,
        network: 'Airtel 4G LTE',
        mccmnc: '404-45',
        band: 'LTE-B40',
        earfcn: '38950',
        cell_id: '28451330',
      }));
    } else if (carrier === 'vi') {
      setForm((f) => ({
        ...f,
        network: 'Vi 4G LTE',
        mccmnc: '404-20',
        band: 'LTE-B3',
        earfcn: '1425',
        cell_id: '19842561',
      }));
    } else {
      setForm((f) => ({
        ...f,
        network: 'BSNL 4G LTE',
        mccmnc: '404-34',
        band: 'LTE-B5',
        earfcn: '2525',
        cell_id: '14528772',
      }));
    }
  };

  const parseAndImportText = (text: string) => {
    setImportError(null);
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setImportError('Please paste CSV rows or ESP32 JSON telemetry lines first.');
      return;
    }

    // Check if JSON lines (or JSON array)
    if (lines[0].startsWith('{') || lines[0].startsWith('[')) {
      try {
        let items: TelemetryData[] = [];
        if (lines[0].startsWith('[')) {
          const parsed = JSON.parse(text);
          if (Array.isArray(parsed)) items = parsed;
        } else {
          for (const line of lines) {
            const s = line.indexOf('{');
            const e = line.lastIndexOf('}');
            if (s >= 0 && e > s) {
              items.push(JSON.parse(line.substring(s, e + 1)));
            }
          }
        }
        if (items.length === 0) {
          setImportError('No valid JSON telemetry packets found.');
          return;
        }
        const now = Date.now();
        const records: HistoryRecord[] = items.map((item, idx) => {
          const ts = now - (items.length - 1 - idx) * 2000;
          return {
            time: formatTimestamp(ts),
            timestamp: ts,
            rsrp: Number(item.rsrp) || 0,
            rsrq: Number(item.rsrq) || 0,
            csq: item.csq !== undefined ? Number(item.csq) : -1,
            lat: item.lat !== undefined ? Number(item.lat) : null,
            lon: item.lon !== undefined ? Number(item.lon) : null,
            network: item.network || '4G LTE',
            rat: normalizeRat(item.network),
            band: item.band || 'LTE-B3',
            cellId: item.cell_id || '--',
          };
        });
        const latest = items[items.length - 1];
        onLoadDataset(latest, records, {
          markConnected,
          feedback: `[TCP Bridge] Loaded ${records.length} telemetry packets`,
        });
        onClose();
        return;
      } catch {
        setImportError('Invalid JSON format. Check your telemetry packets.');
        return;
      }
    }

    // Otherwise parse CSV (supports exported rover CSV format)
    const parseCsvLine = (line: string): string[] => {
      const result: string[] = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          inQuotes = !inQuotes;
        } else if (ch === ',' && !inQuotes) {
          result.push(current.trim());
          current = '';
        } else {
          current += ch;
        }
      }
      result.push(current.trim());
      return result;
    };

    const headerCols = parseCsvLine(lines[0]).map((c) => c.toLowerCase().replace(/^"|"$/g, ''));
    const hasHeader = headerCols.includes('rsrp_dbm') || headerCols.includes('rsrp') || headerCols.includes('timestamp');
    const dataLines = hasHeader ? lines.slice(1) : lines;

    if (dataLines.length === 0) {
      setImportError('CSV contains a header but no data rows.');
      return;
    }

    const colIdx = (names: string[], fallback: number) => {
      if (!hasHeader) return fallback;
      for (const n of names) {
        const idx = headerCols.indexOf(n);
        if (idx >= 0) return idx;
      }
      return -1;
    };

    const iTime = colIdx(['timestamp', 'time'], 0);
    const iRsrp = colIdx(['rsrp_dbm', 'rsrp'], 1);
    const iRsrq = colIdx(['rsrq_db', 'rsrq'], 2);
    const iCsq = colIdx(['csq'], 3);
    const iNet = colIdx(['network', 'operator'], 5);
    const iBand = colIdx(['band'], 6);
    const iCell = colIdx(['cell_id', 'cellid'], 7);
    const iLat = colIdx(['latitude', 'lat'], 8);
    const iLon = colIdx(['longitude', 'lon', 'lng'], 9);

    const now = Date.now();
    const records: HistoryRecord[] = [];

    dataLines.forEach((line, idx) => {
      const cols = parseCsvLine(line);
      if (cols.length < 2) return;
      const rsrp = parseFloat(cols[iRsrp] || '0') || 0;
      const rsrq = parseFloat(cols[iRsrq] || '0') || 0;
      const csq = iCsq >= 0 && cols[iCsq] !== '' ? parseInt(cols[iCsq], 10) : Math.max(0, Math.round((rsrp + 125) * 0.55));
      const network = (iNet >= 0 && cols[iNet]) || 'Jio 4G LTE';
      const band = (iBand >= 0 && cols[iBand]) || 'LTE-B3';
      const cellId = (iCell >= 0 && cols[iCell]) || '34819075';
      const lat = iLat >= 0 && cols[iLat] !== '' ? parseFloat(cols[iLat]) : DEFAULT_MAP_CENTER.lat + idx * 0.00004;
      const lon = iLon >= 0 && cols[iLon] !== '' ? parseFloat(cols[iLon]) : DEFAULT_MAP_CENTER.lon + idx * 0.00004;
      const ts = now - (dataLines.length - 1 - idx) * 2000;
      const timeStr = (iTime >= 0 && cols[iTime]) || formatTimestamp(ts);

      records.push({
        time: timeStr,
        timestamp: ts,
        rsrp,
        rsrq,
        csq: Number.isFinite(csq) ? csq : 20,
        lat: Number.isFinite(lat) ? lat : null,
        lon: Number.isFinite(lon) ? lon : null,
        network,
        rat: normalizeRat(network),
        band,
        cellId,
      });
    });

    if (records.length === 0) {
      setImportError('Could not parse any valid rows from the CSV.');
      return;
    }

    const last = records[records.length - 1];
    const latest: TelemetryData = {
      lat: last.lat,
      lon: last.lon,
      sat: 9,
      network: last.network || 'Jio 4G LTE',
      registration: 'REGISTERED',
      mccmnc: /airtel/i.test(last.network || '')
        ? '404-45'
        : /\bvi\b|vodafone|idea/i.test(last.network || '')
        ? '404-20'
        : /bsnl/i.test(last.network || '')
        ? '404-34'
        : '405-861',
      cell_hex: '2134C03',
      cell_id: last.cellId || '34819075',
      band: last.band || 'LTE-B3',
      earfcn: '1650',
      csq: last.csq,
      rsrp: last.rsrp,
      rsrq: last.rsrq,
      ax: 0.025,
      ay: -0.011,
      az: 0.997,
      gx: 0.45,
      gy: -0.22,
      gz: 0.14,
      temperature: 34.4,
      rover: 'STOPPED',
      command: 'S',
    };

    onLoadDataset(latest, records, {
      markConnected,
      feedback: `[CSV Import] Loaded ${records.length} survey samples`,
    });
    onClose();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawImport(content);
      parseAndImportText(content);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-indigo-400" />
            <div>
              <h2 className="text-base font-bold text-white">Custom Telemetry &amp; Survey Data</h2>
              <p className="text-[11px] text-slate-400">
                Load sample drive-test routes, edit live sensor readings, or import CSV/JSON logs
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs + Online status option */}
        <div className="px-5 pt-3 pb-2 bg-slate-950/60 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('presets')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'presets'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Quick Presets</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('editor')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'editor'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Edit Live Values</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'import'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import CSV / JSON</span>
            </button>
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={markConnected}
              onChange={(e) => setMarkConnected(e.target.checked)}
              className="rounded border-slate-700 bg-slate-800 text-emerald-500 focus:ring-0"
            />
            <span>Show header as Wi-Fi Online</span>
          </label>
        </div>

        {/* Tab Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs text-slate-300 flex-1">
          {toastMsg && (
            <div className="p-2.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{toastMsg}</span>
            </div>
          )}

          {/* TAB 1: QUICK PRESETS */}
          {activeTab === 'presets' && (
            <div className="space-y-4">
              {/* Route Settings Bar */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200 mb-2.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Survey Start Coordinates &amp; Density</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Base Latitude</label>
                    <input
                      type="text"
                      value={baseLat}
                      onChange={(e) => setBaseLat(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Base Longitude</label>
                    <input
                      type="text"
                      value={baseLon}
                      onChange={(e) => setBaseLon(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Route Samples ({sampleCount} pts)
                    </label>
                    <input
                      type="range"
                      min={12}
                      max={60}
                      value={sampleCount}
                      onChange={(e) => setSampleCount(Number(e.target.value))}
                      className="w-full accent-indigo-500 mt-1.5"
                    />
                  </div>
                </div>
              </div>

              {/* Preset Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleLoadPreset(preset)}
                    className="text-left bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 hover:border-indigo-500/60 rounded-xl p-3.5 transition-all flex flex-col justify-between gap-2.5 cursor-pointer group"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${preset.badgeClass}`}
                        >
                          {preset.badge}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">
                          {preset.mccmnc}
                        </span>
                      </div>
                      <h3 className="text-xs font-bold text-white group-hover:text-indigo-200 transition-colors">
                        {preset.title}
                      </h3>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {preset.subtitle}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-semibold text-indigo-400 group-hover:text-indigo-300">
                      <span>Load Route &amp; Telemetry</span>
                      <span>→</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: EDIT LIVE VALUES */}
          {activeTab === 'editor' && (
            <div className="space-y-4">
              {/* Cellular Section */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                    <Radio className="w-3.5 h-3.5 text-indigo-400" />
                    Cellular Radio Telemetry
                  </span>
                  <div className="flex items-center gap-1">
                    {(['jio', 'airtel', 'vi', 'bsnl'] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => handleCarrierQuickFill(c)}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] uppercase font-bold text-slate-300 cursor-pointer"
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Network / Operator</label>
                    <input
                      type="text"
                      value={form.network}
                      onChange={(e) => setForm({ ...form, network: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Registration</label>
                    <select
                      value={form.registration}
                      onChange={(e) => setForm({ ...form, registration: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="REGISTERED">REGISTERED</option>
                      <option value="ROAMING">ROAMING</option>
                      <option value="SEARCHING">SEARCHING</option>
                      <option value="NO_SERVICE">NO_SERVICE</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">MCC / MNC</label>
                    <input
                      type="text"
                      value={form.mccmnc}
                      onChange={(e) => setForm({ ...form, mccmnc: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Frequency Band</label>
                    <select
                      value={form.band}
                      onChange={(e) => setForm({ ...form, band: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    >
                      <option value="LTE-B3">LTE-B3 (1800 MHz)</option>
                      <option value="LTE-B5">LTE-B5 (850 MHz)</option>
                      <option value="LTE-B40">LTE-B40 (2300 MHz)</option>
                      <option value="LTE-B8">LTE-B8 (900 MHz)</option>
                      <option value="GSM-900">GSM-900 (2G)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">RSRP (dBm)</label>
                    <input
                      type="number"
                      value={form.rsrp}
                      onChange={(e) => setForm({ ...form, rsrp: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">RSRQ (dB)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={form.rsrq}
                      onChange={(e) => setForm({ ...form, rsrq: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">CSQ (0–31)</label>
                    <input
                      type="number"
                      min={0}
                      max={31}
                      value={form.csq}
                      onChange={(e) => setForm({ ...form, csq: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Cell ID (Decimal)</label>
                    <input
                      type="text"
                      value={form.cell_id}
                      onChange={(e) => setForm({ ...form, cell_id: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* GPS & Rover Status Section */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3">
                <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                  GPS Coordinates &amp; Rover State
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Latitude</label>
                    <input
                      type="text"
                      value={form.lat}
                      onChange={(e) => setForm({ ...form, lat: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Longitude</label>
                    <input
                      type="text"
                      value={form.lon}
                      onChange={(e) => setForm({ ...form, lon: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Satellites</label>
                    <input
                      type="number"
                      min={0}
                      max={16}
                      value={form.sat}
                      onChange={(e) => setForm({ ...form, sat: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[10px] text-slate-400 mb-1">Rover Motion Status</label>
                    <select
                      value={form.command}
                      onChange={(e) => {
                        const cmd = e.target.value as RoverDirection;
                        const label =
                          cmd === 'F'
                            ? 'MOVING FWD'
                            : cmd === 'B'
                            ? 'MOVING REV'
                            : cmd === 'L'
                            ? 'TURNING L'
                            : cmd === 'R'
                            ? 'TURNING R'
                            : 'STOPPED';
                        setForm({ ...form, command: cmd, rover: label });
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="S">STOPPED (S)</option>
                      <option value="F">MOVING FWD (F)</option>
                      <option value="B">MOVING REV (B)</option>
                      <option value="L">TURNING L (L)</option>
                      <option value="R">TURNING R (R)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* IMU Section */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3">
                <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <Cpu className="w-3.5 h-3.5 text-amber-400" />
                  MPU6050 IMU &amp; Chip Temperature
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Accel X (g)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.ax}
                      onChange={(e) => setForm({ ...form, ax: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Accel Y (g)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.ay}
                      onChange={(e) => setForm({ ...form, ay: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Accel Z (g)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.az}
                      onChange={(e) => setForm({ ...form, az: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Temp (°C)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={form.temperature}
                      onChange={(e) => setForm({ ...form, temperature: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Gyro X (°/s)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={form.gx}
                      onChange={(e) => setForm({ ...form, gx: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Gyro Y (°/s)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={form.gy}
                      onChange={(e) => setForm({ ...form, gy: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Gyro Z (°/s)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={form.gz}
                      onChange={(e) => setForm({ ...form, gz: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleApplyLive(false)}
                  className="flex-1 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Apply Live Values
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyLive(true)}
                  className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Apply &amp; Append Point to Map/Charts
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: IMPORT CSV / JSON */}
          {activeTab === 'import' && (
            <div className="space-y-4">
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                    <FileText className="w-4 h-4 text-indigo-400" />
                    Upload CSV or Paste Survey Log
                  </span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-indigo-400" />
                    Choose CSV / JSON File
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.json,.txt"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Accepts any CSV exported from this dashboard (
                  <code className="text-slate-200 font-mono">
                    timestamp,rsrp_dbm,rsrq_db,csq,rat,network,band,cell_id,latitude,longitude
                  </code>
                  ) or newline-separated ESP32 JSON telemetry packets.
                </p>

                <textarea
                  rows={7}
                  value={rawImport}
                  onChange={(e) => setRawImport(e.target.value)}
                  placeholder={`timestamp,rsrp_dbm,rsrq_db,csq,rat,network,band,cell_id,latitude,longitude\n2026-11-29 10:15:00,-76,-7.5,27,4G,Jio 4G LTE,LTE-B3,34819075,12.96660,77.71180\n2026-11-29 10:15:02,-84,-9.0,23,4G,Jio 4G LTE,LTE-B3,34819075,12.96675,77.71195`}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-[11px] text-slate-200 font-mono focus:outline-none focus:border-indigo-500"
                />

                {importError && (
                  <div className="p-2.5 rounded-lg bg-rose-950/50 border border-rose-800/60 text-rose-300 text-xs">
                    {importError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => parseAndImportText(rawImport)}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  Load Pasted Data onto Dashboard
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onClearAll();
              onClose();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-800 hover:border-rose-800/60 text-xs text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Reset Dashboard{isSimulatedConnection ? ' & Disconnect' : ''}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-medium transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
