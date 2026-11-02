// Universal Offline Mapping & RF Drive-Test Utilities
// Provides client-side tactical canvas rendering, tile caching, and multi-RAT simulation

// Default reference coordinates if GPS has no fix yet
export const DEFAULT_MAP_CENTER = {
  lat: 12.9716,
  lon: 77.5946,
  zoom: 17,
};

// Universal simulated walk-test / drive-test survey points
// Simulates realistic cellular propagation, shadowing behind obstacles, RF dead zones, and RAT handoffs
export const SIMULATED_SURVEY_POINTS = [
  { lat: 12.9712, lon: 77.5941, rsrp: -76, rsrq: -7, csq: 25, rat: '4G' as const, network: 'LTE CAT-1', band: 'B3 (1800 MHz)', note: 'Line-of-Sight Base Station Sector' },
  { lat: 12.9715, lon: 77.5943, rsrp: -82, rsrq: -8, csq: 22, rat: '4G' as const, network: 'LTE CAT-1', band: 'B3 (1800 MHz)', note: 'Open Outdoor Path' },
  { lat: 12.9719, lon: 77.5945, rsrp: -92, rsrq: -11, csq: 17, rat: '4G' as const, network: 'LTE CAT-1', band: 'B3 (1800 MHz)', note: 'Structural Shadow Fading' },
  { lat: 12.9723, lon: 77.5948, rsrp: -102, rsrq: -14, csq: 10, rat: '4G' as const, network: 'LTE CAT-1', band: 'B40 (2300 MHz)', note: 'Deep Attenuation (Concrete Walls)' },
  { lat: 12.9725, lon: 77.5951, rsrp: -114, rsrq: -17, csq: 4, rat: '4G' as const, network: 'LTE CAT-1', band: 'B40 (2300 MHz)', note: 'Severe 4G Dead Zone (Buzzer Trigger)' },
  { lat: 12.9725, lon: 77.5951, rsrp: -86, rsrq: -9, csq: 19, rat: '2G' as const, network: 'GSM 900', band: 'GSM 900', note: '2G 900MHz Penetration Fallback' },
  { lat: 12.9722, lon: 77.5955, rsrp: -94, rsrq: -12, csq: 16, rat: '3G' as const, network: 'WCDMA 2100', band: 'Band 1', note: '3G Carrier Handoff' },
  { lat: 12.9718, lon: 77.5957, rsrp: -84, rsrq: -9, csq: 21, rat: '4G' as const, network: 'LTE CAT-1', band: 'B3 (1800 MHz)', note: 'Recovered LTE Coverage' },
  { lat: 12.9714, lon: 77.5954, rsrp: -78, rsrq: -7, csq: 24, rat: '4G' as const, network: 'LTE CAT-1', band: 'B3 (1800 MHz)', note: 'Clear Sky Line-of-Sight' },
  { lat: 12.9710, lon: 77.5948, rsrp: -75, rsrq: -6, csq: 26, rat: '4G' as const, network: 'LTE CAT-1', band: 'B3 (1800 MHz)', note: 'Sector Handoff & Loop Completion' },
];

/**
 * Normalizes any network/modem string (LTE, WCDMA, GSM, etc.) into standard RAT categories.
 */
export function normalizeRat(networkStr: string = ''): '4G' | '3G' | '2G' | 'UNKNOWN' {
  const upper = (networkStr || '').toUpperCase();
  if (upper.includes('LTE') || upper.includes('4G') || upper.includes('CAT-1') || upper.includes('CAT1')) {
    return '4G';
  }
  if (upper.includes('WCDMA') || upper.includes('3G') || upper.includes('UMTS') || upper.includes('HSPA')) {
    return '3G';
  }
  if (upper.includes('GSM') || upper.includes('2G') || upper.includes('GPRS') || upper.includes('EDGE')) {
    return '2G';
  }
  return 'UNKNOWN';
}

/**
 * Offline Tile Cache Manager using browser CacheStorage
 * Allows caching map tiles around any center coordinate (e.g. current GPS position)
 */
const TILE_CACHE_NAME = 'rover-offline-tiles-v2';

export async function preCacheTilesAround(
  centerLat: number,
  centerLon: number,
  radiusDelta: number = 0.003,
  progressCallback?: (current: number, total: number) => void
): Promise<{ success: boolean; count: number; error?: string }> {
  try {
    if (!('caches' in window)) {
      return { success: false, count: 0, error: 'CacheStorage API not supported in browser' };
    }

    const cache = await caches.open(TILE_CACHE_NAME);

    // Zoom levels 16, 17, 18 for high detail
    const zoomLevels = [16, 17, 18];
    const urlsToFetch: string[] = [];

    function lon2tile(lon: number, zoom: number) {
      return Math.floor(((lon + 180) / 360) * Math.pow(2, zoom));
    }
    function lat2tile(lat: number, zoom: number) {
      return Math.floor(
        ((1 -
          Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) /
            Math.PI) /
          2) *
          Math.pow(2, zoom)
      );
    }

    for (const z of zoomLevels) {
      const minX = lon2tile(centerLon - radiusDelta, z);
      const maxX = lon2tile(centerLon + radiusDelta, z);
      const minY = lat2tile(centerLat + radiusDelta, z);
      const maxY = lat2tile(centerLat - radiusDelta, z);

      for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
          const url = `https://a.tile.openstreetmap.org/${z}/${x}/${y}.png`;
          urlsToFetch.push(url);
        }
      }
    }

    let loaded = 0;
    const total = urlsToFetch.length;

    for (const url of urlsToFetch) {
      try {
        const match = await cache.match(url);
        if (!match) {
          const res = await fetch(url, { mode: 'cors' });
          if (res.ok) {
            await cache.put(url, res);
          }
        }
      } catch {
        // Continue even if individual tile fails
      }
      loaded++;
      if (progressCallback) progressCallback(loaded, total);
    }

    return { success: true, count: loaded };
  } catch (err: any) {
    return { success: false, count: 0, error: err.message };
  }
}

export async function checkCachedTilesCount(): Promise<number> {
  try {
    if (!('caches' in window)) return 0;
    const cache = await caches.open(TILE_CACHE_NAME);
    const keys = await cache.keys();
    return keys.length;
  } catch {
    return 0;
  }
}
