import type { CompressionPreset } from '../types/compression';

interface PresetMeta {
  id: CompressionPreset;
  label: string;
  tag: string;
  spec: string;
}

const PRESETS: PresetMeta[] = [
  {
    id: 'lossless',
    label: 'Lossless',
    tag: '0% LOSS',
    spec: 'SHA-256 dedup · Font subset · /ObjStm · Flate-9',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    tag: 'RECOMMENDED',
    spec: '150 DPI · Lanczos-3 · MozJPEG q78 · SSIM ≥ 0.91',
  },
  {
    id: 'extreme',
    label: 'Extreme',
    tag: 'MAX RATIO',
    spec: '96 DPI · 4:2:0 YCbCr · MozJPEG q58 · SSIM ≥ 0.82',
  },
  {
    id: 'target',
    label: 'Target KB',
    tag: 'PORTAL FIT',
    spec: 'Binary search over (DPI, q) to hit exact KB cap',
  },
];

const TARGET_CHIPS = [100, 200, 500, 1024];

interface PresetSelectorProps {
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
}

export function PresetSelector({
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
}: PresetSelectorProps) {
  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono-tabular text-[11px] uppercase tracking-[0.14em] text-[#5E5B54]">
            01 / Compression Profile
          </span>
          <span className="font-mono-tabular text-[11px] text-[#5E5B54]">4 MODES</span>
        </div>

        <div className="grid grid-cols-1 border border-[#D8D3C8] bg-[#FAF8F4]">
          {PRESETS.map((item, idx) => {
            const active = preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onPresetChange(item.id)}
                className={`group flex flex-col items-start px-3.5 py-3 text-left transition-colors ${
                  idx > 0 ? 'border-t border-[#D8D3C8]' : ''
                } ${
                  active
                    ? 'bg-[#141413] text-[#F4F1EA]'
                    : 'hover:bg-[#EFECE4] text-[#141413]'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-block h-2 w-2 ${
                        active ? 'bg-[#E04F26]' : 'border border-[#5E5B54]'
                      }`}
                    />
                    <span className="text-[13px] font-semibold tracking-tight">{item.label}</span>
                  </div>
                  <span
                    className={`font-mono-tabular text-[10px] tracking-wider px-1.5 py-0.5 ${
                      active
                        ? 'bg-[#E04F26] text-white'
                        : 'border border-[#D8D3C8] text-[#5E5B54]'
                    }`}
                  >
                    {item.tag}
                  </span>
                </div>
                <span
                  className={`mt-1.5 font-mono-tabular text-[11px] leading-snug ${
                    active ? 'text-[#C7C2B8]' : 'text-[#5E5B54]'
                  }`}
                >
                  {item.spec}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {preset === 'target' && (
        <div className="border border-[#141413] bg-[#FAF8F4] p-3.5">
          <label className="block font-mono-tabular text-[11px] uppercase tracking-[0.12em] text-[#5E5B54]">
            Target Ceiling (KB)
          </label>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="number"
              min={20}
              max={50000}
              value={targetSizeKb}
              onChange={(e) => onTargetSizeKbChange(Math.max(20, Number(e.target.value) || 200))}
              className="w-full border border-[#D8D3C8] bg-white px-2.5 py-1.5 font-mono-tabular text-sm text-[#141413] focus:border-[#E04F26] focus:outline-none"
            />
            <span className="font-mono-tabular text-xs font-medium text-[#5E5B54]">KB</span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {TARGET_CHIPS.map((kb) => (
              <button
                key={kb}
                type="button"
                onClick={() => onTargetSizeKbChange(kb)}
                className={`border px-2 py-0.5 font-mono-tabular text-[11px] transition-colors ${
                  targetSizeKb === kb
                    ? 'border-[#E04F26] bg-[#E04F26] text-white'
                    : 'border-[#D8D3C8] bg-white text-[#141413] hover:border-[#141413]'
                }`}
              >
                {kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="mb-2 font-mono-tabular text-[11px] uppercase tracking-[0.14em] text-[#5E5B54]">
          02 / Pipeline Flags
        </div>
        <div className="divide-y divide-[#D8D3C8] border border-[#D8D3C8] bg-[#FAF8F4]">
          <ToggleRow
            label="Strip XMP & Author Metadata"
            sub="Removes producer tags & embedded XML"
            checked={stripMetadata}
            onChange={onStripMetadataChange}
          />
          <ToggleRow
            label="Linearize (Fast Web View)"
            sub="Reorders xref for byte-range streaming"
            checked={linearize}
            onChange={onLinearizeChange}
          />
          <ToggleRow
            label="Force Grayscale Scan"
            sub="Drops chrominance channels (Cb/Cr)"
            checked={grayscale}
            onChange={onGrayscaleChange}
          />
        </div>
      </div>

      <div className="border border-[#D8D3C8] bg-[#FAF8F4] p-3.5">
        <div className="font-mono-tabular text-[11px] uppercase tracking-[0.14em] text-[#5E5B54]">
          03 / Active Math Pipeline
        </div>
        <ol className="mt-2.5 space-y-1.5 font-mono-tabular text-[11px] text-[#141413]">
          <li className="flex justify-between">
            <span className="text-[#5E5B54]">CTM Matrix → Effective DPI</span>
            <span>Lanczos-3</span>
          </li>
          <li className="flex justify-between">
            <span className="text-[#5E5B54]">Color & Transform</span>
            <span>YCbCr 4:2:0 + DCT</span>
          </li>
          <li className="flex justify-between">
            <span className="text-[#5E5B54]">Entropy Guard</span>
            <span>H(X) &lt; 7.8 → Flate-9</span>
          </li>
          <li className="flex justify-between">
            <span className="text-[#5E5B54]">Structure & Fonts</span>
            <span>SHA-256 + /ObjStm</span>
          </li>
        </ol>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  sub,
  checked,
  onChange,
}: {
  label: string;
  sub: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-[#EFECE4]">
      <div>
        <div className="text-[12.5px] font-medium text-[#141413]">{label}</div>
        <div className="font-mono-tabular text-[10.5px] text-[#5E5B54]">{sub}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 border transition-colors ${
          checked ? 'border-[#141413] bg-[#141413]' : 'border-[#B8B2A6] bg-[#E8E4DA]'
        }`}
      >
        <span
          className={`block h-3.5 w-3.5 bg-[#FAF8F4] transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </button>
    </label>
  );
}
