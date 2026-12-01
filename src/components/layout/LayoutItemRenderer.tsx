import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { propertyNames } from '../../data';
import {
  AttributeTableLayoutItem,
  FrameLayoutItem,
  ImageLayoutItem,
  LayoutItem,
  LegendLayoutItem,
  MM_TO_PX,
  MainMapSnapshot,
  MapFrameLayoutItem,
  NorthArrowLayoutItem,
  OverviewMapLayoutItem,
  ScaleBarLayoutItem,
  ShapeLayoutItem,
  StampLayoutItem,
  TextBasedLayoutItem,
} from './types';
import {
  computeFrameLatLngBounds,
  computeMapScaleDenominator,
  computeNiceScaleBar,
} from './cartographyUtils';
import { createIsolatedBasemapLayer } from './basemapUtils';
import { MapFrameItem } from './MapFrameItem';

interface LayoutItemRendererProps {
  item: LayoutItem;
  mainMapFrame: MapFrameLayoutItem | undefined;
  mapFrames?: MapFrameLayoutItem[];
  snapshot?: MainMapSnapshot;
  viewZoom?: number;
  isSelected: boolean;
  onUpdateFrameView: (id: string, center: [number, number], zoom: number) => void;
  onSyncFromMainMap: (id: string) => void;
  onInlineTextChange: (id: string, nextText: string) => void;
  onUpdateItem?: (id: string, updater: (item: LayoutItem) => LayoutItem) => void;
  onRegisterPrintMap?: (id: string, map: L.Map | null) => void;
}

const OverviewMapContent: React.FC<{
  item: OverviewMapLayoutItem;
  targetFrame: MapFrameLayoutItem | undefined;
  onRegisterPrintMap?: (id: string, map: L.Map | null) => void;
}> = ({ item, targetFrame, onRegisterPrintMap }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const basemapLayerRef = useRef<L.TileLayer | null>(null);
  const vectorGroupRef = useRef<L.LayerGroup | null>(null);
  const rectRef = useRef<L.Rectangle | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const center = targetFrame?.center || [-5.09, -42.8];
    const zoom = Math.max(2, (targetFrame?.zoom ?? 12) - (item.zoomOffset ?? 4));
    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: false,
      attributionControl: false,
      preferCanvas: false,
      fadeAnimation: false,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
    });
    vectorGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    onRegisterPrintMap?.(item.id, map);

    const ro = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      onRegisterPrintMap?.(item.id, null);
      map.remove();
      mapRef.current = null;
      basemapLayerRef.current = null;
      vectorGroupRef.current = null;
      rectRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Atualizar basemap do mapa de situação conforme item.basemap
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (basemapLayerRef.current) {
      map.removeLayer(basemapLayerRef.current);
      basemapLayerRef.current = null;
    }
    const nextLayer = createIsolatedBasemapLayer(item.basemap || 'carto');
    if (nextLayer) {
      nextLayer.addTo(map);
      basemapLayerRef.current = nextLayer;
    }
  }, [item.basemap]);

  // Mostrar camadas de contorno do quadro acompanhado
  useEffect(() => {
    const group = vectorGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (item.showLayers === false || !targetFrame?.layers) return;

    const sorted = [...targetFrame.layers]
      .filter(l => l.visible && l.geojson && !l.isPointLayer)
      .sort((a, b) => a.order - b.order);

    sorted.forEach(layerSnap => {
      try {
        const geoLayer = L.geoJSON(layerSnap.geojson, {
          interactive: false,
          style: {
            color: layerSnap.strokeColor || '#475569',
            weight: 1,
            opacity: 0.7,
            fillColor: layerSnap.fillColor || '#94a3b8',
            fillOpacity: 0.08,
          },
        });
        group.addLayer(geoLayer);
      } catch {
        // Ignorar camadas inválidas no overview
      }
    });
  }, [targetFrame?.layers, item.showLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !targetFrame) return;
    map.invalidateSize({ pan: false });
    const overviewZoom = Math.max(2, targetFrame.zoom - (item.zoomOffset ?? 4));
    map.setView(targetFrame.center, overviewZoom, { animate: false });

    const b = computeFrameLatLngBounds(
      targetFrame.center,
      targetFrame.zoom,
      targetFrame.widthMm,
      targetFrame.heightMm
    );
    const bounds = L.latLngBounds([b.south, b.west], [b.north, b.east]);
    const weight = item.extentWeight ?? 2;
    const color = item.extentColor || '#FF3B30';
    if (rectRef.current) {
      rectRef.current.setBounds(bounds);
      rectRef.current.setStyle({ color, fillColor: color, weight });
    } else {
      rectRef.current = L.rectangle(bounds, {
        color,
        weight,
        fillColor: color,
        fillOpacity: 0.2,
        interactive: false,
      }).addTo(map);
    }
  }, [
    targetFrame,
    targetFrame?.center,
    targetFrame?.zoom,
    targetFrame?.widthMm,
    targetFrame?.heightMm,
    item.zoomOffset,
    item.extentColor,
    item.extentWeight,
    item.widthMm,
    item.heightMm,
  ]);

  return (
    <div className="relative w-full h-full bg-slate-100 overflow-hidden">
      <div ref={containerRef} className="w-full h-full pointer-events-none" />
      <span
        className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-white/85 text-[8px] font-bold text-slate-700 pointer-events-none"
        style={{ fontSize: '8px' }}
      >
        Situação
      </span>
    </div>
  );
};

