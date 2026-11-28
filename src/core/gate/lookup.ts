import type { LedgerEntry } from "@/core/ledger/types";
import type { Lead } from "@/core/lead/types";

// emitDecision() only returns an EmitOutcome string, not the ledger entry it
// wrote — the demo message route needs the actual seq to hand back to the
// approve step, so it re-derives it from the tenant's ledger.
export function findOpenGateRequestSeq(entries: LedgerEntry[], lead_id: string): number | null {
  const resolvedSeqs = new Set(
    entries
      .filter((e) => e.action_type === "gate_approve" || e.action_type === "gate_reject")
      .map((e) => e.subject_ref.ledger_seq),
  );
  const openRequests = entries
    .filter((e) => e.action_type === "gate_request" && e.subject_ref.lead_id === lead_id)
    .filter((e) => !resolvedSeqs.has(e.seq))
    .sort((a, b) => b.seq - a.seq);
  return openRequests[0]?.seq ?? null;
}

// True only if `ledger_seq` is a gate_request belonging to a lead whose
// contact_external_id matches `contact_external_id` — the demo's approve
// route uses this so one visitor's session can never resolve another's gate.
export function gateRequestBelongsToContact(
  entries: LedgerEntry[],
  leads: Lead[],
  ledger_seq: number,
  contact_external_id: string,
): boolean {
  const request = entries.find((e) => e.seq === ledger_seq && e.action_type === "gate_request");
  if (!request?.subject_ref.lead_id) return false;
  const lead = leads.find((l) => l.id === request.subject_ref.lead_id);
  return lead?.contact_external_id === contact_external_id;
}
