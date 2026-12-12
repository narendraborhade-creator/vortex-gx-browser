import { useEffect, useState } from 'react';
import {
  Check,
  EyeOff,
  Plus,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  computeThemeTokens,
  DARK_SHADE_PRESETS,
  DEFAULT_CUSTOM_THEME,
  hexToRgb,
  rgbToHex,
  THEME_PRESETS,
  type CustomThemeConfig,
  type SavedCustomTheme,
} from '../utils/themeEngine';

interface ThemeStudioPanelProps {
  theme: CustomThemeConfig;
  savedThemes: SavedCustomTheme[];
  isPrivate: boolean;
  onChangeTheme: (next: CustomThemeConfig) => void;
  onSaveCustomTheme: (name: string, config: CustomThemeConfig) => void;
  onDeleteSavedTheme: (id: string) => void;
}

export function ThemeStudioPanel({
  theme,
  savedThemes,
  isPrivate,
  onChangeTheme,
  onSaveCustomTheme,
  onDeleteSavedTheme,
}: ThemeStudioPanelProps) {
  const previewTokens = computeThemeTokens(theme, false);
  const [hexDraft, setHexDraft] = useState(previewTokens.accentHex);
  const [saveName, setSaveName] = useState('');

  useEffect(() => {
    setHexDraft(previewTokens.accentHex);
  }, [previewTokens.accentHex]);

  const updateAccentChannel = (channel: 'r' | 'g' | 'b', value: number) => {
    onChangeTheme({
      ...theme,
      presetId: 'custom',
      accentRgb: {
        ...theme.accentRgb,
        [channel]: value,
      },
    });
  };

  const updateBgChannel = (channel: 'r' | 'g' | 'b', value: number) => {
    onChangeTheme({
      ...theme,
      presetId: 'custom',
      bgRgb: {
        ...theme.bgRgb,
        [channel]: value,
      },
    });
  };

  const handleHexInputChange = (raw: string) => {
    setHexDraft(raw.toUpperCase());
    const parsed = hexToRgb(raw);
    if (parsed) {
      onChangeTheme({
        ...theme,
        presetId: 'custom',
        accentRgb: parsed,
      });
    }
  };

  const handleRandomize = () => {
    // Pick a vibrant RGB accent and a subtle tinted dark base shade
    const hues = [
      { r: 250, g: 30, b: 78 },
      { r: 0, g: 229, b: 255 },
      { r: 168, g: 85, b: 247 },
      { r: 16, g: 225, b: 145 },
      { r: 255, g: 138, b: 36 },
      { r: 236, g: 72, b: 153 },
      { r: 99, g: 102, b: 241 },
      { r: 56, g: 189, b: 248 },
    ];
    const base = hues[Math.floor(Math.random() * hues.length)];
    const jitter = (v: number) => Math.max(0, Math.min(255, v + Math.round((Math.random() - 0.5) * 48)));
    const accentRgb = {
      r: jitter(base.r),
      g: jitter(base.g),
      b: jitter(base.b),
    };
    const darkPreset = DARK_SHADE_PRESETS[Math.floor(Math.random() * DARK_SHADE_PRESETS.length)];
    onChangeTheme({
      presetId: 'custom',
      accentRgb,
      glowIntensity: 45 + Math.floor(Math.random() * 45),
      bgRgb: { ...darkPreset.bgRgb },
      bgDepth: darkPreset.bgDepth,
    });
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = saveName.trim();
    if (!cleaned) return;
    onSaveCustomTheme(cleaned.slice(0, 28), theme);
    setSaveName('');
  };

  const currentBgHex = rgbToHex(theme.bgRgb);

  return (
    <div className="space-y-5">
      {isPrivate && (
        <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-400/25 text-[11.5px] text-purple-200 flex items-start gap-2">
          <EyeOff className="w-3.5 h-3.5 text-purple-300 shrink-0 mt-0.5" />
          <span>
            Private Window keeps Stealth Violet. Changes below save live for your Normal Window.
          </span>
        </div>
      )}

      {/* Live Mini Browser Chrome Preview */}
      <div
        className="rounded-xl border overflow-hidden transition-all"
        style={{
          backgroundColor: previewTokens.bgCanvasHex,
          borderColor: previewTokens.borderColor,
          boxShadow: previewTokens.accentSoftGlowShadow,
        }}
      >
        <div
          className="h-7 px-2.5 flex items-center justify-between border-b border-white/[0.08]"
          style={{ backgroundColor: previewTokens.bgRailHex }}
        >
          <div className="flex items-center gap-1.5">
            <span
              className="h-4 px-2 rounded-t text-[10px] font-medium text-white flex items-center relative"
              style={{
                backgroundColor: previewTokens.bgSurfaceHex,
                borderTop: `2px solid ${previewTokens.accentHex}`,
                boxShadow: previewTokens.accentSoftGlowShadow,
              }}
            >
              Vortex GX
            </span>
          </div>
          <span className="font-mono tabular-nums text-[10px] text-zinc-400">
            {previewTokens.textContrastRatio}:1 AAA
          </span>
        </div>

        <div
          className="p-2.5 flex items-center gap-2"
          style={{ backgroundColor: previewTokens.bgSurfaceHex }}
        >
          <div
            className="flex-1 h-6 rounded-md px-2 flex items-center justify-between border text-[10.5px] font-mono text-zinc-300"
            style={{
              backgroundColor: previewTokens.bgInputHex,
              borderColor: previewTokens.accentHex,
              boxShadow: previewTokens.accentGlowShadow,
            }}
          >
            <span className="truncate">{previewTokens.accentHex}</span>
            <span className="text-zinc-500">{previewTokens.bgCanvasHex}</span>
          </div>
          <span
            className="h-6 px-2.5 rounded-md text-[10.5px] font-semibold flex items-center shrink-0"
            style={{
              backgroundColor: previewTokens.accentHex,
              color: previewTokens.accentTextHex,
              boxShadow: previewTokens.accentSoftGlowShadow,
            }}
          >
            Go
          </span>
        </div>
      </div>

      {/* Quick Actions Row */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleRandomize}
          className="flex-1 h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] text-xs font-medium text-zinc-100 flex items-center justify-center gap-1.5 transition-colors"
        >
          <Shuffle className="w-3.5 h-3.5" />
          <span>Randomize</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeTheme(DEFAULT_CUSTOM_THEME)}
          className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white flex items-center gap-1.5 transition-colors"
          title="Reset to default GX Crimson"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>
      </div>

      {/* Curated Presets */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-zinc-300">Curated GX Presets</h3>
        <div className="grid grid-cols-2 gap-1.5">
          {THEME_PRESETS.map((preset) => {
            const presetAccent = rgbToHex(preset.accentRgb);
            const presetBg = rgbToHex(preset.bgRgb);
            const isSelected = theme.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onChangeTheme({
                    presetId: preset.id,
                    accentRgb: { ...preset.accentRgb },
                    bgRgb: { ...preset.bgRgb },
                    bgDepth: preset.bgDepth,
                    glowIntensity: preset.glowIntensity,
                  })
                }
                aria-pressed={isSelected}
                className={`px-2.5 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors ${
                  isSelected
                    ? 'bg-white/[0.09] border-white/30 text-white'
                    : 'bg-[var(--gx-bg-input)] border-white/[0.07] text-zinc-300 hover:border-white/20'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-4 h-4 rounded-md border border-white/15 flex items-center justify-center shrink-0"
                    style={{ backgroundColor: presetBg }}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: presetAccent }}
                    />
                  </span>
                  <span className="text-[11.5px] font-medium truncate">{preset.name}</span>
                </span>
                {isSelected && <Check className="w-3 h-3 shrink-0" style={{ color: presetAccent }} />}
              </button>
            );
          })}
        </div>
      </div>

      {/* RGB Accent Glow Generator */}
      <div className="pt-4 border-t border-white/[0.08] space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" style={{ color: previewTokens.accentHex }} />
            <span>RGB Accent Glow</span>
          </h3>
          <span className="font-mono tabular-nums text-[11px] text-zinc-400">
            rgb({theme.accentRgb.r}, {theme.accentRgb.g}, {theme.accentRgb.b})
          </span>
        </div>

        {/* Native Color Picker + Editable Hex */}
        <div className="flex items-center gap-2">
          <label className="relative w-9 h-8 rounded-lg border border-white/15 overflow-hidden cursor-pointer shrink-0">
            <input
              type="color"
              aria-label="Pick custom accent color"
              value={previewTokens.accentHex}
              onChange={(e) => handleHexInputChange(e.target.value)}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            <span
              className="block w-full h-full"
              style={{ backgroundColor: previewTokens.accentHex }}
            />
          </label>
          <input
            type="text"
            value={hexDraft}
            onChange={(e) => handleHexInputChange(e.target.value)}
            aria-label="Accent hex color"
            maxLength={7}
            spellCheck={false}
            className="flex-1 h-8 px-2.5 rounded-lg bg-[var(--gx-bg-input)] border border-white/[0.1] text-xs font-mono text-zinc-100 uppercase focus:outline-none focus:border-white/30"
          />
        </div>

        {/* R / G / B Accent Sliders */}
        <div className="space-y-2.5">
          {(
            [
              { key: 'r', label: 'R', color: '#EF4444' },
              { key: 'g', label: 'G', color: '#22C55E' },
              { key: 'b', label: 'B', color: '#3B82F6' },
            ] as const
          ).map(({ key, label, color }) => (
            <div key={key} className="flex items-center gap-2.5 text-xs">
              <span className="w-3 font-mono font-semibold" style={{ color }}>
                {label}
              </span>
              <input
                type="range"
                min={0}
                max={255}
                step={1}
                value={theme.accentRgb[key]}
                onChange={(e) => updateAccentChannel(key, Number(e.target.value))}
                aria-label={`Accent ${label} channel`}
                className="flex-1 cursor-pointer"
                style={{ accentColor: color }}
              />
              <span className="w-8 text-right font-mono tabular-nums text-[11.5px] text-zinc-300">
                {theme.accentRgb[key]}
              </span>
            </div>
          ))}
        </div>

        {/* Glow Intensity Slider */}
        <div className="pt-1 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300 font-medium">Glow Intensity</span>
            <span className="font-mono tabular-nums text-[11.5px] text-zinc-300">
              {theme.glowIntensity}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={theme.glowIntensity}
            onChange={(e) =>
              onChangeTheme({
                ...theme,
                presetId: 'custom',
                glowIntensity: Number(e.target.value),
              })
            }
            aria-label="Accent glow intensity"
            className="w-full cursor-pointer"
            style={{ accentColor: previewTokens.accentHex }}
          />
        </div>
      </div>

      {/* Dark Background Shade Generator */}
      <div className="pt-4 border-t border-white/[0.08] space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-200">Dark Background Shade</h3>
          <span className="font-mono tabular-nums text-[11px] text-zinc-400">
            {previewTokens.bgCanvasHex}
          </span>
        </div>

        {/* Curated Dark Shade Swatches */}
        <div className="grid grid-cols-3 gap-1.5">
          {DARK_SHADE_PRESETS.map((shade) => {
            const shadeHex = rgbToHex(shade.bgRgb);
            const active = currentBgHex === shadeHex;
            return (
              <button
                key={shade.id}
                type="button"
                onClick={() =>
                  onChangeTheme({
                    ...theme,
                    presetId: 'custom',
                    bgRgb: { ...shade.bgRgb },
                    bgDepth: shade.bgDepth,
                  })
                }
                aria-pressed={active}
                className={`px-2 py-1.5 rounded-lg border text-left flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'border-white/40 bg-white/[0.08] text-white'
                    : 'border-white/[0.08] bg-[var(--gx-bg-input)] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-sm border border-white/20 shrink-0"
                  style={{ backgroundColor: shadeHex }}
                />
                <span className="text-[11px] truncate">{shade.name.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>

        {/* Shade Depth Slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300 font-medium">Shade Depth</span>
            <span className="font-mono tabular-nums text-[11.5px] text-zinc-400">
              {theme.bgDepth <= 15
                ? 'OLED Pitch'
                : theme.bgDepth <= 45
                ? 'Deep Obsidian'
                : 'Dark Slate'}{' '}
              ({theme.bgDepth}%)
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={theme.bgDepth}
            onChange={(e) =>
              onChangeTheme({
                ...theme,
                presetId: 'custom',
                bgDepth: Number(e.target.value),
              })
            }
            aria-label="Dark background shade depth"
            className="w-full cursor-pointer"
            style={{ accentColor: previewTokens.accentHex }}
          />
        </div>

        {/* Dark Tint Fine-Tuning (Clamped 4..48 for guaranteed WCAG readability) */}
        <div className="space-y-2 pt-1">
          <div className="text-[11px] text-zinc-500">
            Tint dark surface RGB (clamped for high-contrast text)
          </div>
          {(
            [
              { key: 'r', label: 'R', color: '#F87171' },
              { key: 'g', label: 'G', color: '#4ADE80' },
              { key: 'b', label: 'B', color: '#60A5FA' },
            ] as const
          ).map(({ key, label, color }) => (
            <div key={key} className="flex items-center gap-2.5 text-xs">
              <span className="w-3 font-mono text-[11px]" style={{ color }}>
                {label}
              </span>
              <input
                type="range"
                min={4}
                max={48}
                step={1}
                value={theme.bgRgb[key]}
                onChange={(e) => updateBgChannel(key, Number(e.target.value))}
                aria-label={`Dark background ${label} tint`}
                className="flex-1 cursor-pointer"
                style={{ accentColor: color }}
              />
              <span className="w-7 text-right font-mono tabular-nums text-[11px] text-zinc-400">
                {theme.bgRgb[key]}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Save Custom Theme */}
      <div className="pt-4 border-t border-white/[0.08] space-y-2.5">
        <h3 className="text-xs font-semibold text-zinc-200">Saved Custom Themes</h3>
        <form onSubmit={handleSaveSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder="Name this RGB theme..."
            aria-label="Custom theme name"
            maxLength={28}
            className="flex-1 h-8 px-2.5 rounded-lg bg-[var(--gx-bg-input)] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
          />
          <button
            type="submit"
            disabled={!saveName.trim()}
            className="h-8 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 disabled:opacity-40 transition-opacity shrink-0"
            style={{
              backgroundColor: previewTokens.accentHex,
              color: previewTokens.accentTextHex,
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>
        </form>

        {savedThemes.length > 0 && (
          <div className="space-y-1">
            {savedThemes.map((item) => {
              const swAccent = rgbToHex(item.config.accentRgb);
              const swBg = rgbToHex(item.config.bgRgb);
              return (
                <div
                  key={item.id}
                  className="group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--gx-bg-input)] border border-white/[0.07] hover:border-white/20"
                >
                  <button
                    type="button"
                    onClick={() => onChangeTheme({ ...item.config, presetId: item.id })}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left"
                  >
                    <span
                      className="w-4 h-4 rounded-sm border border-white/20 flex items-center justify-center shrink-0"
                      style={{ backgroundColor: swBg }}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: swAccent }}
                      />
                    </span>
                    <span className="text-xs text-zinc-200 truncate">{item.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedTheme(item.id)}
                    aria-label={`Delete theme ${item.name}`}
                    className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
