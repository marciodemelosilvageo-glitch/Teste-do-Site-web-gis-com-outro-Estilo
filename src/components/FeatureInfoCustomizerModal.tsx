import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, Reorder, useDragControls, AnimatePresence } from 'motion/react';
import {
  ChevronLeft,
  Search,
  Plus,
  Check,
  X,
  ChevronUp,
  ChevronDown,
  GripVertical,
  RotateCcw
} from 'lucide-react';

export interface CustomCardOption {
  id: string;
  label: string;
  category?: 'demografia' | 'territorio' | 'seguranca' | 'localizacao' | 'atributo';
  propertyKey?: string;
}

interface FeatureInfoCustomizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableOptions: CustomCardOption[];
  allOptionsMap?: Record<string, { label: string; value?: string }>;
  selectedIds: string[];
  historyIds?: string[];
  onSave: (newSelectedIds: string[]) => void;
  onReset: () => void;
  maxItems?: number;
  layerName?: string;
}

interface ReorderCardItemProps {
  id: string;
  opt: CustomCardOption;
  index: number;
  total: number;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  onDragStart: (e: React.PointerEvent) => void;
  prefersReducedMotion: boolean;
}

const ReorderCardItem: React.FC<ReorderCardItemProps> = ({
  id,
  opt,
  index,
  total,
  onRemove,
  onMove,
  onDragStart,
  prefersReducedMotion
}) => {
  const dragControls = useDragControls();

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.altKey && e.key === 'ArrowUp') {
      e.preventDefault();
      onMove(-1);
    } else if (e.altKey && e.key === 'ArrowDown') {
      e.preventDefault();
      onMove(1);
    }
  };

  return (
    <Reorder.Item
      value={id}
      id={`reorder-item-${id}`}
      dragListener={false}
      dragControls={dragControls}
      transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 38 }}
      className="p-2.5 rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/5 dark:border-white/10 flex items-center justify-between gap-2 select-none relative"
      style={{ touchAction: 'pan-y' }}
    >
      <div className="flex items-center gap-2 min-w-0">
        {/* Alça de arrasto focável */}
        <button
          id={`drag-handle-${id}`}
          type="button"
          tabIndex={0}
          aria-label={`Reordenar ${opt.label}. Posição ${index + 1} de ${total}. Pressione Alt+Seta Acima ou Alt+Seta Abaixo para mover.`}
          onPointerDown={(e) => {
            onDragStart(e);
            dragControls.start(e);
          }}
          onKeyDown={handleKeyDown}
          className="w-7 h-7 rounded-lg bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/20 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 flex items-center justify-center cursor-grab active:cursor-grabbing focus:outline-hidden focus:ring-2 focus:ring-blue-500 shrink-0 transition-colors"
          style={{ touchAction: 'none' }}
          title="Segure e arraste para reordenar (ou use Alt+Setas)"
        >
          <GripVertical className="w-4 h-4" />
        </button>

        <span className="w-5 h-5 rounded-full bg-[#007AFF]/10 dark:bg-[#0A84FF]/20 text-[#007AFF] dark:text-[#0A84FF] text-[11px] font-bold flex items-center justify-center shrink-0">
          {index + 1}
        </span>

        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
          {opt.label}
        </span>
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => onMove(-1)}
          className="w-7 h-7 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-25 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer transition-colors"
          aria-label={`Mover ${opt.label} para cima`}
          title="Mover para cima"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          disabled={index === total - 1}
          onClick={() => onMove(1)}
          className="w-7 h-7 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-25 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer transition-colors"
          aria-label={`Mover ${opt.label} para baixo`}
          title="Mover para baixo"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          disabled={total <= 1}
          onClick={onRemove}
          className="w-7 h-7 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer transition-colors ml-0.5"
          title="Remover dos cartões"
          aria-label={`Remover ${opt.label}`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </Reorder.Item>
  );
};