const NorthArrowSvg: React.FC<{ variant: NorthArrowLayoutItem['variant']; color: string }> = ({
  variant,
  color,
}) => {
  if (variant === 'minimal') {
    return (
      <svg viewBox="0 0 64 80" className="w-full h-full">
        <path d="M32 6 L48 64 L32 52 L16 64 Z" fill={color} />
        <text x="32" y="77" textAnchor="middle" fill={color} fontSize="13" fontWeight="900">N</text>
      </svg>
    );
  }
  if (variant === 'compass') {
    return (
      <svg viewBox="0 0 80 80" className="w-full h-full">
        <circle cx="40" cy="42" r="28" fill="none" stroke={color} strokeWidth="2.5" />
        <path d="M40 12 L48 42 L40 36 L32 42 Z" fill={color} />
        <path d="M40 72 L48 42 L40 48 L32 42 Z" fill="none" stroke={color} strokeWidth="2" />
        <text x="40" y="10" textAnchor="middle" fill={color} fontSize="11" fontWeight="900">N</text>
      </svg>
    );
  }
  if (variant === 'modern') {
    return (
      <svg viewBox="0 0 64 80" className="w-full h-full">
        <path d="M32 10 L50 60 L32 50 Z" fill={color} />
        <path d="M32 10 L14 60 L32 50 Z" fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
        <text x="32" y="76" textAnchor="middle" fill={color} fontSize="13" fontWeight="800">N</text>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 80" className="w-full h-full">
      <path d="M32 8 L46 60 L32 48 Z" fill={color} />
      <path d="M32 8 L18 60 L32 48 Z" fill="white" stroke={color} strokeWidth="2.2" strokeLinejoin="round" />
      <text x="32" y="75" textAnchor="middle" fill={color} fontSize="13" fontWeight="900">N</text>
    </svg>
  );
};

function extractFirstCoord(geom: any): [number, number] | null {
  if (!geom || !geom.coordinates) return null;
  const c = geom.coordinates;
  if (typeof c[0] === 'number' && typeof c[1] === 'number') return [c[1], c[0]];
  if (Array.isArray(c[0]) && typeof c[0][0] === 'number') return [c[0][1], c[0][0]];
  if (Array.isArray(c[0]?.[0]) && typeof c[0][0][0] === 'number') return [c[0][0][1], c[0][0][0]];
  if (Array.isArray(c[0]?.[0]?.[0]) && typeof c[0][0][0][0] === 'number') return [c[0][0][0][1], c[0][0][0][0]];
  return null;
}

export const LayoutItemRenderer: React.FC<LayoutItemRendererProps> = ({
  item,
  mainMapFrame,
  mapFrames,
  snapshot,
  onUpdateFrameView,
  onSyncFromMainMap,
  onInlineTextChange,
  onUpdateItem,
  onRegisterPrintMap,
}) => {
  const [isEditingText, setIsEditingText] = useState(false);
  const [textDraft, setTextDraft] = useState('');
  const [isEditingStamp, setIsEditingStamp] = useState(false);
  const [stampDraft, setStampDraft] = useState<{
    author: string;
    source: string;
    crs: string;
    dateText: string;
    customNote: string;
  } | null>(null);
  const boxStyle: React.CSSProperties = {
    width: '100%',
    height: '100%',
    opacity: item.opacity,
    backgroundColor: item.bgColor || 'transparent',
    border:
      item.borderWidthMm && item.borderWidthMm > 0
        ? `${item.borderWidthMm * MM_TO_PX}px ${item.borderDash || 'solid'} ${item.borderColor || '#cbd5e1'}`
        : undefined,
    borderRadius: item.borderRadiusMm ? `${item.borderRadiusMm * MM_TO_PX}px` : undefined,
    boxShadow: item.shadow ? '0 4px 16px rgba(0,0,0,0.12)' : undefined,
    overflow: 'hidden',
  };

  const scaleDenom = useMemo(() => {
    const centerLat = mainMapFrame?.center[0] ?? -5.09;
    const zoom = mainMapFrame?.zoom ?? 12;
    return computeMapScaleDenominator(centerLat, zoom);
  }, [mainMapFrame?.center, mainMapFrame?.zoom]);

  if (item.type === 'map-frame') {
    return (
      <MapFrameItem
        item={item}
        onUpdateFrameView={(c, z) => onUpdateFrameView(item.id, c, z)}
        onSyncFromMainMap={() => onSyncFromMainMap(item.id)}
        onRegisterPrintMap={onRegisterPrintMap}
      />
    );
  }

  if (item.type === 'title' || item.type === 'text') {
    const tItem = item as TextBasedLayoutItem;
    const pxFont = Math.max(7, (tItem.fontSizePt * 96) / 72);
    const weightMap: Record<TextBasedLayoutItem['fontWeight'], number> = {
      normal: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
      black: 900,
    };
    return (
      <div
        style={{
          ...boxStyle,
          padding: `${2 * MM_TO_PX}px`,
          display: 'flex',
          alignItems: 'center',
          justifyContent:
            tItem.align === 'center' ? 'center' : tItem.align === 'right' ? 'flex-end' : 'flex-start',
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setTextDraft(tItem.text);
          setIsEditingText(true);
        }}
        title="Duplo clique para editar o texto"
      >
        {isEditingText ? (
          <textarea
            autoFocus
            value={textDraft}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => setTextDraft(e.target.value)}
            onBlur={() => {
              setIsEditingText(false);
              if (textDraft !== tItem.text) onInlineTextChange(item.id, textDraft);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setIsEditingText(false);
              } else if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                setIsEditingText(false);
                if (textDraft !== tItem.text) onInlineTextChange(item.id, textDraft);
              }
            }}
            className="w-full h-full bg-white/90 rounded outline-none ring-1 ring-[#007AFF] px-1 resize-none"
            style={{
              fontFamily: tItem.fontFamily || 'system-ui, -apple-system, sans-serif',
              fontSize: `${pxFont}px`,
              fontWeight: weightMap[tItem.fontWeight] || 700,
              color: tItem.color || '#0f172a',
              textAlign: tItem.align || 'left',
              lineHeight: 1.25,
            }}
          />
        ) : (
          <div
            style={{
              fontFamily: tItem.fontFamily || 'system-ui, -apple-system, sans-serif',
              fontSize: `${pxFont}px`,
              fontWeight: weightMap[tItem.fontWeight] || 700,
              color: tItem.color || '#0f172a',
              textAlign: tItem.align || 'left',
              lineHeight: 1.25,
              width: '100%',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {tItem.text}
          </div>
        )}
      </div>
    );
  }

  if (item.type === 'legend') {
    const lItem = item as LegendLayoutItem;
    const hiddenSet = new Set(lItem.hiddenLayers || []);
    const visibleLayers = (mainMapFrame?.layers || []).filter(
      l => l.visible && !hiddenSet.has(l.name)
    );
    const order = lItem.layerOrder || [];
    const layers =
      order.length > 0
        ? [...visibleLayers].sort((a, b) => {
            const ia = order.indexOf(a.name);
            const ib = order.indexOf(b.name);
            return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
          })
        : visibleLayers;

    const pxFont = Math.max(7, (lItem.fontSizePt * 96) / 72);
    const symW = (lItem.symbolSizeMm ?? 4.5) * MM_TO_PX;
    const symH = Math.max(6, (lItem.symbolSizeMm ?? 4.5) * 0.62 * MM_TO_PX);

    return (
      <div style={{ ...boxStyle, padding: `${2.5 * MM_TO_PX}px` }}>
        <div
          style={{
            fontSize: `${pxFont * 1.1}px`,
            fontWeight: 800,
            color: lItem.color || '#0f172a',
            marginBottom: `${1.5 * MM_TO_PX}px`,
            borderBottom: `1px solid rgba(15,23,42,0.12)`,
            paddingBottom: `${1 * MM_TO_PX}px`,
          }}
        >
          {lItem.title || 'Legenda'}
        </div>
        {layers.length === 0 ? (
          <p style={{ fontSize: `${pxFont * 0.9}px`, color: '#64748b' }}>Sem camadas visíveis</p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: lItem.columns === 2 ? 'repeat(2, minmax(0, 1fr))' : '1fr',
              gap: `${1.2 * MM_TO_PX}px`,
            }}
          >
            {layers.map(layer => (
              <div key={layer.name} className="flex items-center gap-1.5 min-w-0">
                {layer.isPointLayer ? (
                  <span
                    className="shrink-0 rounded-full border border-slate-900/40"
                    style={{
                      width: `${symH}px`,
                      height: `${symH}px`,
                      backgroundColor: layer.fillColor,
                    }}
                  />
                ) : (
                  <span
                    className="shrink-0 rounded-[2px]"
                    style={{
                      width: `${symW}px`,
                      height: `${symH}px`,
                      backgroundColor: layer.fillColor,
                      border: `1.5px solid ${layer.strokeColor}`,
                      opacity: Math.max(0.35, layer.fillOpacity),
                    }}
                  />
                )}
                <span
                  className="truncate"
                  style={{
                    fontSize: `${pxFont}px`,
                    color: lItem.color || '#1e293b',
                    fontWeight: 600,
                  }}
                >
                  {lItem.customLabels?.[layer.name] || layer.name}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (item.type === 'scale-bar') {
    const sItem = item as ScaleBarLayoutItem;
    const computed = computeNiceScaleBar(
      mainMapFrame?.center[0] ?? -5.09,
      mainMapFrame?.zoom ?? 12,
      Math.max(20, item.widthMm - 8),
      sItem.unit,
      sItem.segments
    );
    const barPx = computed.barWidthMm * MM_TO_PX;
    const segCount = Math.max(2, computed.stepLabels.length - 1);
    const pxFont = Math.max(7, (sItem.fontSizePt * 96) / 72);

    return (
      <div
        style={{
          ...boxStyle,
          padding: `${1.5 * MM_TO_PX}px`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          gap: `${1 * MM_TO_PX}px`,
        }}
      >
        {sItem.style !== 'numeric' && (
          <div style={{ width: `${barPx}px` }}>
            <div
              className="flex w-full overflow-hidden border"
              style={{
                height: `${2.2 * MM_TO_PX}px`,
                borderColor: sItem.color || '#0f172a',
              }}
            >
              {Array.from({ length: segCount }, (_, idx) => (
                <div
                  key={idx}
                  style={{
                    flex: 1,
                    backgroundColor:
                      sItem.style === 'alternating' && idx % 2 === 0
                        ? sItem.color || '#0f172a'
                        : 'transparent',
                    borderRight: idx < segCount - 1 ? `1px solid ${sItem.color || '#0f172a'}` : undefined,
                  }}
                />
              ))}
            </div>
            <div
              className="flex justify-between w-full mt-0.5 font-mono font-bold"
              style={{ fontSize: `${pxFont}px`, color: sItem.color || '#0f172a' }}
            >
              {computed.stepLabels.map((lbl, idx) => (
                <span key={idx}>
                  {lbl}
                  {idx === computed.stepLabels.length - 1 ? ` ${computed.unitLabel}` : ''}
                </span>
              ))}
            </div>
          </div>
        )}
        {(sItem.showNumeric || sItem.style === 'numeric') && (
          <div
            className="font-mono font-bold"
            style={{ fontSize: `${pxFont}px`, color: sItem.color || '#0f172a' }}
          >
            Escala 1 : {computed.scaleDenominator.toLocaleString('pt-BR')}
          </div>
        )}
      </div>
    );
  }

  if (item.type === 'north-arrow') {
    const nItem = item as NorthArrowLayoutItem;
    return (
      <div style={{ ...boxStyle, padding: `${1.5 * MM_TO_PX}px` }}>
        <NorthArrowSvg variant={nItem.variant} color={nItem.color || '#0f172a'} />
      </div>
    );
  }

  if (item.type === 'image') {
    const imgItem = item as ImageLayoutItem;
    return (
      <div style={boxStyle} className="flex items-center justify-center">
        {imgItem.src ? (
          <img
            src={imgItem.src}
            alt={imgItem.name}
            className="w-full h-full pointer-events-none"
            style={{ objectFit: imgItem.fit || 'contain' }}
          />
        ) : (
          <span className="text-[10px] text-slate-400">Sem imagem</span>
        )}
      </div>
    );
  }

  if (item.type === 'shape') {
    const sh = item as ShapeLayoutItem;
    const strokeW = Math.max(1, sh.strokeWidthMm * MM_TO_PX);
    if (sh.shapeKind === 'ellipse') {
      return (
        <div
          style={{
            width: '100%',
            height: '100%',
            opacity: sh.opacity,
            borderRadius: '9999px',
            backgroundColor: sh.fillColor,
            border: `${strokeW}px solid ${sh.strokeColor}`,
          }}
        />
      );
    }
    if (sh.shapeKind === 'line' || sh.shapeKind === 'arrow') {
      return (
        <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="w-full h-full" style={{ opacity: sh.opacity }}>
          <line
            x1="2"
            y1="10"
            x2={sh.shapeKind === 'arrow' ? '90' : '98'}
            y2="10"
            stroke={sh.strokeColor}
            strokeWidth={Math.max(2, sh.strokeWidthMm * 4)}
          />
          {sh.shapeKind === 'arrow' && (
            <polygon points="88,4 99,10 88,16" fill={sh.strokeColor} />
          )}
        </svg>
      );
    }
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          opacity: sh.opacity,
          backgroundColor: sh.fillColor,
          border: `${strokeW}px solid ${sh.strokeColor}`,
          borderRadius: sh.borderRadiusMm ? `${sh.borderRadiusMm * MM_TO_PX}px` : undefined,
        }}
      />
    );
  }

  if (item.type === 'frame') {
    const fr = item as FrameLayoutItem;
    const strokeW = Math.max(1, fr.strokeWidthMm * MM_TO_PX);
    return (
      <div
        className="w-full h-full pointer-events-none"
        style={{
          opacity: fr.opacity,
          border: `${strokeW}px ${fr.doubleLine ? 'double' : 'solid'} ${fr.strokeColor}`,
          borderRadius: fr.borderRadiusMm ? `${fr.borderRadiusMm * MM_TO_PX}px` : undefined,
        }}
      />
    );
  }

  if (item.type === 'overview-map') {
    const oItem = item as OverviewMapLayoutItem;
    const targetFrame =
      (mapFrames || []).find(f => f.id === oItem.targetFrameId) || mainMapFrame;
    return (
      <div style={boxStyle}>
        <OverviewMapContent
          item={oItem}
          targetFrame={targetFrame}
          onRegisterPrintMap={onRegisterPrintMap}
        />
      </div>
    );
  }

  if (item.type === 'attribute-table') {
    const tItem = item as AttributeTableLayoutItem;
    const targetLayer = mainMapFrame?.layers.find(l => l.name === tItem.layerName) || mainMapFrame?.layers[0];
    const maxRows = tItem.maxRows || 6;
    const sourceMode = tItem.recordSource || 'first';

    let rawFeatures: any[] = [];
    if (sourceMode === 'selected') {
      const sel = snapshot?.selectedFeatures || [];
      const filteredSel = tItem.layerName
        ? sel.filter(s => s.sourceName === tItem.layerName)
        : sel;
      rawFeatures = (filteredSel.length > 0 ? filteredSel : sel).map(s => ({
        properties: s.properties || {},
        geometry: s.geometry,
      }));
    } else if (sourceMode === 'extent' && mainMapFrame) {
      const b = computeFrameLatLngBounds(
        mainMapFrame.center,
        mainMapFrame.zoom,
        mainMapFrame.widthMm,
        mainMapFrame.heightMm
      );
      rawFeatures = (targetLayer?.geojson?.features || []).filter((f: any) => {
        const pt = extractFirstCoord(f?.geometry);
        if (!pt) return false;
        return pt[0] >= b.south && pt[0] <= b.north && pt[1] >= b.west && pt[1] <= b.east;
      });
    } else {
      rawFeatures = targetLayer?.geojson?.features || [];
    }

    const features = rawFeatures.slice(0, maxRows);
    const sampleProps = features[0]?.properties || {};
    const defaultCols = Object.keys(sampleProps).filter(k => !k.startsWith('_')).slice(0, 4);
    const cols = tItem.fields.length > 0 ? tItem.fields : defaultCols;
    const pxFont = Math.max(6.5, (tItem.fontSizePt * 96) / 72);
    const isStriped = tItem.striped !== false;

    return (
      <div style={{ ...boxStyle, padding: `${1.5 * MM_TO_PX}px`, fontSize: `${pxFont}px`, color: tItem.color }}>
        <div className="font-bold mb-1 truncate">
          {targetLayer ? targetLayer.name : 'Tabela de Atributos'}
        </div>
        {features.length === 0 || cols.length === 0 ? (
          <div className="text-slate-400">
            {sourceMode === 'selected'
              ? 'Nenhuma feição selecionada no snapshot'
              : sourceMode === 'extent'
                ? 'Sem feições na extensão do quadro'
                : 'Sem registros na camada'}
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-100">
                {cols.map(c => (
                  <th key={c} className="px-1 py-0.5 font-bold truncate max-w-[60px]">
                    {tItem.columnLabels?.[c] || propertyNames[c] || c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {features.map((f: any, idx: number) => (
                <tr
                  key={idx}
                  className={`border-b border-slate-200/70 ${isStriped && idx % 2 === 1 ? 'bg-slate-50' : ''}`}
                >
                  {cols.map(c => (
                    <td key={c} className="px-1 py-0.5 truncate max-w-[60px]">
                      {String(f?.properties?.[c] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  if (item.type === 'stamp') {
    const st = item as StampLayoutItem;
    const pxFont = Math.max(6.5, (st.fontSizePt * 96) / 72);

    if (isEditingStamp && stampDraft) {
      return (
        <div
          style={{ ...boxStyle, padding: `${1.5 * MM_TO_PX}px`, fontSize: `${pxFont}px` }}
          className="bg-white/95 grid grid-cols-2 gap-1 items-center"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <input
            type="text"
            value={stampDraft.author}
            onChange={(e) => setStampDraft({ ...stampDraft, author: e.target.value })}
            placeholder="Autor"
            className="px-1 py-0.5 rounded border border-slate-300 text-[10px] outline-none focus:border-[#007AFF]"
          />
          <input
            type="text"
            value={stampDraft.dateText}
            onChange={(e) => setStampDraft({ ...stampDraft, dateText: e.target.value })}
            placeholder="Data"
            className="px-1 py-0.5 rounded border border-slate-300 text-[10px] outline-none focus:border-[#007AFF]"
          />
          <input
            type="text"
            value={stampDraft.source}
            onChange={(e) => setStampDraft({ ...stampDraft, source: e.target.value })}
            placeholder="Fonte"
            className="px-1 py-0.5 rounded border border-slate-300 text-[10px] outline-none focus:border-[#007AFF]"
          />
          <input
            type="text"
            value={stampDraft.crs}
            onChange={(e) => setStampDraft({ ...stampDraft, crs: e.target.value })}
            placeholder="SRC"
            className="px-1 py-0.5 rounded border border-slate-300 text-[10px] outline-none focus:border-[#007AFF]"
          />
          <input
            type="text"
            value={stampDraft.customNote}
            onChange={(e) => setStampDraft({ ...stampDraft, customNote: e.target.value })}
            placeholder="Nota livre"
            className="px-1 py-0.5 rounded border border-slate-300 text-[10px] outline-none focus:border-[#007AFF]"
          />
          <div className="flex justify-end gap-1">
            <button
              type="button"
              onClick={() => setIsEditingStamp(false)}
              className="px-1.5 py-0.5 rounded bg-slate-100 text-[9px] font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                onUpdateItem?.(st.id, prev => ({ ...prev, ...stampDraft }));
                setIsEditingStamp(false);
              }}
              className="px-1.5 py-0.5 rounded bg-[#007AFF] text-white text-[9px] font-semibold cursor-pointer"
            >
              Salvar
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        onDoubleClick={(e) => {
          e.stopPropagation();
          setStampDraft({
            author: st.author,
            source: st.source,
            crs: st.crs,
            dateText: st.dateText,
            customNote: st.customNote,
          });
          setIsEditingStamp(true);
        }}
        title="Duplo clique para editar o carimbo"
        style={{
          ...boxStyle,
          padding: `${2 * MM_TO_PX}px`,
          fontSize: `${pxFont}px`,
          color: st.color || '#1e293b',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: `${0.8 * MM_TO_PX}px`,
          alignContent: 'center',
        }}
      >
        <div><strong>Autor:</strong> {st.author || '—'}</div>
        <div><strong>Data:</strong> {st.dateText}</div>
        <div><strong>Fonte:</strong> {st.source}</div>
        <div><strong>SRC:</strong> {st.crs}</div>
        {st.showAutoScale && (
          <div><strong>Escala:</strong> 1 : {scaleDenom.toLocaleString('pt-BR')}</div>
        )}
        {(st.extraRows || []).map((row, idx) => (
          <div key={idx} className="truncate">
            <strong>{row.label}:</strong> {row.value}
          </div>
        ))}
        {st.customNote && <div className="col-span-2 truncate">{st.customNote}</div>}
      </div>
    );
  }

  return null;
};
