import { verifyEntries, type VerifyResult } from "@/core/ledger/ledger";
import type { LedgerEntry } from "@/core/ledger/types";

// Pure projection for the Verantwoording (accountability) view (spec §8, Art. 12).
// Everything is derived from the ledger, so the report IS the audit trail.
export interface VerantwoordingState {
  chain: VerifyResult;
  total: number;
  gate: { requested: number; approved: number; rejected: number; approvalRate: number | null };
  reverts: number;
  actorCounts: Record<string, number>;
  modelUsage: Record<string, number>;
  executes: { seq: number; ts: string; reverted: boolean }[]; // revert affordance targets
  rows: LedgerEntry[]; // full audit, seq ascending
}

export function projectVerantwoording(input: LedgerEntry[], opts: { legacyUntilSeq?: number } = {}): VerantwoordingState {
  const rows = [...input].sort((a, b) => a.seq - b.seq);

  const revertedSeqs = new Set<number>();
  for (const e of rows) {
    if (e.action_type === "revert" && e.subject_ref.ledger_seq != null) revertedSeqs.add(e.subject_ref.ledger_seq);
  }

  const actorCounts: Record<string, number> = {};
  const modelUsage: Record<string, number> = {};
  const gate = { requested: 0, approved: 0, rejected: 0, approvalRate: null as number | null };
  const executes: { seq: number; ts: string; reverted: boolean }[] = [];
  let reverts = 0;

  for (const e of rows) {
    actorCounts[e.actor] = (actorCounts[e.actor] ?? 0) + 1;
    if (e.model_used) modelUsage[e.model_used] = (modelUsage[e.model_used] ?? 0) + 1;
    if (e.action_type === "gate_request") gate.requested += 1;
    if (e.action_type === "gate_approve") gate.approved += 1;
    if (e.action_type === "gate_reject") gate.rejected += 1;
    if (e.action_type === "revert") reverts += 1;
    if (e.action_type === "execute") executes.push({ seq: e.seq, ts: e.ts, reverted: revertedSeqs.has(e.seq) });
  }
  const resolved = gate.approved + gate.rejected;
  gate.approvalRate = resolved > 0 ? gate.approved / resolved : null;

  return {
    chain: verifyEntries(rows, opts),
    total: rows.length,
    gate,
    reverts,
    actorCounts,
    modelUsage,
    executes,
    rows,
  };
}

/** The Verantwoording header (spec 4.1): what the verifier proved, without overstating old v1 entries. */
export function chainLabel(chain: VerifyResult): string {
  if (!chain.ok) return `KETEN GEBROKEN @ #${chain.brokenAtSeq}`;
  const { total, verified } = chain.legacy;
  if (total === 0) return "KETEN INTACT · hash-geverifieerd";
  if (verified === total) return `KETEN INTACT · hash-geverifieerd (incl. ${total} regels in het oude formaat)`;
  return `KETEN INTACT · ${total - verified} van ${total} regels in het oude formaat niet volledig verifieerbaar`;
}
