// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  allowInboundReply, allowVisitor, demoStore, inboundDailyBudget, memoryStore, spendModelCall, validSessionId,
  type DemoStore,
} from "@/server/demo-guard";

// Phase 3 (spec 4.8, D3): one rate-limit store across instances, and a daily model budget for the
// public demo. Without Upstash env, or when the store fails, it falls back to memory, never to "unlimited".

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
const DAY = 86_400_000;
const noon = Date.parse("2026-11-22T12:00:00Z");

describe("the daily model budget", () => {
  test("allows up to the limit, refuses the next call, and starts again the next UTC day", async () => {
    const store = memoryStore();
    for (let i = 0; i < 3; i++) expect(await spendModelCall(store, noon, 3)).toBe(true);
    expect(await spendModelCall(store, noon, 3)).toBe(false);
    expect(await spendModelCall(store, noon + DAY, 3)).toBe(true);
  });

  test("a failing shared store falls back to memory instead of letting everything through", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken: DemoStore = { kind: "upstash", hit: async () => { throw new Error("down"); }, incr: async () => { throw new Error("down"); } };
    for (let i = 0; i < 2; i++) expect(await spendModelCall(broken, noon, 2)).toBe(true);
    expect(await spendModelCall(broken, noon, 2)).toBe(false);
  });
});

describe("the per-visitor limit", () => {
  test("allows max requests per window per visitor, and never stores the raw address", async () => {
    const seen: string[] = [];
    const store = memoryStore();
    const spy: DemoStore = { ...store, hit: (k, m, w) => { seen.push(k); return store.hit(k, m, w); } };
    for (let i = 0; i < 2; i++) expect(await allowVisitor(spy, "203.0.113.7", 2, 60_000)).toBe(true);
    expect(await allowVisitor(spy, "203.0.113.7", 2, 60_000)).toBe(false);
    expect(await allowVisitor(spy, "198.51.100.1", 2, 60_000)).toBe(true);
    expect(seen.every((k) => !k.includes("203.0.113.7") && !k.includes("198.51.100.1"))).toBe(true);
  });
});

// 2026-12-01 cost guards: the session id reached the prompt 3 times and the ledger 4 times at any length.
describe("the demo session id", () => {
  test("accepts the UUID the demo page generates", () => {
    expect(validSessionId(crypto.randomUUID())).toBe(true);
    expect(validSessionId(crypto.randomUUID().toUpperCase())).toBe(true);
  });

  test("refuses anything else, so a long id never reaches the prompt or the ledger", () => {
    for (const bad of ["", "abc", "x".repeat(100_000), `${crypto.randomUUID()}x`, ` ${crypto.randomUUID()}`, 42, null, undefined]) {
      expect(validSessionId(bad)).toBe(false);
    }
  });
});

// 2026-12-01 cost guards: the production inbound path (Telegram) had no limit at all.
describe("the inbound guard", () => {
  test("allows 10 model replies per contact per hour; another contact still passes", async () => {
    const store = memoryStore();
    for (let i = 0; i < 10; i++) expect(await allowInboundReply(store, "t1", "5550001", noon, 200)).toBe(true);
    expect(await allowInboundReply(store, "t1", "5550001", noon, 200)).toBe(false);
    expect(await allowInboundReply(store, "t1", "5550002", noon, 200)).toBe(true);
  });

  test("stops every contact past the tenant's daily budget until the next UTC day; tenants do not share it", async () => {
    const store = memoryStore();
    for (const c of ["a", "b", "c"]) expect(await allowInboundReply(store, "t1", c, noon, 3)).toBe(true);
    expect(await allowInboundReply(store, "t1", "d", noon, 3)).toBe(false);
    expect(await allowInboundReply(store, "t2", "a", noon, 3)).toBe(true);
    expect(await allowInboundReply(store, "t1", "e", noon + DAY, 3)).toBe(true);
  });

  test("a contact over its hourly limit does not use up the tenant's budget", async () => {
    const store = memoryStore();
    for (let i = 0; i < 12; i++) await allowInboundReply(store, "t1", "a", noon, 11);
    expect(await allowInboundReply(store, "t1", "b", noon, 11)).toBe(true);
  });

  test("never stores the raw contact id", async () => {
    const seen: string[] = [];
    const store = memoryStore();
    const spy: DemoStore = {
      ...store,
      hit: (k, m, w) => { seen.push(k); return store.hit(k, m, w); },
      incr: (k, t) => { seen.push(k); return store.incr(k, t); },
    };
    await allowInboundReply(spy, "t1", "5074500001", noon, 200);
    expect(seen.length).toBe(2);
    expect(seen.every((k) => !k.includes("5074500001"))).toBe(true);
  });

  test("a failing shared store falls back to memory instead of letting everything through", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken: DemoStore = { kind: "upstash", hit: async () => { throw new Error("down"); }, incr: async () => { throw new Error("down"); } };
    for (let i = 0; i < 2; i++) expect(await allowInboundReply(broken, "t1", `c${i}`, noon, 2)).toBe(true);
    expect(await allowInboundReply(broken, "t1", "c3", noon, 2)).toBe(false);
  });

  test("REGIE_INBOUND_DAILY_CALLS sets the daily budget, default 200", () => {
    vi.stubEnv("REGIE_INBOUND_DAILY_CALLS", "");
    expect(inboundDailyBudget()).toBe(200);
    vi.stubEnv("REGIE_INBOUND_DAILY_CALLS", "50");
    expect(inboundDailyBudget()).toBe(50);
    vi.stubEnv("REGIE_INBOUND_DAILY_CALLS", "nonsense");
    expect(inboundDailyBudget()).toBe(200);
  });
});

describe("demoStore", () => {
  test("is memory without Upstash env, and memory when the env is malformed", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("KV_REST_API_URL", "");
    vi.stubEnv("KV_REST_API_TOKEN", "");
    expect(demoStore({ fresh: true }).kind).toBe("memory");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "rediss://not-a-rest-url");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "t");
    expect(demoStore({ fresh: true }).kind).toBe("memory");
  });

  test("is upstash when the REST env is set", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "t");
    expect(demoStore({ fresh: true }).kind).toBe("upstash");
  });

  // A store connected through the Vercel marketplace (as on skyhan.app) exposes the KV_ names instead.
  test("is upstash with the Vercel KV integration names", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("KV_REST_API_URL", "https://example.upstash.io");
    vi.stubEnv("KV_REST_API_TOKEN", "t");
    expect(demoStore({ fresh: true }).kind).toBe("upstash");
  });
});
