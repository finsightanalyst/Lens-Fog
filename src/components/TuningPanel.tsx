import React from 'react';
import { Power, RotateCcw } from 'lucide-react';
import { OFF_PRESET, PRESETS, SLIDER_GROUPS } from '../data/presets';
import { FogParams, PresetId, SliderKey, ViewMode } from '../types/fogLense';

interface TuningPanelProps {
  activePresetId: PresetId;
  params: FogParams;
  viewMode: ViewMode;
  lensRadius: number;
  onChangeLensRadius: (radius: number) => void;
  onSelectPreset: (presetId: Exclude<PresetId, 'custom'>) => void;
  onToggleOff: () => void;
  onChangeParam: (key: SliderKey, value: number) => void;
  onReset: () => void;
  compact?: boolean;
}

export const TuningPanel: React.FC<TuningPanelProps> = ({
  activePresetId,
  params,
  viewMode,
  lensRadius,
  onChangeLensRadius,
  onSelectPreset,
  onToggleOff,
  onChangeParam,
  onReset,
  compact = false,
}) => {
  const isOff = activePresetId === 'off';
  const activePreset = isOff ? OFF_PRESET : PRESETS.find((p) => p.id === activePresetId);
  const allSliders = SLIDER_GROUPS.flatMap((g) => g.sliders);

  if (compact) {
    return (
      <div className="h-full flex flex-col justify-between gap-3">
        {/* Top block: Visibility mode buttons (strictly 6 modes) */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
              Visibility Modes
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleOff}
                title={isOff ? 'Turn enhancement back on' : 'Bypass enhancement (Original)'}
                aria-label={isOff ? 'Turn enhancement back on' : 'Bypass enhancement'}
                aria-pressed={isOff}
                className={`h-7 w-7 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                  isOff
                    ? 'bg-slate-900 text-amber-400 border-slate-900 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-400/50'
                    : 'bg-slate-100 text-slate-500 border-slate-200 hover:text-slate-900 hover:bg-slate-200/80 dark:bg-white/6 dark:text-slate-400 dark:border-white/10 dark:hover:text-white dark:hover:bg-white/12'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-amber-600 dark:text-slate-400 dark:hover:text-amber-300 transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {PRESETS.map((preset) => {
              const isSelected = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  className={`min-h-[34px] rounded-lg px-2 py-1.5 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer border ${
                    isSelected
                      ? 'bg-amber-500 text-[#090B0E] border-amber-400 shadow-xs'
                      : 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200/80 dark:bg-[#171C24] dark:text-slate-200 dark:border-white/8 dark:hover:bg-[#1F2631] dark:hover:text-white'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>

          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {activePreset ? activePreset.description : 'Custom tuning saved on this device.'}
          </p>
        </div>

        {/* Hairline divider */}
        <div className="h-px bg-slate-200 dark:bg-white/8 shrink-0" />

        {/* Compact Lens Size bar when in Lens mode */}
        {viewMode === 'lens' && (
          <div className="space-y-0.5 shrink-0">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="slider-lens-radius-compact"
                className="text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Inspection Lens Size
              </label>
              <span className="font-mono text-[11px] tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                {Math.round(lensRadius * 200)}%
              </span>
            </div>
            <input
              id="slider-lens-radius-compact"
              type="range"
              min={0.12}
              max={0.42}
              step={0.01}
              value={lensRadius}
              onChange={(e) => onChangeLensRadius(parseFloat(e.target.value))}
              className="optical-slider compact"
            />
          </div>
        )}

        {/* All 12 optical sliders in a crisp 2-column grid — zero scrolling */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 flex-1 content-evenly">
          {allSliders.map((slider) => {
            const value = params[slider.key];
            const formatted = slider.format ? slider.format(value) : String(value);
            return (
              <div key={slider.key} className="space-y-0.5 min-w-0" title={slider.hint}>
                <div className="flex items-baseline justify-between gap-1.5">
                  <label
                    htmlFor={`slider-compact-${slider.key}`}
                    className="text-[11px] font-medium text-slate-800 dark:text-slate-100 truncate"
                  >
                    {slider.label}
                  </label>
                  <span className="font-mono text-[10px] tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                    {formatted}
                  </span>
                </div>
                <input
                  id={`slider-compact-${slider.key}`}
                  type="range"
                  min={slider.min}
                  max={slider.max}
                  step={slider.step}
                  value={value}
                  onChange={(e) => onChangeParam(slider.key, parseFloat(e.target.value))}
                  className="optical-slider compact"
                />
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Presets grid (strictly 6 modes) */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
            Visibility Modes
          </h2>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleOff}
              title={isOff ? 'Turn enhancement back on' : 'Bypass enhancement (Original)'}
              aria-label={isOff ? 'Turn enhancement back on' : 'Bypass enhancement'}
              aria-pressed={isOff}
              className={`h-8 w-8 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                isOff
                  ? 'bg-slate-900 text-amber-400 border-slate-900 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-400/50'
                  : 'bg-slate-100 text-slate-500 border-slate-200 hover:text-slate-900 hover:bg-slate-200/80 dark:bg-white/6 dark:text-slate-400 dark:border-white/10 dark:hover:text-white dark:hover:bg-white/12'
              }`}
            >
              <Power className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-amber-600 dark:text-slate-400 dark:hover:text-amber-300 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {PRESETS.map((preset) => {
            const isSelected = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`min-h-[44px] rounded-xl px-2 py-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer border ${
                  isSelected
                    ? 'bg-amber-500 text-[#090B0E] border-amber-400 shadow-sm'
                    : 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200/80 dark:bg-[#171C24] dark:text-slate-200 dark:border-white/8 dark:hover:bg-[#1F2631] dark:hover:text-white'
                }`}
              >
                {preset.shortLabel}
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {activePreset
            ? activePreset.description
            : 'Custom tuning saved automatically on this device.'}
        </p>
      </div>

      {/* Lens size slider shown when draggable Lens mode is active */}
      {viewMode === 'lens' && (
        <>
          <div className="h-px bg-slate-200 dark:bg-white/8" />
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="slider-lens-radius"
                className="text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                Inspection Lens Size
              </label>
              <span className="font-mono text-xs tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                {Math.round(lensRadius * 200)}%
              </span>
            </div>
            <input
              id="slider-lens-radius"
              type="range"
              min={0.12}
              max={0.42}
              step={0.01}
              value={lensRadius}
              onChange={(e) => onChangeLensRadius(parseFloat(e.target.value))}
              className="optical-slider"
            />
            <p className="text-[11px] text-slate-500">
              Drag the circular lens across the image or scroll to resize
            </p>
          </div>
        </>
      )}

      {/* Hairline divider */}
      <div className="h-px bg-slate-200 dark:bg-white/8" />

      {/* Grouped optical parameter sliders */}
      <div className="space-y-6">
        {SLIDER_GROUPS.map((group) => (
          <div key={group.title} className="space-y-3.5">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 tracking-wide">
              {group.title}
            </h3>
            <div className="space-y-4">
              {group.sliders.map((slider) => {
                const value = params[slider.key];
                const formatted = slider.format ? slider.format(value) : String(value);
                return (
                  <div key={slider.key} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <label
                        htmlFor={`slider-${slider.key}`}
                        className="text-xs font-medium text-slate-800 dark:text-slate-100"
                      >
                        {slider.label}
                      </label>
                      <span className="font-mono text-xs tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                        {formatted}
                      </span>
                    </div>
                    <input
                      id={`slider-${slider.key}`}
                      type="range"
                      min={slider.min}
                      max={slider.max}
                      step={slider.step}
                      value={value}
                      onChange={(e) => onChangeParam(slider.key, parseFloat(e.target.value))}
                      className="optical-slider"
                    />
                    <p className="text-[11px] text-slate-500">{slider.hint}</p>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
