import { resolve } from "node:path";
import { ingest } from "@/core/ingest/ingest";
import { respondToInbound } from "@/core/inbound/respond";
import { advanceLead } from "@/core/lead/advance";
import { loadBundle } from "@/core/bundle/loader";
import { defaultModel } from "@/server/model";
import { dispatchIntent } from "@/server/dispatch";
import { notifyOwner } from "@/server/notify";
import { allowInboundReply, demoStore, inboundDailyBudget } from "@/server/demo-guard";
import { env } from "@/config/env";
import { ledgerDB, leadStore, getTenant, getTrustState } from "@/server/db";
import type { EmitOutcome } from "@/core/brain/emit";
import type { ContactEvent } from "@/core/contact/types";
import type { Lead } from "@/core/lead/types";

// The live wire-up the ingest route calls: capture the inbound (observe + lead),
// then — unless the tenant is halted — run the brain for an immediate first
// response. Bundle + trust are loaded from data by tenant; nothing here is
// vertical-specific, so the adapter boundary holds.
export async function ingestAndRespond(
  channel: string,
  raw: unknown,
  tenant_id: string,
): Promise<{ event: ContactEvent; lead: Lead; outcome: EmitOutcome }> {
  const db = ledgerDB();
  const store = leadStore();
  const { event, lead } = await ingest(channel, raw, tenant_id, { db, store });

  const tenant = await getTenant(tenant_id);
  if (!tenant) throw new Error(`Unknown tenant: ${tenant_id}`);
  // Halted (Art. 14): still observe the inbound, but take no action.
  if (tenant.status === "paused") return { event, lead, outcome: "none" };
  // Cost guard (2026-12-01): anyone can message the bot. Over the reply limit the inbound stays observed,
  // without a model call, a gate or a notification.
  if (!(await allowInboundReply(demoStore(), tenant_id, event.contact.external_id, Date.now(), inboundDailyBudget()))) {
    console.warn(`[inbound] reply limit reached for tenant ${tenant_id}: observed only`);
    return { event, lead, outcome: "none" };
  }

  const bundle = loadBundle(resolve(process.cwd(), "bundles", `${tenant.vertical_bundle_id}.yaml`));
  const trustState = await getTrustState(tenant_id);

  const { outcome, decision } = await respondToInbound(
    { event, lead, bundle, trustState },
    { db, model: defaultModel(), dispatchFn: dispatchIntent },
  );

  // We engaged (drafted/sent a reply) → advance NEW → RESPONDED so the follow-up
  // engine's silence clock starts from the response.
  if (outcome !== "none" && lead.state === "NEW") {
    await advanceLead(db, store, lead, "RESPONDED", Date.now());
  }

  // A draft is waiting → ping the founder on Telegram so they don't have to
  // watch the control room. Best-effort; never blocks the response.
  if (outcome === "gate") {
    const base = env("REGIE_PUBLIC_URL") ?? "https://regie-five.vercel.app";
    const from = event.contact.name ?? event.contact.external_id;
    const inbound = (event.payload.text ?? "").slice(0, 140);
    const preview = decision.draft?.text ? `\n\nConcept: "${decision.draft.text.slice(0, 140)}"` : "";
    await notifyOwner(
      `🔔 Nieuwe lead wacht op je akkoord\nVan: ${from}\nBericht: "${inbound}"${preview}\n\nKeur goed in de Regiekamer:\n${base}/mission?tenant=${tenant_id}`,
    );
  }
  return { event, lead, outcome };
}
