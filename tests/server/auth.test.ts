// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import { authorized, operatorId, telegramAuthorized } from "@/server/auth";

// Phase 3 (spec 4.5): no secret configured means no access; the dev escape never works in production.

const req = (path: string, headers: Record<string, string> = {}) => new Request(`https://regie.test${path}`, { headers });
afterEach(() => vi.unstubAllEnvs());

describe("authorized: fail closed", () => {
  test("refuses everything when REGIE_API_SECRET is unset", () => {
    vi.stubEnv("REGIE_API_SECRET", "");
    expect(authorized(req("/api/gate", { "x-regie-key": "anything" }))).toBe(false);
    expect(authorized(req("/api/gate"))).toBe(false);
  });

  test("the dev escape opens it only outside production", () => {
    vi.stubEnv("REGIE_API_SECRET", "");
    vi.stubEnv("REGIE_AUTH_DISABLED", "1");
    vi.stubEnv("NODE_ENV", "development");
    expect(authorized(req("/api/gate"))).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(authorized(req("/api/gate"))).toBe(false);
  });

  test("accepts the right header and refuses a wrong one", () => {
    vi.stubEnv("REGIE_API_SECRET", "s3cret-value");
    expect(authorized(req("/api/gate", { "x-regie-key": "s3cret-value" }))).toBe(true);
    expect(authorized(req("/api/gate", { "x-regie-key": "s3cret-valuf" }))).toBe(false);
    expect(authorized(req("/api/gate", { "x-regie-key": "short" }))).toBe(false);
  });

  test("?key= works only on /api/tick (it ends up in logs); every other route needs the header", () => {
    vi.stubEnv("REGIE_API_SECRET", "s3cret-value");
    expect(authorized(req("/api/ledger?tenant=t&key=s3cret-value"))).toBe(false);
    expect(authorized(req("/api/tick?tenant=t&key=s3cret-value"))).toBe(true);
  });
});

describe("telegramAuthorized: fail closed", () => {
  test("refuses when TELEGRAM_WEBHOOK_SECRET is unset, accepts the right token", () => {
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "");
    expect(telegramAuthorized(req("/api/ingest/telegram", { "x-telegram-bot-api-secret-token": "x" }))).toBe(false);
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "tg-token");
    expect(telegramAuthorized(req("/api/ingest/telegram", { "x-telegram-bot-api-secret-token": "tg-token" }))).toBe(true);
    expect(telegramAuthorized(req("/api/ingest/telegram", { "x-telegram-bot-api-secret-token": "nope" }))).toBe(false);
  });
});

describe("operatorId: the server says who approved", () => {
  test("REGIE_OPERATOR_ID, or 'operator'", () => {
    vi.stubEnv("REGIE_OPERATOR_ID", "");
    expect(operatorId()).toBe("operator");
    vi.stubEnv("REGIE_OPERATOR_ID", "salih");
    expect(operatorId()).toBe("salih");
  });
});
