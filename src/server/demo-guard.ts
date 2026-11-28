import { createHmac } from "node:crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { env } from "@/config/env";
import { checkRateLimit, type RateLimitEntry } from "@/server/rate-limit";

// Phase 3 (spec 4.8, D3): the public demo's cost guard. One rate-limit store shared by every
// instance (Upstash, as on skyhan.app, keys prefixed `regie:demo`), plus a daily budget of model
// calls across all visitors. Without Upstash env, or whenever the store fails, it falls back to
// memory per instance: weaker, but never "unlimited".
// 2026-12-01 cost guards: the same store also caps model replies on the production inbound path, and the
// demo accepts only the UUID session id its page generates.

export interface DemoStore {
  kind: "memory" | "upstash";
  /** true while `key` is under `max` hits in its window */
  hit(key: string, max: number, windowMs: number): Promise<boolean>;
  /** increments a counter that expires after `ttlSec`, returning the new value */
  incr(key: string, ttlSec: number): Promise<number>;
}

export function memoryStore(): DemoStore {
  const windows = new Map<string, RateLimitEntry>();
  const counters = new Map<string, number>();
  return {
    kind: "memory",
    async hit(key, max, windowMs) {
      return checkRateLimit(windows, key, max, windowMs);
    },
    async incr(key) {
      const n = (counters.get(key) ?? 0) + 1;
      counters.set(key, n);
      return n;
    },
  };
}

const PREFIX = "regie:demo";
const STORE_TIMEOUT_MS = 500;

function upstashStore(url: string, token: string): DemoStore {
  const redis = new Redis({ url, token });
  const limiters = new Map<string, Ratelimit>();
  return {
    kind: "upstash",
    async hit(key, max, windowMs) {
      const id = `${max}/${windowMs}`;
      let rl = limiters.get(id);
      if (!rl) {
        rl = new Ratelimit({ redis, prefix: PREFIX, analytics: false, timeout: STORE_TIMEOUT_MS,
          limiter: Ratelimit.fixedWindow(max, `${windowMs / 1000} s` as `${number} s`) });
        limiters.set(id, rl);
      }
      const r = await rl.limit(key);
      if (r.reason === "timeout") throw new Error("store timeout");
      return r.success;
    },
    async incr(key, ttlSec) {
      const n = await redis.incr(`${PREFIX}:${key}`);
      if (n === 1) await redis.expire(`${PREFIX}:${key}`, ttlSec);
      return n;
    },
  };
}

let cached: DemoStore | undefined;
/** Upstash when its REST env is set and well-formed, otherwise memory. The KV_ names are what a store
 *  connected through the Vercel marketplace provides (the same fallback as @upstash/redis's fromEnv). */
export function demoStore(opts: { fresh?: boolean } = {}): DemoStore {
  if (cached && !opts.fresh) return cached;
  const url = env("UPSTASH_REDIS_REST_URL") || env("KV_REST_API_URL");
  const token = env("UPSTASH_REDIS_REST_TOKEN") || env("KV_REST_API_TOKEN");
  let store: DemoStore;
  if (url && token && url.startsWith("https://")) {
    store = upstashStore(url, token);
  } else {
    if (url || token) console.warn("[demo-guard] Upstash env incomplete or not an https REST URL; using memory");
    store = memoryStore();
  }
  if (!opts.fresh) cached = store;
  return store;
}

// When the shared store fails, each store falls back to its own memory twin.
const fallbacks = new WeakMap<DemoStore, DemoStore>();
async function guarded<T>(store: DemoStore, run: (s: DemoStore) => Promise<T>): Promise<T> {
  try {
    return await run(store);
  } catch (e) {
    console.warn(`[demo-guard] ${store.kind} store failed (${(e as Error).message}); using memory`);
    let mem = fallbacks.get(store);
    if (!mem) fallbacks.set(store, (mem = memoryStore()));
    return run(mem);
  }
}

/** The store only ever sees a keyed hash of an address or contact id, never the id itself. */
const hashedKey = (kind: string, id: string) =>
  `${kind}:${createHmac("sha256", env("RATE_LIMIT_SALT") || "regie-demo").update(id).digest("hex").slice(0, 32)}`;

const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);

export function allowVisitor(store: DemoStore, ip: string, max: number, windowMs: number): Promise<boolean> {
  return guarded(store, (s) => s.hit(hashedKey("visitor", ip), max, windowMs));
}

/** One model call against today's (UTC) budget; false once `max` calls were spent today. */
export async function spendModelCall(store: DemoStore, now: number, max: number): Promise<boolean> {
  return (await guarded(store, (s) => s.incr(`budget:${utcDay(now)}`, 2 * 86_400))) <= max;
}

function positiveInt(name: string, fallback: number): number {
  const n = Number(env(name));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/** REGIE_DEMO_DAILY_CALLS, default 300. */
export function dailyBudget(): number {
  return positiveInt("REGIE_DEMO_DAILY_CALLS", 300);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The demo page sends crypto.randomUUID(). Anything else, of any length, never reaches the prompt or the ledger. */
export function validSessionId(id: unknown): id is string {
  return typeof id === "string" && UUID.test(id);
}

const INBOUND_PER_CONTACT = 10;
const HOUR_MS = 3_600_000;

/**
 * The production inbound path answers every message with a model call, a gate and a notification, and anyone
 * can message the bot. At most INBOUND_PER_CONTACT replies per contact per hour, and `daily` per tenant per UTC
 * day. The contact is checked first, so one flooding contact does not use up the tenant's budget.
 */
export async function allowInboundReply(
  store: DemoStore,
  tenant_id: string,
  contact_id: string,
  now: number,
  daily: number,
): Promise<boolean> {
  const contactKey = hashedKey("contact", `${tenant_id}:${contact_id}`);
  if (!(await guarded(store, (s) => s.hit(contactKey, INBOUND_PER_CONTACT, HOUR_MS)))) return false;
  return (await guarded(store, (s) => s.incr(`inbound:${tenant_id}:${utcDay(now)}`, 2 * 86_400))) <= daily;
}

/** REGIE_INBOUND_DAILY_CALLS, default 200. */
export function inboundDailyBudget(): number {
  return positiveInt("REGIE_INBOUND_DAILY_CALLS", 200);
}
