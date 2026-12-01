import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type L from 'leaflet';
import { motion } from 'motion/react';
import {
  ChevronLeft,
  Printer,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RefreshCw,
  Ruler,
  Monitor,
  Layers,
  Type,
  AlignLeft,
  List,
  Compass,
  Image as ImageIcon,
  Square,
  Circle,
  Minus,
  ArrowRight,
  Frame,
  Map as MapIcon,
  Table2,
  FileBadge,
  Grid3x3,
  Undo2,
  Redo2,
  Copy,
  Trash2,
  Lock,
  Unlock,
  AlignHorizontalJustifyCenter,
  AlignStartVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignVerticalJustifyCenter,
  AlignEndHorizontal,
  ArrowUpToLine,
  ArrowDownToLine,
  Group,
  Ungroup,
  Magnet,
  RotateCw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  LayoutDraft,
  LayoutItem,
  LayoutItemType,
  MM_TO_PX,
  MainMapSnapshot,
  MapFrameLayoutItem,
  PAPER_PRESETS,
  PageConfig,
  PaperOrientation,
  PaperPresetId,
  getPaperDimensionsMm,
} from './types';
import {
  SmartGuide,
  computeSmartSnap,
  createInitialMapFrame,
  reflowItemsForPageChange,
} from './cartographyUtils';
import { MAX_LAYOUT_IMAGE_BYTES } from './layoutDraftStorage';
import { LayoutItemRenderer } from './LayoutItemRenderer';
import { LayoutPropertiesPanel } from './LayoutPropertiesPanel';

interface LayoutComposerProps {
  isOpen: boolean;
  onClose: () => void;
  initialSnapshot: MainMapSnapshot;
  onRequestMainMapSnapshot: () => MainMapSnapshot;
  initialDraft?: LayoutDraft | null;
  omittedLayersNotice?: string[];
  onDraftChange?: (draft: LayoutDraft) => void;
  onDiscardDraft?: () => void;
  isDarkMode?: boolean;
  isMobile?: boolean;
}

