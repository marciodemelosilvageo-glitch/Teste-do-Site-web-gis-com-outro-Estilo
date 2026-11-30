import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseCssLengthToPx, clampInsetsForViewport } from '../utils/mapViewport';

describe('Map Viewport Inset Helpers', () => {
  test('parseCssLengthToPx converts px and vh units accurately', () => {
    assert.equal(parseCssLengthToPx('46px', 1000), 46);
    assert.equal(parseCssLengthToPx('82vh', 1000), 820);
    assert.equal(parseCssLengthToPx('46vh', 900), 414);
    assert.equal(parseCssLengthToPx('0px', 1000), 0);
    assert.equal(parseCssLengthToPx('', 1000), 0);
    assert.equal(parseCssLengthToPx(null, 1000), 0);
  });

  test('clampInsetsForViewport preserves >= 40% free width and >= 35% free height', () => {
    const clamped = clampInsetsForViewport(
      { top: 40, left: 617, right: 320, bottom: 738 },
      1280,
      900
    );

    assert.ok(1280 - (clamped.left + clamped.right) >= 1280 * 0.4 - 2);
    assert.ok(900 - (clamped.top + clamped.bottom) >= 900 * 0.35 - 2);
    assert.ok(clamped.left > clamped.right);
    assert.ok(clamped.bottom > clamped.top);
  });

  test('clampInsetsForViewport leaves normal desktop insets untouched', () => {
    const normal = clampInsetsForViewport(
      { top: 20, left: 227, right: 72, bottom: 46 },
      1440,
      900
    );

    assert.deepEqual(normal, { top: 20, left: 227, right: 72, bottom: 46 });
  });
});
