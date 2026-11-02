import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { HistoryRecord, NetworkFilter } from '../types';
import { Navigation, Compass, Layers, Flame, MapPin, WifiOff, Download, Play, Square, CircleDot } from 'lucide-react';
import {
  DEFAULT_MAP_CENTER,
  SIMULATED_SURVEY_POINTS,
  preCacheTilesAround,
  checkCachedTilesCount,
  normalizeRat,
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
  onInjectSimulatedPoint?: (point: any) => void;
}

// Map signal quality (RSRP in dBm or CSQ) to heatmap colors
export function getSignalColor(rsrp: number, csq: number = 0): {
  color: string;
  glow: string;
  label: string;
} {
  if (rsrp < 0) {
    if (rsrp >= -80) {
      return { color: '#10b981', glow: 'rgba(16, 185, 129, 0.45)', label: 'High Strength (> -80 dBm)' };
    } else if (rsrp >= -90) {
      return { color: '#84cc16', glow: 'rgba(132, 204, 22, 0.45)', label: 'Good (-80 to -90 dBm)' };
    } else if (rsrp >= -100) {
      return { color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.45)', label: 'Fair (-90 to -100 dBm)' };
    } else if (rsrp >= -110) {
      return { color: '#f97316', glow: 'rgba(249, 115, 22, 0.45)', label: 'Weak (-100 to -110 dBm)' };
    } else {
      return { color: '#ef4444', glow: 'rgba(239, 68, 68, 0.55)', label: 'Low Strength / Dead Zone (< -110 dBm)' };
    }
  }

  if (csq >= 20) {
    return { color: '#10b981', glow: 'rgba(16, 185, 129, 0.45)', label: 'High Strength (CSQ 20+)' };
  } else if (csq >= 15) {
    return { color: '#84cc16', glow: 'rgba(132, 204, 22, 0.45)', label: 'Good (CSQ 15-19)' };
  } else if (csq >= 10) {
    return { color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.45)', label: 'Fair (CSQ 10-14)' };
  } else if (csq > 0) {
    return { color: '#f97316', glow: 'rgba(249, 115, 22, 0.45)', label: 'Weak (CSQ 1-9)' };
  }
  return { color: '#ef4444', glow: 'rgba(239, 68, 68, 0.55)', label: 'Low / No Signal' };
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
  onInjectSimulatedPoint,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const heatmapLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const pathLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const rangeRingsGroupRef = useRef<L.LayerGroup | null>(null);
  const onlineTileLayerRef = useRef<L.TileLayer | null>(null);
  const offlineGridLayerRef = useRef<L.GridLayer | null>(null);

  // Map view & visual toggles
  const [mapMode, setMapMode] = useState<'tactical' | 'online'>('tactical');
  const [showHeatGlow, setShowHeatGlow] = useState<boolean>(true);
  const [showTrailLine, setShowTrailLine] = useState<boolean>(true);
  const [showRangeRings, setShowRangeRings] = useState<boolean>(true);

  // Offline Caching State
  const [cachedTileCount, setCachedTileCount] = useState<number>(0);
  const [isCaching, setIsCaching] = useState<boolean>(false);
  const [cacheProgress, setCacheProgress] = useState<{ current: number; total: number } | null>(null);

  // Demo simulation state
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const simIndexRef = useRef<number>(0);
  const simTimerRef = useRef<number | null>(null);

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
        zoom: 17,
        minZoom: 14,
        maxZoom: 20,
        zoomControl: true,
      });

      // 1. Offline Canvas Tactical Grid Layer (Zero Network Fallback)
      // Generates tactical coordinate grid tiles client-side with 0 network calls!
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
            ctx.fillText(`FIELD GRID [${coords.x},${coords.y}]`, 6, 14);
          }
          setTimeout(() => done(null, tile), 0);
          return tile;
        },
      });

      const offlineGrid = new (OfflineCanvasGridLayer as any)({
        attribution: 'Rover Tactical Offline Grid',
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

      // Add default base layer based on mapMode
      offlineGrid.addTo(map);

      // 3. Layer Groups
      const rangeRings = L.layerGroup().addTo(map);
      rangeRingsGroupRef.current = rangeRings;

      const heatmapGroup = L.layerGroup().addTo(map);
      heatmapLayerGroupRef.current = heatmapGroup;

      const pathGroup = L.layerGroup().addTo(map);
      pathLayerGroupRef.current = pathGroup;

      // 4. Rover Position Marker
      const roverIcon = L.divIcon({
        className: 'custom-rover-marker',
        html: `
          <div style="
            width: 36px;
            height: 36px;
            background: #1e293b;
            border: 3px solid ${currentSignal.color};
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 0 18px ${currentSignal.color}, inset 0 0 8px rgba(0,0,0,0.5);
            position: relative;
          ">
            <span style="font-size: 18px;">🚙</span>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });

      const marker = L.marker([initialLat, initialLon], { icon: roverIcon, zIndexOffset: 1000 }).addTo(map);
      markerRef.current = marker;

      mapInstanceRef.current = map;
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

  // Update Range Rings around Rover Position
  useEffect(() => {
    const rangeGroup = rangeRingsGroupRef.current;
    if (!rangeGroup) return;
    rangeGroup.clearLayers();

    if (!showRangeRings || !hasFix) return;

    const centerCoords: [number, number] = [lat as number, lon as number];

    // Tactical Radar Distance Rings: 10m, 25m, 50m
    const ring1 = L.circle(centerCoords, {
      radius: 10,
      color: '#38bdf8',
      weight: 1,
      dashArray: '4, 4',
      fill: false,
      interactive: false,
    });
    const ring2 = L.circle(centerCoords, {
      radius: 25,
      color: '#38bdf8',
      weight: 1,
      dashArray: '6, 6',
      fill: false,
      interactive: false,
    });
    const ring3 = L.circle(centerCoords, {
      radius: 50,
      color: '#38bdf8',
      weight: 1,
      dashArray: '8, 8',
      fill: false,
      interactive: false,
    });

    rangeGroup.addLayer(ring1);
    rangeGroup.addLayer(ring2);
    rangeGroup.addLayer(ring3);
  }, [lat, lon, hasFix, showRangeRings]);

  // Update Heatmap and GPS Position with Network Filter Support
  useEffect(() => {
    if (!mapInstanceRef.current) return;

    // 1. Update Rover Marker Position
    if (markerRef.current && hasFix) {
      const currentCoords: [number, number] = [lat, lon];
      markerRef.current.setLatLng(currentCoords);

      const updatedIcon = L.divIcon({
        className: 'custom-rover-marker',
        html: `
          <div style="
            width: 36px;
            height: 36px;
            background: #1e293b;
            border: 3px solid ${currentSignal.color};
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 0 18px ${currentSignal.color};
            position: relative;
          ">
            <span style="font-size: 18px;">🚙</span>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });
      markerRef.current.setIcon(updatedIcon);

      markerRef.current.bindPopup(`
        <div style="font-family: sans-serif; font-size: 12px; line-height: 1.4; color: #0f172a;">
          <div style="font-weight: bold; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-bottom: 4px;">
            🚙 Rover Live Position
          </div>
          <div><b>Status:</b> ${roverStatus}</div>
          <div><b>Signal:</b> <span style="color: ${currentSignal.color}; font-weight: bold;">${currentRsrp !== 0 ? `${currentRsrp} dBm` : `CSQ ${currentCsq}`}</span> (${currentSignal.label})</div>
          <div><b>GPS Coordinates:</b> ${lat.toFixed(6)}°, ${lon.toFixed(6)}°</div>
        </div>
      `);
    }

    // 2. Render Heatmap Nodes & Gradients filtered by selected RAT
    const heatmapGroup = heatmapLayerGroupRef.current;
    const pathGroup = pathLayerGroupRef.current;

    if (heatmapGroup) heatmapGroup.clearLayers();
    if (pathGroup) pathGroup.clearLayers();

    // Filter valid GPS survey records and apply Network Filter
    const filteredRecords = history.filter((h) => {
      if (h.lat === null || h.lon === null || h.lat === 0 || h.lon === 0) return false;
      if (networkFilter === 'ALL') return true;

      const rat = h.rat || normalizeRat(h.network);
      return rat === networkFilter;
    });

    if (filteredRecords.length > 0) {
      // Draw Color-coded Path Segments
      if (showTrailLine) {
        for (let i = 0; i < filteredRecords.length - 1; i++) {
          const p1 = filteredRecords[i];
          const p2 = filteredRecords[i + 1];
          const sig = getSignalColor(p2.rsrp, p2.csq);

          const polyline = L.polyline(
            [
              [p1.lat as number, p1.lon as number],
              [p2.lat as number, p2.lon as number],
            ],
            {
              color: sig.color,
              weight: 4,
              opacity: 0.8,
              lineCap: 'round',
            }
          );
          pathGroup?.addLayer(polyline);
        }
      }

      // Draw Heatmap Nodes (Thermal Circles with Radial Aura)
      filteredRecords.forEach((rec, idx) => {
        const ptLat = rec.lat as number;
        const ptLon = rec.lon as number;
        const sig = getSignalColor(rec.rsrp, rec.csq);
        const isLatest = idx === filteredRecords.length - 1;
        const ratLabel = rec.rat || normalizeRat(rec.network);

        if (showHeatGlow) {
          // Outer thermal diffusion aura
          const outerGlow = L.circleMarker([ptLat, ptLon], {
            radius: isLatest ? 22 : 16,
            stroke: false,
            fillColor: sig.color,
            fillOpacity: isLatest ? 0.45 : 0.25,
            interactive: false,
          });
          heatmapGroup?.addLayer(outerGlow);

          // Middle heat intensity ring
          const midGlow = L.circleMarker([ptLat, ptLon], {
            radius: isLatest ? 12 : 9,
            stroke: false,
            fillColor: sig.color,
            fillOpacity: isLatest ? 0.65 : 0.45,
            interactive: false,
          });
          heatmapGroup?.addLayer(midGlow);
        }

        // Core precision signal point with click popup
        const corePoint = L.circleMarker([ptLat, ptLon], {
          radius: isLatest ? 6 : 4.5,
          color: '#ffffff',
          weight: 1.5,
          fillColor: sig.color,
          fillOpacity: 0.95,
        });

        corePoint.bindPopup(`
          <div style="font-family: sans-serif; font-size: 11px; line-height: 1.4; color: #0f172a;">
            <div style="font-weight: bold; border-bottom: 1px solid #cbd5e1; padding-bottom: 2px; margin-bottom: 4px; color: ${sig.color};">
              📶 ${ratLabel} Cellular Survey Node
            </div>
            <div><b>Time:</b> ${rec.time}</div>
            <div><b>Network RAT:</b> <span style="font-weight: bold;">${ratLabel} (${rec.network || 'LTE'})</span></div>
            <div><b>RSRP:</b> ${rec.rsrp !== 0 ? `${rec.rsrp} dBm` : 'N/A'}</div>
            <div><b>RSRQ:</b> ${rec.rsrq !== 0 ? `${rec.rsrq} dB` : 'N/A'}</div>
            <div><b>CSQ:</b> ${rec.csq >= 0 ? rec.csq : 'N/A'}</div>
            <div><b>Band:</b> ${rec.band || 'N/A'}</div>
            <div><b>Quality:</b> <span style="color: ${sig.color}; font-weight: 600;">${sig.label}</span></div>
            <div style="font-size: 10px; color: #64748b; margin-top: 2px;">Coords: ${ptLat.toFixed(5)}°, ${ptLon.toFixed(5)}°</div>
          </div>
        `);

        heatmapGroup?.addLayer(corePoint);
      });
    }
  }, [lat, lon, history, hasFix, roverStatus, currentRsrp, currentCsq, showHeatGlow, showTrailLine, currentSignal, networkFilter]);

  // Center Rover Position
  const centerOnRover = () => {
    if (mapInstanceRef.current) {
      if (hasFix) {
        mapInstanceRef.current.setView([lat, lon], 18, { animate: true });
      } else {
        mapInstanceRef.current.setView([DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lon], 17, { animate: true });
      }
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

  // Run Demo Walk-test Simulation
  const handleToggleSimulation = () => {
    if (isSimulating) {
      if (simTimerRef.current !== null) {
        window.clearInterval(simTimerRef.current);
        simTimerRef.current = null;
      }
      setIsSimulating(false);
    } else {
      setIsSimulating(true);
      simIndexRef.current = 0;

      // Center map on simulation start
      if (mapInstanceRef.current) {
        mapInstanceRef.current.setView([SIMULATED_SURVEY_POINTS[0].lat, SIMULATED_SURVEY_POINTS[0].lon], 17, { animate: true });
      }

      // Inject simulated points sequentially every 1.5 seconds
      simTimerRef.current = window.setInterval(() => {
        if (simIndexRef.current < SIMULATED_SURVEY_POINTS.length) {
          const pt = SIMULATED_SURVEY_POINTS[simIndexRef.current];
          if (onInjectSimulatedPoint) {
            onInjectSimulatedPoint(pt);
          }
          simIndexRef.current++;
        } else {
          // Loop simulation
          simIndexRef.current = 0;
        }
      }, 1500);
    }
  };

  // Clean up simulation timer on unmount
  useEffect(() => {
    return () => {
      if (simTimerRef.current !== null) {
        window.clearInterval(simTimerRef.current);
      }
    };
  }, []);

  return (
    <div id="rover-map-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg flex flex-col justify-between">
      {/* Top Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
            <Flame className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2 flex-wrap">
              <span>Cellular Signal Heatmap &amp; Field Survey</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-800/50 flex items-center gap-1">
                <WifiOff className="w-3 h-3" />
                <span>100% Offline Ready</span>
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              Real-time cellular drive-test trajectory &amp; RSRP heat distribution
            </p>
          </div>
        </div>

        {/* View Controls & Action Buttons */}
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
              title="Online OpenStreetMap Tiles (Requires Internet)"
            >
              🌐 Online Map
            </button>
          </div>

          {/* Toggle Heat Glow */}
          <button
            onClick={() => setShowHeatGlow((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors cursor-pointer ${
              showHeatGlow
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
            title="Toggle glowing thermal heat circles"
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Heat Glow</span>
          </button>

          {/* Toggle Radar Range Rings */}
          <button
            onClick={() => setShowRangeRings((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors cursor-pointer ${
              showRangeRings
                ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
            title="Toggle 10m/25m/50m distance range rings around rover"
          >
            <CircleDot className="w-3.5 h-3.5" />
            <span>Range Rings</span>
          </button>

          {/* Center Rover Button */}
          <button
            onClick={centerOnRover}
            className="flex items-center gap-1.5 px-3 py-1 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 rounded border border-slate-700 transition-colors cursor-pointer shadow-sm"
          >
            <Compass className="w-3.5 h-3.5 text-blue-400" />
            <span>Center</span>
          </button>
        </div>
      </div>

      {/* Reviewer Network Filter Toolbar directly on Map */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/70 text-xs">
        <div className="flex items-center gap-2">
          <span className="text-slate-400 font-medium">Filter Map by Network:</span>
          <div className="flex items-center gap-1">
            {(['ALL', '4G', '3G', '2G'] as NetworkFilter[]).map((rat) => (
              <button
                key={rat}
                type="button"
                onClick={() => onFilterChange && onFilterChange(rat)}
                className={`px-2.5 py-0.5 rounded text-xs font-semibold transition-all cursor-pointer ${
                  networkFilter === rat
                    ? rat === '4G'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : rat === '3G'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : rat === '2G'
                      ? 'bg-orange-600 text-white shadow-sm'
                      : 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {rat === 'ALL' ? 'All RATs' : rat}
              </button>
            ))}
          </div>
        </div>

        {/* Action utilities: Pre-cache tiles and Demo Walk-test */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleSimulation}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
              isSimulating
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                : 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40 hover:bg-indigo-500/30'
            }`}
            title="Simulate indoor/outdoor drive-test survey for demonstrations"
          >
            {isSimulating ? <Square className="w-3.5 h-3.5 text-rose-400" /> : <Play className="w-3.5 h-3.5 text-indigo-400" />}
            <span>{isSimulating ? 'Stop Demo Run' : 'Simulate Survey Run'}</span>
          </button>

          <button
            type="button"
            onClick={handlePreCacheTiles}
            disabled={isCaching}
            className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-medium text-slate-300 rounded border border-slate-700 transition-colors cursor-pointer"
            title="Download & cache local map tiles while connected to internet"
          >
            <Download className="w-3.5 h-3.5 text-blue-400" />
            <span>{isCaching ? `Caching (${cacheProgress?.current}/${cacheProgress?.total})...` : cachedTileCount > 0 ? `Cached (${cachedTileCount})` : 'Cache Map Area'}</span>
          </button>
        </div>
      </div>

      {/* Map Container */}
      <div className="relative w-full h-88 rounded-lg overflow-hidden border border-slate-800 bg-slate-950">
        <div ref={mapContainerRef} className="w-full h-full" />

        {/* GPS status banner */}
        {!hasFix && (
          <div className="absolute top-3 left-12 z-[1000] bg-slate-900/90 backdrop-blur-sm border border-amber-500/30 text-amber-300 text-xs px-3 py-1.5 rounded-md shadow-lg flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 animate-bounce text-amber-400" />
            <span>Tactical Field Grid Active • Waiting for GPS satellite lock...</span>
          </div>
        )}

        {hasFix && (
          <div className="absolute top-3 right-3 z-[1000] bg-slate-900/90 backdrop-blur-sm border border-slate-700 text-slate-200 text-xs px-2.5 py-1 rounded shadow-md font-mono flex items-center gap-2">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: currentSignal.color }}></span>
            <span>{lat?.toFixed(5)}° N, {lon?.toFixed(5)}° E</span>
          </div>
        )}

        {/* Tactical status badge */}
        <div className="absolute bottom-3 left-3 z-[1000] bg-slate-900/90 backdrop-blur-sm border border-slate-800 text-[10px] text-slate-300 px-2.5 py-1 rounded shadow flex items-center gap-1.5 font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
          <span>Tactical RF Survey System</span>
        </div>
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

          {/* Gradient Indicator Bar with User-Requested Red (Low) to Green (High) Labels */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-rose-400 font-semibold text-[11px]">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-sm shadow-rose-500/50"></span>
              <span>Low Strength (&lt; -105 dBm)</span>
            </div>

            <div className="hidden sm:block w-36 sm:w-48 h-2 rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-500 shadow-inner"></div>

            <div className="flex items-center gap-1.5 text-emerald-400 font-semibold text-[11px]">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/50"></span>
              <span>High Strength (&gt; -80 dBm)</span>
            </div>
          </div>
        </div>

        {/* Detailed 4-stage Breakdown Chips */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2 pt-2 border-t border-slate-800/40 text-[10px] text-slate-400 font-mono">
          <div className="flex items-center gap-1.5 bg-slate-950/60 px-2 py-1 rounded border border-slate-800">
            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>
            <span className="text-rose-300 font-semibold">Dead Zone</span>
            <span className="text-slate-500">&lt; -110 dBm</span>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-950/60 px-2 py-1 rounded border border-slate-800">
            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0"></span>
            <span className="text-amber-300 font-semibold">Fair / Mid</span>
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
