import { Redis } from 'ioredis';
import { config } from './config';
import { AppError } from './errors';

export const redis = config.REDIS_URL ? new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2 }) : null;
redis?.on('error', (e: Error) => console.error('[redis]', e.message));

const memory = new Map<string, { count: number; resetAt: number }>();
setInterval(() => { const now = Date.now(); for (const [k, v] of memory) if (v.resetAt < now) memory.delete(k); }, 60_000).unref();

/** Fixed-window limit. Shared through Redis when configured, otherwise per process. */
export async function rateLimit(key: string, max: number, windowSec = 60): Promise<void> {
  let count: number;
  if (redis) {
    const k = `rl:${key}:${Math.floor(Date.now() / 1000 / windowSec)}`;
    const res = await redis.multi().incr(k).expire(k, windowSec * 2).exec();
    count = Number(res?.[0]?.[1] ?? 0);
  } else {
    const now = Date.now(), cur = memory.get(key);
    if (!cur || cur.resetAt < now) { memory.set(key, { count: 1, resetAt: now + windowSec * 1000 }); return; }
    count = ++cur.count;
  }
  if (count > max) throw new AppError(429, 'rate_limited', 'Too many requests. Wait a minute and try again.');
}
