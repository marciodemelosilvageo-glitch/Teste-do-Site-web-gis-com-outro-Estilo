import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialMapFrame, reflowItemsForPageChange } from '../components/layout/cartographyUtils';
import { LayoutItem, MainMapSnapshot, PageConfig } from '../components/layout/types';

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
