import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { env, PATHS } from '../config/env.js';

fs.mkdirSync(PATHS.tempUploads, { recursive: true });
fs.mkdirSync(PATHS.tempOutputs, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, PATHS.tempUploads);
  },
  filename: (_req, _file, cb) => {
    cb(null, `${uuidv4()}.pdf`);
  },
});

export const uploadPdf = multer({
  storage,
  limits: {
    fileSize: env.MAX_FILE_SIZE_MB * 1024 * 1024,
    files: 10,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.mimetype === 'application/pdf' || ext === '.pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files (.pdf) are accepted.'));
    }
  },
});

export async function validatePdfMagicBytes(filePath: string): Promise<boolean> {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(5);
    const { bytesRead } = await handle.read(buf, 0, 5, 0);
    if (bytesRead < 5) return false;
    return buf.toString('ascii') === '%PDF-';
  } finally {
    await handle.close();
  }
}
