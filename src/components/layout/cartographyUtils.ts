import { LayoutItem, MM_TO_PX } from './types';

/**
 * Calcula o denominador de escala numérica (1:X) em Web Mercator considerando
 * latitude, zoom Leaflet e conversão padrão de 96 DPI (MM_TO_PX).
 */
export function computeMapScaleDenominator(centerLat: number, zoom: number): number {
  const safeLat = Math.max(-85, Math.min(85, centerLat || 0));
  const metersPerPx =
    (156543.03392 * Math.cos((safeLat * Math.PI) / 180)) / Math.pow(2, zoom);
  const metersPerMm = metersPerPx * MM_TO_PX;
  return Math.max(100, Math.round(metersPerMm * 1000));
}

export interface ComputedScaleBar {
  barWidthMm: number;
  totalMeters: number;
  unitLabel: 'm' | 'km';
  stepLabels: string[];
  scaleDenominator: number;
}

const NICE_NUMBERS = [1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];

export function computeNiceScaleBar(
  centerLat: number,
  zoom: number,
  maxBarWidthMm: number,
  preferredUnit: 'auto' | 'm' | 'km' = 'auto',
  segments = 4
): ComputedScaleBar {
  const scaleDenominator = computeMapScaleDenominator(centerLat, zoom);
  const metersPerMm = scaleDenominator / 1000;
  const maxMeters = Math.max(10, maxBarWidthMm * metersPerMm);

  let niceMeters = NICE_NUMBERS[0];
  for (const candidate of NICE_NUMBERS) {
    if (candidate <= maxMeters) {
      niceMeters = candidate;
    } else {
      break;
    }
  }

  const barWidthMm = Math.max(12, niceMeters / metersPerMm);
  const useKm = preferredUnit === 'km' || (preferredUnit === 'auto' && niceMeters >= 1000);
  const unitLabel: 'm' | 'km' = useKm ? 'km' : 'm';
  const divisor = useKm ? 1000 : 1;

  const safeSegments = Math.max(2, Math.min(6, segments));
  const stepLabels: string[] = [];
  for (let i = 0; i <= safeSegments; i++) {
    const val = (niceMeters * (i / safeSegments)) / divisor;
    const formatted = Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, '');
    stepLabels.push(formatted);
  }

  return {
    barWidthMm,
    totalMeters: niceMeters,
    unitLabel,
    stepLabels,
    scaleDenominator,
  };
}

/**
 * Converte latitude/longitude WGS84 para coordenadas UTM aproximadas (metros).
 */
export function latLngToUtm(lat: number, lng: number): { zone: number; hemisphere: 'N' | 'S'; easting: number; northing: number } {
  const a = 6378137.0;
  const eccSquared = 0.00669438;
  const k0 = 0.9996;

  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;

  const zone = Math.floor((lng + 180) / 6) + 1;
  const longOrigin = (zone - 1) * 6 - 180 + 3;
  const longOriginRad = (longOrigin * Math.PI) / 180;

  const eccPrimeSquared = eccSquared / (1 - eccSquared);
  const N = a / Math.sqrt(1 - eccSquared * Math.sin(latRad) * Math.sin(latRad));
  const T = Math.tan(latRad) * Math.tan(latRad);
  const C = eccPrimeSquared * Math.cos(latRad) * Math.cos(latRad);
  const A = Math.cos(latRad) * (lngRad - longOriginRad);

  const M =
    a *
    ((1 - eccSquared / 4 - (3 * eccSquared * eccSquared) / 64 - (5 * Math.pow(eccSquared, 3)) / 256) * latRad -
      ((3 * eccSquared) / 8 + (3 * eccSquared * eccSquared) / 32 + (45 * Math.pow(eccSquared, 3)) / 1024) * Math.sin(2 * latRad) +
      ((15 * eccSquared * eccSquared) / 256 + (45 * Math.pow(eccSquared, 3)) / 1024) * Math.sin(4 * latRad) -
      ((35 * Math.pow(eccSquared, 3)) / 3072) * Math.sin(6 * latRad));

  const easting =
    k0 *
      N *
      (A +
        ((1 - T + C) * Math.pow(A, 3)) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * eccPrimeSquared) * Math.pow(A, 5)) / 120) +
    500000.0;

  let northing =
    k0 *
    (M +
      N *
        Math.tan(latRad) *
        ((A * A) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * eccPrimeSquared) * Math.pow(A, 6)) / 720));

  const hemisphere: 'N' | 'S' = lat < 0 ? 'S' : 'N';
  if (lat < 0) northing += 10000000.0;

  return { zone, hemisphere, easting: Math.round(easting), northing: Math.round(northing) };
}

