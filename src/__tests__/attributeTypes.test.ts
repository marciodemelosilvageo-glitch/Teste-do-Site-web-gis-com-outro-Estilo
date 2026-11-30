import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  inferColumnTypes,
  coerceAttributeValue,
  coerceGeoJsonFeatures,
  isCodeColumnKey,
} from '../attributeTypes';

describe('Attribute Type Inference & Coercion', () => {
  test('isCodeColumnKey identifies code and identifier columns', () => {
    assert.equal(isCodeColumnKey('CD_SIT'), true);
    assert.equal(isCodeColumnKey('CD_TIPO'), true);
    assert.equal(isCodeColumnKey('cd_mun'), true);
    assert.equal(isCodeColumnKey('codigo_ibge'), true);
    assert.equal(isCodeColumnKey('CEP'), true);
    assert.equal(isCodeColumnKey('cpf'), true);
    assert.equal(isCodeColumnKey('cnpj'), true);
    assert.equal(isCodeColumnKey('cnes'), true);
    assert.equal(isCodeColumnKey('inep'), true);
    assert.equal(isCodeColumnKey('setor'), true);
    assert.equal(isCodeColumnKey('telefone'), true);
    assert.equal(isCodeColumnKey('fone'), true);
    assert.equal(isCodeColumnKey('matricula'), true);
    assert.equal(isCodeColumnKey('id'), true);
    assert.equal(isCodeColumnKey('populacao'), false);
    assert.equal(isCodeColumnKey('area_ha'), false);
  });

  test('inferColumnTypes classifies integer, real, and text columns across all features', () => {
    const features = [
      {
        type: 'Feature',
        properties: {
          populacao: '1200',
          area_ha: 12.5,
          saldo: '-10',
          misto: '100',
          cep_str: '01310100',
          zero_decimal: '0.75',
          ibge: '2211001',
          longo: '1234567890123456',
          flag: true,
          meta: { a: 1 },
        },
      },
      {
        type: 'Feature',
        properties: {
          populacao: 350,
          area_ha: '4.125',
          saldo: null,
          misto: 'S/N',
          cep_str: '04567000',
          zero_decimal: 0,
          ibge: '2200400',
          longo: '9876543210987654',
          flag: false,
          meta: null,
        },
      },
      {
        type: 'Feature',
        properties: {
          populacao: '',
          area_ha: undefined,
          saldo: 25,
          misto: '200',
          cep_str: '00000001',
          zero_decimal: '1.2',
          ibge: '2201903',
          longo: '1111222233334444',
          flag: true,
          meta: '',
        },
      },
    ];

    const inferred = inferColumnTypes(features);

    assert.deepEqual(inferred.get('populacao'), {
      kind: 'integer',
      maxDecimals: 0,
      maxIntDigits: 4,
      hasNegative: false,
    });
    assert.deepEqual(inferred.get('area_ha'), {
      kind: 'real',
      maxDecimals: 3,
      maxIntDigits: 2,
      hasNegative: false,
    });
    assert.deepEqual(inferred.get('saldo'), {
      kind: 'integer',
      maxDecimals: 0,
      maxIntDigits: 2,
      hasNegative: true,
    });
    assert.deepEqual(inferred.get('zero_decimal'), {
      kind: 'real',
      maxDecimals: 2,
      maxIntDigits: 1,
      hasNegative: false,
    });

    assert.equal(inferred.get('misto')?.kind, 'text');
    assert.equal(inferred.get('cep_str')?.kind, 'text');
    assert.equal(inferred.get('ibge')?.kind, 'text');
    assert.equal(inferred.get('longo')?.kind, 'text');
    assert.equal(inferred.get('flag')?.kind, 'text');
    assert.equal(inferred.get('meta')?.kind, 'text');
  });

  test('inferColumnTypes accepts decimal comma (23,4) as real and rejects mixed text or thousand separators', () => {
    const features = [
      { properties: { valor_br: '1.234,56', medida: '23,4', inteiro: '23', bairro: 'baladao 14' } },
      { properties: { valor_br: '100', medida: '10', inteiro: '532', bairro: 'centro' } },
    ];
    const inferred = inferColumnTypes(features);
    assert.equal(inferred.get('valor_br')?.kind, 'text');
    assert.equal(inferred.get('bairro')?.kind, 'text');
    assert.deepEqual(inferred.get('medida'), {
      kind: 'real',
      maxDecimals: 1,
      maxIntDigits: 2,
      hasNegative: false,
    });
    assert.deepEqual(inferred.get('inteiro'), {
      kind: 'integer',
      maxDecimals: 0,
      maxIntDigits: 3,
      hasNegative: false,
    });
    assert.equal(coerceAttributeValue('23,4', inferred.get('medida')), 23.4);
  });

  test('coerceAttributeValue converts numeric values and preserves nulls/text', () => {
    const intType = { kind: 'integer' as const, maxDecimals: 0, maxIntDigits: 3, hasNegative: false };
    const realType = { kind: 'real' as const, maxDecimals: 2, maxIntDigits: 2, hasNegative: false };
    const textType = { kind: 'text' as const, maxDecimals: 0, maxIntDigits: 0, hasNegative: false };

    assert.equal(coerceAttributeValue('42', intType), 42);
    assert.equal(coerceAttributeValue(42, intType), 42);
    assert.equal(coerceAttributeValue('', intType), null);
    assert.equal(coerceAttributeValue(null, intType), null);
    assert.equal(coerceAttributeValue('12.34', realType), 12.34);
    assert.equal(coerceAttributeValue('0123', textType), '0123');
    assert.equal(coerceAttributeValue({ x: 1 }, textType), '{"x":1}');
  });

  test('coerceGeoJsonFeatures converts numeric strings without mutating source features', () => {
    const original = [
      {
        type: 'Feature',
        properties: { qtd: '15', ibge: '2211001', nome: 'Centro' },
        geometry: { type: 'Point', coordinates: [-42.8, -5.09] },
      },
    ];

    const coerced = coerceGeoJsonFeatures(original);

    assert.equal(coerced[0].properties.qtd, 15);
    assert.equal(coerced[0].properties.ibge, '2211001');
    assert.equal(coerced[0].properties.nome, 'Centro');
    // Original must remain untouched in memory
    assert.equal(original[0].properties.qtd, '15');
  });
});
