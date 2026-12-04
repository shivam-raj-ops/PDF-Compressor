import { RefreshCw } from 'lucide-react';
import type { CompressionPreset } from '../types/compression';

interface InspectorRailProps {
  preset: CompressionPreset;
  onPresetChange: (p: CompressionPreset) => void;
  targetSizeKb: number;
  onTargetSizeKbChange: (kb: number) => void;
  grayscale: boolean;
  onGrayscaleChange: (v: boolean) => void;
  stripMetadata: boolean;
  onStripMetadataChange: (v: boolean) => void;
  linearize: boolean;
  onLinearizeChange: (v: boolean) => void;
  hasFiles: boolean;
  onRecompressAll: () => void;
}

const MODES: { id: CompressionPreset; label: string; desc: string }[] = [
  { id: 'lossless', label: 'Lossless', desc: '0% visual loss · /ObjStm + Font subset' },
  { id: 'balanced', label: 'Balanced', desc: '150 DPI · Lanczos-3 · MozJPEG q78' },
  { id: 'extreme', label: 'Extreme', desc: '96 DPI · 4:2:0 YCbCr · MozJPEG q58' },
  { id: 'target', label: 'Target KB', desc: 'Binary search to hit exact KB cap' },
];

const TARGET_CHIPS = [100, 200, 500, 1024];

export function InspectorRail({
  preset,
  onPresetChange,
  targetSizeKb,
  onTargetSizeKbChange,
  grayscale,
  onGrayscaleChange,
  stripMetadata,
  onStripMetadataChange,
  linearize,
  onLinearizeChange,
  hasFiles,
  onRecompressAll,
}: InspectorRailProps) {
  return (
    <aside className="flex w-full shrink-0 flex-col justify-between border-t border-white/[0.08] bg-[#111113] p-4 lg:w-[300px] lg:border-l lg:border-t-0">
      <div className="space-y-5">
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <span className="font-mono-tabular text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8E8E93]">
              Compression Mode
            </span>
            <span className="font-mono-tabular text-[10px] text-[#52525B]">ENGINE v1</span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {MODES.map((m) => {
              const active = preset === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onPresetChange(m.id)}
                  className={`rounded-md border px-2.5 py-2 text-left transition-all ${
                    active
                      ? 'border-[#FF4F1F] bg-[#FF4F1F]/12 text-white'
                      : 'border-white/[0.08] bg-[#18181B] text-[#A1A1AA] hover:border-white/20 hover:text-white'
                  }`}
                >
                  <div className="text-xs font-semibold">{m.label}</div>
                </button>
              );
            })}
          </div>

          <p className="mt-2 font-mono-tabular text-[10.5px] leading-relaxed text-[#8E8E93]">
            {MODES.find((m) => m.id === preset)?.desc}
          </p>
        </div>

        {preset === 'target' && (
          <div className="rounded-md border border-[#FF4F1F]/40 bg-[#18181B] p-3">
            <label className="block font-mono-tabular text-[10px] uppercase tracking-wider text-[#A1A1AA]">
              Target Ceiling (KB)
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                type="number"
                min={20}
                max={50000}
                value={targetSizeKb}
                onChange={(e) => onTargetSizeKbChange(Math.max(20, Number(e.target.value) || 200))}
                className="w-full rounded border border-white/10 bg-[#0A0A0B] px-2.5 py-1.5 font-mono-tabular text-xs text-white focus:border-[#FF4F1F] focus:outline-none"
              />
              <span className="font-mono-tabular text-[11px] text-[#8E8E93]">KB</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TARGET_CHIPS.map((kb) => (
                <button
                  key={kb}
                  type="button"
                  onClick={() => onTargetSizeKbChange(kb)}
                  className={`rounded px-2 py-0.5 font-mono-tabular text-[10px] transition-colors ${
                    targetSizeKb === kb
                      ? 'bg-[#FF4F1F] text-white'
                      : 'bg-white/[0.06] text-[#A1A1AA] hover:bg-white/[0.12] hover:text-white'
                  }`}
                >
                  {kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="mb-2 font-mono-tabular text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8E8E93]">
            Pipeline Options
          </div>
          <div className="space-y-1.5">
            <ToggleRow
              label="Strip Metadata"
              checked={stripMetadata}
              onChange={onStripMetadataChange}
            />
            <ToggleRow
              label="Linearize (Fast Web)"
              checked={linearize}
              onChange={onLinearizeChange}
            />
            <ToggleRow
              label="Grayscale Scan"
              checked={grayscale}
              onChange={onGrayscaleChange}
            />
          </div>
        </div>
      </div>

      {hasFiles && (
        <button
          type="button"
          onClick={onRecompressAll}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-md border border-white/15 bg-white/[0.06] px-3 py-2 font-mono-tabular text-xs font-medium text-white transition-colors hover:border-[#FF4F1F] hover:bg-[#FF4F1F]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Apply & Re-compress
        </button>
      )}
    </aside>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between rounded-md border border-white/[0.06] bg-[#18181B] px-3 py-2 text-left transition-colors hover:border-white/15"
    >
      <span className="text-xs text-[#EDEDEF]">{label}</span>
      <span
        className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
          checked ? 'bg-[#FF4F1F]' : 'bg-white/15'
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
            checked ? 'translate-x-3.5' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  );
}
