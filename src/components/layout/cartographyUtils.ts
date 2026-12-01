import {
  LayoutItem,
  MM_TO_PX,
  MainMapSnapshot,
  MapFrameLayoutItem,
  PageConfig,
  getPaperDimensionsMm,
} from './types';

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
export function latLngToUtm(
  lat: number,
  lng: number,
  overrideZone?: number
): { zone: number; hemisphere: 'N' | 'S'; easting: number; northing: number } {
  const a = 6378137.0;
  const eccSquared = 0.00669438;
  const k0 = 0.9996;

  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;

  const zone = overrideZone ?? Math.floor((lng + 180) / 6) + 1;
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
 * Converte coordenadas UTM (WGS84, metros) para latitude/longitude em graus decimais.
 */
export function utmToLatLng(
  easting: number,
  northing: number,
  zone: number,
  hemisphere: 'N' | 'S'
): { lat: number; lng: number } {
  const a = 6378137.0;
  const eccSquared = 0.00669438;
  const k0 = 0.9996;
  const eccPrimeSquared = eccSquared / (1 - eccSquared);
  const e1 = (1 - Math.sqrt(1 - eccSquared)) / (1 + Math.sqrt(1 - eccSquared));

  const x = easting - 500000.0;
  const y = hemisphere === 'S' ? northing - 10000000.0 : northing;

  const longOrigin = (zone - 1) * 6 - 180 + 3;
  const M = y / k0;
  const mu =
    M /
    (a *
      (1 -
        eccSquared / 4 -
        (3 * eccSquared * eccSquared) / 64 -
        (5 * Math.pow(eccSquared, 3)) / 256));

  const phi1Rad =
    mu +
    ((3 * e1) / 2 - (27 * Math.pow(e1, 3)) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * Math.pow(e1, 4)) / 32) * Math.sin(4 * mu) +
    ((151 * Math.pow(e1, 3)) / 96) * Math.sin(6 * mu) +
    ((1097 * Math.pow(e1, 4)) / 512) * Math.sin(8 * mu);

  const N1 = a / Math.sqrt(1 - eccSquared * Math.sin(phi1Rad) * Math.sin(phi1Rad));
  const T1 = Math.tan(phi1Rad) * Math.tan(phi1Rad);
  const C1 = eccPrimeSquared * Math.cos(phi1Rad) * Math.cos(phi1Rad);
  const R1 =
    (a * (1 - eccSquared)) /
    Math.pow(1 - eccSquared * Math.sin(phi1Rad) * Math.sin(phi1Rad), 1.5);
  const D = x / (N1 * k0);

  const latRad =
    phi1Rad -
    ((N1 * Math.tan(phi1Rad)) / R1) *
      ((D * D) / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * eccPrimeSquared) * Math.pow(D, 4)) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * eccPrimeSquared - 3 * C1 * C1) *
          Math.pow(D, 6)) /
          720);

  const lngRad =
    (D -
      ((1 + 2 * T1 + C1) * Math.pow(D, 3)) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * eccPrimeSquared + 24 * T1 * T1) *
        Math.pow(D, 5)) /
        120) /
    Math.cos(phi1Rad);

  return {
    lat: (latRad * 180) / Math.PI,
    lng: longOrigin + (lngRad * 180) / Math.PI,
  };
}

const NICE_DEGREE_STEPS = [
  0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 15, 30,
];

const NICE_METER_STEPS = [
  50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000, 200000, 500000,
];

/**
 * Escolhe um intervalo "bonito" em graus para produzir aproximadamente 3 a 6 divisões.
 */
export function pickNiceDegreeInterval(spanDeg: number, targetDivisions = 4.5): number {
  const safeSpan = Math.max(0.0005, Math.abs(spanDeg));
  const raw = safeSpan / targetDivisions;
  let best = NICE_DEGREE_STEPS[0];
  let bestDiff = Math.abs(best - raw);
  for (const step of NICE_DEGREE_STEPS) {
    const count = safeSpan / step;
    if (count >= 3 && count <= 6.5) {
      return step;
    }
    const diff = Math.abs(step - raw);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = step;
    }
  }
  return best;
}

/**
 * Escolhe um intervalo "bonito" em metros (UTM) para produzir aproximadamente 3 a 6 divisões.
 */
export function pickNiceMeterInterval(spanMeters: number, targetDivisions = 4.5): number {
  const safeSpan = Math.max(100, Math.abs(spanMeters));
  const raw = safeSpan / targetDivisions;
  let best = NICE_METER_STEPS[0];
  let bestDiff = Math.abs(best - raw);
  for (const step of NICE_METER_STEPS) {
    const count = safeSpan / step;
    if (count >= 3 && count <= 6.5) {
      return step;
    }
    const diff = Math.abs(step - raw);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = step;
    }
  }
  return best;
}

/**
 * Formata coordenada geográfica em graus decimais ou GMS (graus, minutos, segundos).
 */
