import fs from 'node:fs/promises';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDbMode } from '../config/db.js';
import { PATHS } from '../config/env.js';
import { compressRateLimiter } from '../middleware/rateLimiter.js';
import { uploadPdf, validatePdfMagicBytes } from '../middleware/upload.js';
import { JobRepository } from '../models/CompressionJob.js';
import { orchestrateCompression } from '../services/compressionOrchestrator.js';

export const compressRouter = Router();

const compressBodySchema = z.object({
  preset: z.enum(['lossless', 'balanced', 'extreme', 'target']).default('balanced'),
  targetSizeKb: z.coerce.number().positive().max(51200).optional(),
  grayscale: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true')
    .default(false),
  stripMetadata: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true')
    .default(true),
  linearize: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true')
    .default(true),
});

compressRouter.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    dbMode: getDbMode(),
    engine: 'mathjs+mupdf-wasm',
  });
});

compressRouter.get('/stats', async (_req: Request, res: Response) => {
  try {
    const stats = await JobRepository.getStats();
    res.json({ ...stats, dbMode: getDbMode() });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

compressRouter.post(
  '/compress',
  compressRateLimiter,
  uploadPdf.single('file'),
  async (req: Request, res: Response) => {
    const uploadedFile = req.file;
    if (!uploadedFile) {
      res.status(400).json({ error: 'No PDF file uploaded.' });
      return;
    }

    try {
      const isValidPdf = await validatePdfMagicBytes(uploadedFile.path);
      if (!isValidPdf) {
        await fs.unlink(uploadedFile.path).catch(() => {});
        res.status(400).json({ error: 'Invalid PDF header (%PDF- magic bytes missing).' });
        return;
      }

      const parsed = compressBodySchema.safeParse(req.body);
      if (!parsed.success) {
        await fs.unlink(uploadedFile.path).catch(() => {});
        res.status(400).json({ error: 'Invalid compression options', details: parsed.error.flatten() });
        return;
      }

      const opts = parsed.data;
      const inputBytes = new Uint8Array(await fs.readFile(uploadedFile.path));
      const { outputBytes, metrics } = await orchestrateCompression(inputBytes, opts);

      const jobId = uuidv4();
      const safeOutPath = path.join(PATHS.tempOutputs, `${jobId}.pdf`);
      await fs.writeFile(safeOutPath, outputBytes);

      // Delete original upload immediately after processing
      await fs.unlink(uploadedFile.path).catch(() => {});

      const record = {
        id: jobId,
        originalName: uploadedFile.originalname,
        preset: opts.preset,
        targetSizeKb: opts.targetSizeKb,
        grayscale: opts.grayscale,
        stripMetadata: opts.stripMetadata,
        linearize: opts.linearize,
        metrics,
        createdAt: new Date().toISOString(),
      };

      await JobRepository.save(record);

      res.json({
        jobId,
        downloadUrl: `/api/download/${jobId}?name=${encodeURIComponent(
          uploadedFile.originalname.replace(/\.pdf$/i, '') + '_compressed.pdf'
        )}`,
        previewUrl: `/api/preview/${jobId}`,
        ...record,
      });
    } catch (err) {
      await fs.unlink(uploadedFile.path).catch(() => {});
      console.error('[Compress Error]', err);
      res.status(500).json({ error: (err as Error).message || 'Compression failed.' });
    }
  }
);

compressRouter.get('/download/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    res.status(400).json({ error: 'Invalid job ID.' });
    return;
  }

  const filePath = path.join(PATHS.tempOutputs, `${id}.pdf`);
  try {
    await fs.access(filePath);
    const requestedName =
      typeof req.query.name === 'string' && req.query.name.trim().length > 0
        ? req.query.name.replace(/[^\w.\- ()]/g, '_')
        : `compressed_${id.slice(0, 8)}.pdf`;
    res.download(filePath, requestedName);
  } catch {
    res.status(404).json({ error: 'Compressed file expired or not found.' });
  }
});

compressRouter.get('/preview/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    res.status(400).json({ error: 'Invalid job ID.' });
    return;
  }

  const filePath = path.join(PATHS.tempOutputs, `${id}.pdf`);
  try {
    await fs.access(filePath);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline');
    res.sendFile(filePath);
  } catch {
    res.status(404).json({ error: 'Preview expired or not found.' });
  }
});