/**
 * Calcula o bounding box aproximado [south, west, north, east] de um quadro Leaflet em mm.
 */
export function computeFrameLatLngBounds(
  center: [number, number],
  zoom: number,
  widthMm: number,
  heightMm: number
): { south: number; west: number; north: number; east: number } {
  const halfWpx = (widthMm * MM_TO_PX) / 2;
  const halfHpx = (heightMm * MM_TO_PX) / 2;
  const worldSize = 256 * Math.pow(2, zoom);

  const lngToX = (lng: number) => ((lng + 180) / 360) * worldSize;
  const latToY = (lat: number) => {
    const s = Math.sin((lat * Math.PI) / 180);
    return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * worldSize;
  };
  const xToLng = (x: number) => (x / worldSize) * 360 - 180;
  const yToLat = (y: number) => {
    const n = Math.PI - (2 * Math.PI * y) / worldSize;
    return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  };

  const cx = lngToX(center[1]);
  const cy = latToY(center[0]);

  return {
    west: xToLng(cx - halfWpx),
    east: xToLng(cx + halfWpx),
    north: yToLat(cy - halfHpx),
    south: yToLat(cy + halfHpx),
  };
}

export interface SmartGuide {
  axis: 'x' | 'y';
  posMm: number;
}

/**
 * Calcula snap inteligente (Smart Guides) para alinhar o item movido com a folha,
 * margens e outros itens visíveis.
 */
export function computeSmartSnap(
  movingItem: { xMm: number; yMm: number; widthMm: number; heightMm: number },
  otherItems: LayoutItem[],
  paperDims: { widthMm: number; heightMm: number },
  margins: { top: number; right: number; bottom: number; left: number },
  snapGridMm: number | null,
  thresholdMm = 2.5
): { xMm: number; yMm: number; guides: SmartGuide[] } {
  const xCandidates = [
    0,
    margins.left,
    paperDims.widthMm / 2,
    paperDims.widthMm - margins.right,
    paperDims.widthMm,
  ];
  const yCandidates = [
    0,
    margins.top,
    paperDims.heightMm / 2,
    paperDims.heightMm - margins.bottom,
    paperDims.heightMm,
  ];

  otherItems.forEach(it => {
    if (!it.visible) return;
    xCandidates.push(it.xMm, it.xMm + it.widthMm / 2, it.xMm + it.widthMm);
    yCandidates.push(it.yMm, it.yMm + it.heightMm / 2, it.yMm + it.heightMm);
  });

  let bestDx: number | null = null;
  let guideX: number | null = null;
  const itemXs = [
    { offset: 0, val: movingItem.xMm },
    { offset: movingItem.widthMm / 2, val: movingItem.xMm + movingItem.widthMm / 2 },
    { offset: movingItem.widthMm, val: movingItem.xMm + movingItem.widthMm },
  ];

  for (const pt of itemXs) {
    for (const target of xCandidates) {
      const diff = target - pt.val;
      if (Math.abs(diff) <= thresholdMm && (bestDx === null || Math.abs(diff) < Math.abs(bestDx))) {
        bestDx = diff;
        guideX = target;
      }
    }
  }

  let bestDy: number | null = null;
  let guideY: number | null = null;
  const itemYs = [
    { offset: 0, val: movingItem.yMm },
    { offset: movingItem.heightMm / 2, val: movingItem.yMm + movingItem.heightMm / 2 },
    { offset: movingItem.heightMm, val: movingItem.yMm + movingItem.heightMm },
  ];

  for (const pt of itemYs) {
    for (const target of yCandidates) {
      const diff = target - pt.val;
      if (Math.abs(diff) <= thresholdMm && (bestDy === null || Math.abs(diff) < Math.abs(bestDy))) {
        bestDy = diff;
        guideY = target;
      }
    }
  }

  let nextX = bestDx !== null ? movingItem.xMm + bestDx : movingItem.xMm;
  let nextY = bestDy !== null ? movingItem.yMm + bestDy : movingItem.yMm;

  if (snapGridMm && snapGridMm > 0) {
    if (bestDx === null) nextX = Math.round(nextX / snapGridMm) * snapGridMm;
    if (bestDy === null) nextY = Math.round(nextY / snapGridMm) * snapGridMm;
  }

  const guides: SmartGuide[] = [];
  if (guideX !== null) guides.push({ axis: 'x', posMm: guideX });
  if (guideY !== null) guides.push({ axis: 'y', posMm: guideY });

  return {
    xMm: Number(nextX.toFixed(2)),
    yMm: Number(nextY.toFixed(2)),
    guides,
  };
}
