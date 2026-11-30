import type L from 'leaflet';

export interface VisibleMapInsets {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export interface VisibleMapInsetsOptions {
  /** Future state of the 390px details panel (Stage 2) when opened in the same tick as centering */
  willOpenStage2?: boolean;
  /** Alias for willOpenStage2 */
  willOpenDetails?: boolean;
  isDetailsOpen?: boolean;
  isSidebarCollapsed?: boolean;
  isCnefeOpen?: boolean;
  isCnefeExpanded?: boolean;
  isCnefeMaximized?: boolean;
  isLayersPanelOpen?: boolean;
  isPrintMode?: boolean;
  mapWidth?: number;
  mapHeight?: number;
}

export interface FocusLatLngOptions extends VisibleMapInsetsOptions {
  animate?: boolean;
  duration?: number;
}

export interface FitBoundsVisibleOptions extends VisibleMapInsetsOptions {
  maxZoom?: number;
  animate?: boolean;
  duration?: number;
  margin?: number;
}

/**
 * Parses a CSS length value (e.g. "46px", "82vh", "0") into pixels.
 */
export function parseCssLengthToPx(rawValue: string | null | undefined, viewportHeight: number): number {
  if (!rawValue) return 0;
  const trimmed = rawValue.trim().toLowerCase();
  if (!trimmed) return 0;
  const num = parseFloat(trimmed);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (trimmed.endsWith('vh')) {
    return Math.round((num / 100) * viewportHeight);
  }
  return Math.round(num);
}

/**
 * Clamps UI insets so at least 40% of the map width and 35% of the map height remain free.
 */
export function clampInsetsForViewport(
  insets: VisibleMapInsets,
  mapWidth: number,
  mapHeight: number
): VisibleMapInsets {
  const safeTop = Math.max(0, insets.top);
  const safeBottom = Math.max(0, insets.bottom);
  const safeLeft = Math.max(0, insets.left);
  const safeRight = Math.max(0, insets.right);

  let left = safeLeft;
  let right = safeRight;
  if (mapWidth > 0) {
    const maxHorizontal = Math.max(0, mapWidth * 0.6);
    const totalHorizontal = left + right;
    if (totalHorizontal > maxHorizontal && totalHorizontal > 0) {
      const scale = maxHorizontal / totalHorizontal;
      left = Math.round(left * scale);
      right = Math.round(right * scale);
    }
  }

  let top = safeTop;
  let bottom = safeBottom;
  if (mapHeight > 0) {
    const maxVertical = Math.max(0, mapHeight * 0.65);
    const totalVertical = top + bottom;
    if (totalVertical > maxVertical && totalVertical > 0) {
      const scale = maxVertical / totalVertical;
      top = Math.round(top * scale);
      bottom = Math.round(bottom * scale);
    }
  }

  return { top, left, right, bottom };
}

/**
 * Computes { top, left, right, bottom } in px covered by desktop UI panels
 * (sidebar, 390px details panel, right controls/layers panel, bottom CNEFE bar, top bar).
 */
export function getVisibleInsets(options: VisibleMapInsetsOptions = {}): VisibleMapInsets {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { top: 20, left: 20, right: 20, bottom: 20 };
  }

  const vw = options.mapWidth ?? window.innerWidth;
  const vh = options.mapHeight ?? window.innerHeight;

  // 1. Left: Sidebar nav (--sidebar-width: 68 or 215) + Details panel (390px)
  let sidebarWidth = 0;
  if (!options.isPrintMode) {
    const sidebarContainer = document.querySelector('[style*="--sidebar-width"]') as HTMLElement | null;
    if (options.isSidebarCollapsed !== undefined) {
      sidebarWidth = options.isSidebarCollapsed ? 68 : 215;
    } else if (sidebarContainer) {
      const cssSidebar = parseCssLengthToPx(
        getComputedStyle(sidebarContainer).getPropertyValue('--sidebar-width'),
        vh
      );
      sidebarWidth = cssSidebar > 0 ? cssSidebar : 215;
    } else {
      sidebarWidth = 215;
    }
  }

