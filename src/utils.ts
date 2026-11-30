import L from 'leaflet';
import { situationMap, typeMap, propertyNames, PRIORITY_KEYS, CODE_KEYS } from './data';
import { inferColumnTypes, coerceAttributeValue, InferredColumnType } from './attributeTypes';

import { escapeSqlLiteral, escapeSqlLikePattern } from './utils/sql';
import { normalizeString, normalizeSearchText, parseAddressForSort, haversineDistanceMeters, formatDistance } from './utils/geodesic';

export { escapeSqlLiteral, escapeSqlLikePattern };
export { normalizeString, normalizeSearchText, parseAddressForSort, haversineDistanceMeters, formatDistance };

// Algoritmo de Levenshtein altamente otimizado (alocação mínima com 2 vetores de tamanho reduzido)
export const levenshteinDistance = (a: string, b: string, maxDistance: number = Infinity): number => {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  // Early-exit: se a diferença de tamanho já for maior que o máximo tolerado
  if (Math.abs(a.length - b.length) > maxDistance) {
    return maxDistance + 1;
  }

  // Garantir que 'b' seja a string mais curta para minimizar uso de memória
  let strA = a;
  let strB = b;
  if (strA.length < strB.length) {
    strA = b;
    strB = a;
  }

  const bLen = strB.length;
  let v0 = new Int32Array(bLen + 1);
  let v1 = new Int32Array(bLen + 1);

  for (let i = 0; i <= bLen; i++) {
    v0[i] = i;
  }

  for (let i = 0; i < strA.length; i++) {
    v1[0] = i + 1;
    let minInRow = v1[0];

    for (let j = 0; j < bLen; j++) {
      const cost = strA[i] === strB[j] ? 0 : 1;
      const val = Math.min(
        v1[j] + 1,      // Inserção
        v0[j + 1] + 1,  // Deleção
        v0[j] + cost    // Substituição
      );
      v1[j + 1] = val;
      if (val < minInRow) {
        minInRow = val;
      }
    }

    if (minInRow > maxDistance) {
      return maxDistance + 1;
    }

    // Troca os buffers
    const tmp = v0;
    v0 = v1;
    v1 = tmp;
  }

  return v0[bLen];
};

// Sanitização de HTML e XML contra injeções e quebras de sintaxe
export const escapeHtml = (s: string | null | undefined): string => {
  if (!s) return '';
  return String(s).replace(/[&<>"'`=\\/]/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
    '`': '&#96;',
    '=': '&#61;',
    '/': '&#47;'
  }[ch] || ch));
};

export const escapeXml = (s: string | null | undefined): string => {
  if (!s) return '';
  return String(s).replace(/[<>&'"]/g, ch => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    "'": '&apos;',
    '"': '&quot;'
  }[ch] || ch));
};

// Sanitizar nome do arquivo para exportação segura
export const sanitizeFilename = (s: string | null | undefined): string => {
  if (!s) return 'export';
  return String(s).replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120);
};

// Traduzir valores codificados (Ex: Situação 1, Tipo do Setor 1) para descrições legíveis
export const getTranslatedValue = (key: string, value: any): string => {
  if (value === null || value === undefined) return '';
  const valStr = String(value).trim();
  
  if (key === 'CD_SIT' && situationMap[valStr]) {
    return `${valStr} - ${situationMap[valStr]}`;
  }
  if (key === 'CD_TIPO' && typeMap[valStr]) {
    return `${valStr} - ${typeMap[valStr]}`;
  }
  
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) {
      return value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 3 });
    }
    return value.toLocaleString('pt-BR');
  }

  if (typeof value === 'string' && !isNaN(Number(value)) && value.includes('.')) {
    const num = Number(value);
    if (!Number.isInteger(num)) {
      return num.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 3 });
    }
  }

  return valStr;
};

