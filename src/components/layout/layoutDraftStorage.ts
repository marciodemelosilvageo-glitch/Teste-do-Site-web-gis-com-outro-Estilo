import { LayoutDraft, LayoutLayerStyleSnapshot, MainMapSnapshot } from './types';

export const MAX_LAYOUT_IMAGE_BYTES = 1.5 * 1024 * 1024; // 1.5 MB
const STORAGE_PREFIX = 'webgis_layout_draft_v1';

export function getLayoutDraftStorageKey(userKey?: string): string {
  const safeUser = (userKey || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${STORAGE_PREFIX}_${safeUser}`;
}

/**
 * Remove GeoJSONs pesados e imagens acima de 1,5 MB antes de gravar no localStorage.
 */
export function stripDraftForStorage(draft: LayoutDraft): LayoutDraft {
  const items = draft.items.map(item => {
    if (item.type === 'map-frame') {
      return {
        ...item,
        layers: (item.layers || []).map(l => ({
          ...l,
          geojson: null,
        })),
      };
    }
    if (item.type === 'image' && item.src && item.src.length > MAX_LAYOUT_IMAGE_BYTES * 1.4) {
      return {
        ...item,
        src: '',
      };
    }
    return item;
  });

  return {
    ...draft,
    items,
  };
}

/**
 * Reanexa o GeoJSON das camadas pelo nome a partir do snapshot atual do mapa principal.
 * Camadas ausentes no snapshot são omitidas e listadas em `omittedLayers`.
 */
export function rehydrateDraftWithSnapshot(
  draft: LayoutDraft,
  snapshot: MainMapSnapshot
): { draft: LayoutDraft; omittedLayers: string[] } {
  const snapMap = new Map<string, LayoutLayerStyleSnapshot>();
  (snapshot.layers || []).forEach(l => {
    snapMap.set(l.name, l);
  });

  const omittedSet = new Set<string>();
  const items = draft.items.map(item => {
    if (item.type !== 'map-frame') return item;

    const nextLayers: LayoutLayerStyleSnapshot[] = [];
    (item.layers || []).forEach(savedLayer => {
      if (savedLayer.geojson) {
        nextLayers.push(savedLayer);
        return;
      }
      const match = snapMap.get(savedLayer.name);
      if (match && match.geojson) {
        nextLayers.push({
          ...savedLayer,
          geojson: match.geojson,
        });
      } else {
        omittedSet.add(savedLayer.name);
      }
    });

    return {
      ...item,
      layers: nextLayers,
    };
  });

  return {
    draft: {
      ...draft,
      items,
    },
    omittedLayers: Array.from(omittedSet),
  };
}

export function saveLayoutDraftToStorage(draft: LayoutDraft, userKey?: string): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    const stripped = stripDraftForStorage(draft);
    window.localStorage.setItem(getLayoutDraftStorageKey(userKey), JSON.stringify(stripped));
    return true;
  } catch {
    return false;
  }
}

export function loadLayoutDraftFromStorage(userKey?: string): LayoutDraft | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(getLayoutDraftStorageKey(userKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items) || !parsed.page) {
      return null;
    }
    return parsed as LayoutDraft;
  } catch {
    return null;
  }
}

export function clearLayoutDraftFromStorage(userKey?: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(getLayoutDraftStorageKey(userKey));
  } catch {
    // Ignorar falha de storage
  }
}
