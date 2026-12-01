import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialMapFrame,
  formatDegreeCoord,
  latLngToUtm,
  pickNiceDegreeInterval,
  pickNiceMeterInterval,
  reflowItemsForPageChange,
  utmToLatLng,
} from '../components/layout/cartographyUtils';
import {
  rehydrateDraftWithSnapshot,
  stripDraftForStorage,
} from '../components/layout/layoutDraftStorage';
import { LayoutDraft, LayoutItem, MainMapSnapshot, PageConfig } from '../components/layout/types';

const SAMPLE_SNAPSHOT: MainMapSnapshot = {
  center: [-5.09, -42.8],
  zoom: 12,
  basemap: 'apple',
  layers: [],
  capturedAt: 0,
};

describe('Layout Composer Phase A Utilities', () => {
  test('createInitialMapFrame computes frame size from paper dimensions and margins', () => {
    const portraitA4: PageConfig = {
      preset: 'A4',
      orientation: 'portrait',
      customWidthMm: 210,
      customHeightMm: 297,
      margins: { top: 12, right: 10, bottom: 15, left: 10 },
    };

    const frame = createInitialMapFrame(portraitA4, SAMPLE_SNAPSHOT);
    assert.equal(frame.xMm, 10);
    assert.equal(frame.yMm, 12);
    assert.equal(frame.widthMm, 190);
    assert.equal(frame.heightMm, 270);
  });

  test('reflowItemsForPageChange stretches map-frame proportionally and anchors corner items', () => {
    const landscapeA4: PageConfig = {
      preset: 'A4',
      orientation: 'landscape',
      customWidthMm: 210,
      customHeightMm: 297,
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
    };
    const portraitA4: PageConfig = {
      ...landscapeA4,
      orientation: 'portrait',
    };

    const mapFrame = createInitialMapFrame(landscapeA4, SAMPLE_SNAPSHOT);
    const legend: LayoutItem = {
      id: 'legend-1',
      type: 'legend',
      name: 'Legenda',
      xMm: 297 - 10 - 60 - 4, // 4mm from right margin
      yMm: 10 + 6, // 6mm from top margin
      widthMm: 60,
      heightMm: 50,
      rotationDeg: 0,
      opacity: 1,
      visible: true,
      locked: false,
      zIndex: 2,
      title: 'Legenda',
      columns: 1,
      fontSizePt: 9,
      color: '#0f172a',
      customLabels: {},
    };

    const reflowed = reflowItemsForPageChange([mapFrame, legend], landscapeA4, portraitA4);
    const nextMap = reflowed[0];
    const nextLegend = reflowed[1];

    // Map frame fills portrait content area (190 x 277)
    assert.equal(nextMap.widthMm, 190);
    assert.equal(nextMap.heightMm, 277);

    // Legend keeps size and stays 4mm from new right margin and 6mm from top margin
    assert.equal(nextLegend.widthMm, 60);
    assert.equal(nextLegend.heightMm, 50);
    assert.equal(nextLegend.xMm, 210 - 10 - 60 - 4);
    assert.equal(nextLegend.yMm, 16);
  });
});

describe('Layout Composer Phase B Cartography Utilities', () => {
  test('utmToLatLng round-trips Teresina coordinates accurately', () => {
    const lat = -5.0892;
    const lng = -42.8016;
    const utm = latLngToUtm(lat, lng);
    const back = utmToLatLng(utm.easting, utm.northing, utm.zone, utm.hemisphere);

    assert.equal(utm.zone, 23);
    assert.equal(utm.hemisphere, 'S');
    assert.ok(Math.abs(back.lat - lat) < 0.0001);
    assert.ok(Math.abs(back.lng - lng) < 0.0001);
  });

  test('pickNiceDegreeInterval and pickNiceMeterInterval yield 3 to 6 divisions', () => {
    const degStep = pickNiceDegreeInterval(0.45);
    const degDivs = 0.45 / degStep;
    assert.ok(degDivs >= 3 && degDivs <= 6.5);

    const meterStep = pickNiceMeterInterval(18000);
    const meterDivs = 18000 / meterStep;
    assert.ok(meterDivs >= 3 && meterDivs <= 6.5);
  });

  test('formatDegreeCoord formats decimal and DMS coordinates', () => {
    assert.equal(formatDegreeCoord(-5.09, 'lat', 'decimal', 0.05), '5.090°S');
    assert.equal(formatDegreeCoord(-42.8, 'lng', 'dms', 0.05), '42°48\'00"W');
  });
});

describe('Layout Composer Phase D Draft Storage Utilities', () => {
  test('stripDraftForStorage removes geojson and rehydrateDraftWithSnapshot reattaches matching layers', () => {
    const page: PageConfig = {
      preset: 'A4',
      orientation: 'landscape',
      customWidthMm: 210,
      customHeightMm: 297,
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
    };
    const snapshot: MainMapSnapshot = {
      center: [-5.09, -42.8],
      zoom: 12,
      basemap: 'apple',
      capturedAt: 1,
      layers: [
        {
          name: 'Municipios',
          geojson: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: null }] },
          fillColor: '#007AFF',
          strokeColor: '#007AFF',
          strokeWeight: 2,
          fillOpacity: 0.1,
          isPointLayer: false,
          visible: true,
          order: 0,
        },
      ],
    };

    const frame = createInitialMapFrame(page, snapshot);
    frame.layers = [
      ...frame.layers,
      {
        name: 'CamadaRemovida',
        geojson: { type: 'FeatureCollection', features: [] },
        fillColor: '#FF3B30',
        strokeColor: '#FF3B30',
        strokeWeight: 2,
        fillOpacity: 0.2,
        isPointLayer: false,
        visible: true,
        order: 1,
      },
    ];

    const draft: LayoutDraft = {
      title: 'Teste',
      page,
      items: [frame],
      selectedIds: [frame.id],
      viewZoom: 0.9,
      canvasPan: { x: 10, y: -5 },
      showRulers: true,
      showMargins: true,
      showPropertiesPanel: true,
      snapGridMm: null,
      hasChosenInitialSetup: true,
      savedAt: 100,
    };

    const stripped = stripDraftForStorage(draft);
    const strippedFrame = stripped.items[0];
    assert.equal(strippedFrame.type, 'map-frame');
    if (strippedFrame.type === 'map-frame') {
      assert.equal(strippedFrame.layers[0].geojson, null);
    }

    const { draft: rehydrated, omittedLayers } = rehydrateDraftWithSnapshot(stripped, snapshot);
    assert.deepEqual(omittedLayers, ['CamadaRemovida']);
    const rehydratedFrame = rehydrated.items[0];
    if (rehydratedFrame.type === 'map-frame') {
      assert.equal(rehydratedFrame.layers.length, 1);
      assert.ok(rehydratedFrame.layers[0].geojson);
    }
  });
});