  let detailsWidth = 0;
  const detailsWillBeOpen = options.willOpenStage2 ?? options.willOpenDetails;
  if (detailsWillBeOpen || options.isDetailsOpen) {
    const detailsEl = document.querySelector('aside [class*="390px"]') as HTMLElement | null;
    const measured = detailsEl ? detailsEl.getBoundingClientRect().width : 0;
    detailsWidth = (measured > 0 ? measured : 390) + 12;
  } else if (detailsWillBeOpen === undefined && options.isDetailsOpen === undefined) {
    const detailsEl = document.querySelector('aside [class*="390px"]') as HTMLElement | null;
    if (detailsEl) {
      const rect = detailsEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        detailsWidth = rect.width + 12;
      }
    }
  }

  // 2. Right: Map controls column + optional floating layers panel
  let rightInset = 72;
  const controlsEl = document.getElementById('custom-map-controls');
  if (controlsEl) {
    const rect = controlsEl.getBoundingClientRect();
    if (rect.width > 0) {
      rightInset = Math.max(rightInset, vw - rect.left + 8);
    }
  }

  const layersEl = document.getElementById('layers-panel');
  if (layersEl && options.isLayersPanelOpen !== false) {
    const rect = layersEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      rightInset = Math.max(rightInset, vw - rect.left + 12);
    }
  }

  // 3. Bottom: CNEFE bottom bar (--cnefe-bottom-height, px or vh)
  let bottomInset = 0;
  const cssBottomRaw = getComputedStyle(document.documentElement).getPropertyValue('--cnefe-bottom-height');
  const cssBottomPx = parseCssLengthToPx(cssBottomRaw, vh);

  if (options.isCnefeOpen === false) {
    bottomInset = 0;
  } else if (options.isCnefeOpen === true) {
    if (!options.isCnefeExpanded) {
      bottomInset = cssBottomPx > 0 ? cssBottomPx : 46;
    } else if (options.isCnefeMaximized) {
      bottomInset = cssBottomPx > 46 ? cssBottomPx : Math.round(vh * 0.82);
    } else {
      bottomInset = cssBottomPx > 46 ? cssBottomPx : Math.round(vh * 0.46);
    }
  } else {
    bottomInset = cssBottomPx;
  }

  // 4. Top: Optional top bar height if present
  let topInset = 20;
  const topBarEl = document.getElementById('top-search-bar') || document.getElementById('print-topbar');
  if (topBarEl) {
    const rect = topBarEl.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom > 0 && rect.top < 120) {
      topInset = Math.max(topInset, Math.round(rect.bottom) + 12);
    }
  }

  return clampInsetsForViewport(
    {
      top: topInset,
      left: Math.round(sidebarWidth + detailsWidth + 12),
      right: Math.round(rightInset),
      bottom: Math.round(bottomInset),
    },
    vw,
    vh
  );
}

/**
 * Centers a geographic coordinate in the free visible area of the map without changing the target zoom.
 */
export function focusLatLng(
  map: L.Map,
  latlng: L.LatLngExpression,
  zoom: number,
  options: FocusLatLngOptions = {}
): void {
  const safeZoom = Math.max(0, zoom);
  const size = map.getSize();
  const insets = getVisibleInsets({
    ...options,
    mapWidth: size.x > 0 ? size.x : undefined,
    mapHeight: size.y > 0 ? size.y : undefined,
  });

  const pt = map.project(latlng, safeZoom);
  const offsetX = (insets.left - insets.right) / 2;
  const offsetY = (insets.top - insets.bottom) / 2;
  const adjustedLatLng = map.unproject([pt.x - offsetX, pt.y - offsetY], safeZoom);

  const zoomOpts: L.ZoomPanOptions = {};
  if (options.animate !== undefined) zoomOpts.animate = options.animate;
  if (options.duration !== undefined) zoomOpts.duration = options.duration;

  map.setView(adjustedLatLng, safeZoom, zoomOpts);
}

/**
 * Fits bounds inside the free visible area of the map using clamped padding.
 */
export function fitBoundsInVisibleArea(
  map: L.Map,
  bounds: L.LatLngBoundsExpression,
  options: FitBoundsVisibleOptions = {}
): void {
  const margin = options.margin ?? 24;
  const size = map.getSize();
  const rawInsets = getVisibleInsets({
    ...options,
    mapWidth: size.x > 0 ? size.x : undefined,
    mapHeight: size.y > 0 ? size.y : undefined,
  });

  const padded = clampInsetsForViewport(
    {
      top: rawInsets.top + margin,
      left: rawInsets.left + margin,
      right: rawInsets.right + margin,
      bottom: rawInsets.bottom + margin,
    },
    size.x > 0 ? size.x : (typeof window !== 'undefined' ? window.innerWidth : 1280),
    size.y > 0 ? size.y : (typeof window !== 'undefined' ? window.innerHeight : 720)
  );

  const fitOptions: L.FitBoundsOptions = {
    paddingTopLeft: [padded.left, padded.top],
    paddingBottomRight: [padded.right, padded.bottom],
  };
  if (options.maxZoom !== undefined) fitOptions.maxZoom = options.maxZoom;
  if (options.animate !== undefined) fitOptions.animate = options.animate;
  if (options.duration !== undefined) fitOptions.duration = options.duration;

  map.fitBounds(bounds, fitOptions);
}
