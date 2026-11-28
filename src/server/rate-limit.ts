// Minimal fixed-window rate limiter. In-memory and per-instance — acceptable
// for a low-stakes public demo (spec §5); not a general-purpose limiter.
export interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export function checkRateLimit(
  store: Map<string, RateLimitEntry>,
  key: string,
  max: number,
  windowMs: number,
  now: number = Date.now(),
): boolean {
  const entry = store.get(key);
  if (!entry || now >= entry.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count += 1;
  return true;
}

// The bucket key for a request. `x-forwarded-for` is client-settable: a caller
// can send its own `X-Forwarded-For: 1.2.3.4` and the edge proxy APPENDS the
// real client IP to the right, so the LEFTMOST entry is attacker-controlled and
// reading it hands every caller their own private bucket. Prefer `x-real-ip`
// (platform-set, not forwarded through), and otherwise take the LAST XFF entry
// — the hop closest to our own edge.
export function rateLimitKey(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const parts = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  return parts.length > 0 ? parts[parts.length - 1] : "unknown";
}
