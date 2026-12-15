/** Fixed-window per-key limiter. Returns true when the request is allowed. */
export function createRateLimiter(
  limit: number,
  windowMs: number,
  now: () => number = Date.now,
): (key: string) => boolean {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return (key) => {
    const time = now();
    if (buckets.size > 1000) {
      for (const [k, bucket] of buckets) {
        if (bucket.resetAt <= time) buckets.delete(k);
      }
    }
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= time) {
      buckets.set(key, { count: 1, resetAt: time + windowMs });
      return true;
    }
    bucket.count += 1;
    return bucket.count <= limit;
  };
}
