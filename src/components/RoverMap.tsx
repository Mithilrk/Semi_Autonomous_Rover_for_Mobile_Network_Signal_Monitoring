import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { HistoryRecord, NetworkFilter } from '../types';
import { Navigation, Compass, Flame, MapPin, Download } from 'lucide-react';
import {
  DEFAULT_MAP_CENTER,
  preCacheTilesAround,
  checkCachedTilesCount,
  normalizeRat,
  normalizeBand,
} from '../utils/offlineMap';

interface RoverMapProps {
  lat: number | null;
  lon: number | null;
  history: HistoryRecord[];
  roverStatus: string;
  currentRsrp?: number;
  currentCsq?: number;
  networkFilter?: NetworkFilter;
  onFilterChange?: (filter: NetworkFilter) => void;
}

// Map signal quality (RSRP in dBm or CSQ) to heatmap colors
export function getSignalColor(rsrp: number, csq: number = 0): {
  color: string;
  label: string;
} {
  if (rsrp < 0) {
    if (rsrp >= -80) {
      return { color: '#10b981', label: 'High Strength (> -80 dBm)' };
    } else if (rsrp >= -90) {
      return { color: '#84cc16', label: 'Good (-80 to -90 dBm)' };
    } else if (rsrp >= -100) {
      return { color: '#f59e0b', label: 'Fair (-90 to -100 dBm)' };
    } else if (rsrp >= -110) {
      return { color: '#f97316', label: 'Weak (-100 to -110 dBm)' };
    } else {
      return { color: '#ef4444', label: 'Low Strength / Dead Zone (< -110 dBm)' };
    }
  }

  if (csq >= 20) {
    return { color: '#10b981', label: 'High Strength (CSQ 20+)' };
  } else if (csq >= 15) {
    return { color: '#84cc16', label: 'Good (CSQ 15-19)' };
  } else if (csq >= 10) {
    return { color: '#f59e0b', label: 'Fair (CSQ 10-14)' };
  } else if (csq > 0) {
    return { color: '#f97316', label: 'Weak (CSQ 1-9)' };
  }
  return { color: '#ef4444', label: 'Low / No Signal' };
}

