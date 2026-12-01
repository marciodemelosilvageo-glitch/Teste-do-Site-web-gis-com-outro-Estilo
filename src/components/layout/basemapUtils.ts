import L from 'leaflet';

/**
 * Cria uma camada de mapa base isolada para quadros e mapa de situação do compositor.
 */
export function createIsolatedBasemapLayer(basemapId: string): L.TileLayer | null {
  if (!basemapId || basemapId === 'none') return null;

  const CARTO_API_KEY = (import.meta as any).env?.VITE_CARTO_KEY || 'cb1_26l5_1_d7bcaa768a4e7a1dfcb1948d';

  switch (basemapId) {
    case 'appleDark':
      return L.tileLayer(
        `https://{s}.basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=${CARTO_API_KEY}`,
        {
          maxZoom: 20,
          subdomains: ['a', 'b', 'c', 'd'],
          crossOrigin: 'anonymous',
        }
      );
    case 'googleHybrid':
      return L.tileLayer('https://{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
      });
    case 'googleSat':
      return L.tileLayer('https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
      });
    case 'osm':
      return L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        crossOrigin: 'anonymous',
      });
    case 'esri':
      return L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          crossOrigin: 'anonymous',
        }
      );
    case 'carto':
      return L.tileLayer(
        `https://{s}.basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}{r}.png?key=${CARTO_API_KEY}`,
        {
          maxZoom: 20,
          subdomains: ['a', 'b', 'c', 'd'],
          crossOrigin: 'anonymous',
        }
      );
    case 'apple':
    default:
      return L.tileLayer(
        `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${CARTO_API_KEY}`,
        {
          maxZoom: 20,
          subdomains: ['a', 'b', 'c', 'd'],
          crossOrigin: 'anonymous',
        }
      );
  }
}