export function formatDegreeCoord(
  value: number,
  axis: 'lat' | 'lng',
  format: 'decimal' | 'dms' = 'decimal',
  intervalDeg = 0.05
): string {
  const hemi = axis === 'lat' ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'W';
  const abs = Math.abs(value);

  if (format === 'dms') {
    const totalSec = Math.round(abs * 3600);
    const deg = Math.floor(totalSec / 3600);
    const rem = totalSec % 3600;
    const min = Math.floor(rem / 60);
    const sec = rem % 60;
    const minStr = String(min).padStart(2, '0');
    const secStr = String(sec).padStart(2, '0');
    return `${deg}°${minStr}'${secStr}"${hemi}`;
  }

  const decimals = intervalDeg >= 1 ? 1 : intervalDeg >= 0.1 ? 2 : intervalDeg >= 0.01 ? 3 : 4;
  return `${abs.toFixed(decimals)}°${hemi}`;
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

/**
 * Cria o quadro de mapa inicial ajustado exatamente à área útil (folha menos margens).
 */
export function createInitialMapFrame(
  page: PageConfig,
  snapshot: MainMapSnapshot
): MapFrameLayoutItem {
  const dims = getPaperDimensionsMm(page);
  const contentW = Math.max(40, dims.widthMm - page.margins.left - page.margins.right);
  const contentH = Math.max(40, dims.heightMm - page.margins.top - page.margins.bottom);

  return {
    id: 'map-frame-1',
    type: 'map-frame',
    name: 'Mapa Principal',
    xMm: page.margins.left,
    yMm: page.margins.top,
    widthMm: Number(contentW.toFixed(2)),
    heightMm: Number(contentH.toFixed(2)),
    rotationDeg: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: 1,
    center: snapshot.center,
    zoom: snapshot.zoom,
    basemap: snapshot.basemap,
    layers: snapshot.layers,
    borderColor: '#0f172a',
    borderWidthMm: 0.35,
    grid: {
      enabled: false,
      system: 'deg',
      intervalDeg: 0.05,
      intervalMeters: 2000,
      showLabels: true,
      color: '#334155',
    },
  };
}

/**
 * Reorganiza os itens quando orientação, preset de papel ou margens mudam:
 * - map-frame, frame e shape esticam proporcionalmente à nova área útil;
 * - demais itens mantêm tamanho e ancoram ao terço/borda mais próxima preservando distância às margens.
 */
export function reflowItemsForPageChange(
  items: LayoutItem[],
  oldPage: PageConfig,
  newPage: PageConfig
): LayoutItem[] {
  const oldDims = getPaperDimensionsMm(oldPage);
  const newDims = getPaperDimensionsMm(newPage);

  const oldContentX = oldPage.margins.left;
  const oldContentY = oldPage.margins.top;
  const oldContentW = Math.max(20, oldDims.widthMm - oldPage.margins.left - oldPage.margins.right);
  const oldContentH = Math.max(20, oldDims.heightMm - oldPage.margins.top - oldPage.margins.bottom);

  const newContentX = newPage.margins.left;
  const newContentY = newPage.margins.top;
  const newContentW = Math.max(20, newDims.widthMm - newPage.margins.left - newPage.margins.right);
  const newContentH = Math.max(20, newDims.heightMm - newPage.margins.top - newPage.margins.bottom);

  const scaleX = newContentW / oldContentW;
  const scaleY = newContentH / oldContentH;

  return items.map((item) => {
    if (item.type === 'map-frame' || item.type === 'frame' || item.type === 'shape') {
      const nextX = newContentX + (item.xMm - oldContentX) * scaleX;
      const nextY = newContentY + (item.yMm - oldContentY) * scaleY;
      const nextW = Math.max(8, item.widthMm * scaleX);
      const nextH = Math.max(6, item.heightMm * scaleY);
      return {
        ...item,
        xMm: Number(Math.max(0, Math.min(newDims.widthMm - nextW, nextX)).toFixed(2)),
        yMm: Number(Math.max(0, Math.min(newDims.heightMm - nextH, nextY)).toFixed(2)),
        widthMm: Number(Math.min(newDims.widthMm, nextW).toFixed(2)),
        heightMm: Number(Math.min(newDims.heightMm, nextH).toFixed(2)),
      };
    }

    const nextW = Math.min(item.widthMm, Math.max(10, newDims.widthMm - 4));
    const nextH = Math.min(item.heightMm, Math.max(6, newDims.heightMm - 4));

    const itemCenterX = item.xMm + item.widthMm / 2;
    const itemCenterY = item.yMm + item.heightMm / 2;

    let nextX: number;
    if (itemCenterX < oldDims.widthMm / 3) {
      const distFromLeftMargin = item.xMm - oldPage.margins.left;
      nextX = newPage.margins.left + distFromLeftMargin;
    } else if (itemCenterX > (oldDims.widthMm * 2) / 3) {
      const distFromRightMargin = (oldDims.widthMm - oldPage.margins.right) - (item.xMm + item.widthMm);
      nextX = (newDims.widthMm - newPage.margins.right) - distFromRightMargin - nextW;
    } else {
      const relCenter = (itemCenterX - oldContentX) / oldContentW;
      nextX = newContentX + relCenter * newContentW - nextW / 2;
    }

    let nextY: number;
    if (itemCenterY < oldDims.heightMm / 3) {
      const distFromTopMargin = item.yMm - oldPage.margins.top;
      nextY = newPage.margins.top + distFromTopMargin;
    } else if (itemCenterY > (oldDims.heightMm * 2) / 3) {
      const distFromBottomMargin = (oldDims.heightMm - oldPage.margins.bottom) - (item.yMm + item.heightMm);
      nextY = (newDims.heightMm - newPage.margins.bottom) - distFromBottomMargin - nextH;
    } else {
      const relCenter = (itemCenterY - oldContentY) / oldContentH;
      nextY = newContentY + relCenter * newContentH - nextH / 2;
    }

    return {
      ...item,
      xMm: Number(Math.max(0, Math.min(newDims.widthMm - nextW, nextX)).toFixed(2)),
      yMm: Number(Math.max(0, Math.min(newDims.heightMm - nextH, nextY)).toFixed(2)),
      widthMm: Number(nextW.toFixed(2)),
      heightMm: Number(nextH.toFixed(2)),
    };
  });
}
