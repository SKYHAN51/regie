import { digest } from "@/core/ledger/hash";
import { ledger, type LedgerDB } from "@/core/ledger/ledger";
import type { DecideResponse } from "./types";
import type { ExecuteIntent } from "@/limbs/execute";

// Shared "what to DO with a decision" step, used by both the inbound responder
// and the scheduled heartbeat. Given a logged decide entry, either write a
// gate_request carrying the concrete ExecuteIntent (human must approve) or
// dispatch it straight to the limbs. do_nothing emits nothing.
// Phase 3 (spec 4.7): a send that fails is "dispatch_failed", never "dispatch", and does not throw,
// so one unreachable n8n call cannot stop a follow-up sweep halfway.
export type EmitOutcome = "gate" | "dispatch" | "dispatch_failed" | "none";

export async function emitDecision(
  db: LedgerDB,
  params: {
    tenant_id: string;
    lead_id?: string;
    decideSeq: number;
    decision: DecideResponse;
    channel: string; // fallback channel if the draft doesn't name one
    target: string;  // reply target (phone / chat id / handle)
  },
  dispatchFn: (intent: ExecuteIntent) => Promise<void>,
): Promise<EmitOutcome> {
  const { tenant_id, lead_id, decideSeq, decision, channel, target } = params;
  if (decision.intent === "do_nothing") return "none";

  const intent: ExecuteIntent = {
    tenant_id,
    ledger_seq: decideSeq,
    channel: decision.draft?.channel ?? channel,
    target,
    payload: { text: decision.draft?.text, goal: decision.intent },
  };

  if (decision.requires_human_gate) {
    await ledger.append(db, {
      tenant_id,
      actor: "ai_brain",
      action_type: "gate_request",
      subject_ref: { lead_id },
      input_digest: digest(decision),
      output: { decision, execute: intent },
    });
    return "gate";
  }
  try {
    await dispatchFn(intent);
  } catch (e) {
    console.error(`[emit] dispatch failed for ${tenant_id}:${decideSeq}: ${(e as Error).message}`);
    return "dispatch_failed";
  }
  return "dispatch";
}
