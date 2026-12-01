import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { propertyNames } from '../../data';
import {
  AttributeTableLayoutItem,
  FrameLayoutItem,
  LayoutItem,
  LegendLayoutItem,
  MainMapSnapshot,
  MapFrameLayoutItem,
  MapGridConfig,
  NorthArrowLayoutItem,
  OverviewMapLayoutItem,
  ScaleBarLayoutItem,
  ShapeLayoutItem,
  StampLayoutItem,
  TextBasedLayoutItem,
} from './types';

interface LayoutPropertiesPanelProps {
  selectedItems: LayoutItem[];
  mapFrames: MapFrameLayoutItem[];
  mainMapFrame: MapFrameLayoutItem | undefined;
  snapshot: MainMapSnapshot;
  onChangeItem: (id: string, updater: (item: LayoutItem) => LayoutItem) => void;
}

const BASEMAP_OPTIONS = [
  { id: 'apple', label: 'Apple / Voyager' },
  { id: 'carto', label: 'Carto Claro' },
  { id: 'appleDark', label: 'Carto Escuro' },
  { id: 'osm', label: 'OpenStreetMap' },
  { id: 'esri', label: 'ESRI Satélite' },
  { id: 'googleHybrid', label: 'Google Híbrido' },
  { id: 'googleSat', label: 'Google Satélite' },
  { id: 'none', label: 'Sem mapa base' },
];

const DebouncedTextInput: React.FC<{
  value: string;
  onCommit: (next: string) => void;
  placeholder?: string;
  multiline?: boolean;
  className?: string;
}> = ({ value, onCommit, placeholder, multiline = false, className = '' }) => {
  const [draft, setDraft] = useState(value);
  const timerRef = useRef<number | null>(null);
  const lastCommittedRef = useRef(value);

  useEffect(() => {
    setDraft(value);
    lastCommittedRef.current = value;
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const scheduleCommit = (next: string) => {
    setDraft(next);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (next !== lastCommittedRef.current) {
        lastCommittedRef.current = next;
        onCommit(next);
      }
    }, 350);
  };

  const flushCommit = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (draft !== lastCommittedRef.current) {
      lastCommittedRef.current = draft;
      onCommit(draft);
    }
  };

  if (multiline) {
    return (
      <textarea
        rows={3}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => scheduleCommit(e.target.value)}
        onBlur={flushCommit}
        className={`w-full rounded-xl bg-black/[0.04] dark:bg-white/[0.08] border border-black/10 dark:border-white/10 px-2.5 py-1.5 text-xs outline-none focus:border-[#007AFF] resize-y ${className}`}
      />
    );
  }

  return (
    <input
      type="text"
      value={draft}
      placeholder={placeholder}
      onChange={(e) => scheduleCommit(e.target.value)}
      onBlur={flushCommit}
      className={`w-full rounded-xl bg-black/[0.04] dark:bg-white/[0.08] border border-black/10 dark:border-white/10 px-2.5 py-1.5 text-xs outline-none focus:border-[#007AFF] ${className}`}
    />
  );
};

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 pt-2 border-t border-black/10 dark:border-white/10">
    {children}
  </div>
);

const FieldLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
    {children}
  </label>
);

