import React from 'react';
import { RotateCcw } from 'lucide-react';
import { PRESETS, SLIDER_GROUPS } from '../data/presets';
import { FogParams, PresetId, SliderKey, ViewMode } from '../types/fogLense';

interface TuningPanelProps {
  activePresetId: PresetId;
  params: FogParams;
  viewMode: ViewMode;
  lensRadius: number;
  onChangeLensRadius: (radius: number) => void;
  onSelectPreset: (presetId: Exclude<PresetId, 'custom'>) => void;
  onChangeParam: (key: SliderKey, value: number) => void;
  onReset: () => void;
}

export const TuningPanel: React.FC<TuningPanelProps> = ({
  activePresetId,
  params,
  viewMode,
  lensRadius,
  onChangeLensRadius,
  onSelectPreset,
  onChangeParam,
  onReset,
}) => {
  const activePreset = PRESETS.find((p) => p.id === activePresetId);

  return (
    <div className="space-y-6">
      {/* Presets grid */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
            Visibility Modes
          </h2>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-amber-600 dark:text-slate-400 dark:hover:text-amber-300 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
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
            <p className="text-[11px] text-slate-500 dark:text-slate-500">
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
