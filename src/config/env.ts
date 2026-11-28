// Typed access to the environment. Throws early if a required var is missing
// in a context that needs it (call `requireEnv` at the edge, not at import).
export function env(name: string): string | undefined {
  return process.env[name];
}

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

export const ENV_KEYS = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_KEY",
  "REGIE_LLM_PROVIDER", // "openai" | "anthropic"
  "REGIE_MODEL_FRONTIER",
  "REGIE_MODEL_CHEAP",
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "N8N_WEBHOOK_BASE",
  "N8N_WEBHOOK_SECRET",         // sent as x-regie-dispatch-key; n8n's execute webhook checks it
  "TELEGRAM_BOT_TOKEN",         // for owner notifications
  "REGIE_OWNER_TELEGRAM_CHAT",  // founder's chat id (where alerts land)
  "REGIE_PUBLIC_URL",           // control-room base URL for notification links
  "FOLLOWUP_DELAY_MINUTES",     // silence before a follow-up nudge (default 1440)
  "EXPIRE_DELAY_MINUTES",       // silence before a lead expires to LOST (default 4320)
  "REGIE_API_SECRET",           // guards control + machine endpoints (x-regie-key / ?key=)
  "TELEGRAM_WEBHOOK_SECRET",    // Telegram setWebhook secret_token, verified on ingest
  "REGIE_DEMO_TENANT_ID",       // fixed id of the public glass-box demo tenant
] as const;
