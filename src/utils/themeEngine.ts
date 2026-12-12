export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface CustomThemeConfig {
  presetId: string;
  accentRgb: RgbColor;
  glowIntensity: number; // 0..100
  bgRgb: RgbColor; // dark base canvas RGB (clamped to safe dark luminance)
  bgDepth: number; // 0..100 (0 = OLED pitch, 100 = lighter dark slate)
}

export interface SavedCustomTheme {
  id: string;
  name: string;
  config: CustomThemeConfig;
}

export interface ThemePreset {
  id: string;
  name: string;
  accentRgb: RgbColor;
  bgRgb: RgbColor;
  bgDepth: number;
  glowIntensity: number;
}

export const DARK_SHADE_PRESETS: Array<{
  id: string;
  name: string;
  bgRgb: RgbColor;
  bgDepth: number;
}> = [
  { id: 'oled_pitch', name: 'OLED Pitch', bgRgb: { r: 6, g: 7, b: 10 }, bgDepth: 8 },
  { id: 'obsidian', name: 'Obsidian', bgRgb: { r: 11, g: 12, b: 16 }, bgDepth: 24 },
  { id: 'midnight', name: 'Midnight Blue', bgRgb: { r: 10, g: 15, b: 28 }, bgDepth: 32 },
  { id: 'carbon', name: 'Carbon Slate', bgRgb: { r: 20, g: 22, b: 29 }, bgDepth: 55 },
  { id: 'abyssal_plum', name: 'Abyssal Plum', bgRgb: { r: 19, g: 12, b: 28 }, bgDepth: 36 },
  { id: 'forest_night', name: 'Forest Night', bgRgb: { r: 9, g: 20, b: 17 }, bgDepth: 32 },
];

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'crimson',
    name: 'GX Crimson',
    accentRgb: { r: 250, g: 30, b: 78 },
    bgRgb: { r: 11, g: 12, b: 16 },
    bgDepth: 24,
    glowIntensity: 55,
  },
  {
    id: 'violet',
    name: 'Ultraviolet',
    accentRgb: { r: 139, g: 92, b: 246 },
    bgRgb: { r: 15, g: 11, b: 24 },
    bgDepth: 28,
    glowIntensity: 60,
  },
  {
    id: 'cyan',
    name: 'Arctic Cyan',
    accentRgb: { r: 6, g: 182, b: 212 },
    bgRgb: { r: 9, g: 15, b: 24 },
    bgDepth: 28,
    glowIntensity: 55,
  },
  {
    id: 'emerald',
    name: 'Signal Matrix',
    accentRgb: { r: 16, g: 185, b: 129 },
    bgRgb: { r: 8, g: 17, b: 15 },
    bgDepth: 26,
    glowIntensity: 50,
  },
  {
    id: 'amber',
    name: 'Solar Forge',
    accentRgb: { r: 245, g: 158, b: 11 },
    bgRgb: { r: 18, g: 14, b: 11 },
    bgDepth: 30,
    glowIntensity: 50,
  },
  {
    id: 'oled_crimson',
    name: 'Pitch OLED',
    accentRgb: { r: 255, g: 45, b: 95 },
    bgRgb: { r: 5, g: 6, b: 8 },
    bgDepth: 8,
    glowIntensity: 70,
  },
];

export const DEFAULT_CUSTOM_THEME: CustomThemeConfig = {
  presetId: 'crimson',
  accentRgb: { r: 250, g: 30, b: 78 },
  glowIntensity: 55,
  bgRgb: { r: 11, g: 12, b: 16 },
  bgDepth: 24,
};