export const LayoutPropertiesPanel: React.FC<LayoutPropertiesPanelProps> = ({
  selectedItems,
  mapFrames,
  mainMapFrame,
  snapshot,
  onChangeItem,
}) => {
  const item = selectedItems.length === 1 ? selectedItems[0] : null;

  const availableTableLayers = mainMapFrame?.layers || [];

  const tableLayerKeys = useMemo(() => {
    if (!item || item.type !== 'attribute-table') return [];
    const tItem = item as AttributeTableLayoutItem;
    const targetLayer =
      availableTableLayers.find(l => l.name === tItem.layerName) || availableTableLayers[0];
    const feats = targetLayer?.geojson?.features || [];
    const keys = new Set<string>();
    feats.slice(0, 25).forEach((f: any) => {
      const props = f?.properties || {};
      Object.keys(props).forEach(k => {
        if (!k.startsWith('_')) keys.add(k);
      });
    });
    return Array.from(keys);
  }, [item, availableTableLayers]);

  if (selectedItems.length === 0) {
    return (
      <aside className="print-hidden w-72 bg-white/80 dark:bg-[#1c1c1e]/85 backdrop-blur-2xl border-l border-black/10 dark:border-white/10 p-4 flex flex-col items-center justify-center text-center shrink-0 z-20">
        <SlidersHorizontal className="w-7 h-7 text-slate-400 mb-2" />
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Propriedades</p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
          Selecione um item na folha para editar posição, estilo e conteúdo.
        </p>
      </aside>
    );
  }

  if (!item) {
    return (
      <aside className="print-hidden w-72 bg-white/80 dark:bg-[#1c1c1e]/85 backdrop-blur-2xl border-l border-black/10 dark:border-white/10 p-4 flex flex-col items-center justify-center text-center shrink-0 z-20">
        <SlidersHorizontal className="w-7 h-7 text-[#007AFF] mb-2" />
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          {selectedItems.length} itens selecionados
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
          Use os botões de alinhamento na barra superior ou selecione apenas 1 item para editar.
        </p>
      </aside>
    );
  }

  const updateField = <T extends LayoutItem>(patch: Partial<T>) => {
    onChangeItem(item.id, prev => ({ ...prev, ...patch }));
  };

  const numInputCls =
    'w-full rounded-xl bg-black/[0.04] dark:bg-white/[0.08] border border-black/10 dark:border-white/10 px-2 py-1 text-xs outline-none focus:border-[#007AFF]';
  const selectCls =
    'w-full rounded-xl bg-black/[0.04] dark:bg-white/[0.08] border border-black/10 dark:border-white/10 px-2 py-1.5 text-xs outline-none focus:border-[#007AFF] cursor-pointer';

  return (
    <aside
      className="print-hidden w-72 bg-white/85 dark:bg-[#1c1c1e]/90 backdrop-blur-2xl border-l border-black/10 dark:border-white/10 p-3.5 overflow-y-auto custom-scrollbar space-y-3 shrink-0 z-20"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xs font-bold text-slate-900 dark:text-white">{item.name}</h3>
          <p className="text-[10px] text-slate-500 uppercase tracking-wide">{item.type}</p>
        </div>
      </div>

      {/* Geometria e Aparência Comum */}
      <SectionTitle>Posição & Aparência</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <FieldLabel>X (mm)</FieldLabel>
          <input
            type="number"
            step="0.5"
            value={item.xMm}
            onChange={(e) => updateField({ xMm: Number(e.target.value) || 0 })}
            className={numInputCls}
          />
        </div>
        <div>
          <FieldLabel>Y (mm)</FieldLabel>
          <input
            type="number"
            step="0.5"
            value={item.yMm}
            onChange={(e) => updateField({ yMm: Number(e.target.value) || 0 })}
            className={numInputCls}
          />
        </div>
        <div>
          <FieldLabel>Largura (mm)</FieldLabel>
          <input
            type="number"
            min={5}
            step="0.5"
            value={item.widthMm}
            onChange={(e) => updateField({ widthMm: Math.max(5, Number(e.target.value) || 10) })}
            className={numInputCls}
          />
        </div>
        <div>
          <FieldLabel>Altura (mm)</FieldLabel>
          <input
            type="number"
            min={5}
            step="0.5"
            value={item.heightMm}
            onChange={(e) => updateField({ heightMm: Math.max(5, Number(e.target.value) || 10) })}
            className={numInputCls}
          />
        </div>
        <div>
          <FieldLabel>Rotação (°)</FieldLabel>
          <input
            type="number"
            step="1"
            value={item.rotationDeg}
            onChange={(e) => updateField({ rotationDeg: Number(e.target.value) || 0 })}
            className={numInputCls}
          />
        </div>
        <div>
          <FieldLabel>Opacidade ({Math.round(item.opacity * 100)}%)</FieldLabel>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={item.opacity}
            onChange={(e) => updateField({ opacity: Number(e.target.value) })}
            className="w-full accent-[#007AFF]"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 items-end">
        <div>
          <FieldLabel>Fundo</FieldLabel>
          <div className="flex items-center gap-1">
            <input
              type="color"
              value={item.bgColor && item.bgColor.startsWith('#') ? item.bgColor : '#ffffff'}
              onChange={(e) => updateField({ bgColor: e.target.value })}
              className="w-7 h-7 rounded cursor-pointer border border-black/10"
            />
            <button
              type="button"
              onClick={() => updateField({ bgColor: 'transparent' })}
              className="text-[10px] text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              title="Fundo transparente"
            >
              Limpar
            </button>
          </div>
        </div>
        <div>
          <FieldLabel>Borda</FieldLabel>
          <input
            type="color"
            value={item.borderColor || '#cbd5e1'}
            onChange={(e) => updateField({ borderColor: e.target.value })}
            className="w-7 h-7 rounded cursor-pointer border border-black/10"
          />
        </div>
        <div>
          <FieldLabel>Espess. (mm)</FieldLabel>
          <input
            type="number"
            min={0}
            max={5}
            step={0.1}
            value={item.borderWidthMm ?? 0}
            onChange={(e) => updateField({ borderWidthMm: Math.max(0, Number(e.target.value) || 0) })}
            className={numInputCls}
          />
        </div>
      </div>

      {/* Quadro de Mapa + Grade de Coordenadas */}
      {item.type === 'map-frame' && (() => {
        const mf = item as MapFrameLayoutItem;
        const grid: MapGridConfig = mf.grid || {
          enabled: false,
          system: 'deg',
          autoInterval: true,
          intervalDeg: 0.05,
          intervalMeters: 2000,
          showLabels: true,
          degFormat: 'decimal',
          style: 'dashed',
          strokeWidthPt: 0.6,
          color: '#334155',
        };
        const updateGrid = (patch: Partial<MapGridConfig>) => {
          updateField<MapFrameLayoutItem>({ grid: { ...grid, ...patch } });
        };

        return (
          <>
            <SectionTitle>Mapa Base do Quadro</SectionTitle>
            <div>
              <select
                value={mf.basemap}
                onChange={(e) => updateField<MapFrameLayoutItem>({ basemap: e.target.value })}
                className={selectCls}
              >
                {BASEMAP_OPTIONS.map(b => (
                  <option key={b.id} value={b.id} className="bg-white dark:bg-[#1c1c1e]">{b.label}</option>
                ))}
              </select>
            </div>

            <SectionTitle>Grade de Coordenadas</SectionTitle>
            <label className="flex items-center justify-between text-xs font-semibold cursor-pointer">
              <span>Exibir grade no quadro</span>
              <input
                type="checkbox"
                checked={grid.enabled}
                onChange={(e) => updateGrid({ enabled: e.target.checked })}
                className="accent-[#007AFF]"
              />
            </label>

            {grid.enabled && (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <FieldLabel>Sistema</FieldLabel>
                    <select
                      value={grid.system}
                      onChange={(e) => updateGrid({ system: e.target.value as 'deg' | 'utm' })}
                      className={selectCls}
                    >
                      <option value="deg" className="bg-white dark:bg-[#1c1c1e]">Graus (WGS84)</option>
                      <option value="utm" className="bg-white dark:bg-[#1c1c1e]">UTM (metros)</option>
                    </select>
                  </div>
                  <div>
                    <FieldLabel>Estilo</FieldLabel>
                    <select
                      value={grid.style || 'dashed'}
                      onChange={(e) => updateGrid({ style: e.target.value as 'solid' | 'dashed' | 'cross' })}
                      className={selectCls}
                    >
                      <option value="dashed" className="bg-white dark:bg-[#1c1c1e]">Tracejada</option>
                      <option value="solid" className="bg-white dark:bg-[#1c1c1e]">Sólida</option>
                      <option value="cross" className="bg-white dark:bg-[#1c1c1e]">Cruzetas (+)</option>
                    </select>
                  </div>
                </div>

                {grid.system === 'deg' && (
                  <div>
                    <FieldLabel>Formato dos rótulos</FieldLabel>
                    <select
                      value={grid.degFormat || 'decimal'}
                      onChange={(e) => updateGrid({ degFormat: e.target.value as 'decimal' | 'dms' })}
                      className={selectCls}
                    >
                      <option value="decimal" className="bg-white dark:bg-[#1c1c1e]">Graus decimais</option>
                      <option value="dms" className="bg-white dark:bg-[#1c1c1e]">GMS (Graus, Min, Seg)</option>
                    </select>
                  </div>
                )}

                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>Intervalo automático (3–6 div.)</span>
                  <input
                    type="checkbox"
                    checked={grid.autoInterval !== false}
                    onChange={(e) => updateGrid({ autoInterval: e.target.checked })}
                    className="accent-[#007AFF]"
                  />
                </label>

                {grid.autoInterval === false && (
                  <div>
                    <FieldLabel>
                      {grid.system === 'utm' ? 'Intervalo (metros)' : 'Intervalo (graus)'}
                    </FieldLabel>
                    <input
                      type="number"
                      step={grid.system === 'utm' ? 100 : 0.005}
                      min={grid.system === 'utm' ? 50 : 0.0005}
                      value={grid.system === 'utm' ? grid.intervalMeters : grid.intervalDeg}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (grid.system === 'utm') {
                          updateGrid({ intervalMeters: Math.max(50, v || 2000) });
                        } else {
                          updateGrid({ intervalDeg: Math.max(0.0005, v || 0.05) });
                        }
                      }}
                      className={numInputCls}
                    />
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 items-end">
                  <div>
                    <FieldLabel>Cor</FieldLabel>
                    <input
                      type="color"
                      value={grid.color || '#334155'}
                      onChange={(e) => updateGrid({ color: e.target.value })}
                      className="w-8 h-7 rounded cursor-pointer border border-black/10"
                    />
                  </div>
                  <div>
                    <FieldLabel>Espess. (pt)</FieldLabel>
                    <input
                      type="number"
                      min={0.2}
                      max={3}
                      step={0.1}
                      value={grid.strokeWidthPt ?? 0.6}
                      onChange={(e) => updateGrid({ strokeWidthPt: Math.max(0.2, Number(e.target.value) || 0.6) })}
                      className={numInputCls}
                    />
                  </div>
                  <label className="flex items-center gap-1.5 text-xs pb-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={grid.showLabels !== false}
                      onChange={(e) => updateGrid({ showLabels: e.target.checked })}
                      className="accent-[#007AFF]"
                    />
                    <span>Rótulos</span>
                  </label>
                </div>
              </div>
            )}
          </>
        );
      })()}

      {/* Título / Texto Livre */}
      {(item.type === 'title' || item.type === 'text') && (() => {
        const tItem = item as TextBasedLayoutItem;
        return (
          <>
            <SectionTitle>Texto</SectionTitle>
            <div>
              <FieldLabel>Conteúdo</FieldLabel>
              <DebouncedTextInput
                multiline
                value={tItem.text}
                onCommit={(text) => updateField<TextBasedLayoutItem>({ text })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel>Tamanho (pt)</FieldLabel>
                <input
                  type="number"
                  min={6}
                  max={72}
                  value={tItem.fontSizePt}
                  onChange={(e) => updateField<TextBasedLayoutItem>({ fontSizePt: Math.max(6, Number(e.target.value) || 10) })}
                  className={numInputCls}
                />
              </div>
              <div>
                <FieldLabel>Peso</FieldLabel>
                <select
                  value={tItem.fontWeight}
                  onChange={(e) => updateField<TextBasedLayoutItem>({ fontWeight: e.target.value as TextBasedLayoutItem['fontWeight'] })}
                  className={selectCls}
                >
                  <option value="normal" className="bg-white dark:bg-[#1c1c1e]">Normal</option>
                  <option value="medium" className="bg-white dark:bg-[#1c1c1e]">Médio</option>
                  <option value="semibold" className="bg-white dark:bg-[#1c1c1e]">Seminegrito</option>
                  <option value="bold" className="bg-white dark:bg-[#1c1c1e]">Negrito</option>
                  <option value="black" className="bg-white dark:bg-[#1c1c1e]">Extra</option>
                </select>
              </div>
              <div>
                <FieldLabel>Alinhamento</FieldLabel>
                <select
                  value={tItem.align}
                  onChange={(e) => updateField<TextBasedLayoutItem>({ align: e.target.value as 'left' | 'center' | 'right' })}
                  className={selectCls}
                >
                  <option value="left" className="bg-white dark:bg-[#1c1c1e]">Esquerda</option>
                  <option value="center" className="bg-white dark:bg-[#1c1c1e]">Centro</option>
                  <option value="right" className="bg-white dark:bg-[#1c1c1e]">Direita</option>
                </select>
              </div>
              <div>
                <FieldLabel>Cor do texto</FieldLabel>
                <input
                  type="color"
                  value={tItem.color || '#0f172a'}
                  onChange={(e) => updateField<TextBasedLayoutItem>({ color: e.target.value })}
                  className="w-8 h-7 rounded cursor-pointer border border-black/10"
                />
              </div>
            </div>
          </>
        );
      })()}

      {/* Carimbo Cartográfico */}
      {item.type === 'stamp' && (() => {
        const st = item as StampLayoutItem;
        const extraRows = st.extraRows || [];
        return (
          <>
            <SectionTitle>Carimbo Cartográfico</SectionTitle>
            <div>
              <FieldLabel>Autor / Responsável</FieldLabel>
              <DebouncedTextInput
                value={st.author}
                onCommit={(author) => updateField<StampLayoutItem>({ author })}
              />
            </div>
            <div>
              <FieldLabel>Fonte dos dados</FieldLabel>
              <DebouncedTextInput
                value={st.source}
                onCommit={(source) => updateField<StampLayoutItem>({ source })}
              />
            </div>
            <div>
              <FieldLabel>Sistema de referência (SRC)</FieldLabel>
              <DebouncedTextInput
                value={st.crs}
                onCommit={(crs) => updateField<StampLayoutItem>({ crs })}
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Data</span>
                <button
                  type="button"
                  onClick={() => updateField<StampLayoutItem>({ dateText: new Date().toLocaleDateString('pt-BR') })}
                  className="text-[10px] font-bold text-[#007AFF] hover:underline cursor-pointer"
                >
                  Hoje
                </button>
              </div>
              <DebouncedTextInput
                value={st.dateText}
                onCommit={(dateText) => updateField<StampLayoutItem>({ dateText })}
              />
            </div>
            <div>
              <FieldLabel>Nota livre</FieldLabel>
              <DebouncedTextInput
                value={st.customNote}
                placeholder="Observação adicional…"
                onCommit={(customNote) => updateField<StampLayoutItem>({ customNote })}
              />
            </div>
            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span>Mostrar escala automática</span>
              <input
                type="checkbox"
                checked={st.showAutoScale}
                onChange={(e) => updateField<StampLayoutItem>({ showAutoScale: e.target.checked })}
                className="accent-[#007AFF]"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel>Fonte (pt)</FieldLabel>
                <input
                  type="number"
                  min={5}
                  max={24}
                  step={0.5}
                  value={st.fontSizePt}
                  onChange={(e) => updateField<StampLayoutItem>({ fontSizePt: Math.max(5, Number(e.target.value) || 7.5) })}
                  className={numInputCls}
                />
              </div>
              <div>
                <FieldLabel>Cor do texto</FieldLabel>
                <input
                  type="color"
                  value={st.color || '#0f172a'}
                  onChange={(e) => updateField<StampLayoutItem>({ color: e.target.value })}
                  className="w-8 h-7 rounded cursor-pointer border border-black/10"
                />
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Linhas extras</span>
                <button
                  type="button"
                  onClick={() =>
                    updateField<StampLayoutItem>({
                      extraRows: [...extraRows, { label: 'Campo', value: 'Valor' }],
                    })
                  }
                  className="flex items-center gap-0.5 text-[10px] font-bold text-[#007AFF] hover:underline cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Adicionar
                </button>
              </div>
              {extraRows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-1 items-center">
                  <DebouncedTextInput
                    value={row.label}
                    placeholder="Rótulo"
                    onCommit={(label) => {
                      const next = extraRows.map((r, i) => (i === idx ? { ...r, label } : r));
                      updateField<StampLayoutItem>({ extraRows: next });
                    }}
                  />
                  <DebouncedTextInput
                    value={row.value}
                    placeholder="Valor"
                    onCommit={(value) => {
                      const next = extraRows.map((r, i) => (i === idx ? { ...r, value } : r));
                      updateField<StampLayoutItem>({ extraRows: next });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateField<StampLayoutItem>({
                        extraRows: extraRows.filter((_, i) => i !== idx),
                      })
                    }
                    className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                    title="Remover linha"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </>
        );
      })()}

      {/* Legenda */}
      {item.type === 'legend' && (() => {
        const lItem = item as LegendLayoutItem;
        const baseLayers = (mainMapFrame?.layers || []).filter(l => l.visible);
        const order = lItem.layerOrder || baseLayers.map(l => l.name);
        const orderedLayers = [...baseLayers].sort((a, b) => {
          const ia = order.indexOf(a.name);
          const ib = order.indexOf(b.name);
          return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
        });
        const hiddenSet = new Set(lItem.hiddenLayers || []);

        const moveLayer = (name: string, dir: -1 | 1) => {
          const names = orderedLayers.map(l => l.name);
          const idx = names.indexOf(name);
          if (idx === -1) return;
          const target = idx + dir;
          if (target < 0 || target >= names.length) return;
          const swapped = [...names];
          [swapped[idx], swapped[target]] = [swapped[target], swapped[idx]];
          updateField<LegendLayoutItem>({ layerOrder: swapped });
        };

        return (
          <>
            <SectionTitle>Legenda</SectionTitle>
            <div>
              <FieldLabel>Título da legenda</FieldLabel>
              <DebouncedTextInput
                value={lItem.title}
                onCommit={(title) => updateField<LegendLayoutItem>({ title })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel>Colunas</FieldLabel>
                <select
                  value={lItem.columns}
                  onChange={(e) => updateField<LegendLayoutItem>({ columns: Number(e.target.value) === 2 ? 2 : 1 })}
                  className={selectCls}
                >
                  <option value={1} className="bg-white dark:bg-[#1c1c1e]">1 coluna</option>
                  <option value={2} className="bg-white dark:bg-[#1c1c1e]">2 colunas</option>
                </select>
              </div>
              <div>
                <FieldLabel>Fonte (pt)</FieldLabel>
                <input
                  type="number"
                  min={6}
                  max={24}
                  step={0.5}
                  value={lItem.fontSizePt}
                  onChange={(e) => updateField<LegendLayoutItem>({ fontSizePt: Math.max(6, Number(e.target.value) || 9) })}
                  className={numInputCls}
                />
              </div>
              <div>
                <FieldLabel>Símbolo (mm)</FieldLabel>
                <input
                  type="number"
                  min={2}
                  max={10}
                  step={0.5}
                  value={lItem.symbolSizeMm ?? 4.5}
                  onChange={(e) => updateField<LegendLayoutItem>({ symbolSizeMm: Math.max(2, Number(e.target.value) || 4.5) })}
                  className={numInputCls}
                />
              </div>
              <div>
                <FieldLabel>Cor do texto</FieldLabel>
                <input
                  type="color"
                  value={lItem.color || '#0f172a'}
                  onChange={(e) => updateField<LegendLayoutItem>({ color: e.target.value })}
                  className="w-8 h-7 rounded cursor-pointer border border-black/10"
                />
              </div>
            </div>

            <SectionTitle>Camadas na Legenda</SectionTitle>
            {orderedLayers.length === 0 ? (
              <p className="text-[11px] text-slate-400">Nenhuma camada ativa no quadro.</p>
            ) : (
              <div className="space-y-2">
                {orderedLayers.map((layer, idx) => {
                  const isHidden = hiddenSet.has(layer.name);
                  const customName = lItem.customLabels?.[layer.name] || '';
                  return (
                    <div
                      key={layer.name}
                      className="p-2 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/10 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold truncate" title={layer.name}>
                          {layer.name}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveLayer(layer.name, -1)}
                            className="p-1 rounded hover:bg-black/5 disabled:opacity-30 cursor-pointer"
                            title="Subir"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === orderedLayers.length - 1}
                            onClick={() => moveLayer(layer.name, 1)}
                            className="p-1 rounded hover:bg-black/5 disabled:opacity-30 cursor-pointer"
                            title="Descer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const nextHidden = isHidden
                                ? (lItem.hiddenLayers || []).filter(n => n !== layer.name)
                                : [...(lItem.hiddenLayers || []), layer.name];
                              updateField<LegendLayoutItem>({ hiddenLayers: nextHidden });
                            }}
                            className="p-1 rounded hover:bg-black/5 cursor-pointer"
                            title={isHidden ? 'Mostrar na legenda' : 'Ocultar na legenda'}
                          >
                            {isHidden ? <EyeOff className="w-3.5 h-3.5 text-slate-400" /> : <Eye className="w-3.5 h-3.5 text-[#007AFF]" />}
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <DebouncedTextInput
                          value={customName}
                          placeholder="Nome personalizado na legenda…"
                          onCommit={(val) => {
                            const nextLabels = { ...(lItem.customLabels || {}) };
                            if (val.trim()) nextLabels[layer.name] = val;
                            else delete nextLabels[layer.name];
                            updateField<LegendLayoutItem>({ customLabels: nextLabels });
                          }}
                        />
                        {customName && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextLabels = { ...(lItem.customLabels || {}) };
                              delete nextLabels[layer.name];
                              updateField<LegendLayoutItem>({ customLabels: nextLabels });
                            }}
                            className="p-1.5 rounded-lg hover:bg-black/5 text-slate-500 cursor-pointer shrink-0"
                            title="Restaurar nome original"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        );
      })()}

      {/* Tabela de Atributos */}
      {item.type === 'attribute-table' && (() => {
        const tItem = item as AttributeTableLayoutItem;
        const selectedFields = tItem.fields.length > 0 ? tItem.fields : tableLayerKeys.slice(0, 4);
        const hasSelectedSnap = Boolean(snapshot.selectedFeatures && snapshot.selectedFeatures.length > 0);

        const toggleCol = (key: string) => {
          const exists = selectedFields.includes(key);
          const next = exists ? selectedFields.filter(f => f !== key) : [...selectedFields, key];
          updateField<AttributeTableLayoutItem>({ fields: next });
        };

        const moveCol = (key: string, dir: -1 | 1) => {
          const idx = selectedFields.indexOf(key);
          if (idx === -1) return;
          const target = idx + dir;
          if (target < 0 || target >= selectedFields.length) return;
          const swapped = [...selectedFields];
          [swapped[idx], swapped[target]] = [swapped[target], swapped[idx]];
          updateField<AttributeTableLayoutItem>({ fields: swapped });
        };

        return (
          <>
            <SectionTitle>Tabela de Atributos</SectionTitle>
            <div>
              <FieldLabel>Camada</FieldLabel>
              <select
                value={tItem.layerName || availableTableLayers[0]?.name || ''}
                onChange={(e) =>
                  updateField<AttributeTableLayoutItem>({
                    layerName: e.target.value,
                    fields: [],
                  })
                }
                className={selectCls}
              >
                {availableTableLayers.length === 0 && <option value="">Sem camadas</option>}
                {availableTableLayers.map(l => (
                  <option key={l.name} value={l.name} className="bg-white dark:bg-[#1c1c1e]">{l.name}</option>
                ))}
              </select>
            </div>

            <div>
              <FieldLabel>Origem dos registros</FieldLabel>
              <select
                value={tItem.recordSource || 'first'}
                onChange={(e) =>
                  updateField<AttributeTableLayoutItem>({
                    recordSource: e.target.value as 'first' | 'extent' | 'selected',
                  })
                }
                className={selectCls}
              >
                <option value="first" className="bg-white dark:bg-[#1c1c1e]">Primeiras N feições</option>
                <option value="extent" className="bg-white dark:bg-[#1c1c1e]">Dentro da extensão do quadro</option>
                <option value="selected" disabled={!hasSelectedSnap} className="bg-white dark:bg-[#1c1c1e]">
                  Feições selecionadas {!hasSelectedSnap ? '(nenhuma)' : `(${snapshot.selectedFeatures?.length})`}
                </option>
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2 items-end">
              <div>
                <FieldLabel>Máx. linhas</FieldLabel>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={tItem.maxRows || 6}
                  onChange={(e) => updateField<AttributeTableLayoutItem>({ maxRows: Math.max(1, Number(e.target.value) || 6) })}
                  className={numInputCls}
                />
              </div>
              <div>
                <FieldLabel>Fonte (pt)</FieldLabel>
                <input
                  type="number"
                  min={5}
                  max={18}
                  step={0.5}
                  value={tItem.fontSizePt}
                  onChange={(e) => updateField<AttributeTableLayoutItem>({ fontSizePt: Math.max(5, Number(e.target.value) || 7.5) })}
                  className={numInputCls}
                />
              </div>
              <div>
                <FieldLabel>Cor</FieldLabel>
                <input
                  type="color"
                  value={tItem.color || '#0f172a'}
                  onChange={(e) => updateField<AttributeTableLayoutItem>({ color: e.target.value })}
                  className="w-8 h-7 rounded cursor-pointer border border-black/10"
                />
              </div>
            </div>

            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span>Listras alternadas (zebra)</span>
              <input
                type="checkbox"
                checked={tItem.striped !== false}
                onChange={(e) => updateField<AttributeTableLayoutItem>({ striped: e.target.checked })}
                className="accent-[#007AFF]"
              />
            </label>

            <SectionTitle>Colunas</SectionTitle>
            {tableLayerKeys.length === 0 ? (
              <p className="text-[11px] text-slate-400">Sem colunas disponíveis.</p>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto custom-scrollbar pr-1">
                {tableLayerKeys.map(key => {
                  const checked = selectedFields.includes(key);
                  const idx = selectedFields.indexOf(key);
                  const friendly = propertyNames[key] || key;
                  const customHeader = tItem.columnLabels?.[key] ?? '';
                  return (
                    <div
                      key={key}
                      className="p-1.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/10 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <label className="flex items-center gap-1.5 text-[11px] font-semibold truncate cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCol(key)}
                            className="accent-[#007AFF]"
                          />
                          <span className="truncate" title={key}>{friendly}</span>
                        </label>
                        {checked && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={idx <= 0}
                              onClick={() => moveCol(key, -1)}
                              className="p-0.5 rounded hover:bg-black/5 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === selectedFields.length - 1}
                              onClick={() => moveCol(key, 1)}
                              className="p-0.5 rounded hover:bg-black/5 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                      {checked && (
                        <DebouncedTextInput
                          value={customHeader}
                          placeholder={`Cabeçalho (${friendly})`}
                          onCommit={(val) => {
                            const next = { ...(tItem.columnLabels || {}) };
                            if (val.trim()) next[key] = val;
                            else delete next[key];
                            updateField<AttributeTableLayoutItem>({ columnLabels: next });
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        );
      })()}

      {/* Barra de Escala */}
      {item.type === 'scale-bar' && (() => {
        const sItem = item as ScaleBarLayoutItem;
        return (
          <>
            <SectionTitle>Barra de Escala</SectionTitle>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel>Estilo</FieldLabel>
                <select
                  value={sItem.style}
                  onChange={(e) => updateField<ScaleBarLayoutItem>({ style: e.target.value as ScaleBarLayoutItem['style'] })}
                  className={selectCls}
                >
                  <option value="alternating" className="bg-white dark:bg-[#1c1c1e]">Alternada</option>
                  <option value="line" className="bg-white dark:bg-[#1c1c1e]">Linha simples</option>
                  <option value="numeric" className="bg-white dark:bg-[#1c1c1e]">Apenas numérica</option>
                </select>
              </div>
              <div>
                <FieldLabel>Unidade</FieldLabel>
                <select
                  value={sItem.unit}
                  onChange={(e) => updateField<ScaleBarLayoutItem>({ unit: e.target.value as 'auto' | 'm' | 'km' })}
                  className={selectCls}
                >
                  <option value="auto" className="bg-white dark:bg-[#1c1c1e]">Automática</option>
                  <option value="m" className="bg-white dark:bg-[#1c1c1e]">Metros (m)</option>
                  <option value="km" className="bg-white dark:bg-[#1c1c1e]">Quilômetros (km)</option>
                </select>
              </div>
              <div>
                <FieldLabel>Segmentos</FieldLabel>
                <input
                  type="number"
                  min={2}
                  max={6}
                  value={sItem.segments}
                  onChange={(e) => updateField<ScaleBarLayoutItem>({ segments: Math.max(2, Math.min(6, Number(e.target.value) || 4)) })}
                  className={numInputCls}
                />
              </div>
              <div>
                <FieldLabel>Fonte (pt)</FieldLabel>
                <input
                  type="number"
                  min={6}
                  max={18}
                  step={0.5}
                  value={sItem.fontSizePt}
                  onChange={(e) => updateField<ScaleBarLayoutItem>({ fontSizePt: Math.max(6, Number(e.target.value) || 8) })}
                  className={numInputCls}
                />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={sItem.showNumeric}
                  onChange={(e) => updateField<ScaleBarLayoutItem>({ showNumeric: e.target.checked })}
                  className="accent-[#007AFF]"
                />
                <span>Mostrar escala 1:X</span>
              </label>
              <input
                type="color"
                value={sItem.color || '#0f172a'}
                onChange={(e) => updateField<ScaleBarLayoutItem>({ color: e.target.value })}
                className="w-8 h-7 rounded cursor-pointer border border-black/10"
              />
            </div>
          </>
        );
      })()}

      {/* Seta de Norte */}
      {item.type === 'north-arrow' && (() => {
        const nItem = item as NorthArrowLayoutItem;
        return (
          <>
            <SectionTitle>Seta de Norte</SectionTitle>
            <div className="grid grid-cols-2 gap-2 items-end">
              <div>
                <FieldLabel>Variante</FieldLabel>
                <select
                  value={nItem.variant}
                  onChange={(e) => updateField<NorthArrowLayoutItem>({ variant: e.target.value as NorthArrowLayoutItem['variant'] })}
                  className={selectCls}
                >
                  <option value="classic" className="bg-white dark:bg-[#1c1c1e]">Clássica</option>
                  <option value="minimal" className="bg-white dark:bg-[#1c1c1e]">Minimalista</option>
                  <option value="compass" className="bg-white dark:bg-[#1c1c1e]">Rosa dos ventos</option>
                  <option value="modern" className="bg-white dark:bg-[#1c1c1e]">Moderna</option>
                </select>
              </div>
              <div>
                <FieldLabel>Cor</FieldLabel>
                <input
                  type="color"
                  value={nItem.color || '#0f172a'}
                  onChange={(e) => updateField<NorthArrowLayoutItem>({ color: e.target.value })}
                  className="w-8 h-7 rounded cursor-pointer border border-black/10"
                />
              </div>
            </div>
          </>
        );
      })()}

      {/* Mapa de Situação */}
      {item.type === 'overview-map' && (() => {
        const oItem = item as OverviewMapLayoutItem;
        return (
          <>
            <SectionTitle>Mapa de Situação</SectionTitle>
            <div>
              <FieldLabel>Quadro acompanhado</FieldLabel>
              <select
                value={oItem.targetFrameId || mapFrames[0]?.id || ''}
                onChange={(e) => updateField<OverviewMapLayoutItem>({ targetFrameId: e.target.value })}
                className={selectCls}
              >
                {mapFrames.map(mf => (
                  <option key={mf.id} value={mf.id} className="bg-white dark:bg-[#1c1c1e]">{mf.name}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>Mapa base</FieldLabel>
              <select
                value={oItem.basemap}
                onChange={(e) => updateField<OverviewMapLayoutItem>({ basemap: e.target.value })}
                className={selectCls}
              >
                {BASEMAP_OPTIONS.map(b => (
                  <option key={b.id} value={b.id} className="bg-white dark:bg-[#1c1c1e]">{b.label}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2 items-end">
              <div>
                <FieldLabel>Afast. (zoom)</FieldLabel>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={oItem.zoomOffset}
                  onChange={(e) => updateField<OverviewMapLayoutItem>({ zoomOffset: Math.max(1, Math.min(10, Number(e.target.value) || 4)) })}
                  className={numInputCls}
                />
              </div>
              <div>
                <FieldLabel>Retângulo</FieldLabel>
                <input
                  type="color"
                  value={oItem.extentColor || '#FF3B30'}
                  onChange={(e) => updateField<OverviewMapLayoutItem>({ extentColor: e.target.value })}
                  className="w-8 h-7 rounded cursor-pointer border border-black/10"
                />
              </div>
              <div>
                <FieldLabel>Espess. (px)</FieldLabel>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={oItem.extentWeight ?? 2}
                  onChange={(e) => updateField<OverviewMapLayoutItem>({ extentWeight: Math.max(1, Number(e.target.value) || 2) })}
                  className={numInputCls}
                />
              </div>
            </div>
            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span>Mostrar camadas de contorno</span>
              <input
                type="checkbox"
                checked={oItem.showLayers !== false}
                onChange={(e) => updateField<OverviewMapLayoutItem>({ showLayers: e.target.checked })}
                className="accent-[#007AFF]"
              />
            </label>
          </>
        );
      })()}

      {/* Formas e Moldura */}
      {item.type === 'shape' && (() => {
        const sh = item as ShapeLayoutItem;
        return (
          <>
            <SectionTitle>Forma</SectionTitle>
            <div className="grid grid-cols-3 gap-2 items-end">
              <div>
                <FieldLabel>Preench.</FieldLabel>
                <input
                  type="color"
                  value={sh.fillColor && sh.fillColor.startsWith('#') ? sh.fillColor : '#ffffff'}
                  onChange={(e) => updateField<ShapeLayoutItem>({ fillColor: e.target.value })}
                  className="w-8 h-7 rounded cursor-pointer border border-black/10"
                />
              </div>
              <div>
                <FieldLabel>Traço</FieldLabel>
                <input
                  type="color"
                  value={sh.strokeColor || '#0f172a'}
                  onChange={(e) => updateField<ShapeLayoutItem>({ strokeColor: e.target.value })}
                  className="w-8 h-7 rounded cursor-pointer border border-black/10"
                />
              </div>
              <div>
                <FieldLabel>Espess.</FieldLabel>
                <input
                  type="number"
                  min={0.2}
                  max={5}
                  step={0.1}
                  value={sh.strokeWidthMm}
                  onChange={(e) => updateField<ShapeLayoutItem>({ strokeWidthMm: Math.max(0.2, Number(e.target.value) || 0.5) })}
                  className={numInputCls}
                />
              </div>
            </div>
          </>
        );
      })()}

      {item.type === 'frame' && (() => {
        const fr = item as FrameLayoutItem;
        return (
          <>
            <SectionTitle>Moldura</SectionTitle>
            <div className="grid grid-cols-2 gap-2 items-end">
              <div>
                <FieldLabel>Cor da linha</FieldLabel>
                <input
                  type="color"
                  value={fr.strokeColor || '#0f172a'}
                  onChange={(e) => updateField<FrameLayoutItem>({ strokeColor: e.target.value })}
                  className="w-8 h-7 rounded cursor-pointer border border-black/10"
                />
              </div>
              <div>
                <FieldLabel>Espessura (mm)</FieldLabel>
                <input
                  type="number"
                  min={0.2}
                  max={5}
                  step={0.1}
                  value={fr.strokeWidthMm}
                  onChange={(e) => updateField<FrameLayoutItem>({ strokeWidthMm: Math.max(0.2, Number(e.target.value) || 0.5) })}
                  className={numInputCls}
                />
              </div>
            </div>
            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span>Linha dupla</span>
              <input
                type="checkbox"
                checked={fr.doubleLine}
                onChange={(e) => updateField<FrameLayoutItem>({ doubleLine: e.target.checked })}
                className="accent-[#007AFF]"
              />
            </label>
          </>
        );
      })()}
    </aside>
  );
};