export const FeatureInfoCustomizerModal: React.FC<FeatureInfoCustomizerModalProps> = ({
  isOpen,
  onClose,
  availableOptions,
  allOptionsMap,
  selectedIds,
  onSave,
  onReset,
  maxItems = 8,
  layerName
}) => {
  const [currentSelected, setCurrentSelected] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('todos');
  const [showSavedIndicator, setShowSavedIndicator] = useState<boolean>(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');

  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef<boolean>(false);
  const pointerYRef = useRef<number>(0);
  const autoScrollAnimationRef = useRef<number | null>(null);

  const prefersReducedMotion = typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (isOpen) {
      setCurrentSelected([...selectedIds]);
      setSearchQuery('');
      setSelectedCategory('todos');
    }
  }, [isOpen, selectedIds]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  // Fechar ao pressionar Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const triggerSavedFeedback = useCallback(() => {
    setShowSavedIndicator(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => {
      setShowSavedIndicator(false);
    }, 1500);
  }, []);

  const saveChanges = useCallback((nextSelected: string[]) => {
    onSave(nextSelected);
    triggerSavedFeedback();
  }, [onSave, triggerSavedFeedback]);

  // Auto-rolagem suave durante arrasto próximo às bordas
  const startAutoScrollLoop = () => {
    if (autoScrollAnimationRef.current !== null) return;

    const step = () => {
      if (!isDraggingRef.current || !scrollContainerRef.current) {
        autoScrollAnimationRef.current = null;
        return;
      }

      const container = scrollContainerRef.current;
      const rect = container.getBoundingClientRect();
      const py = pointerYRef.current;
      const edgeZone = 48;

      const distFromTop = py - rect.top;
      const distFromBottom = rect.bottom - py;

      if (distFromTop < edgeZone && distFromTop > -30) {
        const intensity = Math.min(1, Math.max(0.1, (edgeZone - distFromTop) / edgeZone));
        container.scrollTop -= intensity * 12;
      } else if (distFromBottom < edgeZone && distFromBottom > -30) {
        const intensity = Math.min(1, Math.max(0.1, (edgeZone - distFromBottom) / edgeZone));
        container.scrollTop += intensity * 12;
      }

      autoScrollAnimationRef.current = requestAnimationFrame(step);
    };

    autoScrollAnimationRef.current = requestAnimationFrame(step);
  };

  const stopAutoScrollLoop = () => {
    if (autoScrollAnimationRef.current !== null) {
      cancelAnimationFrame(autoScrollAnimationRef.current);
      autoScrollAnimationRef.current = null;
    }
    isDraggingRef.current = false;
  };

  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      pointerYRef.current = e.clientY;
    };
    const handleWindowPointerUp = () => {
      stopAutoScrollLoop();
    };

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);

    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
      stopAutoScrollLoop();
    };
  }, []);

  const optionsMap = useMemo(() => {
    return new Map(availableOptions.map(opt => [opt.id, opt]));
  }, [availableOptions]);

  const getOption = useCallback((id: string): CustomCardOption => {
    return optionsMap.get(id) || {
      id,
      label: allOptionsMap?.[id]?.label || id,
      category: 'atributo'
    };
  }, [optionsMap, allOptionsMap]);

  const handleReorder = (newOrder: string[]) => {
    setCurrentSelected(newOrder);
    saveChanges(newOrder);
  };

  const handleRemove = (id: string) => {
    if (currentSelected.length <= 1) return;
    const next = currentSelected.filter(item => item !== id);
    setCurrentSelected(next);
    saveChanges(next);
  };

  const handleAdd = (id: string) => {
    if (currentSelected.includes(id) || currentSelected.length >= maxItems) return;
    const next = [...currentSelected, id];
    setCurrentSelected(next);
    saveChanges(next);
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= currentSelected.length) return;
    const itemToMove = currentSelected[index];
    const opt = getOption(itemToMove);
    const next = [...currentSelected];
    const temp = next[targetIndex];
    next[targetIndex] = next[index];
    next[index] = temp;
    setCurrentSelected(next);
    saveChanges(next);
    setLiveAnnouncement(`${opt.label} movido para a posição ${targetIndex + 1} de ${currentSelected.length}`);
  };

  const handleReset = () => {
    onReset();
    triggerSavedFeedback();
  };

  const categories = useMemo(() => [
    { id: 'todos', label: 'Todos' },
    { id: 'demografia', label: 'Demografia' },
    { id: 'territorio', label: 'Território' },
    { id: 'seguranca', label: 'Segurança' },
    { id: 'localizacao', label: 'Localização' },
    { id: 'atributo', label: 'Atributos' }
  ], []);

  const availableCatalog = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return availableOptions
      .filter(opt => !currentSelected.includes(opt.id))
      .filter(opt => {
        const matchesQuery = !query || opt.label.toLowerCase().includes(query) || opt.id.toLowerCase().includes(query);
        const matchesCategory = selectedCategory === 'todos' || opt.category === selectedCategory;
        return matchesQuery && matchesCategory;
      });
  }, [availableOptions, currentSelected, searchQuery, selectedCategory]);

  const isLimitReached = currentSelected.length >= maxItems;

  if (!isOpen) return null;

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 24 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="absolute inset-0 z-50 bg-white dark:bg-[#1c1c1e] flex flex-col h-full w-full overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customizer-title"
    >
      {/* 1. Barra Superior Estilo iOS (‹ Detalhes + Título + Status Salvo + Contador) */}
      <div className="px-3 py-1.5 border-b border-black/5 dark:border-white/10 flex items-center justify-between gap-2 shrink-0 bg-white/95 dark:bg-[#1c1c1e]/95">
        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-0.5 text-[#007AFF] dark:text-[#0A84FF] text-[13px] font-semibold min-h-[40px] px-1 py-1.5 hover:opacity-75 active:opacity-60 cursor-pointer shrink-0 transition-opacity"
          aria-label="Voltar para Detalhes"
        >
          <ChevronLeft className="w-5 h-5 -ml-1 stroke-[2.5]" />
          <span>Detalhes</span>
        </button>

        <div className="flex-1 text-center min-w-0 px-1">
          <h3 id="customizer-title" className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
            Informações úteis
          </h3>
          {layerName && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate">
              {layerName}
            </p>
          )}
        </div>

        <div className="shrink-0 flex items-center justify-end gap-1.5 min-w-[76px]">
          <AnimatePresence>
            {showSavedIndicator && (
              <motion.span
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={{ duration: 0.16 }}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full"
              >
                <Check className="w-3 h-3 stroke-[3]" />
                <span>Salvo</span>
              </motion.span>
            )}
          </AnimatePresence>

          <span className="px-2 py-0.5 rounded-full bg-[#007AFF]/10 dark:bg-[#0A84FF]/20 text-[#007AFF] dark:text-[#0A84FF] text-[11px] font-black">
            {currentSelected.length}/{maxItems}
          </span>
        </div>
      </div>

      {/* 2. Conteúdo Rolável Único (Cartões em Exibição + Adicionar Informação) */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto custom-scrollbar p-3.5 space-y-5"
      >
        {/* Seção A: Cartões em Exibição */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Cartões em Exibição
            </h4>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Arraste a alça para ordenar
            </span>
          </div>

          <div className="sr-only" aria-live="polite" aria-atomic="true">
            {liveAnnouncement}
          </div>

          <Reorder.Group
            axis="y"
            values={currentSelected}
            onReorder={handleReorder}
            className="space-y-1.5"
            layoutScroll
          >
            {currentSelected.map((id, index) => {
              const opt = getOption(id);
              return (
                <ReorderCardItem
                  key={id}
                  id={id}
                  opt={opt}
                  index={index}
                  total={currentSelected.length}
                  onRemove={() => handleRemove(id)}
                  onMove={(dir) => handleMove(index, dir)}
                  onDragStart={(e) => {
                    isDraggingRef.current = true;
                    pointerYRef.current = e.clientY;
                    startAutoScrollLoop();
                  }}
                  prefersReducedMotion={prefersReducedMotion}
                />
              );
            })}
          </Reorder.Group>
        </div>

        {/* Seção B: Adicionar Informação */}
        <div className="space-y-2.5 pt-2 border-t border-black/5 dark:border-white/10">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Adicionar Informação
            </h4>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer py-1 px-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              title="Restaurar cartões padrão desta camada"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar padrão</span>
            </button>
          </div>

          {isLimitReached && (
            <div className="py-2 px-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-medium flex items-center gap-2">
              <span>Limite de {maxItems} informações atingido. Remova uma para adicionar outra.</span>
            </div>
          )}

          {/* Campo de Busca */}
          <div className="relative flex items-center h-9 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/5 dark:border-white/10 px-2.5 gap-2 focus-within:border-[#007AFF] focus-within:ring-2 focus-within:ring-[#007AFF]/20 transition-all">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar campo ou informação..."
              className="w-full h-full bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none border-none p-0"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer shrink-0"
                aria-label="Limpar busca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Chips de Categorias Roláveis */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 custom-scrollbar">
            {categories.map(cat => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`py-1 px-3 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[32px] flex items-center ${
                  selectedCategory === cat.id
                    ? 'bg-[#007AFF] text-white'
                    : 'bg-black/5 dark:bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-black/10 dark:hover:bg-white/15'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Lista de Itens Disponíveis */}
          <div className="space-y-1">
            {availableCatalog.map(opt => (
              <button
                key={opt.id}
                type="button"
                disabled={isLimitReached}
                onClick={() => handleAdd(opt.id)}
                className={`w-full min-h-[40px] py-2 px-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                  isLimitReached
                    ? 'opacity-40 cursor-not-allowed border-black/5 dark:border-white/5 text-slate-400'
                    : 'bg-black/[0.02] dark:bg-white/[0.04] border-black/5 dark:border-white/5 text-slate-800 dark:text-slate-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer'
                }`}
              >
                <span className="text-xs font-semibold truncate">
                  {opt.label}
                </span>

                <div className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border border-black/20 dark:border-white/20">
                  <Plus className="w-3.5 h-3.5 text-slate-400" />
                </div>
              </button>
            ))}

            {availableCatalog.length === 0 && (
              <p className="text-center py-4 text-xs text-slate-400 italic">
                {availableOptions.length === currentSelected.length
                  ? 'Todas as informações disponíveis já estão adicionadas.'
                  : 'Nenhuma informação encontrada nesta busca ou categoria.'}
              </p>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
};
