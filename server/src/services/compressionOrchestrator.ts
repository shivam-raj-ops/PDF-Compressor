import type { CompressionMetrics, CompressionPreset } from '../models/CompressionJob.js';
import { calculateShannonEntropy } from './math/entropy.js';
import { runMathJsCompression } from './engines/mathJsEngine.js';
import { runMupdfOptimization } from './engines/mupdfEngine.js';

export interface CompressRequestOptions {
  preset: CompressionPreset;
  targetSizeKb?: number;
  grayscale: boolean;
  stripMetadata: boolean;
  linearize: boolean;
}

export interface CompressOutput {
  outputBytes: Uint8Array;
  metrics: CompressionMetrics;
}

const PRESET_CONFIG: Record<
  Exclude<CompressionPreset, 'target'>,
  { lossless: boolean; targetDpi: number; jpegQuality: number; minSsim: number }
> = {
  lossless: { lossless: true, targetDpi: 300, jpegQuality: 95, minSsim: 0.99 },
  balanced: { lossless: false, targetDpi: 150, jpegQuality: 78, minSsim: 0.91 },
  extreme: { lossless: false, targetDpi: 96, jpegQuality: 58, minSsim: 0.82 },
};

async function runPipelineOnce(
  inputBytes: Uint8Array,
  cfg: {
    lossless: boolean;
    targetDpi: number;
    jpegQuality: number;
    minSsim: number;
    grayscale: boolean;
    stripMetadata: boolean;
    linearize: boolean;
  }
) {
  const mathRes = await runMathJsCompression(inputBytes, {
    lossless: cfg.lossless,
    targetDpi: cfg.targetDpi,
    jpegQuality: cfg.jpegQuality,
    minSsim: cfg.minSsim,
    grayscale: cfg.grayscale,
    stripMetadata: cfg.stripMetadata,
  });

  let finalBytes = mathRes.bytes;
  let engineUsed = 'MathJS (CTM-DPI + Lanczos-3 + MozJPEG + SSIM)';

  try {
    const mupdfBytes = runMupdfOptimization(mathRes.bytes, {
      linearize: cfg.linearize,
      subsetFonts: true,
    });
    if (mupdfBytes.length <= mathRes.bytes.length) {
      finalBytes = mupdfBytes;
      engineUsed = 'MathJS + MuPDF WASM (Font Subset + /ObjStm + Linearize)';
    }
  } catch {
    // Keep mathRes.bytes if MuPDF encounters an unusual PDF structure
  }

  // Guarantee we never return a bloated PDF larger than the original
  if (finalBytes.length > inputBytes.length) {
    finalBytes = inputBytes;
    engineUsed = 'Original Preserved (Already Optimal)';
  }

  return { finalBytes, mathRes, engineUsed };
}

export async function orchestrateCompression(
  inputBytes: Uint8Array,
  options: CompressRequestOptions
): Promise<CompressOutput> {
  const start = performance.now();
  const originalBytes = inputBytes.length;

  let chosen: Awaited<ReturnType<typeof runPipelineOnce>>;

  if (options.preset === 'target' && options.targetSizeKb && options.targetSizeKb > 0) {
    const targetBytes = options.targetSizeKb * 1024;

    // Candidate ladder from highest quality to most aggressive, plus binary search on quality
    const dpis = [180, 150, 120, 96, 72];
    let bestCandidate: Awaited<ReturnType<typeof runPipelineOnce>> | null = null;

    // First try lossless if target is generous
    const losslessTry = await runPipelineOnce(inputBytes, {
      lossless: true,
      targetDpi: 300,
      jpegQuality: 95,
      minSsim: 0.99,
      grayscale: options.grayscale,
      stripMetadata: options.stripMetadata,
      linearize: options.linearize,
    });

    if (losslessTry.finalBytes.length <= targetBytes) {
      chosen = losslessTry;
    } else {
      bestCandidate = losslessTry;

      for (const dpi of dpis) {
        // Binary search JPEG quality in [38, 88] for this DPI
        let low = 38;
        let high = 88;
        let dpiBest: Awaited<ReturnType<typeof runPipelineOnce>> | null = null;

        for (let iter = 0; iter < 4; iter++) {
          const mid = Math.round((low + high) / 2);
          const attempt = await runPipelineOnce(inputBytes, {
            lossless: false,
            targetDpi: dpi,
            jpegQuality: mid,
            minSsim: 0.72,
            grayscale: options.grayscale,
            stripMetadata: options.stripMetadata,
            linearize: options.linearize,
          });

          if (attempt.finalBytes.length < (bestCandidate?.finalBytes.length ?? Infinity)) {
            bestCandidate = attempt;
          }

          if (attempt.finalBytes.length <= targetBytes) {
            dpiBest = attempt;
            low = mid + 1; // Try higher quality while staying under target
          } else {
            high = mid - 1;
          }
        }

        if (dpiBest) {
          bestCandidate = dpiBest;
          break;
        }
      }

      chosen = bestCandidate!;
    }
  } else {
    const presetKey = options.preset === 'target' ? 'balanced' : options.preset;
    const cfg = PRESET_CONFIG[presetKey];
    chosen = await runPipelineOnce(inputBytes, {
      ...cfg,
      grayscale: options.grayscale,
      stripMetadata: options.stripMetadata,
      linearize: options.linearize,
    });
  }

  const durationMs = Math.round(performance.now() - start);
  const compressedBytes = chosen.finalBytes.length;
  const savedBytes = Math.max(0, originalBytes - compressedBytes);
  const reductionPercent =
    originalBytes > 0 ? Number(((savedBytes / originalBytes) * 100).toFixed(2)) : 0;

  const shannonEntropyAfter = calculateShannonEntropy(
    chosen.finalBytes.subarray(0, Math.min(chosen.finalBytes.length, 262_144))
  );

  return {
    outputBytes: chosen.finalBytes,
    metrics: {
      originalBytes,
      compressedBytes,
      savedBytes,
      reductionPercent,
      pageCount: chosen.mathRes.pageCount,
      imagesProcessed: chosen.mathRes.imagesProcessed,
      imagesDownsampled: chosen.mathRes.imagesDownsampled,
      duplicatesRemoved: chosen.mathRes.duplicatesRemoved,
      avgSsim: chosen.mathRes.avgSsim,
      avgEffectiveDpi: chosen.mathRes.avgEffectiveDpi,
      shannonEntropyBefore: chosen.mathRes.shannonEntropyBefore,
      shannonEntropyAfter,
      durationMs,
      engineUsed: chosen.engineUsed,
    },
  };
}
