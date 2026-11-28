import { digest } from "@/core/ledger/hash";
import { ledger, type LedgerDB } from "@/core/ledger/ledger";
import { decide } from "@/core/brain/decide";
import { emitDecision } from "@/core/brain/emit";
import { nextStep, type Playbook } from "@/core/bundle/playbook";
import type { Tenant } from "@/core/tenant/types";
import type { Lead } from "@/core/lead/types";
import type { LeadStore } from "@/core/lead/store";
import type { VerticalBundle } from "@/core/bundle/types";
import type { TrustState } from "@/core/trust/types";
import type { ModelClient } from "@/core/brain/types";
import type { ExecuteIntent } from "@/limbs/execute";

export interface LeadProgress {
  playbook: string;
  lastStepIndex: number;
  elapsedSince: number;
}

export interface TickDeps {
  db: LedgerDB;
  store: LeadStore;
  bundle: VerticalBundle;
  playbooks: Record<string, Playbook>;
  trustState: TrustState;
  model: ModelClient;
  dispatchFn: (intent: ExecuteIntent) => Promise<void>;
  now: number;
  // Resolves which playbook a lead is on and how far / how long. Supplied by the
  // caller (v1: derived from ledger/lead history). Returns null if nothing is running.
  leadProgress: (lead: Lead) => LeadProgress | null;
}

// Per-tenant heartbeat (spec §4.8). For each active lead with a DUE playbook
// step: build context → decide → gate ? gate_request : dispatch. A paused tenant
// produces zero actions (Art. 14 halt). Pure orchestration over pieces already built.
export async function tick(tenant: Tenant, deps: TickDeps): Promise<void> {
  if (tenant.status === "paused") return;

  const leads = await deps.store.activeLeads(tenant.id);
  for (const lead of leads) {
    const prog = deps.leadProgress(lead);
    if (!prog) continue;
    const pb = deps.playbooks[prog.playbook];
    if (!pb) continue;

    const step = nextStep(pb, { state: lead.state }, {
      now: deps.now,
      lastStepIndex: prog.lastStepIndex,
      elapsedSince: prog.elapsedSince,
    });
    if (!step.action) continue; // nothing due (waiting) or playbook done

    const decision = await decide(
      {
        tenant_id: tenant.id,
        lead,
        recent_events: [],
        bundle: deps.bundle,
        trust_state: deps.trustState,
        now: new Date(deps.now).toISOString(),
      },
      deps.model,
    );

    const decideEntry = await ledger.append(deps.db, {
      tenant_id: tenant.id,
      actor: "ai_brain",
      action_type: "decide",
      subject_ref: { lead_id: lead.id },
      input_digest: digest({ lead_id: lead.id, step: step.index }),
      output: decision,
      rationale: decision.rationale,
      confidence: decision.confidence,
    });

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
  }
}