export function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function clampRange(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function rgbToHex(rgb: RgbColor): string {
  const r = clampByte(rgb.r).toString(16).padStart(2, '0');
  const g = clampByte(rgb.g).toString(16).padStart(2, '0');
  const b = clampByte(rgb.b).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`.toUpperCase();
}

export function hexToRgb(hex: string): RgbColor | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned[0] + cleaned[0], 16),
      g: parseInt(cleaned[1] + cleaned[1], 16),
      b: parseInt(cleaned[2] + cleaned[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned.slice(0, 2), 16),
      g: parseInt(cleaned.slice(2, 4), 16),
      b: parseInt(cleaned.slice(4, 6), 16),
    };
  }
  return null;
}

export function relativeLuminance(rgb: RgbColor): number {
  const toLinear = (c: number) => {
    const s = clampByte(c) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

export function contrastRatio(a: RgbColor, b: RgbColor): number {
  const lumA = relativeLuminance(a);
  const lumB = relativeLuminance(b);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Ensures user-chosen dark background RGB stays within readable dark-mode bounds
 * so light typography (#F4F4F5) always achieves WCAG AAA/AA contrast.
 */
export function clampDarkBackgroundRgb(rgb: RgbColor): RgbColor {
  const maxChannel = 48;
  return {
    r: clampRange(rgb.r, 4, maxChannel),
    g: clampRange(rgb.g, 4, maxChannel),
    b: clampRange(rgb.b, 4, maxChannel),
  };
}

function shiftRgb(rgb: RgbColor, delta: number, min = 3, max = 72): RgbColor {
  return {
    r: clampRange(rgb.r + delta, min, max),
    g: clampRange(rgb.g + delta, min, max),
    b: clampRange(rgb.b + delta, min, max),
  };
}

export interface ComputedThemeTokens {
  accentHex: string;
  accentTextHex: string;
  bgCanvasHex: string;
  bgRailHex: string;
  bgSurfaceHex: string;
  bgElevatedHex: string;
  bgInputHex: string;
  accentGlowShadow: string;
  accentSoftGlowShadow: string;
  borderColor: string;
  textContrastRatio: number;
  cssVars: Record<string, string>;
}

export function computeThemeTokens(
  config: CustomThemeConfig,
  isPrivate: boolean
): ComputedThemeTokens {
  const effectiveAccent: RgbColor = isPrivate
    ? { r: 168, g: 85, b: 247 }
    : {
        r: clampByte(config.accentRgb.r),
        g: clampByte(config.accentRgb.g),
        b: clampByte(config.accentRgb.b),
      };

  const rawDarkBase = isPrivate
    ? { r: 10, g: 8, b: 22 }
    : clampDarkBackgroundRgb(config.bgRgb);

  const depthOffset = isPrivate
    ? 0
    : Math.round(((clampRange(config.bgDepth, 0, 100) - 24) / 100) * 18);

  const canvasRgb = clampDarkBackgroundRgb({
    r: rawDarkBase.r + depthOffset,
    g: rawDarkBase.g + depthOffset,
    b: rawDarkBase.b + depthOffset,
  });

  const railRgb = shiftRgb(canvasRgb, 2, 4, 54);
  const surfaceRgb = shiftRgb(canvasRgb, 8, 9, 60);
  const elevatedRgb = shiftRgb(canvasRgb, 15, 14, 68);
  const inputRgb = shiftRgb(canvasRgb, -3, 3, 44);

  const glowRatio = clampRange(config.glowIntensity, 0, 100) / 100;
  const glowBlur = Math.round(8 + glowRatio * 20);
  const glowAlpha = Number((glowRatio * 0.42).toFixed(2));
  const softBlur = Math.round(4 + glowRatio * 12);
  const softAlpha = Number((glowRatio * 0.24).toFixed(2));

  const accentHex = rgbToHex(effectiveAccent);
  const bgCanvasHex = rgbToHex(canvasRgb);
  const bgRailHex = rgbToHex(railRgb);
  const bgSurfaceHex = rgbToHex(surfaceRgb);
  const bgElevatedHex = rgbToHex(elevatedRgb);
  const bgInputHex = rgbToHex(inputRgb);

  const accentGlowShadow =
    glowRatio > 0
      ? `0 0 ${glowBlur}px rgba(${effectiveAccent.r}, ${effectiveAccent.g}, ${effectiveAccent.b}, ${glowAlpha})`
      : 'none';
  const accentSoftGlowShadow =
    glowRatio > 0
      ? `0 0 ${softBlur}px rgba(${effectiveAccent.r}, ${effectiveAccent.g}, ${effectiveAccent.b}, ${softAlpha})`
      : 'none';

  const borderAlpha = Number((0.08 + glowRatio * 0.14).toFixed(2));
  const borderColor =
    glowRatio >= 0.15
      ? `rgba(${effectiveAccent.r}, ${effectiveAccent.g}, ${effectiveAccent.b}, ${borderAlpha})`
      : 'rgba(255, 255, 255, 0.09)';

  // Pick black or white foreground text for accent CTA buttons so contrast always passes WCAG AA
  const whiteContrast = contrastRatio(effectiveAccent, { r: 255, g: 255, b: 255 });
  const darkContrast = contrastRatio(effectiveAccent, { r: 11, g: 12, b: 16 });
  const accentTextHex = whiteContrast >= darkContrast ? '#FFFFFF' : '#0B0C10';

  const textContrastRatio = Number(
    contrastRatio(surfaceRgb, { r: 244, g: 244, b: 245 }).toFixed(1)
  );

  const cssVars: Record<string, string> = {
    '--gx-accent': accentHex,
    '--gx-accent-rgb': `${effectiveAccent.r}, ${effectiveAccent.g}, ${effectiveAccent.b}`,
    '--gx-accent-text': accentTextHex,
    '--gx-accent-soft': `rgba(${effectiveAccent.r}, ${effectiveAccent.g}, ${effectiveAccent.b}, 0.14)`,
    '--gx-accent-border': `rgba(${effectiveAccent.r}, ${effectiveAccent.g}, ${effectiveAccent.b}, 0.45)`,
    '--gx-accent-glow': accentGlowShadow,
    '--gx-accent-soft-glow': accentSoftGlowShadow,
    '--gx-bg-canvas': bgCanvasHex,
    '--gx-bg-rail': bgRailHex,
    '--gx-bg-surface': bgSurfaceHex,
    '--gx-bg-elevated': bgElevatedHex,
    '--gx-bg-input': bgInputHex,
    '--gx-border': borderColor,
  };

  return {
    accentHex,
    accentTextHex,
    bgCanvasHex,
    bgRailHex,
    bgSurfaceHex,
    bgElevatedHex,
    bgInputHex,
    accentGlowShadow,
    accentSoftGlowShadow,
    borderColor,
    textContrastRatio,
    cssVars,
  };
}

export function sanitizeCustomThemeConfig(
  partial?: Partial<CustomThemeConfig> | null
): CustomThemeConfig {
  if (!partial || typeof partial !== 'object') return DEFAULT_CUSTOM_THEME;
  const accentRgb: RgbColor = {
    r: clampByte(partial.accentRgb?.r ?? DEFAULT_CUSTOM_THEME.accentRgb.r),
    g: clampByte(partial.accentRgb?.g ?? DEFAULT_CUSTOM_THEME.accentRgb.g),
    b: clampByte(partial.accentRgb?.b ?? DEFAULT_CUSTOM_THEME.accentRgb.b),
  };
  const bgRgb = clampDarkBackgroundRgb({
    r: partial.bgRgb?.r ?? DEFAULT_CUSTOM_THEME.bgRgb.r,
    g: partial.bgRgb?.g ?? DEFAULT_CUSTOM_THEME.bgRgb.g,
    b: partial.bgRgb?.b ?? DEFAULT_CUSTOM_THEME.bgRgb.b,
  });
  return {
    presetId: typeof partial.presetId === 'string' ? partial.presetId : 'custom',
    accentRgb,
    glowIntensity: clampRange(
      partial.glowIntensity ?? DEFAULT_CUSTOM_THEME.glowIntensity,
      0,
      100
    ),
    bgRgb,
    bgDepth: clampRange(partial.bgDepth ?? DEFAULT_CUSTOM_THEME.bgDepth, 0, 100),
  };
}
