import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { RefreshCw, Plus, Minus, Lock, Unlock } from 'lucide-react';
import { LayoutLayerStyleSnapshot, MapFrameLayoutItem } from './types';
import {
  formatDegreeCoord,
  latLngToUtm,
  pickNiceDegreeInterval,
  pickNiceMeterInterval,
  utmToLatLng,
} from './cartographyUtils';
import { createIsolatedBasemapLayer } from './basemapUtils';

interface MapFrameItemProps {
  item: MapFrameLayoutItem;
  viewZoom?: number;
  onUpdateFrameView: (center: [number, number], zoom: number) => void;
  onSyncFromMainMap: () => void;
  onRegisterPrintMap?: (id: string, map: L.Map | null) => void;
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
  const [gridTick, setGridTick] = useState(0);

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

    const handleLiveGridRefresh = () => {
      setGridTick(t => t + 1);
    };

    const handleMoveOrZoomEnd = () => {
      if (isInternalSyncRef.current) return;
      const c = map.getCenter();
      const z = map.getZoom();
      setFrameZoom(z);
      setGridTick(t => t + 1);
      onUpdateFrameView([c.lat, c.lng], z);
    };

    map.on('move', handleLiveGridRefresh);
    map.on('zoom', handleLiveGridRefresh);
    map.on('resize', handleLiveGridRefresh);
    map.on('moveend', handleMoveOrZoomEnd);
    map.on('zoomend', handleMoveOrZoomEnd);

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
      setGridTick(t => t + 1);
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.off('move', handleLiveGridRefresh);
      map.off('zoom', handleLiveGridRefresh);
      map.off('resize', handleLiveGridRefresh);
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

  const neatlinePx = item.grid?.enabled && item.grid?.showLabels !== false ? 26 : 0;

