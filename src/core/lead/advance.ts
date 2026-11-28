import { digest } from "@/core/ledger/hash";
import { ledger, type LedgerDB } from "@/core/ledger/ledger";
import { canTransition } from "./stateMachine";
import type { Lead, LeadState } from "./types";
import type { LeadStore } from "./store";

// Advance a lead's state: write a `state_change` ledger entry (the receipt) and
// persist the new state + updated_at. No-op if the transition is illegal or a
// no-change, so callers never crash on a race. `now` is injected for testability.
export async function advanceLead(
  db: LedgerDB,
  store: LeadStore,
  lead: Lead,
  to: LeadState,
  now: number,
  extra?: { value_estimate?: number },
): Promise<Lead> {
  if (lead.state === to || !canTransition(lead.state, to)) return lead;
  const updated: Lead = { ...lead, state: to, updated_at: new Date(now).toISOString() };
  await ledger.append(db, {
    tenant_id: lead.tenant_id,
    actor: "system",
    action_type: "state_change",
    subject_ref: { lead_id: lead.id },
    input_digest: digest({ lead_id: lead.id, from: lead.state, to }),
    output: {
      from: lead.state,
      to,
      ...(extra?.value_estimate != null ? { value_estimate: extra.value_estimate } : {}),
    },
  });
  await store.update(updated);
  return updated;
}
