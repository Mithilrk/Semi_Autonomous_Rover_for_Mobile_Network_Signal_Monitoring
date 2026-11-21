export type NetworkRAT = '4G' | '2G' | 'UNKNOWN';
export type NetworkFilter = 'ALL' | '4G' | '2G' | 'B3' | 'B5' | 'B40';

export interface TelemetryData {
  lat: number | null;
  lon: number | null;
  sat: number;
  network: string;
  registration: string;
  mccmnc: string;
  cell_hex: string;
  cell_id: string;
  band: string;
  earfcn: string;
  csq: number;
  rsrp: number;
  rsrq: number;
  ax: number;
  ay: number;
  az: number;
  gx: number;
  gy: number;
  gz: number;
  temperature: number;
  rover: string;
  command: string;
  mode?: string;
}

export interface HistoryRecord {
  time: string; // HH:mm:ss
  timestamp: number;
  rsrp: number;
  rsrq: number;
  csq: number;
  lat: number | null;
  lon: number | null;
  speed?: number;
  network?: string;
  rat?: NetworkRAT;
  band?: string;
  cellId?: string;
  enodebId?: string;
}

export type ConnectionMode = 'simulator' | 'serial' | 'websocket' | 'mock';

// Movement & modem control commands:
// Movement: F (Forward), B (Reverse), L (Left), R (Right), S (Stop), H (Horn/Locator)
// Modem RAT Lock: 4 (Force 4G LTE Only), 2 (Force 2G GSM Fallback), A (Auto Multi-Mode)
export type RoverDirection = 'F' | 'B' | 'L' | 'R' | 'S' | 'H' | '4' | '2' | 'A';

