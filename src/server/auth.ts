import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@/config/env";

// Shared-secret gate for the sensitive endpoints. The secret arrives as an
// `x-regie-key` header (control room, n8n). Phase 3 (spec 4.5): fail closed. An
// unset secret refuses everything; only REGIE_AUTH_DISABLED=1 outside production
// opens it, for local development. `?key=` ends up in logs, so it is accepted on
// /api/tick alone, until its scheduler sends the header.

/** Constant-time equality over digests, so neither the length nor a prefix leaks. */
function same(provided: string | null, secret: string): boolean {
  if (!provided) return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

function devOpen(): boolean {
  return env("REGIE_AUTH_DISABLED") === "1" && env("NODE_ENV") !== "production";
}

export function authorized(req: Request): boolean {
  const secret = env("REGIE_API_SECRET");
  if (!secret) return devOpen();
  const url = new URL(req.url);
  if (same(req.headers.get("x-regie-key"), secret)) return true;
  if (url.pathname === "/api/tick" && same(url.searchParams.get("key"), secret)) {
    console.warn("[auth] /api/tick authorised via ?key= (deprecated): send the x-regie-key header instead");
    return true;
  }
  return false;
}

// Telegram signs its webhook calls with a secret token it echoes in this header
// (set via setWebhook?secret_token=). Only Telegram knows it, so a match proves
// the call really came from Telegram. Fail closed like `authorized`.
export function telegramAuthorized(req: Request): boolean {
  const secret = env("TELEGRAM_WEBHOOK_SECRET");
  if (!secret) return devOpen();
  return same(req.headers.get("x-telegram-bot-api-secret-token"), secret);
}

/** Who approved or halted: set by the server (REGIE_OPERATOR_ID), never taken from the request body. */
export function operatorId(): string {
  return env("REGIE_OPERATOR_ID") || "operator";
}
