import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { env, PATHS } from './env.js';

export type DbMode = 'mongodb' | 'local-json';

let activeDbMode: DbMode = 'local-json';

export async function connectDatabase(): Promise<DbMode> {
  await fs.mkdir(PATHS.localData, { recursive: true });

  if (env.MONGODB_URI && env.MONGODB_URI.trim().length > 0) {
    try {
      await mongoose.connect(env.MONGODB_URI.trim(), {
        serverSelectionTimeoutMS: 5000,
      });
      activeDbMode = 'mongodb';
      console.log('[DB] Connected to MongoDB Atlas');
      return activeDbMode;
    } catch (err) {
      console.warn('[DB] MongoDB connection failed, falling back to zero-friction local store:', (err as Error).message);
    }
  }

  const localStorePath = path.join(PATHS.localData, 'jobs.json');
  try {
    await fs.access(localStorePath);
  } catch {
    await fs.writeFile(localStorePath, JSON.stringify({ jobs: [] }, null, 2), 'utf8');
  }
  activeDbMode = 'local-json';
  console.log('[DB] Using zero-cost local JSON store at', localStorePath);
  return activeDbMode;
}

export function getDbMode(): DbMode {
  return activeDbMode;
}
