import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampDarkBackgroundRgb,
  computeThemeTokens,
  contrastRatio,
  DEFAULT_CUSTOM_THEME,
  hexToRgb,
  rgbToHex,
  sanitizeCustomThemeConfig,
} from './themeEngine';

test('rgbToHex and hexToRgb convert RGB values accurately', () => {
  assert.equal(rgbToHex({ r: 250, g: 30, b: 78 }), '#FA1E4E');
  assert.deepEqual(hexToRgb('#FA1E4E'), { r: 250, g: 30, b: 78 });
  assert.deepEqual(hexToRgb('#0ff'), { r: 0, g: 255, b: 255 });
  assert.equal(hexToRgb('not-a-color'), null);
});

test('clampDarkBackgroundRgb prevents unreadable bright backgrounds', () => {
  const clamped = clampDarkBackgroundRgb({ r: 250, g: 240, b: 230 });
  assert.ok(clamped.r <= 48 && clamped.g <= 48 && clamped.b <= 48);
  const ratio = contrastRatio(clamped, { r: 244, g: 244, b: 245 });
  assert.ok(ratio >= 10, `Expected high dark-mode contrast, got ${ratio}`);
});

test('computeThemeTokens adapts foreground text polarity and glow shadows', () => {
  const brightCyan = computeThemeTokens(
    {
      ...DEFAULT_CUSTOM_THEME,
      accentRgb: { r: 100, g: 255, b: 230 },
      glowIntensity: 80,
    },
    false
  );
  assert.equal(brightCyan.accentTextHex, '#0B0C10');
  assert.match(brightCyan.accentGlowShadow, /^0 0 \d+px rgba\(100, 255, 230,/);

  const zeroGlow = computeThemeTokens(
    {
      ...DEFAULT_CUSTOM_THEME,
      glowIntensity: 0,
    },
    false
  );
  assert.equal(zeroGlow.accentGlowShadow, 'none');

  const privateTokens = computeThemeTokens(DEFAULT_CUSTOM_THEME, true);
  assert.equal(privateTokens.accentHex, '#A855F7');
});

test('sanitizeCustomThemeConfig safely clamps malformed inputs', () => {
  const sanitized = sanitizeCustomThemeConfig({
    presetId: 'custom',
    accentRgb: { r: 999, g: -10, b: 120 },
    bgRgb: { r: 255, g: 255, b: 255 },
    glowIntensity: 180,
    bgDepth: -5,
  });
  assert.deepEqual(sanitized.accentRgb, { r: 255, g: 0, b: 120 });
  assert.deepEqual(sanitized.bgRgb, { r: 48, g: 48, b: 48 });
  assert.equal(sanitized.glowIntensity, 100);
  assert.equal(sanitized.bgDepth, 0);
});
