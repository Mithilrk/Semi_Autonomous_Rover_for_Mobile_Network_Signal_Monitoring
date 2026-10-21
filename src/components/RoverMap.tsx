import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { HistoryRecord } from '../types';
import { Navigation, Compass, Layers, Flame, MapPin } from 'lucide-react';

interface RoverMapProps {
  lat: number | null;
  lon: number | null;
  history: HistoryRecord[];
  roverStatus: string;
  currentRsrp?: number;
  currentCsq?: number;
}

// Map signal quality (RSRP in dBm or CSQ) to heatmap colors
export function getSignalColor(rsrp: number, csq: number = 0): {
  color: string;
  glow: string;
  label: string;
} {
  // If RSRP is valid (< 0 dBm, typical LTE: -140 to -44 dBm)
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

  // Fallback to CSQ (0 to 31)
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
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const heatmapLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const pathLayerGroupRef = useRef<L.LayerGroup | null>(null);

  const [showHeatGlow, setShowHeatGlow] = useState<boolean>(true);
  const [showTrailLine, setShowTrailLine] = useState<boolean>(true);

  const hasFix = lat !== null && lon !== null && lat !== 0 && lon !== 0;
  const currentSignal = getSignalColor(currentRsrp, currentCsq);

  // Initialize Leaflet map instance
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const initialLat = hasFix ? lat : 19.07609;
      const initialLon = hasFix ? lon : 72.877426;

      const map = L.map(mapContainerRef.current, {
        center: [initialLat, initialLon],
        zoom: 17,
        zoomControl: true,
      });

      // Dark / clean modern OpenStreetMap tiles
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      // Layer groups for heatmap points & path lines
      const heatmapGroup = L.layerGroup().addTo(map);
      const pathGroup = L.layerGroup().addTo(map);
      heatmapLayerGroupRef.current = heatmapGroup;
      pathLayerGroupRef.current = pathGroup;

      // Rover position marker
      const roverIcon = L.divIcon({
        className: 'custom-rover-marker',
        html: `
          <div style="
            width: 34px;
            height: 34px;
            background: #1e293b;
            border: 2px solid ${currentSignal.color};
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 0 16px ${currentSignal.color}, inset 0 0 8px rgba(0,0,0,0.5);
            position: relative;
          ">
            <span style="font-size: 16px;">🚙</span>
          </div>
        `,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });

      const marker = L.marker([initialLat, initialLon], { icon: roverIcon }).addTo(map);
      markerRef.current = marker;

      mapInstanceRef.current = map;
    }
  }, []);

  // Update Heatmap and GPS Position
  useEffect(() => {
    if (!mapInstanceRef.current) return;

    // 1. Update Rover Marker Position & Pulse
    if (markerRef.current && hasFix) {
      const currentCoords: [number, number] = [lat, lon];
      markerRef.current.setLatLng(currentCoords);

      const updatedIcon = L.divIcon({
        className: 'custom-rover-marker',
        html: `
          <div style="
            width: 34px;
            height: 34px;
            background: #1e293b;
            border: 3px solid ${currentSignal.color};
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 0 18px ${currentSignal.color};
            position: relative;
          ">
            <span style="font-size: 16px;">🚙</span>
          </div>
        `,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });
      markerRef.current.setIcon(updatedIcon);

      markerRef.current.bindPopup(`
        <div style="font-family: sans-serif; font-size: 12px; line-height: 1.4; color: #0f172a;">
          <div style="font-weight: bold; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-bottom: 4px;">
            🚙 Rover Live Position
          </div>
          <div><b>Status:</b> ${roverStatus}</div>
          <div><b>Signal:</b> <span style="color: ${currentSignal.color}; font-weight: bold;">${currentRsrp !== 0 ? `${currentRsrp} dBm` : `CSQ ${currentCsq}`}</span> (${currentSignal.label})</div>
          <div><b>Coordinates:</b> ${lat.toFixed(6)}°, ${lon.toFixed(6)}°</div>
        </div>
      `);
    }

    // 2. Render Heatmap Nodes & Gradients
    const heatmapGroup = heatmapLayerGroupRef.current;
    const pathGroup = pathLayerGroupRef.current;

    if (heatmapGroup) heatmapGroup.clearLayers();
    if (pathGroup) pathGroup.clearLayers();

    // Filter valid GPS survey records
    const validRecords = history.filter(
      (h) => h.lat !== null && h.lon !== null && h.lat !== 0 && h.lon !== 0
    );

    if (validRecords.length > 0) {
      // Draw Color-coded Path Segments
      if (showTrailLine) {
        for (let i = 0; i < validRecords.length - 1; i++) {
          const p1 = validRecords[i];
          const p2 = validRecords[i + 1];
          const sig = getSignalColor(p2.rsrp, p2.csq);

          const polyline = L.polyline(
            [
              [p1.lat as number, p1.lon as number],
              [p2.lat as number, p2.lon as number],
            ],
            {
              color: sig.color,
              weight: 4,
              opacity: 0.75,
              lineCap: 'round',
            }
          );
          pathGroup?.addLayer(polyline);
        }
      }

      // Draw Heatmap Nodes (Thermal Circles with Radial Aura)
      validRecords.forEach((rec, idx) => {
        const ptLat = rec.lat as number;
        const ptLon = rec.lon as number;
        const sig = getSignalColor(rec.rsrp, rec.csq);
        const isLatest = idx === validRecords.length - 1;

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
              📶 Cellular Signal Node
            </div>
            <div><b>Time:</b> ${rec.time}</div>
            <div><b>RSRP:</b> ${rec.rsrp !== 0 ? `${rec.rsrp} dBm` : 'N/A'}</div>
            <div><b>RSRQ:</b> ${rec.rsrq !== 0 ? `${rec.rsrq} dB` : 'N/A'}</div>
            <div><b>CSQ:</b> ${rec.csq >= 0 ? rec.csq : 'N/A'}</div>
            <div><b>Quality:</b> <span style="color: ${sig.color}; font-weight: 600;">${sig.label}</span></div>
            <div style="font-size: 10px; color: #64748b; margin-top: 2px;">${ptLat.toFixed(5)}°, ${ptLon.toFixed(5)}°</div>
          </div>
        `);

        heatmapGroup?.addLayer(corePoint);
      });
    }
  }, [lat, lon, history, hasFix, roverStatus, currentRsrp, currentCsq, showHeatGlow, showTrailLine, currentSignal]);

  const centerOnRover = () => {
    if (mapInstanceRef.current && hasFix) {
      mapInstanceRef.current.setView([lat, lon], 18, { animate: true });
    }
  };

  return (
    <div id="rover-map-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg flex flex-col justify-between">
      {/* Top Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
            <Flame className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <span>Cellular Signal Heatmap &amp; GPS Trajectory</span>
              {history.length > 0 && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                  {history.length} survey points
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-400">
              Live RSRP thermal gradient &amp; drive-test coverage audit
            </p>
          </div>
        </div>

        {/* View Controls */}
        <div className="flex items-center gap-2">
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

          {/* Toggle Trail Lines */}
          <button
            onClick={() => setShowTrailLine((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors cursor-pointer ${
              showTrailLine
                ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
            title="Toggle trajectory path line"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Trail</span>
          </button>

          {/* Center Rover Button */}
          <button
            onClick={centerOnRover}
            disabled={!hasFix}
            className="flex items-center gap-1.5 px-3 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-200 rounded border border-slate-700 transition-colors cursor-pointer shadow-sm"
          >
            <Compass className="w-3.5 h-3.5 text-blue-400" />
            <span>Center Rover</span>
          </button>
        </div>
      </div>

      {/* Map Container */}
      <div className="relative w-full h-84 rounded-lg overflow-hidden border border-slate-800 bg-slate-950">
        <div ref={mapContainerRef} className="w-full h-full" />

        {!hasFix && (
          <div className="absolute top-3 left-12 z-[1000] bg-slate-900/90 backdrop-blur-sm border border-amber-500/30 text-amber-300 text-xs px-3 py-1.5 rounded-md shadow-lg flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 animate-bounce text-amber-400" />
            Waiting for GPS satellite fix...
          </div>
        )}

        {hasFix && (
          <div className="absolute top-3 right-3 z-[1000] bg-slate-900/90 backdrop-blur-sm border border-slate-700 text-slate-200 text-xs px-2.5 py-1 rounded shadow-md font-mono flex items-center gap-2">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: currentSignal.color }}></span>
            <span>{lat?.toFixed(5)}° N, {lon?.toFixed(5)}° E</span>
          </div>
        )}
      </div>

      {/* Heatmap Legend Bar (Red = Low Strength, Green = High Strength) */}
      <div className="mt-4 pt-3 border-t border-slate-800/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-300 font-medium">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Signal Heat Legend:</span>
          </div>

          {/* Gradient Indicator Bar with User-Requested Red (Low) to Green (High) Labels */}
          <div className="flex items-center gap-3">
            {/* Low Strength Label (Red) */}
            <div className="flex items-center gap-1.5 text-rose-400 font-semibold text-[11px]">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-sm shadow-rose-500/50"></span>
              <span>Low Strength (&lt; -105 dBm)</span>
            </div>

            {/* Gradient Visual Strip */}
            <div className="hidden sm:block w-36 sm:w-48 h-2 rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-500 shadow-inner"></div>

            {/* High Strength Label (Green) */}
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
