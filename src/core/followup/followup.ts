import { digest } from "@/core/ledger/hash";
import { ledger, type LedgerDB } from "@/core/ledger/ledger";
import { decide } from "@/core/brain/decide";
import { emitDecision } from "@/core/brain/emit";
import { advanceLead } from "@/core/lead/advance";
import type { Lead } from "@/core/lead/types";
import type { LeadStore } from "@/core/lead/store";
import type { Tenant } from "@/core/tenant/types";
import type { VerticalBundle } from "@/core/bundle/types";
import type { TrustState } from "@/core/trust/types";
import type { ModelClient, DecideResponse } from "@/core/brain/types";
import type { ExecuteIntent } from "@/limbs/execute";

// The follow-up engine (spec: "no lead is ever lost"). Runs on a schedule. For
// each active lead:
//  - RESPONDED and silent past `followupAfterMs` → the brain drafts a gentle
//    nudge (gated like any action) and the lead moves to NURTURING.
//  - NURTURING and silent past `expireAfterMs` → the lead expires to LOST.
// Silence is measured from lead.updated_at, which ingest refreshes on every
// inbound — so a lead that replies resets its own clock and won't be chased.
export const FOLLOWUP_SITUATION =
  "De lead heeft niet gereageerd op je vorige bericht. Schrijf één korte, vriendelijke follow-up zonder druk; do_nothing als opvolgen niet gepast is.";

export interface FollowupConfig {
  followupAfterMs: number;
  expireAfterMs: number;
}

export interface FollowupDeps {
  db: LedgerDB;
  store: LeadStore;
  bundle: VerticalBundle;
  trustState: TrustState;
  model: ModelClient;
  dispatchFn: (intent: ExecuteIntent) => Promise<void>;
  now: number;
  config: FollowupConfig;
  onNudge?: (lead: Lead, decision: DecideResponse) => Promise<void>; // e.g. notify owner
}

export async function runFollowups(
  tenant: Tenant,
  deps: FollowupDeps,
): Promise<{ nudged: number; expired: number }> {
  if (tenant.status === "paused") return { nudged: 0, expired: 0 };

  const leads = await deps.store.activeLeads(tenant.id);
  let nudged = 0;
  let expired = 0;

  for (const lead of leads) {
    const silence = deps.now - Date.parse(lead.updated_at);

    if (lead.state === "RESPONDED" && silence >= deps.config.followupAfterMs) {
      const decision = await decide(
        {
          tenant_id: tenant.id,
          lead,
          recent_events: [],
          bundle: deps.bundle,
          trust_state: deps.trustState,
          now: new Date(deps.now).toISOString(),
          situation: FOLLOWUP_SITUATION,
        },
        deps.model,
      );

      const decideEntry = await ledger.append(deps.db, {
        tenant_id: tenant.id,
        actor: "ai_brain",
        action_type: "decide",
        subject_ref: { lead_id: lead.id },
        input_digest: digest({ lead_id: lead.id, situation: "follow_up" }),
        output: decision,
        rationale: decision.rationale,
        confidence: decision.confidence,
      });

      if (decision.intent !== "do_nothing") {
        await emitDecision(
          deps.db,
          {
            tenant_id: tenant.id,
            lead_id: lead.id,
            decideSeq: decideEntry.seq,
            decision,
            channel: lead.channel_first_seen,
            target: lead.contact_external_id,
          },
          deps.dispatchFn,
        );
        if (decision.requires_human_gate && deps.onNudge) await deps.onNudge(lead, decision);
      }
      // Move on regardless (drafted or declined) so we don't re-draft every tick.
      await advanceLead(deps.db, deps.store, lead, "NURTURING", deps.now);
      nudged += 1;
    } else if (lead.state === "NURTURING" && silence >= deps.config.expireAfterMs) {
      await advanceLead(deps.db, deps.store, lead, "LOST", deps.now);
      expired += 1;
    }
  }

  return { nudged, expired };
}
