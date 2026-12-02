import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function generateApiKey(): string {
  return 'dsk_' + randomBytes(32).toString('hex');
}

export function hashApiKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex');
}

export function timingSafeTokenEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a, 'utf8').digest();
  const hb = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(ha, hb);
}

export interface RateLimitOptions {
  windowMs: number;
  maxPerKey: number;
  maxPerIp: number;
}

export const DEFAULT_RATE_LIMIT: RateLimitOptions = {
  windowMs: 60_000,
  maxPerKey: 300,
  maxPerIp: 600,
};

interface Counter {
  count: number;
  resetAt: number;
}

/** Fixed-window in-memory rate limiter keyed by IP and API key hash. */
export class RateLimiter {
  private buckets = new Map<string, Counter>();

  constructor(private readonly opts: RateLimitOptions = DEFAULT_RATE_LIMIT) {}

  allow(bucketKey: string, limit: number, now: number = Date.now()): boolean {
    if (this.buckets.size > 5000) {
      for (const [k, v] of this.buckets) {
        if (v.resetAt <= now) this.buckets.delete(k);
      }
    }
    const existing = this.buckets.get(bucketKey);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(bucketKey, { count: 1, resetAt: now + this.opts.windowMs });
      return true;
    }
    if (existing.count >= limit) return false;
    existing.count++;
    return true;
  }

  check(ip: string, keyHash?: string, now: number = Date.now()): boolean {
    if (!this.allow(`ip:${ip}`, this.opts.maxPerIp, now)) return false;
    if (keyHash && !this.allow(`key:${keyHash}`, this.opts.maxPerKey, now)) return false;
    return true;
  }
}
