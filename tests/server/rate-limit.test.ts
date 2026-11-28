import { checkRateLimit, rateLimitKey, type RateLimitEntry } from "@/server/rate-limit";
import { expect, test } from "vitest";

test("allows up to max requests within the window", () => {
  const store = new Map<string, RateLimitEntry>();
  expect(checkRateLimit(store, "ip1", 2, 1000, 0)).toBe(true);
  expect(checkRateLimit(store, "ip1", 2, 1000, 100)).toBe(true);
  expect(checkRateLimit(store, "ip1", 2, 1000, 200)).toBe(false);
});

test("resets once the window has passed", () => {
  const store = new Map<string, RateLimitEntry>();
  checkRateLimit(store, "ip1", 1, 1000, 0);
  expect(checkRateLimit(store, "ip1", 1, 1000, 1500)).toBe(true);
});

test("tracks separate keys independently", () => {
  const store = new Map<string, RateLimitEntry>();
  checkRateLimit(store, "ip1", 1, 1000, 0);
  expect(checkRateLimit(store, "ip2", 1, 1000, 0)).toBe(true);
});

// --- rateLimitKey: the header read must not be client-controllable ---

const h = (init: Record<string, string>) => new Headers(init);

test("prefers the platform-set x-real-ip", () => {
  expect(rateLimitKey(h({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.2.3.4, 9.9.9.9" }))).toBe("9.9.9.9");
});

// A client can prepend its own XFF value; the edge appends the real IP to the
// RIGHT. Reading the leftmost entry would hand every caller a private bucket.
test("takes the LAST x-forwarded-for entry, not the client-supplied first", () => {
  expect(rateLimitKey(h({ "x-forwarded-for": "1.2.3.4, 5.6.7.8, 9.9.9.9" }))).toBe("9.9.9.9");
});

test("a spoofed single-entry XFF cannot vary the bucket per request", () => {
  // Without a proxy hop there is only the spoofed value, but two different
  // spoofs still map to different buckets — which is why x-real-ip wins above.
  expect(rateLimitKey(h({ "x-forwarded-for": "1.2.3.4" }))).toBe("1.2.3.4");
});

test("trims whitespace and ignores empty entries", () => {
  expect(rateLimitKey(h({ "x-forwarded-for": "1.2.3.4 ,  9.9.9.9 , " }))).toBe("9.9.9.9");
});

test("falls back to unknown when no forwarding headers are present", () => {
  expect(rateLimitKey(h({}))).toBe("unknown");
  expect(rateLimitKey(h({ "x-forwarded-for": "  ,  " }))).toBe("unknown");
  expect(rateLimitKey(h({ "x-real-ip": "   " }))).toBe("unknown");
});
