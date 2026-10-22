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
}

export type ConnectionMode = 'simulator' | 'serial' | 'websocket' | 'mock';

export type RoverDirection = 'F' | 'B' | 'L' | 'R' | 'S' | 'H';