const DEFAULT_PAGE: PageConfig = {
  preset: 'A4',
  orientation: 'landscape',
  customWidthMm: 210,
  customHeightMm: 297,
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
};

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const LayoutComposer: React.FC<LayoutComposerProps> = ({
  isOpen,
  onClose,
  initialSnapshot,
  onRequestMainMapSnapshot,
  initialDraft = null,
  omittedLayersNotice = [],
  onDraftChange,
  onDiscardDraft,
  isDarkMode = false,
  isMobile = false,
}) => {
  const [layoutTitle, setLayoutTitle] = useState(() => initialDraft?.title ?? 'Mapa Temático');
  const [page, setPage] = useState<PageConfig>(() => initialDraft?.page ?? DEFAULT_PAGE);
  const [showRulers, setShowRulers] = useState(() => initialDraft?.showRulers ?? true);
  const [showMargins, setShowMargins] = useState(() => initialDraft?.showMargins ?? true);
  const [snapGridMm, setSnapGridMm] = useState<number | null>(() => initialDraft?.snapGridMm ?? null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [viewZoom, setViewZoom] = useState(() => initialDraft?.viewZoom ?? 0.85);
  const [canvasPan, setCanvasPan] = useState<{ x: number; y: number }>(
    () => initialDraft?.canvasPan ?? { x: 0, y: 0 }
  );
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const [hasChosenInitialSetup, setHasChosenInitialSetup] = useState(
    () => initialDraft?.hasChosenInitialSetup ?? false
  );
  const [isPreparingPrint, setIsPreparingPrint] = useState(false);
  const [showPropertiesPanel, setShowPropertiesPanel] = useState(
    () => initialDraft?.showPropertiesPanel ?? true
  );
  const [isConfirmingNewBoard, setIsConfirmingNewBoard] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(
    () => initialDraft?.savedAt ?? null
  );

  const viewportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const printMapsRef = useRef<Map<string, L.Map>>(new Map());
  const draftDebounceRef = useRef<number | null>(null);

  const paperDims = useMemo(() => getPaperDimensionsMm(page), [page]);

  // Estado inicial dos itens (Quadro principal calculado pelas dimensões e margens da folha)
  const initialMapItem = useMemo(
    () => createInitialMapFrame(DEFAULT_PAGE, initialSnapshot),
    [initialSnapshot]
  );

  const [items, setItems] = useState<LayoutItem[]>(
    () => (initialDraft?.items && initialDraft.items.length > 0 ? initialDraft.items : [initialMapItem])
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(
    () => initialDraft?.selectedIds ?? ['map-frame-1']
  );
  const [clipboard, setClipboard] = useState<LayoutItem[]>([]);
  const [smartGuides, setSmartGuides] = useState<SmartGuide[]>([]);

  // Histórico Undo / Redo (guarda itens + página/orientação/margens, somente em memória)
  const [history, setHistory] = useState<Array<{ items: LayoutItem[]; page: PageConfig }>>(() => [
    {
      items: initialDraft?.items && initialDraft.items.length > 0 ? initialDraft.items : [initialMapItem],
      page: initialDraft?.page ?? DEFAULT_PAGE,
    },
  ]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const commitLayoutState = useCallback(
    (nextItems: LayoutItem[], nextPage: PageConfig) => {
      setItems(nextItems);
      setPage(nextPage);
      setHistory(prev => {
        const sliced = prev.slice(0, historyIndex + 1);
        const updated = [...sliced, { items: nextItems, page: nextPage }].slice(-40);
        setHistoryIndex(updated.length - 1);
        return updated;
      });
    },
    [historyIndex]
  );

  const commitItems = useCallback(
    (nextItems: LayoutItem[]) => {
      commitLayoutState(nextItems, page);
    },
    [commitLayoutState, page]
  );

  const handlePageChange = useCallback(
    (updater: (prev: PageConfig) => PageConfig) => {
      const nextPage = updater(page);
      const reflowed = reflowItemsForPageChange(items, page, nextPage);
      commitLayoutState(reflowed, nextPage);
    },
    [items, page, commitLayoutState]
  );

  const handleConfirmInitialSetup = useCallback(() => {
    const frame = createInitialMapFrame(page, initialSnapshot);
    setItems([frame]);
    setSelectedIds([frame.id]);
    setHistory([{ items: [frame], page }]);
    setHistoryIndex(0);
    setHasChosenInitialSetup(true);
  }, [page, initialSnapshot]);

  const registerMapForPrint = useCallback((id: string, map: L.Map | null) => {
    if (map) {
      printMapsRef.current.set(id, map);
    } else {
      printMapsRef.current.delete(id);
    }
  }, []);

  const handlePrint = useCallback(async () => {
    if (isPreparingPrint) return;
    setIsPreparingPrint(true);
    try {
      const maps = Array.from(printMapsRef.current.values());
      const waitPromises: Promise<void>[] = [];

      maps.forEach(map => {
        (map.options as any).fadeAnimation = false;
        map.invalidateSize({ pan: false });

        map.eachLayer((layer: any) => {
          if (typeof layer?.getTileUrl === 'function' && layer._loading) {
            waitPromises.push(
              new Promise<void>(resolve => {
                let done = false;
                const finish = () => {
                  if (done) return;
                  done = true;
                  layer.off?.('load', finish);
                  layer.off?.('tileerror', finish);
                  resolve();
                };
                layer.once?.('load', finish);
                layer.once?.('tileerror', finish);
                window.setTimeout(finish, 4000);
              })
            );
          }
        });
      });

      if (waitPromises.length > 0) {
        await Promise.race([
          Promise.all(waitPromises),
          new Promise<void>(resolve => window.setTimeout(resolve, 4000)),
        ]);
      }

      await new Promise<void>(resolve =>
        window.requestAnimationFrame(() => window.setTimeout(resolve, 120))
      );
      window.print();
    } finally {
      setIsPreparingPrint(false);
    }
  }, [isPreparingPrint]);

  const handleUndo = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    setItems(history[nextIdx].items);
    setPage(history[nextIdx].page);
  }, [history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    setItems(history[nextIdx].items);
    setPage(history[nextIdx].page);
  }, [history, historyIndex]);

  const showInlineStatus = useCallback((msg: string) => {
    setStatusBanner(msg);
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatusBanner(null), 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  const mainMapFrame = useMemo(
    () => items.find((it): it is MapFrameLayoutItem => it.type === 'map-frame'),
    [items]
  );

  const mapFrames = useMemo(
    () => items.filter((it): it is MapFrameLayoutItem => it.type === 'map-frame'),
    [items]
  );

  const handleFitToScreen = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const availW = Math.max(200, rect.width - 90);
    const availH = Math.max(200, rect.height - 90);
    const sheetPxW = paperDims.widthMm * MM_TO_PX;
    const sheetPxH = paperDims.heightMm * MM_TO_PX;
    const fit = Math.min(availW / sheetPxW, availH / sheetPxH, 2.5);
    setViewZoom(Math.max(0.25, Math.min(4, Number(fit.toFixed(2)))));
    setCanvasPan({ x: 0, y: 0 });
  }, [paperDims.widthMm, paperDims.heightMm]);

  useEffect(() => {
    if (!isOpen || isMobile || initialDraft) return;
    const id = window.requestAnimationFrame(handleFitToScreen);
    return () => window.cancelAnimationFrame(id);
  }, [isOpen, isMobile, initialDraft, handleFitToScreen]);

  useEffect(() => {
    if (omittedLayersNotice && omittedLayersNotice.length > 0) {
      showInlineStatus(`Camadas ausentes omitidas do rascunho: ${omittedLayersNotice.join(', ')}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persistir rascunho automaticamente com debounce curto
  useEffect(() => {
    if (!isOpen || isMobile || !hasChosenInitialSetup || !onDraftChange) return;
    if (draftDebounceRef.current) window.clearTimeout(draftDebounceRef.current);
    draftDebounceRef.current = window.setTimeout(() => {
      const now = Date.now();
      onDraftChange({
        title: layoutTitle,
        page,
        items,
        selectedIds,
        viewZoom,
        canvasPan,
        showRulers,
        showMargins,
        showPropertiesPanel,
        snapGridMm,
        hasChosenInitialSetup,
        savedAt: now,
      });
      setDraftSavedAt(now);
    }, 300);

    return () => {
      if (draftDebounceRef.current) window.clearTimeout(draftDebounceRef.current);
    };
  }, [
    isOpen,
    isMobile,
    hasChosenInitialSetup,
    onDraftChange,
    layoutTitle,
    page,
    items,
    selectedIds,
    viewZoom,
    canvasPan,
    showRulers,
    showMargins,
    showPropertiesPanel,
    snapGridMm,
  ]);

  const handleConfirmDiscardDraft = useCallback(() => {
    onDiscardDraft?.();
    const freshFrame = createInitialMapFrame(DEFAULT_PAGE, initialSnapshot);
    setLayoutTitle('Mapa Temático');
    setPage(DEFAULT_PAGE);
    setItems([freshFrame]);
    setSelectedIds([freshFrame.id]);
    setHistory([{ items: [freshFrame], page: DEFAULT_PAGE }]);
    setHistoryIndex(0);
    setCanvasPan({ x: 0, y: 0 });
    setDraftSavedAt(null);
    setIsConfirmingNewBoard(false);
    setHasChosenInitialSetup(false);
    showInlineStatus('Rascunho descartado. Nova prancha pronta.');
  }, [onDiscardDraft, initialSnapshot, showInlineStatus]);

  // Drag / Resize / Rotate state refs
  const interactionRef = useRef<{
    mode: 'drag' | 'resize' | 'rotate';
    itemId: string;
    handle?: ResizeHandle;
    startX: number;
    startY: number;
    origItems: Map<string, LayoutItem>;
    centerPx?: { x: number; y: number };
    shiftKey?: boolean;
  } | null>(null);

  const handleSelectItem = useCallback((id: string, additive: boolean) => {
    const target = items.find(it => it.id === id);
    const groupIds = target?.groupId
      ? items.filter(it => it.groupId === target.groupId).map(it => it.id)
      : [id];

    if (additive) {
      setSelectedIds(prev => {
        const hasAll = groupIds.every(gid => prev.includes(gid));
        if (hasAll) return prev.filter(p => !groupIds.includes(p));
        return Array.from(new Set([...prev, ...groupIds]));
      });
    } else {
      setSelectedIds(groupIds);
    }
  }, [items]);

  // Inserção de novos itens cartográficos
  const addLayoutItem = useCallback((type: LayoutItemType, extra?: Record<string, any>) => {
    const maxZ = items.reduce((m, it) => Math.max(m, it.zIndex), 1);
    const id = `${type}-${Date.now()}`;
    const cx = Math.round(paperDims.widthMm / 2);
    const cy = Math.round(paperDims.heightMm / 2);

    const base = {
      id,
      type,
      xMm: Math.max(page.margins.left + 4, cx - 35),
      yMm: Math.max(page.margins.top + 4, cy - 12),
      rotationDeg: 0,
      opacity: 1,
      visible: true,
      locked: false,
      zIndex: maxZ + 1,
    };

    let created: LayoutItem;
    switch (type) {
      case 'title':
        created = {
          ...base,
          type: 'title',
          name: 'Título',
          xMm: page.margins.left + 4,
          yMm: page.margins.top + 4,
          widthMm: 140,
          heightMm: 14,
          text: layoutTitle || 'Mapa Temático',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSizePt: 18,
          fontWeight: 'black',
          color: '#0f172a',
          align: 'left',
          bgColor: 'rgba(255,255,255,0.88)',
          borderRadiusMm: 2,
        };
        break;
      case 'text':
        created = {
          ...base,
          type: 'text',
          name: 'Texto livre',
          widthMm: 70,
          heightMm: 14,
          text: 'Texto informativo',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSizePt: 10,
          fontWeight: 'medium',
          color: '#1e293b',
          align: 'left',
          bgColor: 'rgba(255,255,255,0.85)',
          borderRadiusMm: 1.5,
        };
        break;
      case 'legend':
        created = {
          ...base,
          type: 'legend',
          name: 'Legenda',
          xMm: paperDims.widthMm - page.margins.right - 64,
          yMm: page.margins.top + 6,
          widthMm: 60,
          heightMm: 52,
          title: 'Legenda',
          columns: 1,
          fontSizePt: 9,
          color: '#0f172a',
          customLabels: {},
          bgColor: 'rgba(255,255,255,0.94)',
          borderColor: '#cbd5e1',
          borderWidthMm: 0.3,
          borderRadiusMm: 2,
          shadow: true,
        };
        break;
      case 'scale-bar':
        created = {
          ...base,
          type: 'scale-bar',
          name: 'Escala',
          xMm: page.margins.left + 6,
          yMm: paperDims.heightMm - page.margins.bottom - 22,
          widthMm: 68,
          heightMm: 16,
          style: 'alternating',
          unit: 'auto',
          segments: 4,
          showNumeric: true,
          color: '#0f172a',
          fontSizePt: 8,
          bgColor: 'rgba(255,255,255,0.92)',
          borderColor: '#cbd5e1',
          borderWidthMm: 0.25,
          borderRadiusMm: 1.5,
        };
        break;
      case 'north-arrow':
        created = {
          ...base,
          type: 'north-arrow',
          name: 'Seta de Norte',
          xMm: paperDims.widthMm - page.margins.right - 22,
          yMm: page.margins.top + 6,
          widthMm: 16,
          heightMm: 20,
          variant: 'classic',
          color: '#0f172a',
          bgColor: 'rgba(255,255,255,0.88)',
          borderRadiusMm: 2,
          lockAspectRatio: true,
        };
        break;
      case 'image':
        created = {
          ...base,
          type: 'image',
          name: extra?.name || 'Imagem / Logo',
          widthMm: 34,
          heightMm: 24,
          src: extra?.src || '',
          fit: 'contain',
          lockAspectRatio: true,
        };
        break;
      case 'shape':
        created = {
          ...base,
          type: 'shape',
          name: extra?.shapeKind === 'ellipse' ? 'Elipse' : extra?.shapeKind === 'line' ? 'Linha' : extra?.shapeKind === 'arrow' ? 'Seta' : 'Retângulo',
          widthMm: extra?.shapeKind === 'line' || extra?.shapeKind === 'arrow' ? 50 : 40,
          heightMm: extra?.shapeKind === 'line' || extra?.shapeKind === 'arrow' ? 8 : 28,
          shapeKind: extra?.shapeKind || 'rect',
          fillColor: extra?.shapeKind === 'rect' || extra?.shapeKind === 'ellipse' ? 'rgba(0,122,255,0.12)' : 'transparent',
          strokeColor: '#007AFF',
          strokeWidthMm: 0.6,
        };
        break;
      case 'frame':
        created = {
          ...base,
          type: 'frame',
          name: 'Moldura da Folha',
          xMm: page.margins.left,
          yMm: page.margins.top,
          widthMm: Math.max(20, paperDims.widthMm - page.margins.left - page.margins.right),
          heightMm: Math.max(20, paperDims.heightMm - page.margins.top - page.margins.bottom),
          strokeColor: '#0f172a',
          strokeWidthMm: 0.5,
          doubleLine: true,
        };
        break;
      case 'overview-map':
        created = {
          ...base,
          type: 'overview-map',
          name: 'Mapa de Situação',
          xMm: paperDims.widthMm - page.margins.right - 56,
          yMm: paperDims.heightMm - page.margins.bottom - 46,
          widthMm: 50,
          heightMm: 40,
          targetFrameId: mainMapFrame?.id,
          basemap: 'carto',
          zoomOffset: 4,
          extentColor: '#FF3B30',
          extentWeight: 2,
          showLayers: true,
          borderColor: '#0f172a',
          borderWidthMm: 0.3,
          shadow: true,
        };
        break;
      case 'attribute-table':
        created = {
          ...base,
          type: 'attribute-table',
          name: 'Tabela de Atributos',
          widthMm: 95,
          heightMm: 48,
          layerName: mainMapFrame?.layers[0]?.name || '',
          fields: [],
          maxRows: 6,
          fontSizePt: 7.5,
          color: '#0f172a',
          bgColor: 'rgba(255,255,255,0.95)',
          borderColor: '#cbd5e1',
          borderWidthMm: 0.3,
          borderRadiusMm: 1.5,
        };
        break;
      case 'stamp':
        created = {
          ...base,
          type: 'stamp',
          name: 'Carimbo Cartográfico',
          xMm: paperDims.widthMm - page.margins.right - 102,
          yMm: paperDims.heightMm - page.margins.bottom - 26,
          widthMm: 96,
          heightMm: 22,
          author: 'WebGIS Geocodificando',
          source: 'IBGE / SSP-PI',
          crs: 'SIRGAS 2000 / WGS 84',
          dateText: new Date().toLocaleDateString('pt-BR'),
          showAutoScale: true,
          customNote: '',
          fontSizePt: 7.5,
          color: '#0f172a',
          bgColor: 'rgba(255,255,255,0.95)',
          borderColor: '#0f172a',
          borderWidthMm: 0.3,
        };
        break;
      case 'map-frame':
      default:
        created = {
          ...initialMapItem,
          id,
          name: `Quadro ${items.filter(i => i.type === 'map-frame').length + 1}`,
          xMm: page.margins.left + 8,
          yMm: page.margins.top + 8,
          widthMm: 90,
          heightMm: 70,
          zIndex: maxZ + 1,
        };
        break;
    }

    commitItems([...items, created]);
    setSelectedIds([created.id]);
    showInlineStatus(`Item "${created.name}" adicionado.`);
  }, [items, paperDims, page.margins, layoutTitle, mainMapFrame, initialMapItem, commitItems, showInlineStatus]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_LAYOUT_IMAGE_BYTES) {
      showInlineStatus('Imagem muito grande (limite de 1,5 MB para salvar no rascunho).');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        addLayoutItem('image', { src: reader.result, name: file.name });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Ações de edição em lote (alinhar, distribuir, duplicar, agrupar, excluir, ordem)
  const selectedItems = useMemo(
    () => items.filter(it => selectedIds.includes(it.id)),
    [items, selectedIds]
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const remaining = items.filter(it => !selectedIds.includes(it.id) || it.locked);
    if (remaining.length === items.length) return;
    commitItems(remaining);
    setSelectedIds([]);
  }, [items, selectedIds, commitItems]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedItems.length === 0) return;
    let maxZ = items.reduce((m, it) => Math.max(m, it.zIndex), 1);
    const copies = selectedItems.map(it => {
      maxZ += 1;
      return {
        ...it,
        id: `${it.type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `${it.name} (cópia)`,
        xMm: it.xMm + 6,
        yMm: it.yMm + 6,
        zIndex: maxZ,
        locked: false,
      };
    });
    commitItems([...items, ...copies]);
    setSelectedIds(copies.map(c => c.id));
  }, [items, selectedItems, commitItems]);

  const handleGroupToggle = () => {
    if (selectedItems.length < 2) return;
    const allGrouped = selectedItems.every(it => it.groupId && it.groupId === selectedItems[0].groupId);
    const nextGroupId = allGrouped ? undefined : `grp-${Date.now()}`;
    const next = items.map(it =>
      selectedIds.includes(it.id) ? { ...it, groupId: nextGroupId } : it
    );
    commitItems(next);
    showInlineStatus(allGrouped ? 'Grupo desfeito.' : 'Itens agrupados.');
  };

  const handleAlign = (mode: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom') => {
    if (selectedItems.length === 0) return;
    const refBox = selectedItems.length === 1
      ? { minX: page.margins.left, maxX: paperDims.widthMm - page.margins.right, minY: page.margins.top, maxY: paperDims.heightMm - page.margins.bottom }
      : {
          minX: Math.min(...selectedItems.map(i => i.xMm)),
          maxX: Math.max(...selectedItems.map(i => i.xMm + i.widthMm)),
          minY: Math.min(...selectedItems.map(i => i.yMm)),
          maxY: Math.max(...selectedItems.map(i => i.yMm + i.heightMm)),
        };

    const next = items.map(it => {
      if (!selectedIds.includes(it.id) || it.locked) return it;
      if (mode === 'left') return { ...it, xMm: refBox.minX };
      if (mode === 'right') return { ...it, xMm: refBox.maxX - it.widthMm };
      if (mode === 'centerX') return { ...it, xMm: (refBox.minX + refBox.maxX) / 2 - it.widthMm / 2 };
      if (mode === 'top') return { ...it, yMm: refBox.minY };
      if (mode === 'bottom') return { ...it, yMm: refBox.maxY - it.heightMm };
      return { ...it, yMm: (refBox.minY + refBox.maxY) / 2 - it.heightMm / 2 };
    });
    commitItems(next);
  };

  const handleReorderZ = (dir: 'front' | 'back') => {
    if (selectedIds.length === 0) return;
    const maxZ = items.reduce((m, it) => Math.max(m, it.zIndex), 1);
    const minZ = items.reduce((m, it) => Math.min(m, it.zIndex), 1);
    const next = items.map(it =>
      selectedIds.includes(it.id)
        ? { ...it, zIndex: dir === 'front' ? maxZ + 1 : Math.max(0, minZ - 1) }
        : it
    );
    commitItems(next);
  };

  const handleToggleLockSelected = () => {
    if (selectedIds.length === 0) return;
    const allLocked = selectedItems.every(it => it.locked);
    const next = items.map(it =>
      selectedIds.includes(it.id) ? { ...it, locked: !allLocked } : it
    );
    commitItems(next);
  };

  const handleToggleMapGrid = () => {
    if (!mainMapFrame) return;
    const next = items.map(it =>
      it.id === mainMapFrame.id && it.type === 'map-frame'
        ? {
            ...it,
            grid: {
              enabled: !(it.grid?.enabled ?? false),
              system: it.grid?.system || 'deg',
              intervalDeg: it.grid?.intervalDeg || 0.05,
              intervalMeters: it.grid?.intervalMeters || 2000,
              showLabels: it.grid?.showLabels ?? true,
              color: it.grid?.color || '#334155',
            },
          }
        : it
    );
    commitItems(next);
  };

  // Atalhos de teclado do editor
  useEffect(() => {
    if (!isOpen || isMobile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isEditingInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag);

      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.code === 'Space' && !isEditingInput) {
        e.preventDefault();
        setIsSpacePressed(true);
        return;
      }
      if (isEditingInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        if (selectedItems.length > 0) {
          e.preventDefault();
          setClipboard(selectedItems);
          showInlineStatus('Copiado.');
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        if (clipboard.length > 0) {
          e.preventDefault();
          let maxZ = items.reduce((m, it) => Math.max(m, it.zIndex), 1);
          const pasted = clipboard.map(it => {
            maxZ += 1;
            return {
              ...it,
              id: `${it.type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              xMm: it.xMm + 8,
              yMm: it.yMm + 8,
              zIndex: maxZ,
              locked: false,
            };
          });
          commitItems([...items, ...pasted]);
          setSelectedIds(pasted.map(p => p.id));
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected();
      } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) && selectedIds.length > 0) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const next = items.map(it =>
          selectedIds.includes(it.id) && !it.locked
            ? { ...it, xMm: Number((it.xMm + dx).toFixed(2)), yMm: Number((it.yMm + dy).toFixed(2)) }
            : it
        );
        commitItems(next);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePressed(false);
        setIsPanning(false);
        panStartRef.current = null;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isOpen, isMobile, onClose, handleUndo, handleRedo, selectedItems, clipboard, items, commitItems, handleDuplicateSelected, handleDeleteSelected, selectedIds, showInlineStatus]);

  // Handlers de Arrastar / Redimensionar / Girar itens na folha
  const startItemDrag = (e: React.PointerEvent, item: LayoutItem) => {
    if (isSpacePressed || item.locked || e.button !== 0) return;
    e.stopPropagation();
    const activeIds = selectedIds.includes(item.id) ? selectedIds : [item.id];
    if (!selectedIds.includes(item.id)) {
      handleSelectItem(item.id, e.shiftKey);
    }
    const origItems = new Map<string, LayoutItem>();
    items.forEach(it => {
      if (activeIds.includes(it.id)) origItems.set(it.id, it);
    });
    interactionRef.current = {
      mode: 'drag',
      itemId: item.id,
      startX: e.clientX,
      startY: e.clientY,
      origItems,
    };
  };

  const startItemResize = (e: React.PointerEvent, item: LayoutItem, handle: ResizeHandle) => {
    if (item.locked) return;
    e.stopPropagation();
    const origItems = new Map<string, LayoutItem>([[item.id, item]]);
    interactionRef.current = {
      mode: 'resize',
      itemId: item.id,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      origItems,
      shiftKey: e.shiftKey,
    };
  };

  const startItemRotate = (e: React.PointerEvent, item: LayoutItem, boxEl: HTMLElement | null) => {
    if (item.locked || !boxEl) return;
    e.stopPropagation();
    const rect = boxEl.getBoundingClientRect();
    const origItems = new Map<string, LayoutItem>([[item.id, item]]);
    interactionRef.current = {
      mode: 'rotate',
      itemId: item.id,
      startX: e.clientX,
      startY: e.clientY,
      origItems,
      centerPx: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
    };
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const act = interactionRef.current;
      if (!act) return;

      const pxPerMm = MM_TO_PX * viewZoom;
      const dxMm = (e.clientX - act.startX) / pxPerMm;
      const dyMm = (e.clientY - act.startY) / pxPerMm;

      if (act.mode === 'drag') {
        const primaryOrig = act.origItems.get(act.itemId);
        if (!primaryOrig) return;

        const others = items.filter(it => !act.origItems.has(it.id));
        const snapped = computeSmartSnap(
          {
            xMm: primaryOrig.xMm + dxMm,
            yMm: primaryOrig.yMm + dyMm,
            widthMm: primaryOrig.widthMm,
            heightMm: primaryOrig.heightMm,
          },
          others,
          paperDims,
          page.margins,
          snapGridMm
        );
        const appliedDx = snapped.xMm - primaryOrig.xMm;
        const appliedDy = snapped.yMm - primaryOrig.yMm;
        setSmartGuides(snapped.guides);

        setItems(prev =>
          prev.map(it => {
            const orig = act.origItems.get(it.id);
            if (!orig || it.locked) return it;
            return {
              ...it,
              xMm: Number((orig.xMm + appliedDx).toFixed(2)),
              yMm: Number((orig.yMm + appliedDy).toFixed(2)),
            };
          })
        );
      } else if (act.mode === 'resize' && act.handle) {
        const orig = act.origItems.get(act.itemId);
        if (!orig) return;
        let { xMm, yMm, widthMm, heightMm } = orig;
        const h = act.handle;
        const keepAspect = Boolean(orig.lockAspectRatio || e.shiftKey);
        const ratio = orig.widthMm / Math.max(1, orig.heightMm);

        if (h.includes('e')) widthMm = Math.max(6, orig.widthMm + dxMm);
        if (h.includes('s')) heightMm = Math.max(6, orig.heightMm + dyMm);
        if (h.includes('w')) {
          const nextW = Math.max(6, orig.widthMm - dxMm);
          xMm = orig.xMm + (orig.widthMm - nextW);
          widthMm = nextW;
        }
        if (h.includes('n')) {
          const nextH = Math.max(6, orig.heightMm - dyMm);
          yMm = orig.yMm + (orig.heightMm - nextH);
          heightMm = nextH;
        }
        if (keepAspect && (h.length === 2 || h === 'e' || h === 'w')) {
          heightMm = Math.max(6, widthMm / ratio);
        } else if (keepAspect && (h === 'n' || h === 's')) {
          widthMm = Math.max(6, heightMm * ratio);
        }

        setItems(prev =>
          prev.map(it =>
            it.id === orig.id
              ? {
                  ...it,
                  xMm: Number(xMm.toFixed(2)),
                  yMm: Number(yMm.toFixed(2)),
                  widthMm: Number(widthMm.toFixed(2)),
                  heightMm: Number(heightMm.toFixed(2)),
                }
              : it
          )
        );
      } else if (act.mode === 'rotate' && act.centerPx) {
        const orig = act.origItems.get(act.itemId);
        if (!orig) return;
        const rad = Math.atan2(e.clientY - act.centerPx.y, e.clientX - act.centerPx.x);
        let deg = (rad * 180) / Math.PI + 90;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        deg = Math.round(((deg % 360) + 360) % 360);
        setItems(prev =>
          prev.map(it => (it.id === orig.id ? { ...it, rotationDeg: deg } : it))
        );
      }
    };

    const onPointerUp = () => {
      if (interactionRef.current) {
        interactionRef.current = null;
        setSmartGuides([]);
        setItems(curr => {
          commitItems(curr);
          return curr;
        });
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [viewZoom, items, paperDims, page.margins, snapGridMm, commitItems]);

  const handleSyncFromMainMap = useCallback((frameId: string) => {
    const fresh = onRequestMainMapSnapshot();
    const next = items.map(it =>
      it.id === frameId && it.type === 'map-frame'
        ? { ...it, center: fresh.center, zoom: fresh.zoom, basemap: fresh.basemap, layers: fresh.layers }
        : it
    );
    commitItems(next);
    showInlineStatus('Quadro sincronizado com o mapa principal.');
  }, [items, onRequestMainMapSnapshot, commitItems, showInlineStatus]);

  const handleViewportWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setViewZoom(prev => Math.max(0.25, Math.min(4, Number((prev + delta).toFixed(2)))));
    }
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 1 || (isSpacePressed && e.button === 0)) {
      e.preventDefault();
      setIsPanning(true);
      panStartRef.current = { x: e.clientX, y: e.clientY, panX: canvasPan.x, panY: canvasPan.y };
      return;
    }
    if (e.target === viewportRef.current) {
      setSelectedIds([]);
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !panStartRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setCanvasPan({ x: panStartRef.current.panX + dx, y: panStartRef.current.panY + dy });
  };

  const handleViewportPointerUp = () => {
    if (isPanning) {
      setIsPanning(false);
      panStartRef.current = null;
    }
  };

  if (!isOpen) return null;

  if (isMobile) {
    return (
      <div className={`${isDarkMode ? 'dark' : ''} fixed inset-0 z-[2600] bg-black/50 backdrop-blur-md flex items-center justify-center p-5`}>
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-sm rounded-3xl bg-white/95 dark:bg-[#1c1c1e]/95 border border-black/10 dark:border-white/15 shadow-2xl p-6 text-center space-y-4"
        >
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center">
            <Monitor className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Compositor de Mapas</h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              O compositor de mapas está disponível no computador.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-2xl bg-[#007AFF] text-white text-sm font-semibold cursor-pointer active:scale-95 transition-transform"
          >
            Voltar ao Mapa
          </button>
        </motion.div>
      </div>
    );
  }

  const rawSheetW = paperDims.widthMm * MM_TO_PX;
  const rawSheetH = paperDims.heightMm * MM_TO_PX;
  const sheetPxW = rawSheetW * viewZoom;
  const sheetPxH = rawSheetH * viewZoom;
  const xTicks = Array.from({ length: Math.floor(paperDims.widthMm / 10) + 1 }, (_, i) => i * 10);
  const yTicks = Array.from({ length: Math.floor(paperDims.heightMm / 10) + 1 }, (_, i) => i * 10);

  return (
    <div className={`${isDarkMode ? 'dark' : ''} layout-composer-root fixed inset-0 z-[2600] flex flex-col bg-slate-200 dark:bg-[#141416] text-slate-900 dark:text-slate-100 select-none`}>
      <style>{`
        @media print {
          @page { size: ${paperDims.widthMm}mm ${paperDims.heightMm}mm; margin: 0; }
          html, body { margin: 0 !important; padding: 0 !important; width: ${paperDims.widthMm}mm !important; height: ${paperDims.heightMm}mm !important; overflow: hidden !important; }
          body > #root { display: none !important; }
          .print-hidden { display: none !important; }
          .layout-composer-root { position: fixed !important; inset: 0 !important; width: ${paperDims.widthMm}mm !important; height: ${paperDims.heightMm}mm !important; background: white !important; padding: 0 !important; margin: 0 !important; overflow: hidden !important; }
          .layout-composer-viewport { overflow: hidden !important; background: white !important; padding: 0 !important; margin: 0 !important; display: block !important; width: ${paperDims.widthMm}mm !important; height: ${paperDims.heightMm}mm !important; }
          .layout-composer-sheet-transform { transform: none !important; width: ${paperDims.widthMm}mm !important; height: ${paperDims.heightMm}mm !important; }
          .layout-composer-scale-box { width: ${paperDims.widthMm}mm !important; height: ${paperDims.heightMm}mm !important; }
          .layout-composer-scale-inner { transform: none !important; width: ${paperDims.widthMm}mm !important; height: ${paperDims.heightMm}mm !important; }
          .layout-composer-sheet { width: ${paperDims.widthMm}mm !important; height: ${paperDims.heightMm}mm !important; box-shadow: none !important; border-radius: 0 !important; overflow: hidden !important; }
          .layout-composer-sheet, .layout-composer-sheet * { print-color-adjust: exact !important; -webkit-print-color-adjust: exact !important; }
        }
      `}</style>

      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />

      {/* Barra Superior */}
      <header className="print-hidden h-13 px-3 bg-white/85 dark:bg-[#1c1c1e]/85 backdrop-blur-2xl border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-2 shrink-0 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#007AFF]/10 text-xs font-semibold cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-4 h-4 -ml-0.5 stroke-[2.5]" />
            <span>Voltar</span>
          </button>

          <input
            type="text"
            value={layoutTitle}
            onChange={(e) => setLayoutTitle(e.target.value)}
            aria-label="Título da prancha"
            className="bg-black/[0.04] dark:bg-white/[0.06] border border-transparent focus:border-[#007AFF] rounded-xl px-2.5 py-1 text-xs font-bold outline-none w-36"
          />

          <div className="h-5 w-px bg-black/10 dark:bg-white/10" />

          {/* Undo / Redo */}
          <button type="button" disabled={historyIndex <= 0} onClick={handleUndo} className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer" title="Desfazer (Ctrl+Z)">
            <Undo2 className="w-4 h-4" />
          </button>
          <button type="button" disabled={historyIndex >= history.length - 1} onClick={handleRedo} className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer" title="Refazer (Ctrl+Shift+Z)">
            <Redo2 className="w-4 h-4" />
          </button>

          {draftSavedAt && (
            <span className="hidden xl:inline-block text-[10px] font-medium text-emerald-600 dark:text-emerald-400 px-1.5 py-0.5 rounded-full bg-emerald-500/10">
              Rascunho salvo
            </span>
          )}

          {isConfirmingNewBoard ? (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-xl bg-rose-500/10 border border-rose-500/30">
              <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">Descartar?</span>
              <button
                type="button"
                onClick={handleConfirmDiscardDraft}
                className="px-1.5 py-0.5 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
              >
                Sim
              </button>
              <button
                type="button"
                onClick={() => setIsConfirmingNewBoard(false)}
                className="px-1.5 py-0.5 rounded-lg bg-black/5 dark:bg-white/10 text-[10px] font-semibold cursor-pointer"
              >
                Não
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsConfirmingNewBoard(true)}
              className="px-2 py-1 rounded-xl text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
              title="Descartar rascunho atual e iniciar uma nova prancha"
            >
              Nova prancha
            </button>
          )}
        </div>

        {/* Ferramentas de seleção / alinhamento */}
        {selectedIds.length > 0 && (
          <div className="flex items-center gap-0.5 px-2 py-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/5 dark:border-white/10">
            <button type="button" onClick={() => handleAlign('left')} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2c2c2e] cursor-pointer" title="Alinhar à esquerda"><AlignStartVertical className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => handleAlign('centerX')} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2c2c2e] cursor-pointer" title="Centralizar horizontalmente"><AlignHorizontalJustifyCenter className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => handleAlign('right')} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2c2c2e] cursor-pointer" title="Alinhar à direita"><AlignEndVertical className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => handleAlign('top')} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2c2c2e] cursor-pointer" title="Alinhar ao topo"><AlignStartHorizontal className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => handleAlign('centerY')} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2c2c2e] cursor-pointer" title="Centralizar verticalmente"><AlignVerticalJustifyCenter className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => handleAlign('bottom')} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2c2c2e] cursor-pointer" title="Alinhar à base"><AlignEndHorizontal className="w-3.5 h-3.5" /></button>
            <div className="h-4 w-px bg-black/10 dark:bg-white/10 mx-1" />
            <button type="button" onClick={() => handleReorderZ('front')} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2c2c2e] cursor-pointer" title="Trazer para frente"><ArrowUpToLine className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => handleReorderZ('back')} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2c2c2e] cursor-pointer" title="Enviar para trás"><ArrowDownToLine className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={handleDuplicateSelected} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2c2c2e] cursor-pointer" title="Duplicar (Ctrl+D)"><Copy className="w-3.5 h-3.5" /></button>
            {selectedItems.length >= 2 && (
              <button type="button" onClick={handleGroupToggle} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2c2c2e] cursor-pointer" title="Agrupar / Desagrupar">
                {selectedItems.every(i => i.groupId && i.groupId === selectedItems[0].groupId) ? <Ungroup className="w-3.5 h-3.5" /> : <Group className="w-3.5 h-3.5" />}
              </button>
            )}
            <button type="button" onClick={handleToggleLockSelected} className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2c2c2e] cursor-pointer" title="Bloquear / Desbloquear">
              {selectedItems.every(i => i.locked) ? <Lock className="w-3.5 h-3.5 text-amber-500" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
            <button type="button" onClick={handleDeleteSelected} className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-600 cursor-pointer" title="Excluir (Delete)"><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {/* Controles de Papel, Grade, Zoom e Imprimir */}
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            value={page.preset}
            onChange={(e) => handlePageChange(prev => ({ ...prev, preset: e.target.value as PaperPresetId }))}
            aria-label="Tamanho do papel"
            className="bg-black/[0.04] dark:bg-white/[0.08] border border-black/10 dark:border-white/10 rounded-xl px-2 py-1 text-xs font-semibold outline-none cursor-pointer"
          >
            {Object.values(PAPER_PRESETS).map(p => (
              <option key={p.id} value={p.id} className="bg-white dark:bg-[#1c1c1e]">{p.id}</option>
            ))}
            <option value="Personalizado" className="bg-white dark:bg-[#1c1c1e]">Personalizado</option>
          </select>

          <div className="flex items-center rounded-xl bg-black/[0.04] dark:bg-white/[0.08] p-0.5">
            {(['portrait', 'landscape'] as PaperOrientation[]).map(ori => (
              <button
                key={ori}
                type="button"
                onClick={() => handlePageChange(prev => ({ ...prev, orientation: ori }))}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  page.orientation === ori ? 'bg-white dark:bg-[#2c2c2e] text-[#007AFF] shadow-xs' : 'text-slate-500'
                }`}
              >
                {ori === 'portrait' ? 'Retrato' : 'Paisagem'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSnapGridMm(prev => (prev ? null : 5))}
            className={`p-1.5 rounded-xl border cursor-pointer ${snapGridMm ? 'bg-[#007AFF]/10 text-[#007AFF] border-[#007AFF]/30' : 'border-transparent text-slate-500'}`}
            title="Grade magnética (5 mm)"
          >
            <Magnet className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowRulers(prev => !prev)}
            className={`p-1.5 rounded-xl border cursor-pointer ${showRulers ? 'bg-[#007AFF]/10 text-[#007AFF] border-[#007AFF]/30' : 'border-transparent text-slate-500'}`}
            title="Réguas em mm"
          >
            <Ruler className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowMargins(prev => !prev)}
            className={`px-2 py-1 rounded-xl border text-[11px] font-semibold cursor-pointer ${showMargins ? 'bg-[#007AFF]/10 text-[#007AFF] border-[#007AFF]/30' : 'border-transparent text-slate-500'}`}
          >
            Margens
          </button>

          <div className="flex items-center rounded-xl bg-black/[0.04] dark:bg-white/[0.08] overflow-hidden">
            <button type="button" onClick={() => setViewZoom(z => Math.max(0.25, Number((z - 0.1).toFixed(2))))} className="p-1.5 cursor-pointer" title="Diminuir zoom"><ZoomOut className="w-3.5 h-3.5" /></button>
            <span className="px-1.5 text-[11px] font-mono font-bold">{Math.round(viewZoom * 100)}%</span>
            <button type="button" onClick={() => setViewZoom(z => Math.min(4, Number((z + 0.1).toFixed(2))))} className="p-1.5 cursor-pointer" title="Aumentar zoom"><ZoomIn className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={handleFitToScreen} className="p-1.5 border-l border-black/10 dark:border-white/10 cursor-pointer" title="Ajustar à tela"><Maximize2 className="w-3.5 h-3.5" /></button>
          </div>

          {mainMapFrame && (
            <button
              type="button"
              onClick={() => handleSyncFromMainMap(mainMapFrame.id)}
              className="px-2.5 py-1.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/10 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              title="Sincronizar mapa principal"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#007AFF]" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowPropertiesPanel(prev => !prev)}
            className={`p-1.5 rounded-xl border cursor-pointer ${showPropertiesPanel ? 'bg-[#007AFF]/10 text-[#007AFF] border-[#007AFF]/30' : 'border-transparent text-slate-500'}`}
            title="Painel de Propriedades"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={isPreparingPrint}
            onClick={handlePrint}
            className="px-3 py-1.5 rounded-xl bg-[#007AFF] hover:bg-[#0066d6] disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isPreparingPrint ? 'Preparando…' : 'Imprimir / PDF'}</span>
          </button>
        </div>
      </header>

      {/* Corpo: Barra Lateral de Inserção + Viewport da Folha */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Paleta de Itens Cartográficos (Esquerda) */}
        <aside className="print-hidden w-14 bg-white/80 dark:bg-[#1c1c1e]/85 backdrop-blur-2xl border-r border-black/10 dark:border-white/10 flex flex-col items-center py-2.5 gap-1 overflow-y-auto custom-scrollbar shrink-0 z-20">
          {[
            { label: 'Título', icon: Type, onClick: () => addLayoutItem('title') },
            { label: 'Texto livre', icon: AlignLeft, onClick: () => addLayoutItem('text') },
            { label: 'Legenda', icon: List, onClick: () => addLayoutItem('legend') },
            { label: 'Barra de escala', icon: Ruler, onClick: () => addLayoutItem('scale-bar') },
            { label: 'Seta de norte', icon: Compass, onClick: () => addLayoutItem('north-arrow') },
            { label: 'Imagem / Logo', icon: ImageIcon, onClick: () => fileInputRef.current?.click() },
            { label: 'Retângulo', icon: Square, onClick: () => addLayoutItem('shape', { shapeKind: 'rect' }) },
            { label: 'Elipse', icon: Circle, onClick: () => addLayoutItem('shape', { shapeKind: 'ellipse' }) },
            { label: 'Linha', icon: Minus, onClick: () => addLayoutItem('shape', { shapeKind: 'line' }) },
            { label: 'Seta', icon: ArrowRight, onClick: () => addLayoutItem('shape', { shapeKind: 'arrow' }) },
            { label: 'Moldura da folha', icon: Frame, onClick: () => addLayoutItem('frame') },
            { label: 'Grade de coordenadas', icon: Grid3x3, active: Boolean(mainMapFrame?.grid?.enabled), onClick: handleToggleMapGrid },
            { label: 'Mapa de situação', icon: MapIcon, onClick: () => addLayoutItem('overview-map') },
            { label: 'Tabela de atributos', icon: Table2, onClick: () => addLayoutItem('attribute-table') },
            { label: 'Carimbo cartográfico', icon: FileBadge, onClick: () => addLayoutItem('stamp') },
            { label: 'Novo quadro de mapa', icon: Layers, onClick: () => addLayoutItem('map-frame') },
          ].map(tool => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.label}
                type="button"
                onClick={tool.onClick}
                title={tool.label}
                aria-label={tool.label}
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  tool.active
                    ? 'bg-[#007AFF] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-[#007AFF]/10 hover:text-[#007AFF]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </aside>

        {/* Mensagem de estado inline */}
        {statusBanner && (
          <div
            role="status"
            aria-live="polite"
            className="print-hidden absolute top-3 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-full bg-slate-900/90 text-white text-xs font-medium shadow-lg pointer-events-none"
          >
            {statusBanner}
          </div>
        )}

        {/* Viewport do Canvas */}
        <div
          ref={viewportRef}
          onWheel={handleViewportWheel}
          onPointerDown={handleViewportPointerDown}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={handleViewportPointerUp}
          onPointerLeave={handleViewportPointerUp}
          className={`layout-composer-viewport relative flex-1 overflow-hidden flex items-center justify-center p-6 ${
            isSpacePressed ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : ''
          }`}
          style={{
            backgroundImage: isDarkMode
              ? 'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)'
              : 'radial-gradient(rgba(15,23,42,0.12) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          <div
            className="layout-composer-sheet-transform relative"
            style={{ transform: `translate(${canvasPan.x}px, ${canvasPan.y}px)` }}
          >
            {/* Réguas */}
            {showRulers && (
              <>
                <div
                  className="print-hidden absolute -top-6 left-0 h-5 bg-white/85 dark:bg-[#1c1c1e]/85 border border-black/10 dark:border-white/10 rounded-t-md overflow-hidden pointer-events-none"
                  style={{ width: `${sheetPxW}px` }}
                >
                  {xTicks.map(mm => (
                    <div
                      key={mm}
                      className="absolute bottom-0 border-l border-slate-400/70 text-[8px] font-mono text-slate-500 pl-0.5"
                      style={{ left: `${mm * MM_TO_PX * viewZoom}px`, height: mm % 50 === 0 ? '14px' : '7px' }}
                    >
                      {mm % 50 === 0 ? mm : ''}
                    </div>
                  ))}
                </div>
                <div
                  className="print-hidden absolute top-0 -left-6 w-5 bg-white/85 dark:bg-[#1c1c1e]/85 border border-black/10 dark:border-white/10 rounded-l-md overflow-hidden pointer-events-none"
                  style={{ height: `${sheetPxH}px` }}
                >
                  {yTicks.map(mm => (
                    <div
                      key={mm}
                      className="absolute right-0 border-t border-slate-400/70 text-[8px] font-mono text-slate-500 pt-0.5"
                      style={{ top: `${mm * MM_TO_PX * viewZoom}px`, width: mm % 50 === 0 ? '14px' : '7px' }}
                    >
                      {mm % 50 === 0 ? mm : ''}
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* Folha Branca Real em tamanho 1:1 escalada via transform */}
            <div
              className="layout-composer-scale-box relative"
              style={{ width: `${sheetPxW}px`, height: `${sheetPxH}px` }}
            >
              <div
                className="layout-composer-scale-inner"
                style={{
                  width: `${rawSheetW}px`,
                  height: `${rawSheetH}px`,
                  transform: `scale(${viewZoom})`,
                  transformOrigin: 'top left',
                }}
              >
                <div
                  className="layout-composer-sheet relative bg-white text-slate-900 shadow-[0_20px_60px_rgba(0,0,0,0.22)] rounded-[2px] overflow-hidden"
                  style={{ width: `${rawSheetW}px`, height: `${rawSheetH}px` }}
                  onPointerDown={(e) => {
                    if (e.target === e.currentTarget) setSelectedIds([]);
                  }}
                >
                  {/* Guias de margem */}
                  {showMargins && (
                    <div
                      className="print-hidden absolute pointer-events-none border border-dashed border-[#007AFF]/35 z-40"
                      style={{
                        left: `${page.margins.left * MM_TO_PX}px`,
                        top: `${page.margins.top * MM_TO_PX}px`,
                        width: `${Math.max(0, paperDims.widthMm - page.margins.left - page.margins.right) * MM_TO_PX}px`,
                        height: `${Math.max(0, paperDims.heightMm - page.margins.top - page.margins.bottom) * MM_TO_PX}px`,
                      }}
                    />
                  )}

                  {/* Smart Guides */}
                  {smartGuides.map((g, idx) => (
                    <div
                      key={idx}
                      className="print-hidden absolute pointer-events-none bg-[#FF2D55] z-[999]"
                      style={
                        g.axis === 'x'
                          ? { left: `${g.posMm * MM_TO_PX}px`, top: 0, bottom: 0, width: `${1 / viewZoom}px` }
                          : { top: `${g.posMm * MM_TO_PX}px`, left: 0, right: 0, height: `${1 / viewZoom}px` }
                      }
                    />
                  ))}

                  {/* Itens do Layout (1:1 em mm * MM_TO_PX) */}
                  {items
                    .filter(it => it.visible)
                    .sort((a, b) => a.zIndex - b.zIndex)
                    .map(item => {
                      const isSel = selectedIds.includes(item.id);
                      return (
                        <div
                          key={item.id}
                          onPointerDown={(e) => startItemDrag(e, item)}
                          className={`absolute ${isSel ? 'ring-2 ring-[#007AFF] print:ring-0' : ''}`}
                          style={{
                            left: `${item.xMm * MM_TO_PX}px`,
                            top: `${item.yMm * MM_TO_PX}px`,
                            width: `${item.widthMm * MM_TO_PX}px`,
                            height: `${item.heightMm * MM_TO_PX}px`,
                            transform: item.rotationDeg ? `rotate(${item.rotationDeg}deg)` : undefined,
                            zIndex: item.zIndex,
                          }}
                        >
                          <LayoutItemRenderer
                            item={item}
                            mainMapFrame={mainMapFrame}
                            mapFrames={mapFrames}
                            snapshot={initialSnapshot}
                            viewZoom={viewZoom}
                            isSelected={isSel}
                            onRegisterPrintMap={registerMapForPrint}
                            onUpdateItem={(id, updater) =>
                              commitItems(items.map(p => (p.id === id ? updater(p) : p)))
                            }
                            onUpdateFrameView={(id, center, zoom) =>
                              setItems(prev =>
                                prev.map(p => (p.id === id && p.type === 'map-frame' ? { ...p, center, zoom } : p))
                              )
                            }
                            onSyncFromMainMap={handleSyncFromMainMap}
                            onInlineTextChange={(id, nextText) =>
                              commitItems(
                                items.map(p =>
                                  p.id === id && (p.type === 'title' || p.type === 'text') ? { ...p, text: nextText } : p
                                )
                              )
                            }
                          />

                          {/* Alças de Redimensionamento e Rotação */}
                          {isSel && !item.locked && (
                            <>
                              {/* Alça de rotação */}
                              <button
                                type="button"
                                onPointerDown={(e) => startItemRotate(e, item, (e.currentTarget as HTMLElement).parentElement)}
                                className="print-hidden absolute -top-6 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white border border-[#007AFF] text-[#007AFF] shadow flex items-center justify-center cursor-grab z-50"
                                title="Girar item (Shift = 15°)"
                              >
                                <RotateCw className="w-3 h-3" />
                              </button>

                              {(
                                [
                                  { id: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                                  { id: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                                  { id: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                                  { id: 'e', cls: 'top-1/2 -translate-y-1/2 -right-1.5 cursor-ew-resize' },
                                  { id: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                                  { id: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                                  { id: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                                  { id: 'w', cls: 'top-1/2 -translate-y-1/2 -left-1.5 cursor-ew-resize' },
                                ] as Array<{ id: ResizeHandle; cls: string }>
                              ).map(h => (
                                <div
                                  key={h.id}
                                  onPointerDown={(e) => startItemResize(e, item, h.id)}
                                  className={`print-hidden absolute w-3 h-3 rounded-full bg-white border-2 border-[#007AFF] shadow-sm z-50 ${h.cls}`}
                                />
                              ))}
                            </>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          </div>

          {/* Escolha inicial de Papel e Orientação ao abrir pela primeira vez */}
          {!hasChosenInitialSetup && (
            <div className="print-hidden absolute inset-0 z-50 flex items-center justify-center bg-slate-900/25 backdrop-blur-sm p-4">
              <div className="w-full max-w-sm rounded-3xl bg-white/95 dark:bg-[#1c1c1e]/95 backdrop-blur-2xl border border-black/10 dark:border-white/10 shadow-2xl p-5 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">Configurar Prancha</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Escolha o tamanho do papel e a orientação inicial.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Papel</label>
                  <select
                    value={page.preset}
                    onChange={(e) => setPage(prev => ({ ...prev, preset: e.target.value as PaperPresetId }))}
                    className="w-full rounded-xl bg-black/[0.04] dark:bg-white/[0.08] border border-black/10 dark:border-white/10 px-3 py-2 text-xs font-semibold outline-none"
                  >
                    {Object.values(PAPER_PRESETS).map(p => (
                      <option key={p.id} value={p.id} className="bg-white dark:bg-[#1c1c1e]">{p.label}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Orientação</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['landscape', 'portrait'] as PaperOrientation[]).map(ori => (
                      <button
                        key={ori}
                        type="button"
                        onClick={() => setPage(prev => ({ ...prev, orientation: ori }))}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          page.orientation === ori
                            ? 'bg-[#007AFF] text-white border-[#007AFF]'
                            : 'bg-black/[0.03] dark:bg-white/[0.06] border-black/10 dark:border-white/10 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {ori === 'landscape' ? 'Paisagem' : 'Retrato'}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleConfirmInitialSetup}
                  className="w-full py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0066d6] text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  Criar Prancha
                </button>
              </div>
            </div>
          )}

          <div className="print-hidden absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-white/85 dark:bg-[#1c1c1e]/85 backdrop-blur-xl border border-black/10 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-300 shadow-sm pointer-events-none">
            {paperDims.widthMm} × {paperDims.heightMm} mm · Setas: mover (Shift: 5 mm) · Ctrl+Z/D/C/V · Espaço+Arrastar: mover folha
          </div>
        </div>

        {/* Painel de Propriedades (Direita) */}
        {showPropertiesPanel && (
          <LayoutPropertiesPanel
            selectedItems={selectedItems}
            mapFrames={mapFrames}
            mainMapFrame={mainMapFrame}
            snapshot={initialSnapshot}
            onChangeItem={(id, updater) =>
              commitItems(items.map(p => (p.id === id ? updater(p) : p)))
            }
          />
        )}
      </div>
    </div>
  );
};