// Identifica se uma chave de propriedade é um código técnico, ID ou campo interno que não deve ser exibido
export const isCodeOrSystemProperty = (key: string): boolean => {
  if (!key) return true;
  const rawKey = key.trim();
  const lowKey = rawKey.toLowerCase();
  
  // 1. Chaves de sistema e identificadores técnicos exatos
  const systemExact = [
    'fid', 'ogc_fid', 'id', 'gid', 'objectid', 'cartodb_id', 'geom', 'geometry', '_details',
    'id localidades', 'id_localidades', 'id localidade', 'cod_aisp', 'cod_risp',
    'código único do endereço', 'codigo unico do endereco'
  ];
  if (systemExact.includes(lowKey)) return true;

  // 2. Prefixos de códigos técnicos (CD_*, COD_*, CODIGO_*, CÓDIGO_*)
  const upperKey = rawKey.toUpperCase();
  if (
    upperKey.startsWith('CD_') || 
    upperKey.startsWith('COD_') || 
    upperKey.startsWith('CODIGO_') || 
    upperKey.startsWith('CÓDIGO_')
  ) {
    // CD_SIT e CD_TIPO têm valor descritivo traduzido ("Situação Detalhada", "Tipo do Setor"), mantemos
    if (upperKey === 'CD_SIT' || upperKey === 'CD_TIPO') {
      return false;
    }
    return true;
  }

  // 3. Qualquer chave cujo nome contenha código/geocódigo
  if (
    lowKey.includes('codigo') || 
    lowKey.includes('código') || 
    lowKey.includes('geocodigo') || 
    lowKey.includes('geocódigo')
  ) {
    return true;
  }

  // 4. Se houver um nome amigável registrado em propertyNames
  const label = propertyNames[rawKey];
  if (label) {
    const lowLabel = label.toLowerCase();
    if (
      lowLabel.startsWith('código') || 
      lowLabel.startsWith('codigo') || 
      lowLabel.startsWith('geocódigo') || 
      lowLabel.startsWith('geocodigo') ||
      lowLabel.startsWith('id ') ||
      lowLabel.includes('código do') ||
      lowLabel.includes('codigo do') ||
      lowLabel.includes('código da') ||
      lowLabel.includes('codigo da') ||
      lowLabel.includes('código de') ||
      lowLabel.includes('codigo de')
    ) {
      return true;
    }
  }

  return false;
};

// Formatar textos de MAIÚSCULO para Title Case (Ex: "CACIMBA DE CIMA" -> "Cacimba de Cima")
export const toTitleCase = (str: string | null | undefined): string => {
  if (!str) return '';
  const text = String(str).trim();
  if (!text) return '';

  // Se for código numérico ou sigla curta em maiúsculas (ex: "PI", "AISP", "RISP", "UF", "IBGE")
  if (/^\d+$/.test(text) || /^[A-Z]{1,4}$/.test(text)) {
    return text;
  }

  // Preposições, artigos e conjunções que devem permanecer em minúsculo
  const lowerExceptions = new Set([
    'de', 'do', 'da', 'dos', 'das', 'e', 'em', 'no', 'na', 'nos', 'nas', 
    'a', 'o', 'as', 'os', 'com', 'por', 'para', 'se', 'ou', 'até'
  ]);

  // Se o texto estiver totalmente em MAIÚSCULAS
  const isAllUpper = text === text.toUpperCase() && /[A-Z]/.test(text);
  const targetText = isAllUpper ? text.toLowerCase() : text;

  // Split por espaços, hífens ou barras mantendo os delimitadores
  const parts = targetText.split(/(\s+|-|\/)/);
  let wordCount = 0;

  return parts.map((part) => {
    if (/^(\s+|-|\/)$/.test(part) || !part) {
      return part;
    }

    wordCount++;

    // Preposição no meio da frase/nome
    if (wordCount > 1 && lowerExceptions.has(part.toLowerCase())) {
      return part.toLowerCase();
    }

    // Capitaliza a primeira letra
    return part.charAt(0).toUpperCase() + part.slice(1);
  }).join('');
};

// Mapeamento específico por nome de camada para garantir a propriedade principal correta
const LAYER_PRIMARY_PROPS: Record<string, string[]> = {
  'Municipios': ['NM_MUN', 'Nome do município', 'Nome do municipio', 'MUNICIPIO', 'Municipio', 'municipio', 'NM_MUNICIP', 'Nome', 'nome'],
  'Bairros': ['NM_BAIRRO', 'Nome do bairro', 'Bairro', 'bairro', 'BAIRRO', 'Nome'],
  'Favelas e Comunidades': ['NM_FCU', 'Favela', 'favela', 'Nome da favela', 'Nome', 'nome'],
  'Localidades (Piauí)': ['Localidade', 'NM_LOCALIDA', 'NM_LOCALIDADE', 'Nome_Localidade', 'Nome', 'nome'],
  'Núcleos Urbanos': ['NM_NU', 'Núcleo Urbano', 'nucleo urbano', 'Nome', 'nome'],
  'Aglomerados Rurais': ['NM_AGLOM', 'Aglomerado', 'aglomerado', 'Nome', 'nome'],
  'Comunidades Rurais de Teresina': ['Nome', 'nome'],
  'Áreas de Desenvolvimento': ['Area de desenvolvimento', 'Área de desenvolvimento', 'Nome', 'nome'],
  'AISP': ['Aisp', 'AISP', 'aisp', 'Nome'],
  'RISP': ['Risp', 'RISP', 'risp', 'Nome']
};