  // Reajusta tamanho quando as dimensões do quadro ou faixa de rótulos (neatline) mudam
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const id = window.requestAnimationFrame(() => {
      map.invalidateSize({ pan: false });
      setGridTick(t => t + 1);
    });
    return () => window.cancelAnimationFrame(id);
  }, [item.widthMm, item.heightMm, neatlinePx]);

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
    const map = mapInstanceRef.current;
    const container = containerRef.current;
    if (!grid?.enabled || !map || !container) return null;

    const mapW = container.clientWidth;
    const mapH = container.clientHeight;
    if (mapW <= 10 || mapH <= 10) return null;

    const bounds = map.getBounds();
    const center = map.getCenter();
    const west = bounds.getWest();
    const east = bounds.getEast();
    const south = bounds.getSouth();
    const north = bounds.getNorth();
    if (east <= west || north <= south) return null;

    const autoInterval = grid.autoInterval !== false;
    const gridStyle = grid.style || 'dashed';
    const degFormat = grid.degFormat || 'decimal';
    const strokeWidthPx = ((grid.strokeWidthPt ?? 0.6) * 96) / 72;
    const color = grid.color || '#334155';
    const showLabels = grid.showLabels !== false;

    const polylines: Array<{ points: string }> = [];
    const crosses: Array<{ x: number; y: number }> = [];
    const topLabels: Array<{ pos: number; text: string }> = [];
    const bottomLabels: Array<{ pos: number; text: string }> = [];
    const leftLabels: Array<{ pos: number; text: string }> = [];
    const rightLabels: Array<{ pos: number; text: string }> = [];
    let utmWarning: string | null = null;

    if (grid.system === 'utm') {
      const centerUtm = latLngToUtm(center.lat, center.lng);
      const zone = centerUtm.zone;
      const hemisphere = centerUtm.hemisphere;

      const corners: Array<[number, number]> = [
        [north, west],
        [north, east],
        [south, west],
        [south, east],
        [north, center.lng],
        [south, center.lng],
        [center.lat, west],
        [center.lat, east],
      ];

      const naturalZones = new Set<number>();
      let minE = Infinity;
      let maxE = -Infinity;
      let minN = Infinity;
      let maxN = -Infinity;

      corners.forEach(([clat, clng]) => {
        naturalZones.add(latLngToUtm(clat, clng).zone);
        const u = latLngToUtm(clat, clng, zone);
        if (u.easting < minE) minE = u.easting;
        if (u.easting > maxE) maxE = u.easting;
        if (u.northing < minN) minN = u.northing;
        if (u.northing > maxN) maxN = u.northing;
      });

      if (naturalZones.size > 1) {
        const zList = Array.from(naturalZones).sort((a, b) => a - b);
        utmWarning = `Cruza zonas UTM (${zList.join('–')}) · Ref. Zona ${zone}${hemisphere}`;
      }

      const spanE = Math.max(100, maxE - minE);
      const spanN = Math.max(100, maxN - minN);
      const stepM = autoInterval
        ? pickNiceMeterInterval(Math.max(spanE, spanN))
        : Math.max(50, grid.intervalMeters || 2000);

      const eastings: number[] = [];
      const startE = Math.ceil(minE / stepM) * stepM;
      for (let e = startE; e <= maxE && eastings.length < 40; e += stepM) {
        eastings.push(e);
      }

      const northings: number[] = [];
      const startN = Math.ceil(minN / stepM) * stepM;
      for (let n = startN; n <= maxN && northings.length < 40; n += stepM) {
        northings.push(n);
      }

      const findEdgeCrossing = (
        pts: Array<{ x: number; y: number }>,
        axis: 'x' | 'y',
        targetVal: number
      ): number | null => {
        for (let i = 0; i < pts.length - 1; i++) {
          const p1 = pts[i];
          const p2 = pts[i + 1];
          const v1 = axis === 'y' ? p1.y : p1.x;
          const v2 = axis === 'y' ? p2.y : p2.x;
          if ((v1 <= targetVal && v2 >= targetVal) || (v1 >= targetVal && v2 <= targetVal)) {
            const denom = v2 - v1;
            const t = Math.abs(denom) < 1e-6 ? 0.5 : (targetVal - v1) / denom;
            const other = axis === 'y' ? p1.x + t * (p2.x - p1.x) : p1.y + t * (p2.y - p1.y);
            return other;
          }
        }
        return null;
      };

      eastings.forEach(e => {
        const pts: Array<{ x: number; y: number }> = [];
        const samples = 10;
        for (let i = 0; i <= samples; i++) {
          const n = minN + (spanN * i) / samples;
          const ll = utmToLatLng(e, n, zone, hemisphere);
          const cp = map.latLngToContainerPoint([ll.lat, ll.lng]);
          pts.push({ x: cp.x, y: cp.y });
        }
        if (gridStyle !== 'cross') {
          polylines.push({ points: pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') });
        }
        const label = `${Math.round(e)}m`;
        const xTop = findEdgeCrossing(pts, 'y', 0);
        if (xTop !== null && xTop >= 8 && xTop <= mapW - 8) {
          topLabels.push({ pos: xTop, text: label });
        }
        const xBottom = findEdgeCrossing(pts, 'y', mapH);
        if (xBottom !== null && xBottom >= 8 && xBottom <= mapW - 8) {
          bottomLabels.push({ pos: xBottom, text: label });
        }
      });

      northings.forEach(n => {
        const pts: Array<{ x: number; y: number }> = [];
        const samples = 10;
        for (let i = 0; i <= samples; i++) {
          const e = minE + (spanE * i) / samples;
          const ll = utmToLatLng(e, n, zone, hemisphere);
          const cp = map.latLngToContainerPoint([ll.lat, ll.lng]);
          pts.push({ x: cp.x, y: cp.y });
        }
        if (gridStyle !== 'cross') {
          polylines.push({ points: pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') });
        }
        const label = `${Math.round(n)}m`;
        const yLeft = findEdgeCrossing(pts, 'x', 0);
        if (yLeft !== null && yLeft >= 8 && yLeft <= mapH - 8) {
          leftLabels.push({ pos: yLeft, text: label });
        }
        const yRight = findEdgeCrossing(pts, 'x', mapW);
        if (yRight !== null && yRight >= 8 && yRight <= mapH - 8) {
          rightLabels.push({ pos: yRight, text: label });
        }
      });

      if (gridStyle === 'cross') {
        eastings.forEach(e => {
          northings.forEach(n => {
            const ll = utmToLatLng(e, n, zone, hemisphere);
            const cp = map.latLngToContainerPoint([ll.lat, ll.lng]);
            if (cp.x >= 0 && cp.x <= mapW && cp.y >= 0 && cp.y <= mapH) {
              crosses.push({ x: cp.x, y: cp.y });
            }
          });
        });
      }
    } else {
      const dLng = autoInterval
        ? pickNiceDegreeInterval(east - west)
        : Math.max(0.0002, grid.intervalDeg || 0.05);
      const dLat = autoInterval
        ? pickNiceDegreeInterval(north - south)
        : Math.max(0.0002, grid.intervalDeg || 0.05);

      const xLines: number[] = [];
      const startLng = Math.ceil(west / dLng) * dLng;
      for (let lng = startLng; lng <= east + dLng * 0.001 && xLines.length < 40; lng += dLng) {
        const cp = map.latLngToContainerPoint([center.lat, lng]);
        if (cp.x >= 0 && cp.x <= mapW) {
          xLines.push(cp.x);
          if (gridStyle !== 'cross') {
            polylines.push({ points: `${cp.x.toFixed(1)},0 ${cp.x.toFixed(1)},${mapH.toFixed(1)}` });
          }
          const lbl = formatDegreeCoord(lng, 'lng', degFormat, dLng);
          topLabels.push({ pos: cp.x, text: lbl });
          bottomLabels.push({ pos: cp.x, text: lbl });
        }
      }

      const yLines: number[] = [];
      const startLat = Math.ceil(south / dLat) * dLat;
      for (let lat = startLat; lat <= north + dLat * 0.001 && yLines.length < 40; lat += dLat) {
        const cp = map.latLngToContainerPoint([lat, center.lng]);
        if (cp.y >= 0 && cp.y <= mapH) {
          yLines.push(cp.y);
          if (gridStyle !== 'cross') {
            polylines.push({ points: `0,${cp.y.toFixed(1)} ${mapW.toFixed(1)},${cp.y.toFixed(1)}` });
          }
          const lbl = formatDegreeCoord(lat, 'lat', degFormat, dLat);
          leftLabels.push({ pos: cp.y, text: lbl });
          rightLabels.push({ pos: cp.y, text: lbl });
        }
      }

      if (gridStyle === 'cross') {
        xLines.forEach(x => {
          yLines.forEach(y => {
            crosses.push({ x, y });
          });
        });
      }
    }

    return {
      mapW,
      mapH,
      polylines,
      crosses,
      topLabels,
      bottomLabels,
      leftLabels,
      rightLabels,
      color,
      strokeWidthPx,
      gridStyle,
      showLabels,
      utmWarning,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.grid, item.center, frameZoom, item.widthMm, item.heightMm, gridTick, neatlinePx]);

  const labelFontPx = (6.5 * 96) / 72;

  return (
    <div
      className="relative w-full h-full bg-white overflow-hidden group"
      style={{
        border: `${item.borderWidthMm ?? 0.35}mm solid ${item.borderColor ?? '#0f172a'}`,
        opacity: item.opacity,
      }}
    >
      {/* Área interna do mapa (recuada quando há faixa externa/neatline de rótulos) */}
      <div
        className="absolute overflow-hidden"
        style={{
          top: `${neatlinePx}px`,
          right: `${neatlinePx}px`,
          bottom: `${neatlinePx}px`,
          left: `${neatlinePx}px`,
          border: neatlinePx > 0 ? `1px solid ${item.grid?.color || '#334155'}` : undefined,
        }}
      >
        <div
          ref={containerRef}
          className={`w-full h-full bg-white ${isInteractive ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}
        />

        {/* Linhas ou Cruzetas da Grade sobre o Mapa */}
        {gridOverlay && (
          <svg className="pointer-events-none absolute inset-0 w-full h-full z-[420]">
            {gridOverlay.polylines.map((pl, idx) => (
              <polyline
                key={`pl-${idx}`}
                points={pl.points}
                fill="none"
                stroke={gridOverlay.color}
                strokeWidth={gridOverlay.strokeWidthPx}
                strokeOpacity="0.6"
                strokeDasharray={gridOverlay.gridStyle === 'dashed' ? '4,3' : undefined}
              />
            ))}
            {gridOverlay.crosses.map((cr, idx) => (
              <g key={`cr-${idx}`} stroke={gridOverlay.color} strokeWidth={Math.max(0.8, gridOverlay.strokeWidthPx)} strokeOpacity="0.8">
                <line x1={cr.x - 5} y1={cr.y} x2={cr.x + 5} y2={cr.y} />
                <line x1={cr.x} y1={cr.y - 5} x2={cr.x} y2={cr.y + 5} />
              </g>
            ))}
          </svg>
        )}
      </div>

      {/* Rótulos nas 4 bordas (faixa externa / neatline branca estilo carta topográfica) */}
      {gridOverlay && gridOverlay.showLabels && neatlinePx > 0 && (
        <svg className="pointer-events-none absolute inset-0 w-full h-full z-[430]">
          {gridOverlay.topLabels.map((lbl, idx) => (
            <g key={`top-${idx}`}>
              <line x1={neatlinePx + lbl.pos} y1={neatlinePx - 4} x2={neatlinePx + lbl.pos} y2={neatlinePx} stroke={gridOverlay.color} strokeWidth="0.8" />
              <text
                x={neatlinePx + lbl.pos}
                y={neatlinePx - 7}
                textAnchor="middle"
                fill={gridOverlay.color}
                fontSize={labelFontPx}
                fontWeight="700"
                fontFamily="ui-monospace, SFMono-Regular, monospace"
              >
                {lbl.text}
              </text>
            </g>
          ))}
          {gridOverlay.bottomLabels.map((lbl, idx) => (
            <g key={`bot-${idx}`}>
              <line x1={neatlinePx + lbl.pos} y1={neatlinePx + gridOverlay.mapH} x2={neatlinePx + lbl.pos} y2={neatlinePx + gridOverlay.mapH + 4} stroke={gridOverlay.color} strokeWidth="0.8" />
              <text
                x={neatlinePx + lbl.pos}
                y={neatlinePx + gridOverlay.mapH + 14}
                textAnchor="middle"
                fill={gridOverlay.color}
                fontSize={labelFontPx}
                fontWeight="700"
                fontFamily="ui-monospace, SFMono-Regular, monospace"
              >
                {lbl.text}
              </text>
            </g>
          ))}
          {gridOverlay.leftLabels.map((lbl, idx) => (
            <g key={`left-${idx}`}>
              <line x1={neatlinePx - 4} y1={neatlinePx + lbl.pos} x2={neatlinePx} y2={neatlinePx + lbl.pos} stroke={gridOverlay.color} strokeWidth="0.8" />
              <text
                x={neatlinePx - 8}
                y={neatlinePx + lbl.pos}
                textAnchor="middle"
                fill={gridOverlay.color}
                fontSize={labelFontPx}
                fontWeight="700"
                fontFamily="ui-monospace, SFMono-Regular, monospace"
                transform={`rotate(-90 ${neatlinePx - 8} ${neatlinePx + lbl.pos})`}
              >
                {lbl.text}
              </text>
            </g>
          ))}
          {gridOverlay.rightLabels.map((lbl, idx) => (
            <g key={`right-${idx}`}>
              <line x1={neatlinePx + gridOverlay.mapW} y1={neatlinePx + lbl.pos} x2={neatlinePx + gridOverlay.mapW + 4} y2={neatlinePx + lbl.pos} stroke={gridOverlay.color} strokeWidth="0.8" />
              <text
                x={neatlinePx + gridOverlay.mapW + 14}
                y={neatlinePx + lbl.pos}
                textAnchor="middle"
                fill={gridOverlay.color}
                fontSize={labelFontPx}
                fontWeight="700"
                fontFamily="ui-monospace, SFMono-Regular, monospace"
                transform={`rotate(-90 ${neatlinePx + gridOverlay.mapW + 14} ${neatlinePx + lbl.pos})`}
              >
                {lbl.text}
              </text>
            </g>
          ))}
        </svg>
      )}

      {/* Aviso de cruzamento de zonas UTM */}
      {gridOverlay?.utmWarning && (
        <div className="pointer-events-none absolute bottom-1.5 right-1.5 z-[440] px-2 py-0.5 rounded bg-amber-100/95 border border-amber-400 text-[9px] font-semibold text-amber-900">
          {gridOverlay.utmWarning}
        </div>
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
