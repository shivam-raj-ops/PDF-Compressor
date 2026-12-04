import fs from 'node:fs/promises';
import path from 'node:path';
import cron from 'node-cron';
import { env, PATHS } from '../config/env.js';

async function purgeExpiredFiles(dir: string, ttlMs: number): Promise<void> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const now = Date.now();
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const fullPath = path.join(dir, entry.name);
      try {
        const stat = await fs.stat(fullPath);
        if (now - stat.mtimeMs > ttlMs) {
          await fs.unlink(fullPath);
        }
      } catch {
        // Ignore race condition if file already deleted
      }
    }
  } catch {
    // Directory may not exist yet
  }
}

export function startCleanupScheduler(): void {
  const ttlMs = env.TEMP_TTL_MINUTES * 60 * 1000;
  // Run every 5 minutes to keep ₹0 disk footprint clean
  cron.schedule('*/5 * * * *', () => {
    void purgeExpiredFiles(PATHS.tempUploads, ttlMs);
    void purgeExpiredFiles(PATHS.tempOutputs, ttlMs);
  });
}