// Identificar dinamicamente o nome da feição por prioridade de chaves de texto e camada
export const getIdentifier = (props: Record<string, any> | undefined, layerName?: string): string => {
  if (!props) return 'Item';

  // 1. Se foi informada a camada, prioriza as colunas específicas dela
  if (layerName && LAYER_PRIMARY_PROPS[layerName]) {
    for (const k of LAYER_PRIMARY_PROPS[layerName]) {
      if (props[k] != null && String(props[k]).trim() !== '') {
        return toTitleCase(String(props[k]));
      }
    }
  }

  // 2. Chaves prioritárias globais
  for (const k of PRIORITY_KEYS) {
    if (props[k] != null && String(props[k]).trim() !== '') {
      return toTitleCase(String(props[k]));
    }
  }
  for (const k of CODE_KEYS) {
    if (props[k] != null && String(props[k]).trim() !== '') {
      return getTranslatedValue(k, props[k]);
    }
  }
  return 'Item Territorial';
};

// Calcular centro geográfico de um polígono/ponto
export const getFeatureCenter = (layer: L.Layer | null | undefined): L.LatLng | null => {
  if (!layer) return null;
  try {
    if (typeof (layer as any).getBounds === 'function') {
      const bounds = (layer as any).getBounds();
      if (bounds && bounds.isValid()) {
        return bounds.getCenter();
      }
    } else if (typeof (layer as any).getLatLng === 'function') {
      return (layer as any).getLatLng();
    }
  } catch (e) {
    console.warn('Erro ao obter centroide da feição:', e);
  }
  return null;
};

export type GeometryKind = 'point' | 'polygon' | 'mixed' | 'none';

export const LAYER_GEOMETRY_KINDS: Record<string, 'point' | 'polygon'> = {
  "Municipios": "polygon",
  "Bairros": "polygon",
  "AISP": "polygon",
  "Aglomerados Rurais": "polygon",
  "Áreas de Desenvolvimento": "polygon",
  "Comunidades Rurais de Teresina": "polygon",
  "Favelas e Comunidades": "polygon",
  "Localidades (Piauí)": "point",
  "Núcleos Urbanos": "polygon",
  "RISP": "polygon",
  "Endereços plotados": "point"
};

/**
 * Detecta o tipo de geometria predominante no conjunto de feições:
 * 'point': apenas pontos;
 * 'polygon': apenas polígonos/multipolígonos;
 * 'mixed': geometrias mistas ou de outros tipos;
 * 'none': vazio.
 */
export const getGeometryKind = (features: any[]): GeometryKind => {
  if (!features || features.length === 0) return 'none';
  let hasPoint = false;
  let hasPolygon = false;
  let hasOther = false;

  for (const f of features) {
    let geomType = '';
    if (f?.geometry?.type) {
      geomType = f.geometry.type;
    } else if (f?.layer?.feature?.geometry?.type) {
      geomType = f.layer.feature.geometry.type;
    } else if (typeof f?.layer?.toGeoJSON === 'function') {
      geomType = f.layer.toGeoJSON()?.geometry?.type || '';
    } else if (f?.feature?.geometry?.type) {
      geomType = f.feature.geometry.type;
    } else if (f?.id && String(f.id).startsWith('plot-')) {
      geomType = 'Point';
    } else if (f?.sourceName && LAYER_GEOMETRY_KINDS[f.sourceName]) {
      geomType = LAYER_GEOMETRY_KINDS[f.sourceName] === 'point' ? 'Point' : 'Polygon';
    }

    const t = geomType.toLowerCase();
    if (t === 'point' || t === 'multipoint') {
      hasPoint = true;
    } else if (t === 'polygon' || t === 'multipolygon') {
      hasPolygon = true;
    } else if (t) {
      hasOther = true;
    }
  }

  if (hasPoint && !hasPolygon && !hasOther) return 'point';
  if (hasPolygon && !hasPoint && !hasOther) return 'polygon';
  if ((hasPoint && hasPolygon) || hasOther) return 'mixed';
  return 'none';
};

// Download de Blob no navegador
export const downloadBlob = (filename: string, blob: Blob): void => {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 2000);
};

// Download de arquivos com suporte a UTF-8 BOM, Blob e binários Uint8Array
export const downloadFile = (filename: string, content: string | Blob | Uint8Array, mimeType: string): void => {
  const blob = content instanceof Blob ? content : new Blob([content as any], { type: mimeType });
  downloadBlob(filename, blob);
};

