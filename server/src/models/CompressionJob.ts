import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose, { Schema } from 'mongoose';
import { getDbMode } from '../config/db.js';
import { PATHS } from '../config/env.js';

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

export interface CompressionJobRecord {
  id: string;
  originalName: string;
  preset: CompressionPreset;
  targetSizeKb?: number;
  grayscale: boolean;
  stripMetadata: boolean;
  linearize: boolean;
  metrics: CompressionMetrics;
  createdAt: string;
}

const compressionJobSchema = new Schema<CompressionJobRecord>(
  {
    id: { type: String, required: true, unique: true, index: true },
    originalName: { type: String, required: true },
    preset: { type: String, enum: ['lossless', 'balanced', 'extreme', 'target'], required: true },
    targetSizeKb: { type: Number },
    grayscale: { type: Boolean, default: false },
    stripMetadata: { type: Boolean, default: true },
    linearize: { type: Boolean, default: true },
    metrics: {
      originalBytes: Number,
      compressedBytes: Number,
      savedBytes: Number,
      reductionPercent: Number,
      pageCount: Number,
      imagesProcessed: Number,
      imagesDownsampled: Number,
      duplicatesRemoved: Number,
      avgSsim: { type: Number, default: null },
      avgEffectiveDpi: { type: Number, default: null },
      shannonEntropyBefore: Number,
      shannonEntropyAfter: Number,
      durationMs: Number,
      engineUsed: String,
    },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const MongoCompressionJob =
  mongoose.models.CompressionJob ||
  mongoose.model<CompressionJobRecord>('CompressionJob', compressionJobSchema);

const LOCAL_FILE = path.join(PATHS.localData, 'jobs.json');

async function readLocalJobs(): Promise<CompressionJobRecord[]> {
  try {
    const raw = await fs.readFile(LOCAL_FILE, 'utf8');
    const parsed = JSON.parse(raw) as { jobs?: CompressionJobRecord[] };
    return Array.isArray(parsed.jobs) ? parsed.jobs : [];
  } catch {
    return [];
  }
}

async function writeLocalJobs(jobs: CompressionJobRecord[]): Promise<void> {
  // Keep latest 500 records so local store stays lightweight
  const trimmed = jobs.slice(0, 500);
  await fs.writeFile(LOCAL_FILE, JSON.stringify({ jobs: trimmed }, null, 2), 'utf8');
}

export const JobRepository = {
  async save(record: CompressionJobRecord): Promise<void> {
    if (getDbMode() === 'mongodb') {
      await MongoCompressionJob.create(record);
      return;
    }
    const jobs = await readLocalJobs();
    jobs.unshift(record);
    await writeLocalJobs(jobs);
  },

  async getStats(): Promise<{
    totalJobs: number;
    totalOriginalBytes: number;
    totalCompressedBytes: number;
    totalSavedBytes: number;
    avgReductionPercent: number;
    recentJobs: CompressionJobRecord[];
  }> {
    let jobs: CompressionJobRecord[] = [];
    if (getDbMode() === 'mongodb') {
      jobs = await MongoCompressionJob.find().sort({ createdAt: -1 }).limit(100).lean<CompressionJobRecord[]>();
    } else {
      jobs = await readLocalJobs();
    }

    const totalJobs = jobs.length;
    const totalOriginalBytes = jobs.reduce((acc, j) => acc + (j.metrics?.originalBytes ?? 0), 0);
    const totalCompressedBytes = jobs.reduce((acc, j) => acc + (j.metrics?.compressedBytes ?? 0), 0);
    const totalSavedBytes = Math.max(0, totalOriginalBytes - totalCompressedBytes);
    const avgReductionPercent =
      totalOriginalBytes > 0
        ? Number(((totalSavedBytes / totalOriginalBytes) * 100).toFixed(2))
        : 0;

    return {
      totalJobs,
      totalOriginalBytes,
      totalCompressedBytes,
      totalSavedBytes,
      avgReductionPercent,
      recentJobs: jobs.slice(0, 12),
    };
  },
};
