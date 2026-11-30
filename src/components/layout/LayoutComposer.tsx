import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
} from 'lucide-react';
import {
  MM_TO_PX,
  MainMapSnapshot,
  MapFrameLayoutItem,
  PAPER_PRESETS,
  PageConfig,
  PaperOrientation,
  PaperPresetId,
  getPaperDimensionsMm,
} from './types';
import { MapFrameItem } from './MapFrameItem';

interface LayoutComposerProps {
  isOpen: boolean;
  onClose: () => void;
  initialSnapshot: MainMapSnapshot;
  onRequestMainMapSnapshot: () => MainMapSnapshot;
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

export const LayoutComposer: React.FC<LayoutComposerProps> = ({
  isOpen,
  onClose,
  initialSnapshot,
  onRequestMainMapSnapshot,
  isDarkMode = false,
  isMobile = false,
}) => {
  const [layoutTitle, setLayoutTitle] = useState('Mapa Temático');
  const [page, setPage] = useState<PageConfig>(DEFAULT_PAGE);
  const [showRulers, setShowRulers] = useState(true);
  const [showMargins, setShowMargins] = useState(true);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Zoom & Pan do Canvas da folha (25% a 400%)
  const [viewZoom, setViewZoom] = useState(0.9);
  const [canvasPan, setCanvasPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  const paperDims = useMemo(() => getPaperDimensionsMm(page), [page]);

  // Quadro do mapa inicializado dentro das margens da folha
  const [mapFrame, setMapFrame] = useState<MapFrameLayoutItem>(() => ({
    id: 'map-frame-1',
    type: 'map-frame',
    name: 'Mapa Principal',
    xMm: DEFAULT_PAGE.margins.left,
    yMm: DEFAULT_PAGE.margins.top,
    widthMm: 297 - DEFAULT_PAGE.margins.left - DEFAULT_PAGE.margins.right,
    heightMm: 210 - DEFAULT_PAGE.margins.top - DEFAULT_PAGE.margins.bottom,
    rotationDeg: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: 1,
    center: initialSnapshot.center,
    zoom: initialSnapshot.zoom,
    basemap: initialSnapshot.basemap,
    layers: initialSnapshot.layers,
    borderColor: '#0f172a',
    borderWidthMm: 0.35,
  }));

  const showInlineStatus = useCallback((msg: string) => {
    setStatusBanner(msg);
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatusBanner(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  // Reajusta quadro às margens quando papel/orientação/margens mudam na Fase 1
  useEffect(() => {
    setMapFrame(prev => ({
      ...prev,
      xMm: page.margins.left,
      yMm: page.margins.top,
      widthMm: Math.max(30, paperDims.widthMm - page.margins.left - page.margins.right),
      heightMm: Math.max(30, paperDims.heightMm - page.margins.top - page.margins.bottom),
    }));
  }, [paperDims.widthMm, paperDims.heightMm, page.margins]);

  const handleFitToScreen = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const availW = Math.max(200, rect.width - (showRulers ? 72 : 48));
    const availH = Math.max(200, rect.height - (showRulers ? 72 : 48));
    const sheetPxW = paperDims.widthMm * MM_TO_PX;
    const sheetPxH = paperDims.heightMm * MM_TO_PX;
    const fit = Math.min(availW / sheetPxW, availH / sheetPxH, 2.5);
    setViewZoom(Math.max(0.25, Math.min(4, Number(fit.toFixed(2)))));
    setCanvasPan({ x: 0, y: 0 });
  }, [paperDims.widthMm, paperDims.heightMm, showRulers]);

  useEffect(() => {
    if (!isOpen || isMobile) return;
    const id = window.requestAnimationFrame(handleFitToScreen);
    return () => window.cancelAnimationFrame(id);
  }, [isOpen, isMobile, handleFitToScreen]);

  // Atalhos: Espaço para pan, Esc para fechar
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        e.preventDefault();
        setIsSpacePressed(true);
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
  }, [isOpen, onClose]);

  const handleSyncFromMainMap = useCallback(() => {
    const fresh = onRequestMainMapSnapshot();
    setMapFrame(prev => ({
      ...prev,
      center: fresh.center,
      zoom: fresh.zoom,
      basemap: fresh.basemap,
      layers: fresh.layers,
    }));
    showInlineStatus('Quadro sincronizado com o mapa principal.');
  }, [onRequestMainMapSnapshot, showInlineStatus]);

  const handleViewportWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setViewZoom(prev => Math.max(0.25, Math.min(4, Number((prev + delta).toFixed(2)))));
    }
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const isMiddleBtn = e.button === 1;
    if (isMiddleBtn || (isSpacePressed && e.button === 0)) {
      e.preventDefault();
      setIsPanning(true);
      panStartRef.current = { x: e.clientX, y: e.clientY, panX: canvasPan.x, panY: canvasPan.y };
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

  const handlePrint = () => {
    window.print();
  };

  if (!isOpen) return null;

  // No celular: aviso limpo sem quebrar nada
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
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Compositor de Mapas
            </h2>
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

  const sheetPxW = paperDims.widthMm * MM_TO_PX * viewZoom;
  const sheetPxH = paperDims.heightMm * MM_TO_PX * viewZoom;
  const visibleLayersCount = mapFrame.layers.filter(l => l.visible).length;

  // Ticks das réguas em mm (a cada 10mm)
  const xTicks = Array.from({ length: Math.floor(paperDims.widthMm / 10) + 1 }, (_, i) => i * 10);
  const yTicks = Array.from({ length: Math.floor(paperDims.heightMm / 10) + 1 }, (_, i) => i * 10);

  return (
    <div
      className={`${isDarkMode ? 'dark' : ''} layout-composer-root fixed inset-0 z-[2600] flex flex-col bg-slate-200 dark:bg-[#141416] text-slate-900 dark:text-slate-100 select-none`}
    >
      {/* Regras de impressão exata em mm para o papel selecionado */}
      <style>{`
        @media print {
          @page {
            size: ${paperDims.widthMm}mm ${paperDims.heightMm}mm;
            margin: 0;
          }
          body > #root {
            display: none !important;
          }
          .print-hidden {
            display: none !important;
          }
          .layout-composer-root {
            position: fixed !important;
            inset: 0 !important;
            background: white !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .layout-composer-viewport {
            overflow: visible !important;
            background: white !important;
            padding: 0 !important;
          }
          .layout-composer-sheet-transform {
            transform: none !important;
          }
          .layout-composer-sheet {
            width: ${paperDims.widthMm}mm !important;
            height: ${paperDims.heightMm}mm !important;
            box-shadow: none !important;
            border-radius: 0 !important;
          }
        }
      `}</style>

      {/* Barra Superior Estilo Apple / iOS */}
      <header className="print-hidden h-14 px-4 bg-white/80 dark:bg-[#1c1c1e]/85 backdrop-blur-2xl border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-3 shrink-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#007AFF]/10 text-xs font-semibold cursor-pointer transition-colors shrink-0"
          >
            <ChevronLeft className="w-4 h-4 -ml-0.5 stroke-[2.5]" />
            <span>Voltar ao Mapa</span>
          </button>

          <div className="h-5 w-px bg-black/10 dark:bg-white/10 shrink-0" />

          <input
            type="text"
            value={layoutTitle}
            onChange={(e) => setLayoutTitle(e.target.value)}
            aria-label="Título da prancha"
            className="bg-black/[0.04] dark:bg-white/[0.06] border border-transparent focus:border-[#007AFF] rounded-xl px-2.5 py-1 text-xs font-bold text-slate-900 dark:text-white outline-none w-44 transition-colors"
          />

          <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <Layers className="w-3.5 h-3.5 text-[#007AFF]" />
            <span>{visibleLayersCount} camada(s) no quadro</span>
          </span>
        </div>

        {/* Controles de Papel, Margem e Visualização */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <select
            value={page.preset}
            onChange={(e) => setPage(prev => ({ ...prev, preset: e.target.value as PaperPresetId }))}
            aria-label="Tamanho do papel"
            className="bg-black/[0.04] dark:bg-white/[0.08] border border-black/10 dark:border-white/10 rounded-xl px-2.5 py-1.5 text-xs font-semibold outline-none cursor-pointer"
          >
            {Object.values(PAPER_PRESETS).map(p => (
              <option key={p.id} value={p.id} className="bg-white dark:bg-[#1c1c1e]">
                {p.id}
              </option>
            ))}
            <option value="Personalizado" className="bg-white dark:bg-[#1c1c1e]">
              Personalizado
            </option>
          </select>

          {page.preset === 'Personalizado' && (
            <div className="flex items-center gap-1 text-[11px] font-semibold">
              <input
                type="number"
                min={50}
                max={2000}
                value={page.customWidthMm}
                onChange={(e) => setPage(prev => ({ ...prev, customWidthMm: Number(e.target.value) || 210 }))}
                className="w-14 bg-black/[0.04] dark:bg-white/[0.08] border border-black/10 dark:border-white/10 rounded-lg px-1.5 py-1 text-center"
                title="Largura (mm)"
              />
              <span>×</span>
              <input
                type="number"
                min={50}
                max={2000}
                value={page.customHeightMm}
                onChange={(e) => setPage(prev => ({ ...prev, customHeightMm: Number(e.target.value) || 297 }))}
                className="w-14 bg-black/[0.04] dark:bg-white/[0.08] border border-black/10 dark:border-white/10 rounded-lg px-1.5 py-1 text-center"
                title="Altura (mm)"
              />
              <span className="text-slate-400">mm</span>
            </div>
          )}

          {/* Orientação */}
          <div className="flex items-center rounded-xl bg-black/[0.04] dark:bg-white/[0.08] p-0.5 border border-black/5 dark:border-white/10">
            {(['portrait', 'landscape'] as PaperOrientation[]).map(ori => (
              <button
                key={ori}
                type="button"
                onClick={() => setPage(prev => ({ ...prev, orientation: ori }))}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                  page.orientation === ori
                    ? 'bg-white dark:bg-[#2c2c2e] text-[#007AFF] shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {ori === 'portrait' ? 'Retrato' : 'Paisagem'}
              </button>
            ))}
          </div>

          {/* Margem uniforme rápida */}
          <label className="hidden lg:flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-black/[0.04] dark:bg-white/[0.06] px-2.5 py-1 rounded-xl">
            <span>Margem</span>
            <input
              type="number"
              min={0}
              max={60}
              value={page.margins.top}
              onChange={(e) => {
                const v = Math.max(0, Math.min(60, Number(e.target.value) || 0));
                setPage(prev => ({ ...prev, margins: { top: v, right: v, bottom: v, left: v } }));
              }}
              className="w-10 bg-white dark:bg-[#2c2c2e] border border-black/10 dark:border-white/10 rounded-md px-1 py-0.5 text-center text-xs"
            />
            <span className="text-slate-400">mm</span>
          </label>

          {/* Toggle Réguas */}
          <button
            type="button"
            onClick={() => setShowRulers(prev => !prev)}
            className={`p-2 rounded-xl border text-xs cursor-pointer transition-colors ${
              showRulers
                ? 'bg-[#007AFF]/10 text-[#007AFF] border-[#007AFF]/30'
                : 'bg-black/[0.04] dark:bg-white/[0.06] text-slate-500 border-transparent'
            }`}
            title="Mostrar/ocultar réguas em mm"
            aria-label="Alternar réguas"
          >
            <Ruler className="w-4 h-4" />
          </button>

          {/* Toggle Guias de margem */}
          <button
            type="button"
            onClick={() => setShowMargins(prev => !prev)}
            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer transition-colors ${
              showMargins
                ? 'bg-[#007AFF]/10 text-[#007AFF] border-[#007AFF]/30'
                : 'bg-black/[0.04] dark:bg-white/[0.06] text-slate-500 border-transparent'
            }`}
            title="Mostrar/ocultar guias de margem"
          >
            Margens
          </button>

          {/* Zoom da visualização */}
          <div className="flex items-center rounded-xl bg-black/[0.04] dark:bg-white/[0.08] border border-black/5 dark:border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => setViewZoom(z => Math.max(0.25, Number((z - 0.1).toFixed(2))))}
              className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              title="Diminuir zoom da folha"
              aria-label="Diminuir zoom da folha"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono font-bold w-12 text-center">
              {Math.round(viewZoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setViewZoom(z => Math.min(4, Number((z + 0.1).toFixed(2))))}
              className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              title="Aumentar zoom da folha"
              aria-label="Aumentar zoom da folha"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitToScreen}
              className="p-1.5 border-l border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              title="Ajustar folha à tela"
              aria-label="Ajustar folha à tela"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleSyncFromMainMap}
            className="px-3 py-1.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/10 dark:hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Sincronizar centro, zoom e camadas com o mapa principal"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#007AFF]" />
            <span>Sincronizar</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="px-3.5 py-1.5 rounded-xl bg-[#007AFF] hover:bg-[#0066d6] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-blue-500/25 cursor-pointer active:scale-95 transition-all"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir / PDF</span>
          </button>
        </div>
      </header>

      {/* Mensagem de estado inline (sem toasts) */}
      {statusBanner && (
        <div
          role="status"
          aria-live="polite"
          className="print-hidden absolute top-16 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-full bg-slate-900/90 dark:bg-black/85 text-white text-xs font-medium shadow-lg backdrop-blur-md pointer-events-none"
        >
          {statusBanner}
        </div>
      )}

      {/* Área Principal do Canvas (Folha Branca sobre Fundo Cinza) */}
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
          style={{
            transform: `translate(${canvasPan.x}px, ${canvasPan.y}px)`,
          }}
        >
          {/* Régua Horizontal (mm) */}
          {showRulers && (
            <div
              className="print-hidden absolute -top-6 left-0 h-5 bg-white/85 dark:bg-[#1c1c1e]/85 backdrop-blur-md border border-black/10 dark:border-white/10 rounded-t-md overflow-hidden pointer-events-none"
              style={{ width: `${sheetPxW}px` }}
            >
              {xTicks.map(mm => (
                <div
                  key={mm}
                  className="absolute bottom-0 border-l border-slate-400/70 dark:border-slate-500/70 text-[8px] font-mono text-slate-500 dark:text-slate-400 pl-0.5"
                  style={{
                    left: `${mm * MM_TO_PX * viewZoom}px`,
                    height: mm % 50 === 0 ? '14px' : '7px',
                  }}
                >
                  {mm % 50 === 0 ? mm : ''}
                </div>
              ))}
            </div>
          )}

          {/* Régua Vertical (mm) */}
          {showRulers && (
            <div
              className="print-hidden absolute top-0 -left-6 w-5 bg-white/85 dark:bg-[#1c1c1e]/85 backdrop-blur-md border border-black/10 dark:border-white/10 rounded-l-md overflow-hidden pointer-events-none"
              style={{ height: `${sheetPxH}px` }}
            >
              {yTicks.map(mm => (
                <div
                  key={mm}
                  className="absolute right-0 border-t border-slate-400/70 dark:border-slate-500/70 text-[8px] font-mono text-slate-500 dark:text-slate-400 pt-0.5"
                  style={{
                    top: `${mm * MM_TO_PX * viewZoom}px`,
                    width: mm % 50 === 0 ? '14px' : '7px',
                  }}
                >
                  {mm % 50 === 0 ? mm : ''}
                </div>
              ))}
            </div>
          )}

          {/* Folha Branca Real em Milímetros */}
          <div
            className="layout-composer-sheet relative bg-white text-slate-900 shadow-[0_20px_60px_rgba(0,0,0,0.22)] rounded-[2px] overflow-hidden"
            style={{
              width: `${sheetPxW}px`,
              height: `${sheetPxH}px`,
            }}
          >
            {/* Guias visuais de margem */}
            {showMargins && (
              <div
                className="print-hidden absolute pointer-events-none border border-dashed border-[#007AFF]/35 z-20"
                style={{
                  left: `${page.margins.left * MM_TO_PX * viewZoom}px`,
                  top: `${page.margins.top * MM_TO_PX * viewZoom}px`,
                  width: `${Math.max(0, paperDims.widthMm - page.margins.left - page.margins.right) * MM_TO_PX * viewZoom}px`,
                  height: `${Math.max(0, paperDims.heightMm - page.margins.top - page.margins.bottom) * MM_TO_PX * viewZoom}px`,
                }}
              />
            )}

            {/* Quadro do Mapa Independente */}
            <div
              className="absolute"
              style={{
                left: `${mapFrame.xMm * MM_TO_PX * viewZoom}px`,
                top: `${mapFrame.yMm * MM_TO_PX * viewZoom}px`,
                width: `${mapFrame.widthMm * MM_TO_PX * viewZoom}px`,
                height: `${mapFrame.heightMm * MM_TO_PX * viewZoom}px`,
                zIndex: mapFrame.zIndex,
              }}
            >
              <MapFrameItem
                item={mapFrame}
                viewZoom={viewZoom}
                onUpdateFrameView={(center, zoom) =>
                  setMapFrame(prev => ({ ...prev, center, zoom }))
                }
                onSyncFromMainMap={handleSyncFromMainMap}
              />
            </div>
          </div>
        </div>

        {/* Rodapé informativo discreto */}
        <div className="print-hidden absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-white/80 dark:bg-[#1c1c1e]/80 backdrop-blur-xl border border-black/10 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-300 shadow-sm pointer-events-none">
          {paperDims.widthMm} × {paperDims.heightMm} mm · Ctrl+Roda: zoom da folha · Espaço+Arrastar: mover folha
        </div>
      </div>
    </div>
  );
};
