export type PaperPresetId = 'A4' | 'A3' | 'A5' | 'Carta' | 'Oficio' | 'Personalizado';
export type PaperOrientation = 'portrait' | 'landscape';

export interface PaperPreset {
  id: PaperPresetId;
  label: string;
  widthMm: number;
  heightMm: number;
}

export const PAPER_PRESETS: Record<Exclude<PaperPresetId, 'Personalizado'>, PaperPreset> = {
  A4: { id: 'A4', label: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297 },
  A3: { id: 'A3', label: 'A3 (297 × 420 mm)', widthMm: 297, heightMm: 420 },
  A5: { id: 'A5', label: 'A5 (148 × 210 mm)', widthMm: 148, heightMm: 210 },
  Carta: { id: 'Carta', label: 'Carta (215,9 × 279,4 mm)', widthMm: 215.9, heightMm: 279.4 },
  Oficio: { id: 'Oficio', label: 'Ofício (215,9 × 355,6 mm)', widthMm: 215.9, heightMm: 355.6 },
};

// Conversão padrão CSS/Impressão (96 DPI -> 1 polegada = 25.4 mm)
export const MM_TO_PX = 96 / 25.4;

export interface PaperMarginsMm {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PageConfig {
  preset: PaperPresetId;
  orientation: PaperOrientation;
  customWidthMm: number;
  customHeightMm: number;
  margins: PaperMarginsMm;
}

export function getPaperDimensionsMm(page: PageConfig): { widthMm: number; heightMm: number } {
  const base =
    page.preset === 'Personalizado'
      ? { widthMm: Math.max(50, page.customWidthMm || 210), heightMm: Math.max(50, page.customHeightMm || 297) }
      : PAPER_PRESETS[page.preset];

  if (page.orientation === 'landscape') {
    return {
      widthMm: Math.max(base.widthMm, base.heightMm),
      heightMm: Math.min(base.widthMm, base.heightMm),
    };
  }
  return {
    widthMm: Math.min(base.widthMm, base.heightMm),
    heightMm: Math.max(base.widthMm, base.heightMm),
  };
}

export interface LayerSymbologyConfig {
  mode: 'single' | 'categorical' | 'graduated';
  field?: string;
  categoryColors?: Record<string, string>;
  breaks?: Array<{ min: number; max: number; color: string; label: string }>;
  labelField?: string;
  labelSizePt?: number;
  labelColor?: string;
}

export interface LayoutLayerStyleSnapshot {
  name: string;
  geojson: any;
  fillColor: string;
  strokeColor: string;
  strokeWeight: number;
  fillOpacity: number;
  isPointLayer: boolean;
  visible: boolean;
  order: number;
  symbology?: LayerSymbologyConfig;
}

export interface SnapshotSelectedFeature {
  id: string;
  name: string;
  sourceName: string;
  properties: Record<string, any>;
  geometry?: any;
}

export interface MainMapSnapshot {
  center: [number, number];
  zoom: number;
  basemap: string;
  layers: LayoutLayerStyleSnapshot[];
  selectedFeatures?: SnapshotSelectedFeature[];
  capturedAt: number;
}

export interface MapGridConfig {
  enabled: boolean;
  system: 'deg' | 'utm';
  autoInterval?: boolean;
  intervalDeg: number;
  intervalMeters: number;
  showLabels: boolean;
  degFormat?: 'decimal' | 'dms';
  style?: 'solid' | 'dashed' | 'cross';
  strokeWidthPt?: number;
  color: string;
}

export type LayoutItemType =
  | 'map-frame'
  | 'title'
  | 'text'
  | 'legend'
  | 'scale-bar'
  | 'north-arrow'
  | 'image'
  | 'shape'
  | 'frame'
  | 'overview-map'
  | 'attribute-table'
  | 'stamp';

export interface BaseLayoutItem {
  id: string;
  type: LayoutItemType;
  name: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  zIndex: number;
  groupId?: string;
  lockAspectRatio?: boolean;
  bgColor?: string;
  borderColor?: string;
  borderWidthMm?: number;
  borderDash?: 'solid' | 'dashed' | 'dotted';
  borderRadiusMm?: number;
  shadow?: boolean;
}

export interface MapFrameLayoutItem extends BaseLayoutItem {
  type: 'map-frame';
  center: [number, number];
  zoom: number;
  basemap: string;
  layers: LayoutLayerStyleSnapshot[];
  grid?: MapGridConfig;
}

export interface TextBasedLayoutItem extends BaseLayoutItem {
  type: 'title' | 'text';
  text: string;
  fontFamily: string;
  fontSizePt: number;
  fontWeight: 'normal' | 'medium' | 'semibold' | 'bold' | 'black';
  color: string;
  align: 'left' | 'center' | 'right';
}

export interface LegendLayoutItem extends BaseLayoutItem {
  type: 'legend';
  title: string;
  columns: 1 | 2;
  fontSizePt: number;
  color: string;
  customLabels: Record<string, string>;
  hiddenLayers?: string[];
  layerOrder?: string[];
  symbolSizeMm?: number;
}

export interface ScaleBarLayoutItem extends BaseLayoutItem {
  type: 'scale-bar';
  style: 'alternating' | 'line' | 'numeric';
  unit: 'auto' | 'm' | 'km';
  segments: number;
  showNumeric: boolean;
  color: string;
  fontSizePt: number;
}

export interface NorthArrowLayoutItem extends BaseLayoutItem {
  type: 'north-arrow';
  variant: 'classic' | 'minimal' | 'compass' | 'modern';
  color: string;
}

export interface ImageLayoutItem extends BaseLayoutItem {
  type: 'image';
  src: string;
  fit: 'contain' | 'cover';
}

export interface ShapeLayoutItem extends BaseLayoutItem {
  type: 'shape';
  shapeKind: 'rect' | 'ellipse' | 'line' | 'arrow';
  fillColor: string;
  strokeColor: string;
  strokeWidthMm: number;
}

export interface FrameLayoutItem extends BaseLayoutItem {
  type: 'frame';
  strokeColor: string;
  strokeWidthMm: number;
  doubleLine: boolean;
}

export interface OverviewMapLayoutItem extends BaseLayoutItem {
  type: 'overview-map';
  targetFrameId?: string;
  basemap: string;
  zoomOffset: number;
  extentColor: string;
  extentWeight?: number;
  showLayers?: boolean;
}

export interface AttributeTableLayoutItem extends BaseLayoutItem {
  type: 'attribute-table';
  layerName: string;
  fields: string[];
  columnLabels?: Record<string, string>;
  maxRows: number;
  fontSizePt: number;
  color: string;
  striped?: boolean;
  recordSource?: 'first' | 'extent' | 'selected';
}

export interface StampExtraRow {
  label: string;
  value: string;
}

export interface StampLayoutItem extends BaseLayoutItem {
  type: 'stamp';
  author: string;
  source: string;
  crs: string;
  dateText: string;
  showAutoScale: boolean;
  customNote: string;
  extraRows?: StampExtraRow[];
  fontSizePt: number;
  color: string;
}

export type LayoutItem =
  | MapFrameLayoutItem
  | TextBasedLayoutItem
  | LegendLayoutItem
  | ScaleBarLayoutItem
  | NorthArrowLayoutItem
  | ImageLayoutItem
  | ShapeLayoutItem
  | FrameLayoutItem
  | OverviewMapLayoutItem
  | AttributeTableLayoutItem
  | StampLayoutItem;

export interface LayoutDraft {
  title: string;
  page: PageConfig;
  items: LayoutItem[];
  selectedIds: string[];
  viewZoom: number;
  canvasPan: { x: number; y: number };
  showRulers: boolean;
  showMargins: boolean;
  showPropertiesPanel: boolean;
  snapGridMm: number | null;
  hasChosenInitialSetup: boolean;
  savedAt: number;
}
