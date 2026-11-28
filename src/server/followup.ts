import { resolve } from "node:path";
import { runFollowups } from "@/core/followup/followup";
import { loadBundle } from "@/core/bundle/loader";
import { defaultModel } from "@/server/model";
import { dispatchIntent } from "@/server/dispatch";
import { notifyOwner } from "@/server/notify";
import { env } from "@/config/env";
import { ledgerDB, leadStore, getTenant, getTrustState } from "@/server/db";
import { expireGates } from "@/core/gate/expire";
import { gateTtlMs } from "@/server/gate";

const MIN = 60_000;
function minutesEnv(name: string, fallback: number): number {
  const v = Number(env(name));
  return Number.isFinite(v) && v > 0 ? v * MIN : fallback * MIN;
}

// One follow-up sweep for a tenant, called by the scheduler (n8n → /api/tick).
// Loads bundle + trust from data; nudges silent leads (gated) and expires the
// long-silent ones. Founder gets a Telegram ping for each gated nudge.
export async function runFollowupsForTenant(
  tenant_id: string,
): Promise<{ nudged: number; expired: number; gatesExpired: number }> {
  const tenant = await getTenant(tenant_id);
  if (!tenant) throw new Error(`Unknown tenant: ${tenant_id}`);

  const bundle = loadBundle(resolve(process.cwd(), "bundles", `${tenant.vertical_bundle_id}.yaml`));
  const trustState = await getTrustState(tenant_id);
  const base = env("REGIE_PUBLIC_URL") ?? "https://regie-five.vercel.app";

  // Phase 3 (spec 4.4): proposals nobody approved in time are closed on the record first.
  // A closure is a rejection, so it also runs during a halt: it carries nothing out.
  const gatesExpired = await expireGates(ledgerDB(), tenant_id, { now: Date.now(), ttlMs: gateTtlMs() });

  const result = await runFollowups(tenant, {
    db: ledgerDB(),
    store: leadStore(),
    bundle,
    trustState,
    model: defaultModel(),
    dispatchFn: dispatchIntent,
    now: Date.now(),
    config: {
      followupAfterMs: minutesEnv("FOLLOWUP_DELAY_MINUTES", 24 * 60), // default 24h
      expireAfterMs: minutesEnv("EXPIRE_DELAY_MINUTES", 72 * 60), // default 72h
    },
    onNudge: async (lead, decision) => {
      const preview = decision.draft?.text ? `\n\nConcept: "${decision.draft.text.slice(0, 140)}"` : "";
      await notifyOwner(
        `🔔 Follow-up wacht op je akkoord (lead ${lead.contact_external_id})${preview}\n\nKeur goed:\n${base}/mission?tenant=${tenant_id}`,
      );
    },
  });
  return { ...result, gatesExpired };
}
