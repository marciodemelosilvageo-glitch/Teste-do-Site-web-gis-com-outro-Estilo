export type InferredColumnKind = 'integer' | 'real' | 'text';

export interface InferredColumnType {
  kind: InferredColumnKind;
  maxDecimals: number;
  maxIntDigits: number;
  hasNegative: boolean;
}

const NUMERIC_STRING_REGEX = /^-?\d+([.,]\d+)?$/;

const CODE_KEY_PATTERNS = [
  'cd_',
  'cod',
  'codigo',
  'cep',
  'cpf',
  'cnpj',
  'cnes',
  'inep',
  'ibge',
  'setor',
  'telefone',
  'fone',
  'matricula',
];

/**
 * Checks whether a property key represents an identifier/code column that must remain text.
 */
export function isCodeColumnKey(key: string): boolean {
  const lower = key.trim().toLowerCase();
  if (!lower) return false;
  if (lower === 'id' || lower === 'cd_sit' || lower === 'cd_tipo') return true;
  if (lower.startsWith('id_') || lower.endsWith('_id')) return true;
  return CODE_KEY_PATTERNS.some((pattern) => lower.includes(pattern));
}

function extractFeatureProperties(item: any): Record<string, any> {
  if (!item || typeof item !== 'object') return {};
  if (item.feature && typeof item.feature === 'object' && item.feature.properties) {
    return item.feature.properties;
  }
  if (item.properties && typeof item.properties === 'object') {
    return item.properties;
  }
  return {};
}

function countSignificantDigits(numStr: string): number {
  const withoutSign = numStr.startsWith('-') ? numStr.slice(1) : numStr;
  return withoutSign.replace('.', '').length;
}

function hasLeadingZeroInteger(numStr: string): boolean {
  const unsigned = numStr.startsWith('-') ? numStr.slice(1) : numStr;
  const intPart = unsigned.split('.')[0];
  return intPart.length > 1 && intPart.startsWith('0');
}

function analyzeNumericValue(
  val: unknown
): { isInteger: boolean; intDigits: number; decimals: number; isNegative: boolean } | null {
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return null;
    const str = String(val);
    // Avoid scientific notation losing precision or breaking digit counts
    if (/[eE]/.test(str)) {
      if (Math.abs(val) >= 1e15) return null;
      const fixed = Number.isInteger(val) ? val.toFixed(0) : val.toString();
      if (/[eE]/.test(fixed)) return null;
      return analyzeNumericValue(fixed);
    }
    const isNegative = val < 0;
    const unsigned = isNegative ? str.slice(1) : str;
    const [intPart, decPart = ''] = unsigned.split('.');
    if (countSignificantDigits(str) > 15) return null;
    return {
      isInteger: decPart.length === 0,
      intDigits: intPart.length,
      decimals: decPart.length,
      isNegative,
    };
  }

  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || !NUMERIC_STRING_REGEX.test(trimmed)) return null;
    const normalized = trimmed.replace(',', '.');
    if (hasLeadingZeroInteger(normalized)) return null;
    if (countSignificantDigits(normalized) > 15) return null;

    const isNegative = normalized.startsWith('-');
    const unsigned = isNegative ? normalized.slice(1) : normalized;
    const [intPart, decPart = ''] = unsigned.split('.');
    return {
      isInteger: decPart.length === 0,
      intDigits: intPart.length,
      decimals: decPart.length,
      isNegative,
    };
  }

  return null;
}

/**
 * Infers column types ('integer', 'real', or 'text') across all features.
 * Empty values (null, undefined, "") are ignored; any non-numeric non-empty value forces 'text'.
 */
export function inferColumnTypes(features: any[]): Map<string, InferredColumnType> {
  const result = new Map<string, InferredColumnType>();
  if (!Array.isArray(features) || features.length === 0) return result;

  const allKeys = new Set<string>();
  for (const feat of features) {
    const props = extractFeatureProperties(feat);
    for (const key of Object.keys(props)) {
      allKeys.add(key);
    }
  }

  for (const key of allKeys) {
    if (isCodeColumnKey(key)) {
      result.set(key, { kind: 'text', maxDecimals: 0, maxIntDigits: 0, hasNegative: false });
      continue;
    }

    let hasNonEmpty = false;
    let isText = false;
    let hasDecimal = false;
    let maxDecimals = 0;
    let maxIntDigits = 0;
    let hasNegative = false;

    for (const feat of features) {
      const props = extractFeatureProperties(feat);
      const val = props[key];

      if (val === null || val === undefined || val === '') {
        continue;
      }

      hasNonEmpty = true;

      if (typeof val === 'boolean' || typeof val === 'object') {
        isText = true;
        break;
      }

      const parsed = analyzeNumericValue(val);
      if (!parsed) {
        isText = true;
        break;
      }

      if (!parsed.isInteger) {
        hasDecimal = true;
      }
      if (parsed.decimals > maxDecimals) maxDecimals = parsed.decimals;
      if (parsed.intDigits > maxIntDigits) maxIntDigits = parsed.intDigits;
      if (parsed.isNegative) hasNegative = true;
    }

    if (!hasNonEmpty || isText) {
      result.set(key, { kind: 'text', maxDecimals: 0, maxIntDigits: 0, hasNegative: false });
    } else {
      result.set(key, {
        kind: hasDecimal ? 'real' : 'integer',
        maxDecimals: hasDecimal ? maxDecimals : 0,
        maxIntDigits,
        hasNegative,
      });
    }
  }

  return result;
}

/**
 * Coerces an attribute value according to its inferred column type.
 * Returns null for empty values, Number for numeric columns, JSON for objects, and String for text.
 */
export function coerceAttributeValue(
  val: unknown,
  typeInfo?: InferredColumnType
): number | string | null {
  if (val === null || val === undefined || val === '') {
    return null;
  }

  if (typeof val === 'object') {
    return JSON.stringify(val);
  }

  if (typeInfo && (typeInfo.kind === 'integer' || typeInfo.kind === 'real')) {
    const num = typeof val === 'number' ? val : Number(String(val).trim().replace(',', '.'));
    return Number.isFinite(num) ? num : null;
  }

  return String(val);
}

/**
 * Returns shallow-copied GeoJSON features with numeric string properties coerced to numbers
 * for inferred numeric columns, without mutating the original features in memory.
 */
export function coerceGeoJsonFeatures(features: any[]): any[] {
  if (!Array.isArray(features) || features.length === 0) return features;
  const colTypes = inferColumnTypes(features);

  return features.map((feat) => {
    if (!feat || typeof feat !== 'object') return feat;
    const props = feat.properties;
    if (!props || typeof props !== 'object') return feat;

    let changed = false;
    const nextProps: Record<string, any> = { ...props };
    for (const [key, val] of Object.entries(props)) {
      const info = colTypes.get(key);
      if (info && (info.kind === 'integer' || info.kind === 'real')) {
        if (typeof val === 'string' && val.trim() !== '') {
          const coerced = coerceAttributeValue(val, info);
          if (typeof coerced === 'number') {
            nextProps[key] = coerced;
            changed = true;
          }
        }
      }
    }

    return changed ? { ...feat, properties: nextProps } : feat;
  });
}