// Exportar feições selecionadas para formato CSV compatível com Excel (com UTF-8 BOM)
export const exportSelectionToCSV = (filename: string, features: any[]): void => {
  if (!features || features.length === 0) {
    return;
  }
  const allKeys = new Set<string>();
  features.forEach(layer => {
    const props = layer?.feature?.properties || {};
    Object.keys(props).forEach(k => {
      const low = k.toLowerCase();
      if (low !== 'fid' && low !== 'id' && low !== 'geom' && low !== '_details') {
        allKeys.add(k);
      }
    });
  });

  const keys = Array.from(allKeys).sort();
  const headers = keys.map(k => `"${(propertyNames[k] || k).replace(/"/g, '""')}"`);
  
  // Adiciona o prefixo UTF-8 BOM (\uFEFF) para garantir abertura correta no Excel no Windows
  let csv = '\uFEFF' + headers.join(',') + '\r\n';

  features.forEach(layer => {
    const props = layer?.feature?.properties || {};
    const row = keys.map(k => {
      let v = props[k];
      if (k === 'CD_SIT' || k === 'CD_TIPO') {
        v = getTranslatedValue(k, v);
      }
      const s = (v != null) ? String(v) : '';
      return `"${s.replace(/"/g, '""')}"`;
    });
    csv += row.join(',') + '\r\n';
  });

  downloadFile(filename, csv, 'text/csv;charset=utf-8');
};

// Converter coordenadas de polígono para string KML
const coordsToStr = (coords: any[]): string => {
  if (!Array.isArray(coords)) return '';
  return coords.map(c => `${c[0]},${c[1]},0`).join(' ');
};

const polygonToKml = (coords: any[][]): string => {
  if (!Array.isArray(coords) || coords.length === 0) return '';
  let kml = `        <Polygon>\n          <outerBoundaryIs>\n            <LinearRing>\n              <coordinates>${coordsToStr(coords[0])}</coordinates>\n            </LinearRing>\n          </outerBoundaryIs>\n`;
  for (let i = 1; i < coords.length; i++) {
    kml += `          <innerBoundaryIs>\n            <LinearRing>\n              <coordinates>${coordsToStr(coords[i])}</coordinates>\n            </LinearRing>\n          </innerBoundaryIs>\n`;
  }
  kml += `        </Polygon>\n`;
  return kml;
};

interface KmlSchemaContext {
  schemaId: string;
  colTypes: Map<string, InferredColumnType>;
}

// Converter feição GeoJSON para Placemark KML
export const featureToKMLPlacemark = (feature: any, schemaContext?: KmlSchemaContext): string => {
  if (!feature) return '';
  const props = feature.properties || {};
  const geom = feature.geometry || {};
  const name = getIdentifier(props);

  let xml = `    <Placemark>\n      <name>${escapeXml(String(name))}</name>\n      <ExtendedData>\n`;
  if (schemaContext) {
    xml += `        <SchemaData schemaUrl="#${escapeXml(schemaContext.schemaId)}">\n`;
    for (const key in props) {
      const low = key.toLowerCase();
      if (low === 'fid' || low === 'id' || low === 'geom' || low === '_details') continue;
      let v = props[key];
      if (key === 'CD_SIT' || key === 'CD_TIPO') {
        v = getTranslatedValue(key, v);
      }
      if (v === null || v === undefined || v === '') continue;
      const typeInfo = schemaContext.colTypes.get(key);
      const coerced = coerceAttributeValue(v, typeInfo);
      if (coerced === null) continue;
      const display = propertyNames[key] || key;
      xml += `          <SimpleData name="${escapeXml(String(display))}">${escapeXml(String(coerced))}</SimpleData>\n`;
    }
    xml += '        </SchemaData>\n';
  } else {
    for (const key in props) {
      const low = key.toLowerCase();
      if (low === 'fid' || low === 'id' || low === 'geom' || low === '_details') continue;
      let v = props[key];
      if (key === 'CD_SIT' || key === 'CD_TIPO') {
        v = getTranslatedValue(key, v);
      }
      const display = propertyNames[key] || key;
      xml += `        <Data name="${escapeXml(String(display))}"><value>${escapeXml(String(v))}</value></Data>\n`;
    }
  }
  xml += '      </ExtendedData>\n';

  if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
    xml += polygonToKml(geom.coordinates);
  } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    xml += '      <MultiGeometry>\n';
    geom.coordinates.forEach((p: any) => {
      xml += polygonToKml(p);
    });
    xml += '      </MultiGeometry>\n';
  } else if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
    xml += `      <LineString>\n        <coordinates>${coordsToStr(geom.coordinates)}</coordinates>\n      </LineString>\n`;
  } else if (geom.type === 'MultiLineString' && Array.isArray(geom.coordinates)) {
    xml += '      <MultiGeometry>\n';
    geom.coordinates.forEach((line: any) => {
      xml += `        <LineString>\n          <coordinates>${coordsToStr(line)}</coordinates>\n        </LineString>\n`;
    });
    xml += '      </MultiGeometry>\n';
  } else if (geom.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
    xml += `      <Point>\n        <coordinates>${geom.coordinates[0]},${geom.coordinates[1]},0</coordinates>\n      </Point>\n`;
  } else if (geom.type === 'MultiPoint' && Array.isArray(geom.coordinates)) {
    xml += '      <MultiGeometry>\n';
    geom.coordinates.forEach((pt: any) => {
      xml += `        <Point>\n          <coordinates>${pt[0]},${pt[1]},0</coordinates>\n        </Point>\n`;
    });
    xml += '      </MultiGeometry>\n';
  }

  xml += '    </Placemark>';
  return xml;
};

