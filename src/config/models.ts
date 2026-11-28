// Model tier config (spec §7). Model identities are config, not hardcoded,
// so the tier can be re-pointed as prices/models change.
export const MODELS = {
  frontier: process.env.REGIE_MODEL_FRONTIER ?? "claude-sonnet-5",
  cheap:    process.env.REGIE_MODEL_CHEAP    ?? "claude-haiku-4-5-20251001",
} as const;
