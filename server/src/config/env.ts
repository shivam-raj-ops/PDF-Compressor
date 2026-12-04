import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().optional().default(''),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(50),
  TEMP_TTL_MINUTES: z.coerce.number().positive().default(20),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

export const env = envSchema.parse(process.env);

export const PATHS = {
  root: path.resolve(__dirname, '../../..'),
  tempUploads: path.resolve(__dirname, '../../temp/uploads'),
  tempOutputs: path.resolve(__dirname, '../../temp/outputs'),
  localData: path.resolve(__dirname, '../../data'),
  clientDist: path.resolve(__dirname, '../../../client/dist'),
};