export const buildKmlDocument = (rawFeatures: any[]): string => {
  const normalizedFeatures: any[] = [];
  rawFeatures.forEach(layer => {
    const feat = layer?.feature || (typeof layer?.toGeoJSON === 'function' ? layer.toGeoJSON() : (layer?.geometry ? layer : null));
    if (feat) {
      normalizedFeatures.push(feat);
    }
  });

  const colTypes = inferColumnTypes(normalizedFeatures);
  const schemaFields = new Map<string, 'int' | 'double' | 'string'>();

  normalizedFeatures.forEach(feat => {
    const props = feat.properties || {};
    for (const key in props) {
      const low = key.toLowerCase();
      if (low === 'fid' || low === 'id' || low === 'geom' || low === '_details') continue;
      const display = String(propertyNames[key] || key);
      if (!schemaFields.has(display)) {
        const info = colTypes.get(key);
        const kmlType: 'int' | 'double' | 'string' =
          info?.kind === 'integer' ? 'int' : info?.kind === 'real' ? 'double' : 'string';
        schemaFields.set(display, kmlType);
      }
    }
  });

  let schemaXml = '';
  if (schemaFields.size > 0) {
    schemaXml = '    <Schema name="layer_schema" id="layer_schema">\n';
    schemaFields.forEach((kmlType, fieldName) => {
      schemaXml += `      <SimpleField type="${kmlType}" name="${escapeXml(fieldName)}"/>\n`;
    });
    schemaXml += '    </Schema>\n';
  }

  const schemaContext: KmlSchemaContext = { schemaId: 'layer_schema', colTypes };
  let placemarks = '';
  normalizedFeatures.forEach(feat => {
    placemarks += featureToKMLPlacemark(feat, schemaContext) + '\n';
  });

  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n  <Document>\n${schemaXml}${placemarks}  </Document>\n</kml>`;
};

// Exportar feições selecionadas para formato KML do Google Earth
export const exportSelectionToKML = (filename: string, features: any[]): void => {
  if (!features || features.length === 0) {
    return;
  }
  const fullKML = buildKmlDocument(features);
  downloadFile(filename, fullKML, 'application/vnd.google-earth.kml+xml');
};

export function patchMeasureControl() {
  if (typeof L !== 'undefined' && L.Icon && L.Icon.Default) {
    delete (L.Icon.Default.prototype as any)._getIconUrl;
    L.Icon.Default.mergeOptions({
      iconUrl: '/marker-icon.png',
      iconRetinaUrl: '/marker-icon-2x.png',
      shadowUrl: '/marker-shadow.png',
      imagePath: '/',
    });
  }

  if (L.Control && (L.Control as any).Measure) {
    const MeasureControl = (L.Control as any).Measure;
    
    if (!MeasureControl.prototype._patchedForHistory) {
      MeasureControl.prototype._patchedForHistory = true;
      
      const originalHandleMeasureClick = MeasureControl.prototype._handleMeasureClick;
      MeasureControl.prototype._handleMeasureClick = function(evt: any) {
        if (typeof originalHandleMeasureClick === 'function') {
          originalHandleMeasureClick.call(this, evt);
        }
        if (this._map) {
          this._map.fire('measurechange', { latlngs: Array.isArray(this._latlngs) ? [...this._latlngs] : [] });
        }
      };

      const originalExpand = MeasureControl.prototype._expand;
      MeasureControl.prototype._expand = function() {
        if (this._container) {
          this._container.classList.add('leaflet-control-measure-expanded');
        }
        if (typeof originalExpand === 'function') {
          originalExpand.call(this);
        }
      };

      const originalCollapse = MeasureControl.prototype._collapse;
      MeasureControl.prototype._collapse = function() {
        if (this._container && !this._locked) {
          this._container.classList.remove('leaflet-control-measure-expanded');
        }
        if (typeof originalCollapse === 'function') {
          originalCollapse.call(this);
        }
      };

      const originalFinishMeasure = MeasureControl.prototype._finishMeasure;
      MeasureControl.prototype._finishMeasure = function() {
        if (this._container) {
          this._container.classList.remove('leaflet-control-measure-expanded');
        }
        if (typeof originalFinishMeasure === 'function') {
          originalFinishMeasure.call(this);
        }
      };

      // Patch para _handleMeasureDoubleClick que cria a feição permanente e abre o popup
      const originalDblClick = MeasureControl.prototype._handleMeasureDoubleClick;
      MeasureControl.prototype._handleMeasureDoubleClick = function() {
        if (this._latlngs && this._latlngs.length >= 1) {
          if (typeof originalDblClick === 'function') {
            originalDblClick.call(this);
          }
        } else {
          if (typeof this._finishMeasure === 'function') {
            this._finishMeasure();
          }
        }
      };

      // Centraliza e dimensiona o marcador de captura para cobrir 100% da tela sem causar rolagem (pan) no mapa
      MeasureControl.prototype._setCaptureMarkerIcon = function() {
        if (!this._map || !this._captureMarker) return;
        const size = this._map.getSize().multiplyBy(2);
        this._captureMarker.setIcon(
          L.divIcon({
            className: 'leaflet-measure-capture-marker',
            iconSize: size,
            iconAnchor: [size.x / 2, size.y / 2]
          })
        );
      };

      const originalStartMeasure = MeasureControl.prototype._startMeasure;
      MeasureControl.prototype._startMeasure = function() {
        if (this._container) {
          this._container.classList.add('leaflet-control-measure-expanded');
        }

        // Intercepta a criação do marcador invisível de captura durante o _startMeasure
        // para fornecer um DivIcon transparente imediatamente e evitar requisições 404 de marker-icon.png
        const origMarker = L.marker;
        let captureCreated = false;
        (L as any).marker = function(latlng: any, options: any) {
          if (!captureCreated) {
            captureCreated = true;
            return origMarker(latlng, {
              ...options,
              icon: L.divIcon({
                className: 'leaflet-measure-capture-marker',
                iconSize: [0, 0]
              })
            });
          }
          return origMarker(latlng, options);
        };

        try {
          originalStartMeasure.call(this);
        } finally {
          (L as any).marker = origMarker;
        }

        // Remove tabindex para evitar rolagem da página ao clicar no marcador invisível
        if (this._captureMarker) {
          const el = this._captureMarker.getElement ? this._captureMarker.getElement() : null;
          if (el) {
            el.removeAttribute('tabindex');
          }
        }

        this._map.fire('measurechange', { latlngs: [] });
      };
      
      const originalClearMeasure = MeasureControl.prototype._clearMeasure;
      MeasureControl.prototype._clearMeasure = function() {
        if (this._container) {
          this._container.classList.remove('leaflet-control-measure-expanded');
        }
        originalClearMeasure.call(this);
        this._map.fire('measurechange', { latlngs: null });
      };

      MeasureControl.prototype.removePoint = function(index: number) {
        if (!this._latlngs || index < 0 || index >= this._latlngs.length) return;
        this._latlngs.splice(index, 1);
        
        if (this._measureArea) {
          this._layer.removeLayer(this._measureArea);
          this._measureArea = null;
        }
        if (this._measureBoundary) {
          this._layer.removeLayer(this._measureBoundary);
          this._measureBoundary = null;
        }
        this._measureVertexes.clearLayers();
        
        if (this._latlngs.length > 0) {
          this._addMeasureArea(this._latlngs);
          this._addMeasureBoundary(this._latlngs);
          
          const vertexSymbol = this._symbols.getSymbol('measureVertex');
          for (let i = 0; i < this._latlngs.length; i++) {
             this._addNewVertex(this._latlngs[i]);
          }
          const layers = this._measureVertexes.getLayers();
          for (let i = 0; i < layers.length - 1; i++) {
             layers[i].setStyle(vertexSymbol);
             if (layers[i]._path) layers[i]._path.setAttribute('class', vertexSymbol.className);
          }
          
          if (this._measureBoundary) this._measureBoundary.bringToFront();
          this._measureVertexes.bringToFront();
          
          this._updateResults();
          this._updateMeasureStartedWithPoints();
        } else {
          this._updateMeasureStartedNoPoints();
          this._resultsModel = null;
          this.$results.innerHTML = '';
        }
        
        this._map.fire('measurechange', { latlngs: [...this._latlngs] });
      };
    }
  }
}

// Área geodésica em metros quadrados de um polígono em WGS84
export const calculateGeodesicAreaMeters = (latlngs: Array<{ lat: number; lng: number }>): number => {
  if (!latlngs || latlngs.length < 3) return 0;
  const RADIUS = 6378137;
  let area = 0;
  const len = latlngs.length;
  const rad = Math.PI / 180;
  for (let i = 0; i < len; i++) {
    const p1 = latlngs[i];
    const p2 = latlngs[(i + 1) % len];
    area += (p2.lng - p1.lng) * rad * (2 + Math.sin(p1.lat * rad) + Math.sin(p2.lat * rad));
  }
  return Math.abs((area * RADIUS * RADIUS) / 2.0);
};

// Formatar área em m² ou hectares legíveis estilo Apple
export const formatArea = (sqMeters: number): { formatted: string; secondary?: string } => {
  if (sqMeters === 0) return { formatted: '—' };
  if (sqMeters >= 10000) {
    const ha = sqMeters / 10000;
    return {
      formatted: `${ha.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ha`,
      secondary: `${Math.round(sqMeters).toLocaleString('pt-BR')} m²`
    };
  }
  return {
    formatted: `${sqMeters.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m²`,
    secondary: sqMeters >= 1000 ? `${(sqMeters / 10000).toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} ha` : undefined
  };
};

/**
 * Verifica se uma feição é um polígono territorial elegível para busca temática de endereços CNEFE.
 * Exclui localidades pontuais, pontos de plotagem GPS/endereços, medições e comunidades rurais.
 */
export const isEligiblePolygonFeature = (f: any): boolean => {
  if (!f) return false;
  if (typeof f.id === 'string' && f.id.startsWith('plot-')) return false;
  const src = normalizeString(f.sourceName || '');
  if (
    src.includes('localidade') ||
    src.includes('comunidades rurais') ||
    src.includes('comunidade rural') ||
    src.includes('enderecos plotados') ||
    src.includes('medicao')
  ) {
    return false;
  }
  const props = f.properties || {};
  if (
    props.id_Localidades != null ||
    props.id_localidades != null ||
    (props.Localidade && !props.NM_BAIRRO && !props.NM_MUN)
  ) {
    return false;
  }
  return true;
};

export interface HomogeneousLayerResult {
  sameLayer: boolean;
  layerName: string;
  eligibleFeatures: any[];
}

/**
 * Avalia se o conjunto de feições selecionadas pertence homogeneamente à mesma camada poligonal.
 */
export const getHomogeneousLayerSelection = (selectedFeatures: any[]): HomogeneousLayerResult => {
  if (!selectedFeatures || selectedFeatures.length === 0) {
    return { sameLayer: false, layerName: '', eligibleFeatures: [] };
  }

  const eligibleFeatures = selectedFeatures.filter(isEligiblePolygonFeature);
  if (eligibleFeatures.length === 0 || eligibleFeatures.length !== selectedFeatures.length) {
    return { sameLayer: false, layerName: '', eligibleFeatures };
  }

  const firstNormSource = normalizeString(eligibleFeatures[0].sourceName || '');
  if (!firstNormSource) {
    return { sameLayer: false, layerName: '', eligibleFeatures };
  }

  const allSame = eligibleFeatures.every(f => normalizeString(f.sourceName || '') === firstNormSource);

  return {
    sameLayer: allSame,
    layerName: allSame ? (eligibleFeatures[0].sourceName || '') : '',
    eligibleFeatures
  };
};

export interface UserPosition {
  latitude: number;
  longitude: number;
  accuracy?: number;
  timestamp?: number;
}

export interface GeolocationResult {
  latitude: number;
  longitude: number;
  accuracy: number;
}

let inMemoryUserPosition: UserPosition | null = null;

export const setLastKnownUserPosition = (pos: UserPosition | null) => {
  inMemoryUserPosition = pos;
  if (typeof window !== 'undefined' && pos) {
    try {
      sessionStorage.setItem('webgis_user_position', JSON.stringify(pos));
    } catch {}
  }
};

export const getLastKnownUserPosition = (): UserPosition | null => {
  if (inMemoryUserPosition) {
    const age = Date.now() - (inMemoryUserPosition.timestamp || 0);
    // Válido por até 10 minutos
    if (age < 10 * 60 * 1000) {
      return inMemoryUserPosition;
    }
  }
  if (typeof window !== 'undefined') {
    try {
      const stored = sessionStorage.getItem('webgis_user_position');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') {
          const age = Date.now() - (parsed.timestamp || 0);
          if (age < 10 * 60 * 1000) {
            inMemoryUserPosition = parsed;
            return parsed;
          }
        }
      }
    } catch {}
  }
  return null;
};

/**
 * Obtém a posição geográfica do usuário de forma robusta e otimizada:
 * (a) Usa imediatamente uma posição recente se já conhecida pelo mapa ou cache (0 ms);
 * (b) 1ª tentativa com enableHighAccuracy: false, timeout: 8s, maximumAge: 5min (rápida em PCs/Wi-Fi);
 * (c) Se falhar por timeout ou indisponibilidade, 2ª tentativa com enableHighAccuracy: true e timeout: 15s;
 * (d) Rejeita imediatamente em caso de permissão negada (código 1).
 */
export const getUserPosition = async (fallbackKnown?: UserPosition | null): Promise<GeolocationResult> => {
  // (a) Posição recente conhecida
  const known = fallbackKnown || getLastKnownUserPosition();
  if (known && isFinite(known.latitude) && isFinite(known.longitude)) {
    return {
      latitude: known.latitude,
      longitude: known.longitude,
      accuracy: known.accuracy || 100
    };
  }

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    const err = new Error('Geolocalização não é suportada por este dispositivo.');
    (err as any).code = 0;
    throw err;
  }

  const queryGeolocation = (options: PositionOptions): Promise<GeolocationResult> => {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const result: GeolocationResult = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy
          };
          setLastKnownUserPosition({
            ...result,
            timestamp: Date.now()
          });
          resolve(result);
        },
        (err) => reject(err),
        options
      );
    });
  };

  // (b) 1ª tentativa: baixa precisão (rápida, IP/Wi-Fi/Rede), timeout 8s, cache 5 minutos
  try {
    return await queryGeolocation({
      enableHighAccuracy: false,
      timeout: 8000,
      maximumAge: 300000
    });
  } catch (err: any) {
    // Permissão negada explicitamente pelo usuário: não repetir
    if (err && err.code === 1) {
      throw err;
    }

    // (c) 2ª tentativa: se falhar por timeout (3) ou indisponível (2), tentar com alta precisão e 15s
    try {
      return await queryGeolocation({
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 60000
      });
    } catch (secondErr: any) {
      // (d) Rejeita se ambas as tentativas falharem
      throw secondErr;
    }
  }
};

export interface VisibleMapInsets {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export interface VisibleMapInsetsOptions {
  willOpenDetails?: boolean;
  isDetailsOpen?: boolean;
  isSidebarCollapsed?: boolean;
  isCnefeOpen?: boolean;
  isCnefeExpanded?: boolean;
  isCnefeMaximized?: boolean;
  isPrintMode?: boolean;
}

/**
 * Calcula os recuos em pixels ({ top, left, right, bottom }) da área visível do mapa no desktop,
 * considerando barra lateral, painel de detalhes (390px), barra inferior CNEFE e controles à direita.
 */
export const getVisibleMapInsets = (options: VisibleMapInsetsOptions = {}): VisibleMapInsets => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { top: 20, left: 20, right: 20, bottom: 20 };
  }

  let sidebarWidth = 0;
  if (!options.isPrintMode) {
    if (options.isSidebarCollapsed !== undefined) {
      sidebarWidth = options.isSidebarCollapsed ? 68 : 215;
    } else {
      const container = document.querySelector('[style*="--sidebar-width"]') as HTMLElement | null;
      const cssSidebar = container ? parseFloat(getComputedStyle(container).getPropertyValue('--sidebar-width')) : NaN;
      sidebarWidth = !isNaN(cssSidebar) && cssSidebar > 0 ? cssSidebar : 215;
    }
  }

  let detailsWidth = 0;
  if (options.willOpenDetails || options.isDetailsOpen) {
    detailsWidth = 390 + 12;
  } else if (options.willOpenDetails === undefined && options.isDetailsOpen === undefined) {
    const secondaryPanel = document.querySelector('aside .w-\\[390px\\]') as HTMLElement | null;
    if (secondaryPanel && secondaryPanel.getBoundingClientRect().width > 0) {
      detailsWidth = secondaryPanel.getBoundingClientRect().width + 12;
    }
  }

  const controlsEl = document.getElementById('custom-map-controls');
  const controlsWidth = controlsEl ? controlsEl.getBoundingClientRect().width : 60;

  let bottomInset = 0;
  if (options.isCnefeOpen === false) {
    bottomInset = 0;
  } else if (options.isCnefeOpen === true) {
    if (!options.isCnefeExpanded) {
      bottomInset = 46;
    } else if (options.isCnefeMaximized) {
      bottomInset = Math.round(window.innerHeight * 0.85);
    } else {
      const cssBottom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cnefe-bottom-height'));
      bottomInset = !isNaN(cssBottom) && cssBottom > 46 ? cssBottom : Math.round(window.innerHeight * 0.46);
    }
  } else {
    const cssBottom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cnefe-bottom-height'));
    bottomInset = !isNaN(cssBottom) && cssBottom > 0 ? cssBottom : 0;
  }

  return {
    top: 20,
    left: Math.round(sidebarWidth + detailsWidth + 16),
    right: Math.round((controlsWidth > 0 ? controlsWidth : 60) + 20),
    bottom: Math.round(bottomInset),
  };
};

/**
 * Centraliza um ponto (lat, lng) no centro geométrico da área visível do mapa no desktop,
 * compensando os recuos dos painéis sem alterar o nível de zoom desejado.
 */
export const centerMapPointWithInsets = (
  map: L.Map,
  lat: number,
  lng: number,
  zoom: number,
  insets: VisibleMapInsets
): void => {
  const pt = map.project([lat, lng], zoom);
  const offsetX = (insets.left - insets.right) / 2;
  const offsetY = (insets.top - insets.bottom) / 2;
  const adjustedLatLng = map.unproject(L.point(pt.x - offsetX, pt.y - offsetY), zoom);
  map.setView(adjustedLatLng, zoom);
};



