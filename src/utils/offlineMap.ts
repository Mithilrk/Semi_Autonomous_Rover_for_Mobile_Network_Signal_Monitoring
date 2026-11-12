// Universal Offline Mapping & RF Drive-Test Utilities
// Provides client-side tactical canvas rendering, tile caching, and multi-RAT simulation

// Default reference coordinates for CMRIT campus (AECS Layout, Bengaluru) if GPS has no satellite fix yet
export const DEFAULT_MAP_CENTER = {
  lat: 12.9666, // CMRIT Campus Latitude
  lon: 77.7118, // CMRIT Campus Longitude
  zoom: 18,
};



// Re-export shared normalization utilities from network.ts to eliminate duplicate code
export { normalizeRat, normalizeBand } from './network';
export type { NetworkRAT, LTEBand } from './network';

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
