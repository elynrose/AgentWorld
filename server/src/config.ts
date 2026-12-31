import { z } from 'zod';

const flag = (fallback: boolean) => z.enum(['true', 'false']).default(fallback ? 'true' : 'false').transform((v) => v === 'true');
const schema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().default(8787),
  FIREBASE_PROJECT_ID: z.string().min(1),
  FIREBASE_STORAGE_BUCKET: z.string().min(1),
  WEB_ORIGINS: z.string().default('http://localhost:5173').transform((s) => s.split(',').map((o) => o.trim()).filter(Boolean)),
  PUBLIC_API_URL: z.string().default('http://localhost:8787'),
  FIREBASE_AUTH_EMULATOR_HOST: z.string().optional(),
  FIRESTORE_EMULATOR_HOST: z.string().optional(),
  STORAGE_EMULATOR_HOST: z.string().optional(),
  MAX_FILE_MB: z.coerce.number().positive().default(15),
  USER_QUOTA_MB: z.coerce.number().positive().default(500),
  REQUIRE_VERIFIED_EMAIL: flag(true),
  REDIS_URL: z.string().optional(),
  CLAMAV_HOST: z.string().optional(),
  CLAMAV_PORT: z.coerce.number().default(3310),
  WORLD_SPEED: z.coerce.number().positive().default(1),
  TTS_PROVIDER: z.enum(['browser', 'google']).default('browser'),
});
export const config = schema.parse(process.env);

const emulators = [config.FIREBASE_AUTH_EMULATOR_HOST, config.FIRESTORE_EMULATOR_HOST, config.STORAGE_EMULATOR_HOST].filter(Boolean).length;
// The Auth emulator accepts unsigned tokens, so production must never start with one configured.
if (config.NODE_ENV === 'production' && emulators) throw new Error('Remove the *_EMULATOR_HOST variables before running in production.');
if (emulators !== 0 && emulators !== 3) throw new Error('Set all three *_EMULATOR_HOST variables, or none. A mix would send some data to a real project.');
