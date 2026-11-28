import { env, requireEnv } from "@/config/env";
import { dispatch, type ExecuteIntent } from "@/limbs/execute";

// Production dispatcher: sends an ExecuteIntent to the tenant's n8n webhook.
// The single place env-config is bound, so routes stay declarative.
export async function dispatchIntent(intent: ExecuteIntent): Promise<void> {
  await dispatch(intent, { fetch, webhookBase: requireEnv("N8N_WEBHOOK_BASE"), secret: env("N8N_WEBHOOK_SECRET") ?? "" });
}
