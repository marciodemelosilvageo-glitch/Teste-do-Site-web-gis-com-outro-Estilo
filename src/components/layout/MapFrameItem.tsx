import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { RefreshCw, Plus, Minus, Lock, Unlock } from 'lucide-react';
import { LayoutLayerStyleSnapshot, MapFrameLayoutItem } from './types';
import { computeFrameLatLngBounds, latLngToUtm } from './cartographyUtils';

interface MapFrameItemProps {
  item: MapFrameLayoutItem;
  viewZoom?: number;
  onUpdateFrameView: (center: [number, number], zoom: number) => void;
  onSyncFromMainMap: () => void;
  onRegisterPrintMap?: (id: string, map: L.Map | null) => void;
}

function createIsolatedBasemapLayer(basemapId: string): L.TileLayer | null {
  if (!basemapId || basemapId === 'none') return null;

  const CARTO_API_KEY = (import.meta as any).env?.VITE_CARTO_KEY || 'cb1_26l5_1_d7bcaa768a4e7a1dfcb1948d';

  switch (basemapId) {
    case 'appleDark':
      return L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=${CARTO_API_KEY}`, {
        maxZoom: 20,
        subdomains: ['a', 'b', 'c', 'd'],
        crossOrigin: 'anonymous',
      });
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
      return L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        crossOrigin: 'anonymous',
      });
    case 'carto':
      return L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}{r}.png?key=${CARTO_API_KEY}`, {
        maxZoom: 20,
        subdomains: ['a', 'b', 'c', 'd'],
        crossOrigin: 'anonymous',
      });
    case 'apple':
    default:
      return L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${CARTO_API_KEY}`, {
        maxZoom: 20,
        subdomains: ['a', 'b', 'c', 'd'],
        crossOrigin: 'anonymous',
      });
  }
}

export const MapFrameItem: React.FC<MapFrameItemProps> = ({
  item,
  onUpdateFrameView,
  onSyncFromMainMap,
  onRegisterPrintMap,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const basemapLayerRef = useRef<L.TileLayer | null>(null);
  const vectorGroupRef = useRef<L.LayerGroup | null>(null);
  const isInternalSyncRef = useRef(false);

  const [isInteractive, setIsInteractive] = useState(true);
  const [frameZoom, setFrameZoom] = useState(item.zoom);

  // Inicializa instância Leaflet totalmente independente do mapa principal
  useEffect(() => {
    if (!containerRef.current || mapInstanceRef.current) return;

    const map = L.map(containerRef.current, {
      center: item.center,
      zoom: item.zoom,
      zoomControl: false,
      attributionControl: false,
      preferCanvas: false,
      fadeAnimation: false,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
    });

    const vectorGroup = L.layerGroup().addTo(map);
    vectorGroupRef.current = vectorGroup;
    mapInstanceRef.current = map;
    onRegisterPrintMap?.(item.id, map);

    const handleMoveOrZoomEnd = () => {
      if (isInternalSyncRef.current) return;
      const c = map.getCenter();
      const z = map.getZoom();
      setFrameZoom(z);
      onUpdateFrameView([c.lat, c.lng], z);
    };

    map.on('moveend', handleMoveOrZoomEnd);
    map.on('zoomend', handleMoveOrZoomEnd);

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.off('moveend', handleMoveOrZoomEnd);
      map.off('zoomend', handleMoveOrZoomEnd);
      onRegisterPrintMap?.(item.id, null);
      map.remove();
      mapInstanceRef.current = null;
      basemapLayerRef.current = null;
      vectorGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reajusta tamanho quando as dimensões do quadro na folha mudam
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const id = window.requestAnimationFrame(() => {
      map.invalidateSize({ pan: false });
    });
    return () => window.cancelAnimationFrame(id);
  }, [item.widthMm, item.heightMm]);

  // Habilita ou trava pan/zoom dentro do quadro
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (isInteractive) {
      map.dragging.enable();
      map.scrollWheelZoom.enable();
      map.doubleClickZoom.enable();
      map.boxZoom.enable();
    } else {
      map.dragging.disable();
      map.scrollWheelZoom.disable();
      map.doubleClickZoom.disable();
      map.boxZoom.disable();
    }
  }, [isInteractive]);

  // Sincroniza centro e zoom quando vier um novo snapshot do mapa principal
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const c = map.getCenter();
    const z = map.getZoom();
    const sameCenter = Math.abs(c.lat - item.center[0]) < 1e-6 && Math.abs(c.lng - item.center[1]) < 1e-6;
    const sameZoom = Math.abs(z - item.zoom) < 0.01;
    if (sameCenter && sameZoom) return;

    isInternalSyncRef.current = true;
    map.setView(item.center, item.zoom, { animate: false });
    setFrameZoom(item.zoom);
    window.setTimeout(() => {
      isInternalSyncRef.current = false;
    }, 50);
  }, [item.center, item.zoom]);

  // Atualiza camada base isolada dentro do quadro
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (basemapLayerRef.current) {
      map.removeLayer(basemapLayerRef.current);
      basemapLayerRef.current = null;
    }
    const nextTile = createIsolatedBasemapLayer(item.basemap);
    if (nextTile) {
      nextTile.addTo(map);
      nextTile.bringToBack();
      basemapLayerRef.current = nextTile;
    }
  }, [item.basemap]);

  // Renderiza as camadas vetoriais copiadas do mapa principal (somente leitura)
  useEffect(() => {
    const group = vectorGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const ordered = [...item.layers]
      .filter(l => l.visible && l.geojson)
      .sort((a, b) => a.order - b.order);

    ordered.forEach((layerSnap: LayoutLayerStyleSnapshot) => {
      try {
        const geoLayer = L.geoJSON(layerSnap.geojson, {
          interactive: false,
          style: () => ({
            color: layerSnap.strokeColor || '#007AFF',
            weight: layerSnap.strokeWeight ?? 1.5,
            opacity: 0.9,
            fillColor: layerSnap.fillColor || '#007AFF',
            fillOpacity: layerSnap.fillOpacity ?? 0.2,
          }),
          pointToLayer: (_feat, latlng) =>
            L.circleMarker(latlng, {
              radius: 4.5,
              color: '#ffffff',
              weight: 1.5,
              fillColor: layerSnap.fillColor || '#FF3B30',
              fillOpacity: Math.max(0.75, layerSnap.fillOpacity || 0.9),
              interactive: false,
            }),
        });
        group.addLayer(geoLayer);
      } catch (err) {
        console.warn(`Falha ao renderizar camada "${layerSnap.name}" no quadro:`, err);
      }
    });
  }, [item.layers]);

  const gridOverlay = useMemo(() => {
    const grid = item.grid;
    if (!grid?.enabled) return null;

    const bounds = computeFrameLatLngBounds(item.center, frameZoom, item.widthMm, item.heightMm);
    const step = grid.system === 'utm'
      ? Math.max(0.002, (grid.intervalMeters || 2000) / 111320)
      : Math.max(0.002, grid.intervalDeg || 0.05);

    const lngSpan = bounds.east - bounds.west;
    const latSpan = bounds.north - bounds.south;
    if (lngSpan <= 0 || latSpan <= 0) return null;

    const vLines: Array<{ pct: number; label: string }> = [];
    const startLng = Math.ceil(bounds.west / step) * step;
    for (let lng = startLng; lng <= bounds.east && vLines.length < 18; lng += step) {
      const pct = ((lng - bounds.west) / lngSpan) * 100;
      const label = grid.system === 'utm'
        ? `${latLngToUtm(item.center[0], lng).easting}`
        : `${lng.toFixed(3)}°`;
      vLines.push({ pct, label });
    }

    const hLines: Array<{ pct: number; label: string }> = [];
    const startLat = Math.ceil(bounds.south / step) * step;
    for (let lat = startLat; lat <= bounds.north && hLines.length < 18; lat += step) {
      const pct = ((bounds.north - lat) / latSpan) * 100;
      const label = grid.system === 'utm'
        ? `${latLngToUtm(lat, item.center[1]).northing}`
        : `${lat.toFixed(3)}°`;
      hLines.push({ pct, label });
    }

    return { vLines, hLines, color: grid.color || '#334155', showLabels: grid.showLabels !== false };
  }, [item.grid, item.center, frameZoom, item.widthMm, item.heightMm]);

  return (
    <div
      className="relative w-full h-full bg-white overflow-hidden group"
      style={{
        border: `${item.borderWidthMm ?? 0.35}mm solid ${item.borderColor ?? '#0f172a'}`,
        opacity: item.opacity,
      }}
    >
      {/* Mapa Leaflet independente */}
      <div
        ref={containerRef}
        className={`w-full h-full bg-white ${isInteractive ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}
      />

      {/* Grade de Coordenadas / Graticule (Graus ou UTM) */}
      {gridOverlay && (
        <svg className="pointer-events-none absolute inset-0 w-full h-full z-[420]">
          {gridOverlay.vLines.map((line, idx) => (
            <g key={`vx-${idx}`}>
              <line
                x1={`${line.pct}%`}
                y1="0%"
                x2={`${line.pct}%`}
                y2="100%"
                stroke={gridOverlay.color}
                strokeWidth="0.75"
                strokeOpacity="0.45"
                strokeDasharray="3,3"
              />
              {gridOverlay.showLabels && (
                <text
                  x={`${line.pct}%`}
                  y="11"
                  textAnchor="middle"
                  fill={gridOverlay.color}
                  fontSize="8"
                  fontWeight="700"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {line.label}
                </text>
              )}
            </g>
          ))}
          {gridOverlay.hLines.map((line, idx) => (
            <g key={`hy-${idx}`}>
              <line
                x1="0%"
                y1={`${line.pct}%`}
                x2="100%"
                y2={`${line.pct}%`}
                stroke={gridOverlay.color}
                strokeWidth="0.75"
                strokeOpacity="0.45"
                strokeDasharray="3,3"
              />
              {gridOverlay.showLabels && (
                <text
                  x="4"
                  y={`${line.pct}%`}
                  dy="-2"
                  fill={gridOverlay.color}
                  fontSize="8"
                  fontWeight="700"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {line.label}
                </text>
              )}
            </g>
          ))}
        </svg>
      )}

      {/* Controles flutuantes do quadro (ocultos na impressão) */}
      <div
        className="print-hidden absolute top-2 right-2 z-[500] flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onSyncFromMainMap}
          className="px-2.5 py-1 rounded-full bg-white/90 dark:bg-[#1c1c1e]/90 backdrop-blur-md border border-black/10 dark:border-white/15 shadow-md text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:text-[#007AFF] flex items-center gap-1 cursor-pointer transition-colors"
          title="Copiar centro, zoom e camadas atuais do mapa principal"
        >
          <RefreshCw className="w-3 h-3" />
          <span>Sincronizar</span>
        </button>

        <button
          type="button"
          onClick={() => setIsInteractive(prev => !prev)}
          className={`w-7 h-7 rounded-full backdrop-blur-md border shadow-md flex items-center justify-center cursor-pointer transition-colors ${
            isInteractive
              ? 'bg-[#007AFF] text-white border-[#007AFF]'
              : 'bg-white/90 dark:bg-[#1c1c1e]/90 text-slate-700 dark:text-slate-200 border-black/10 dark:border-white/15'
          }`}
          title={isInteractive ? 'Travar navegação dentro do quadro' : 'Destravar pan/zoom dentro do quadro'}
          aria-label="Alternar navegação do quadro"
        >
          {isInteractive ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
        </button>

        <div className="flex items-center rounded-full bg-white/90 dark:bg-[#1c1c1e]/90 backdrop-blur-md border border-black/10 dark:border-white/15 shadow-md overflow-hidden">
          <button
            type="button"
            onClick={() => mapInstanceRef.current?.zoomOut(0.5)}
            className="w-7 h-7 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            title="Afastar zoom do quadro"
            aria-label="Afastar zoom do quadro"
          >
            <Minus className="w-3 h-3" />
          </button>
          <span className="px-1.5 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300">
            z{frameZoom.toFixed(1).replace(/\.0$/, '')}
          </span>
          <button
            type="button"
            onClick={() => mapInstanceRef.current?.zoomIn(0.5)}
            className="w-7 h-7 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            title="Aproximar zoom do quadro"
            aria-label="Aproximar zoom do quadro"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
