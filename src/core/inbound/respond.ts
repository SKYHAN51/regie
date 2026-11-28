import { digest } from "@/core/ledger/hash";
import { ledger, type LedgerDB } from "@/core/ledger/ledger";
import { decide } from "@/core/brain/decide";
import { emitDecision, type EmitOutcome } from "@/core/brain/emit";
import type { ContactEvent } from "@/core/contact/types";
import type { Lead } from "@/core/lead/types";
import type { VerticalBundle } from "@/core/bundle/types";
import type { TrustState } from "@/core/trust/types";
import type { ModelClient, DecideResponse } from "@/core/brain/types";
import type { ExecuteIntent } from "@/limbs/execute";

export interface RespondDeps {
  db: LedgerDB;
  model: ModelClient;
  dispatchFn: (intent: ExecuteIntent) => Promise<void>;
}

// Immediate inbound handling: a freshly ingested event → run the brain → log
// `decide` → gate_request (founder-safe default at trust 0) or dispatch. This is
// the "answer the new inbound promptly" behaviour done synchronously, so a live
// message shows a draft in the control room right away. Scheduled follow-ups
// (later steps in a playbook) come from the heartbeat; this is the first touch.
export async function respondToInbound(
  input: { event: ContactEvent; lead: Lead; bundle: VerticalBundle; trustState: TrustState },
  deps: RespondDeps,
): Promise<{ outcome: EmitOutcome; decision: DecideResponse }> {
  const { event, lead, bundle, trustState } = input;

  const decision = await decide(
    {
      tenant_id: lead.tenant_id,
      lead,
      recent_events: [event],
      bundle,
      trust_state: trustState,
      now: new Date().toISOString(),
    },
    deps.model,
  );

  const decideEntry = await ledger.append(deps.db, {
    tenant_id: lead.tenant_id,
    actor: "ai_brain",
    action_type: "decide",
    subject_ref: { lead_id: lead.id },
    input_digest: digest({ event_id: event.id }),
    output: decision,
    rationale: decision.rationale,
    confidence: decision.confidence,
  });

  const outcome = await emitDecision(
    deps.db,
    {
      tenant_id: lead.tenant_id,
      lead_id: lead.id,
      decideSeq: decideEntry.seq,
      decision,
      channel: event.channel,
      target: event.contact.external_id,
    },
    deps.dispatchFn,
  );
  return { outcome, decision };
}
