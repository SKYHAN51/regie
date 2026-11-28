import { digest } from "@/core/ledger/hash";
import { ledger, type LedgerDB } from "@/core/ledger/ledger";

// Phase 3 (spec 4.4): a proposal that nobody approved in time is closed on the record by the system,
// so it cannot be approved days later and the pending list stays honest. Returns how many it closed.
export async function expireGates(
  db: LedgerDB,
  tenant_id: string,
  { now, ttlMs }: { now: number; ttlMs: number },
): Promise<number> {
  const entries = await ledger.getForTenant(db, tenant_id);
  const resolved = new Set(
    entries
      .filter((e) => e.action_type === "gate_approve" || e.action_type === "gate_reject")
      .map((e) => e.subject_ref.ledger_seq),
  );
  const hours = Math.round(ttlMs / 3_600_000);
  let closed = 0;
  for (const e of entries) {
    if (e.action_type !== "gate_request" || resolved.has(e.seq) || now - Date.parse(e.ts) <= ttlMs) continue;
    await ledger.append(db, {
      tenant_id,
      actor: "system",
      action_type: "gate_reject",
      subject_ref: { ledger_seq: e.seq },
      input_digest: digest({ expired: e.seq }),
      output: { decision: "reject", reason: "expired" },
      rationale: `Verlopen: geen akkoord binnen ${hours} uur`,
    });
    closed += 1;
  }
  return closed;
}