export const RoverMap: React.FC<RoverMapProps> = ({
  lat,
  lon,
  history,
  roverStatus,
  currentRsrp = 0,
  currentCsq = -1,
  networkFilter = 'ALL',
  onFilterChange,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const heatmapLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const pathLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const onlineTileLayerRef = useRef<L.TileLayer | null>(null);
  const offlineGridLayerRef = useRef<L.GridLayer | null>(null);

  // Auto-follow rover state & ref
  const [autoFollow, setAutoFollow] = useState<boolean>(true);
  const autoFollowRef = useRef<boolean>(true);

  // Incremental rendering tracking refs (fixes performance bug: no longer redrawing every dot)
  const lastRenderedCountRef = useRef<number>(0);
  const lastFilterRef = useRef<string>(networkFilter);

  // Map view mode: offline tactical canvas grid vs. online OpenStreetMap
  const [mapMode, setMapMode] = useState<'tactical' | 'online'>('tactical');
  const [showTrailLine] = useState<boolean>(true);

  // Offline tile caching
  const [cachedTileCount, setCachedTileCount] = useState<number>(0);
  const [isCaching, setIsCaching] = useState<boolean>(false);
  const [cacheProgress, setCacheProgress] = useState<{ current: number; total: number } | null>(null);

  const hasFix = lat !== null && lon !== null && lat !== 0 && lon !== 0;
  const currentSignal = getSignalColor(currentRsrp, currentCsq);

  // Check cached tiles on mount
  useEffect(() => {
    checkCachedTilesCount().then((count) => setCachedTileCount(count));
  }, []);

  // Initialize Leaflet Map Instance
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const initialLat = hasFix ? lat : DEFAULT_MAP_CENTER.lat;
      const initialLon = hasFix ? lon : DEFAULT_MAP_CENTER.lon;

      const map = L.map(mapContainerRef.current, {
        center: [initialLat, initialLon],
        zoom: 18,
        minZoom: 14,
        maxZoom: 20,
        zoomControl: true,
      });

      // Dragging the map turns off Auto-Follow instead of snapping back!
      map.on('dragstart', () => {
        setAutoFollow(false);
        autoFollowRef.current = false;
      });

      // 1. Offline Canvas Tactical Grid Layer (Zero Network Fallback)
      const OfflineCanvasGridLayer = (L.GridLayer as any).extend({
        createTile: function (coords: any, done: any) {
          const tile = document.createElement('canvas');
          tile.width = 256;
          tile.height = 256;
          const ctx = tile.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#080d1a';
            ctx.fillRect(0, 0, 256, 256);

            // Major grid lines
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, 0); ctx.lineTo(256, 0);
            ctx.moveTo(0, 0); ctx.lineTo(0, 256);
            ctx.stroke();

            // Minor grid lines
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            ctx.moveTo(128, 0); ctx.lineTo(128, 256);
            ctx.moveTo(0, 128); ctx.lineTo(256, 128);
            ctx.stroke();

            // Tactical coordinate stamp
            ctx.fillStyle = '#334155';
            ctx.font = '8px monospace';
            ctx.fillText(`TACTICAL GRID [${coords.x},${coords.y}]`, 6, 14);
          }
          setTimeout(() => done(null, tile), 0);
          return tile;
        },
      });

      const offlineGrid = new (OfflineCanvasGridLayer as any)({
        attribution: 'Tactical Offline Grid',
        zIndex: 1,
      });
      offlineGridLayerRef.current = offlineGrid;

      // 2. Online OpenStreetMap Tile Layer
      const onlineTile = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
        zIndex: 2,
      });
      onlineTileLayerRef.current = onlineTile;

      // Start with tactical grid (offline safe)
      offlineGrid.addTo(map);

      // Layer groups for path and heatmap survey nodes
      const heatmapGroup = L.layerGroup().addTo(map);
      heatmapLayerGroupRef.current = heatmapGroup;

      const pathGroup = L.layerGroup().addTo(map);
      pathLayerGroupRef.current = pathGroup;

      // Clean, solid rover position marker
      const roverIcon = L.divIcon({
        className: 'custom-rover-marker',
        html: `
          <div style="
            width: 32px;
            height: 32px;
            background: #0f172a;
            border: 2.5px solid ${currentSignal.color};
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 2px 6px rgba(0,0,0,0.6);
          ">
            <span style="font-size: 16px;">🚙</span>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      const marker = L.marker([initialLat, initialLon], { icon: roverIcon, zIndexOffset: 1000 }).addTo(map);
      markerRef.current = marker;

      mapInstanceRef.current = map;

      const resizeObserver = new ResizeObserver(() => {
        map.invalidateSize();
      });
      resizeObserver.observe(mapContainerRef.current);

      return () => {
        resizeObserver.disconnect();
      };
    }
  }, []);

  // Switch between Offline Tactical Grid and Online OpenStreetMap
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (mapMode === 'online') {
      if (offlineGridLayerRef.current && map.hasLayer(offlineGridLayerRef.current)) {
        map.removeLayer(offlineGridLayerRef.current);
      }
      if (onlineTileLayerRef.current && !map.hasLayer(onlineTileLayerRef.current)) {
        onlineTileLayerRef.current.addTo(map);
      }
    } else {
      if (onlineTileLayerRef.current && map.hasLayer(onlineTileLayerRef.current)) {
        map.removeLayer(onlineTileLayerRef.current);
      }
      if (offlineGridLayerRef.current && !map.hasLayer(offlineGridLayerRef.current)) {
        offlineGridLayerRef.current.addTo(map);
      }
    }
  }, [mapMode]);

  // Update Rover Marker Position and Follow Mode
  useEffect(() => {
    if (!mapInstanceRef.current || !hasFix) return;

    const currentCoords: [number, number] = [lat as number, lon as number];

    if (markerRef.current) {
      markerRef.current.setLatLng(currentCoords);

      const updatedIcon = L.divIcon({
        className: 'custom-rover-marker',
        html: `
          <div style="
            width: 32px;
            height: 32px;
            background: #0f172a;
            border: 2.5px solid ${currentSignal.color};
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 2px 6px rgba(0,0,0,0.6);
          ">
            <span style="font-size: 16px;">🚙</span>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });
      markerRef.current.setIcon(updatedIcon);

      markerRef.current.bindPopup(`
        <div style="font-family: sans-serif; font-size: 12px; line-height: 1.4; color: #0f172a;">
          <div style="font-weight: bold; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin-bottom: 3px;">
            🚙 Rover Live Position
          </div>
          <div><b>Status:</b> ${roverStatus}</div>
          <div><b>Signal:</b> <span style="color: ${currentSignal.color}; font-weight: bold;">${currentRsrp !== 0 ? `${currentRsrp} dBm` : `CSQ ${currentCsq}`}</span></div>
          <div><b>GPS Coords:</b> ${(lat as number).toFixed(6)}°, ${(lon as number).toFixed(6)}°</div>
        </div>
      `);
    }

    // Only pan if autoFollow is ON (dragging map turns this OFF)
    if (autoFollowRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.panTo(currentCoords, { animate: true, duration: 0.5 });
    }
  }, [lat, lon, hasFix, roverStatus, currentRsrp, currentCsq, currentSignal]);

  // Incremental High-Performance Survey Nodes Update
  // Does NOT wipe all layers every tick; appends only new points
  useEffect(() => {
    const heatmapGroup = heatmapLayerGroupRef.current;
    const pathGroup = pathLayerGroupRef.current;
    if (!heatmapGroup || !pathGroup) return;

    const filterChanged = lastFilterRef.current !== networkFilter;
    if (filterChanged) {
      lastFilterRef.current = networkFilter;
    }

    // Filter valid GPS survey records based on active RAT / Band
    const filteredRecords = history.filter((h) => {
      if (h.lat === null || h.lon === null || h.lat === 0 || h.lon === 0) return false;
      if (networkFilter === 'ALL') return true;
      if (networkFilter === '4G') {
        const rat = h.rat || normalizeRat(h.network);
        return rat === '4G';
      }
      if (networkFilter === '2G') {
        const rat = h.rat || normalizeRat(h.network);
        return rat === '2G';
      }
      return normalizeBand(h.band) === networkFilter;
    });

    // Reset if filter changed or if history was cleared
    let startIndex = 0;
    if (filterChanged || filteredRecords.length < lastRenderedCountRef.current) {
      heatmapGroup.clearLayers();
      pathGroup.clearLayers();
      lastRenderedCountRef.current = 0;
      startIndex = 0;
    } else {
      startIndex = lastRenderedCountRef.current;
    }

    if (startIndex < filteredRecords.length) {
      for (let i = startIndex; i < filteredRecords.length; i++) {
        const rec = filteredRecords[i];
        const ptLat = rec.lat as number;
        const ptLon = rec.lon as number;
        const sig = getSignalColor(rec.rsrp, rec.csq);
        const ratLabel = rec.rat || normalizeRat(rec.network);

        // Connect path segment from previous point
        if (showTrailLine && i > 0) {
          const prev = filteredRecords[i - 1];
          const polyline = L.polyline(
            [
              [prev.lat as number, prev.lon as number],
              [ptLat, ptLon],
            ],
            {
              color: sig.color,
              weight: 3,
              opacity: 0.8,
              lineCap: 'round',
            }
          );
          pathGroup.addLayer(polyline);
        }

        // Discrete Precision Survey Point Marker
        const pointMarker = L.circleMarker([ptLat, ptLon], {
          radius: 5,
          color: '#ffffff',
          weight: 1.5,
          fillColor: sig.color,
          fillOpacity: 0.95,
        });

        pointMarker.bindPopup(`
          <div style="font-family: sans-serif; font-size: 11px; line-height: 1.4; color: #0f172a;">
            <div style="font-weight: bold; border-bottom: 1px solid #cbd5e1; padding-bottom: 2px; margin-bottom: 4px; color: ${sig.color};">
              📶 ${ratLabel} Signal Sample
            </div>
            <div><b>Time:</b> ${rec.time}</div>
            <div><b>Network:</b> ${rec.network || 'LTE'}</div>
            <div><b>RSRP:</b> ${rec.rsrp !== 0 ? `${rec.rsrp} dBm` : 'N/A'}</div>
            <div><b>RSRQ:</b> ${rec.rsrq !== 0 ? `${rec.rsrq} dB` : 'N/A'}</div>
            <div><b>CSQ:</b> ${rec.csq >= 0 ? rec.csq : 'N/A'}</div>
            <div><b>Band:</b> ${rec.band || 'N/A'}</div>
            <div><b>Status:</b> <span style="color: ${sig.color}; font-weight: 600;">${sig.label}</span></div>
            <div style="font-size: 10px; color: #64748b; margin-top: 2px;">Coords: ${ptLat.toFixed(5)}°, ${ptLon.toFixed(5)}°</div>
          </div>
        `);

        heatmapGroup.addLayer(pointMarker);
      }
      lastRenderedCountRef.current = filteredRecords.length;
    }
  }, [history, networkFilter, showTrailLine]);

  // Center Rover Position & Re-enable Auto-Follow
  const centerOnRover = () => {
    setAutoFollow(true);
    autoFollowRef.current = true;
    if (mapInstanceRef.current) {
      if (hasFix) {
        mapInstanceRef.current.setView([lat as number, lon as number], 18, { animate: true });
      } else {
        mapInstanceRef.current.setView([DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lon], 18, { animate: true });
      }
    }
  };

  // Toggle Auto-Follow manually
  const toggleAutoFollow = () => {
    const next = !autoFollow;
    setAutoFollow(next);
    autoFollowRef.current = next;
    if (next && hasFix && mapInstanceRef.current) {
      mapInstanceRef.current.panTo([lat as number, lon as number], { animate: true });
    }
  };

  // Pre-cache tiles around current rover location
  const handlePreCacheTiles = async () => {
    setIsCaching(true);
    setCacheProgress({ current: 0, total: 100 });
    const targetLat = hasFix ? (lat as number) : DEFAULT_MAP_CENTER.lat;
    const targetLon = hasFix ? (lon as number) : DEFAULT_MAP_CENTER.lon;

    const res = await preCacheTilesAround(targetLat, targetLon, 0.004, (curr, tot) => {
      setCacheProgress({ current: curr, total: tot });
    });
    setIsCaching(false);
    setCacheProgress(null);
    if (res.success) {
      const count = await checkCachedTilesCount();
      setCachedTileCount(count);
    }
  };

  return (
    <div id="rover-map-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg h-full flex flex-col justify-between">
      {/* Top Header & Map Mode Controls */}
      <div className="min-h-[44px] flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
            <Flame className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Cellular Signal Map
            </h2>
          </div>
        </div>

        {/* View Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Map Base Mode Switcher */}
          <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setMapMode('tactical')}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer font-medium ${
                mapMode === 'tactical'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Tactical Grid Mode (Zero Internet Required)"
            >
              📐 Tactical Grid (Offline)
            </button>
            <button
              type="button"
              onClick={() => setMapMode('online')}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer font-medium ${
                mapMode === 'online'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Online OpenStreetMap (Requires Internet)"
            >
              🌐 Online Map
            </button>
          </div>

          {/* Follow Mode Toggle Button */}
          <button
            type="button"
            onClick={toggleAutoFollow}
            className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border transition-colors cursor-pointer ${
              autoFollow
                ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
            title={autoFollow ? 'Auto-follow is ON (Dragging map turns it OFF)' : 'Click to enable Auto-follow'}
          >
            <Navigation className="w-3.5 h-3.5 text-emerald-400" />
            <span>Follow: {autoFollow ? 'ON' : 'OFF'}</span>
          </button>

          {/* Center Rover Button */}
          <button
            type="button"
            onClick={centerOnRover}
            className="flex items-center gap-1.5 px-3 py-1 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 rounded border border-slate-700 transition-colors cursor-pointer shadow-sm"
            title="Center map on rover GPS coordinates & re-enable Follow"
          >
            <Compass className="w-3.5 h-3.5 text-blue-400" />
            <span>Center</span>
          </button>
        </div>
      </div>

      {/* Network Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/70 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-slate-400 font-medium">Filter Map:</span>
          <div className="flex items-center gap-1 flex-wrap">
            {(['ALL', '4G', 'B3', 'B5', 'B40', '2G'] as NetworkFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => onFilterChange && onFilterChange(f)}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                  networkFilter === f
                    ? f === '4G'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : f === 'B3'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : f === 'B5'
                      ? 'bg-teal-600 text-white shadow-sm'
                      : f === 'B40'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : f === '2G'
                      ? 'bg-orange-600 text-white shadow-sm'
                      : 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {f === 'ALL' ? 'All' : f === '4G' ? '4G LTE' : f === '2G' ? '2G GSM' : `Band ${f.replace('B', '')}`}
              </button>
            ))}
          </div>
        </div>

        {/* Offline Cache Tile Button */}
        <button
          type="button"
          onClick={handlePreCacheTiles}
          disabled={isCaching}
          className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-medium text-slate-300 rounded border border-slate-700 transition-colors cursor-pointer self-start sm:self-auto"
          title="Download & cache local map tiles while connected to internet"
        >
          <Download className="w-3.5 h-3.5 text-blue-400" />
          <span>{isCaching ? `Caching (${cacheProgress?.current}/${cacheProgress?.total})...` : cachedTileCount > 0 ? `Cached (${cachedTileCount})` : 'Cache Area'}</span>
        </button>
      </div>

      {/* Map Container */}
      <div className="relative w-full h-[330px] rounded-lg overflow-hidden border border-slate-800 bg-slate-950">
        <div ref={mapContainerRef} className="w-full h-full" />

        {/* GPS status banner */}
        {!hasFix && (
          <div className="absolute top-3 left-12 z-[1000] bg-slate-900/90 backdrop-blur-sm border border-amber-500/30 text-amber-300 text-xs px-3 py-1.5 rounded-md shadow flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-amber-400" />
            <span>Tactical Grid Active • Waiting for GPS satellite lock...</span>
          </div>
        )}

        {hasFix && (
          <div className="absolute top-3 right-3 z-[1000] bg-slate-900/90 backdrop-blur-sm border border-slate-700 text-slate-200 text-xs px-2.5 py-1 rounded shadow-md font-mono flex items-center gap-2">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: currentSignal.color }}></span>
            <span>{(lat as number).toFixed(5)}° N, {(lon as number).toFixed(5)}° E</span>
          </div>
        )}
      </div>

      {/* Heatmap Legend Bar (Red = Low Strength, Green = High Strength) */}
      <div className="mt-4 pt-3 border-t border-slate-800/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-300 font-medium">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Signal Heat Legend:</span>
            {networkFilter !== 'ALL' && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                Filtered: {networkFilter} Only
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-rose-400 font-semibold text-[11px]">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
              <span>Low Strength (&lt; -105 dBm)</span>
            </div>

            <div className="hidden sm:block w-36 sm:w-48 h-2 rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-500 shadow-inner"></div>

            <div className="flex items-center gap-1.5 text-emerald-400 font-semibold text-[11px]">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              <span>High Strength (&gt; -80 dBm)</span>
            </div>
          </div>
        </div>

        {/* 4-tier Breakdown Chips */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2 pt-2 border-t border-slate-800/40 text-[10px] text-slate-400 font-mono">
          <div className="flex items-center gap-1.5 bg-slate-950/60 px-2 py-1 rounded border border-slate-800">
            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>
            <span className="text-rose-300 font-semibold">Dead Zone</span>
            <span className="text-slate-500">&lt; -110 dBm</span>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-950/60 px-2 py-1 rounded border border-slate-800">
            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0"></span>
            <span className="text-amber-300 font-semibold">Fair</span>
            <span className="text-slate-500">-95 to -105</span>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-950/60 px-2 py-1 rounded border border-slate-800">
            <span className="w-2 h-2 rounded-full bg-lime-400 shrink-0"></span>
            <span className="text-lime-300 font-semibold">Good</span>
            <span className="text-slate-500">-85 to -95</span>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-950/60 px-2 py-1 rounded border border-slate-800">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
            <span className="text-emerald-300 font-semibold">Excellent</span>
            <span className="text-slate-500">&gt; -80 dBm</span>
          </div>
        </div>
      </div>
    </div>
  );
};
