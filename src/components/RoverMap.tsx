import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { HistoryRecord } from '../types';
import { MapPin, Navigation, Compass } from 'lucide-react';

interface RoverMapProps {
  lat: number | null;
  lon: number | null;
  history: HistoryRecord[];
  roverStatus: string;
}

export const RoverMap: React.FC<RoverMapProps> = ({
  lat,
  lon,
  history,
  roverStatus,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const polylineRef = useRef<L.Polyline | null>(null);

  const hasFix = lat !== null && lon !== null;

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

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      // Create custom SVG Rover icon
      const roverIcon = L.divIcon({
        className: 'custom-rover-marker',
        html: `
          <div style="
            width: 32px;
            height: 32px;
            background: #2563eb;
            border: 3px solid #ffffff;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 0 15px rgba(37, 99, 235, 0.7);
            position: relative;
          ">
            <span style="font-size: 16px;">🚙</span>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      const marker = L.marker([initialLat, initialLon], { icon: roverIcon }).addTo(map);
      markerRef.current = marker;

      const polyline = L.polyline([], {
        color: '#3b82f6',
        weight: 4,
        opacity: 0.8,
        dashArray: '4, 8',
      }).addTo(map);
      polylineRef.current = polyline;

      mapInstanceRef.current = map;
    }

    return () => {
      // Keep map alive unless unmounted
    };
  }, []);

  // Update marker position and trail
  useEffect(() => {
    if (!mapInstanceRef.current || !hasFix) return;

    const currentCoords: [number, number] = [lat, lon];

    if (markerRef.current) {
      markerRef.current.setLatLng(currentCoords);
      markerRef.current.bindPopup(
        `<b>Mobile Rover</b><br/>Status: ${roverStatus}<br/>Lat: ${lat.toFixed(6)}<br/>Lon: ${lon.toFixed(6)}`
      );
    }

    // Filter valid path points
    const latLngs: [number, number][] = history
      .filter((h) => h.lat !== null && h.lon !== null)
      .map((h) => [h.lat as number, h.lon as number]);

    if (polylineRef.current) {
      polylineRef.current.setLatLngs(latLngs);
    }
  }, [lat, lon, history, hasFix, roverStatus]);

  const centerOnRover = () => {
    if (mapInstanceRef.current && hasFix) {
      mapInstanceRef.current.setView([lat, lon], 18, { animate: true });
    }
  };

  return (
    <div id="rover-map-card" className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 shadow-lg flex flex-col">
      <div className="flex items-center justify-between mb-4 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <Navigation className="w-5 h-5 text-blue-400" />
          <h2 className="text-base font-semibold text-slate-100">Rover Live GPS Position & Trajectory</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={centerOnRover}
            disabled={!hasFix}
            className="flex items-center gap-1.5 px-3 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-medium text-slate-200 rounded border border-slate-700 transition-colors"
          >
            <Compass className="w-3.5 h-3.5 text-blue-400" />
            Center Rover
          </button>
        </div>
      </div>

      <div className="relative w-full h-80 rounded-lg overflow-hidden border border-slate-800 bg-slate-950">
        <div ref={mapContainerRef} className="w-full h-full" />

        {!hasFix && (
          <div className="absolute top-3 left-12 z-[1000] bg-slate-900/90 backdrop-blur-sm border border-amber-500/30 text-amber-300 text-xs px-3 py-1.5 rounded-md shadow-lg flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5" />
            Waiting for GPS satellite fix...
          </div>
        )}

        {hasFix && (
          <div className="absolute bottom-3 left-3 z-[1000] bg-slate-900/90 backdrop-blur-sm border border-slate-700 text-slate-200 text-xs px-3 py-1.5 rounded-md shadow-lg font-mono">
            <span>{lat?.toFixed(6)}° N, {lon?.toFixed(6)}° E</span>
          </div>
        )}
      </div>
    </div>
  );
};
