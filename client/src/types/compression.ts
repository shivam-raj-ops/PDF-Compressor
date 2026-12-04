export type CompressionPreset = 'lossless' | 'balanced' | 'extreme' | 'target';

export interface CompressionMetrics {
  originalBytes: number;
  compressedBytes: number;
  savedBytes: number;
  reductionPercent: number;
  pageCount: number;
  imagesProcessed: number;
  imagesDownsampled: number;
  duplicatesRemoved: number;
  avgSsim: number | null;
  avgEffectiveDpi: number | null;
  shannonEntropyBefore: number;
  shannonEntropyAfter: number;
  durationMs: number;
  engineUsed: string;
}

export interface CompressionResponse {
  jobId: string;
  downloadUrl: string;
  previewUrl: string;
  originalName: string;
  preset: CompressionPreset;
  metrics: CompressionMetrics;
  createdAt: string;
}

export interface GlobalStats {
  totalJobs: number;
  totalOriginalBytes: number;
  totalCompressedBytes: number;
  totalSavedBytes: number;
  avgReductionPercent: number;
  dbMode: 'mongodb' | 'local-json';
}

export interface QueueItem {
  localId: string;
  file: File;
  status: 'queued' | 'uploading' | 'compressing' | 'done' | 'error';
  progress: number;
  error?: string;
  result?: CompressionResponse;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}
