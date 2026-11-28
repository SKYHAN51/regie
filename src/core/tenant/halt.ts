import { digest } from "@/core/ledger/hash";
import { ledger, type LedgerDB } from "@/core/ledger/ledger";
import type { LedgerEntry, NewLedgerEntry } from "@/core/ledger/types";

// The kill switch (spec §8, EU AI Act Art. 14). Halting a tenant sets its status
// to `paused` — the scheduler's `tick` then produces zero actions. The status
// flip is a DB write in the API layer; here we record it in the ledger so the
// halt/resume itself is receipted and attributable to a human.
function haltInput({ tenant_id, paused, human_id }: { tenant_id: string; paused: boolean; human_id: string }): NewLedgerEntry {
  return {
    tenant_id,
    actor: "human",
    action_type: "state_change",
    subject_ref: {},
    input_digest: digest({ halt: paused }),
    output: { tenant_status: paused ? "paused" : "active" },
    human_id,
  };
}

export async function logHalt(
  db: LedgerDB,
  args: { tenant_id: string; paused: boolean; human_id: string },
): Promise<LedgerEntry> {
  return ledger.append(db, haltInput(args));
}

/** Phase 3 (spec 4.2): the halt entry, computed but not stored, for the one-transaction `halt_tenant` RPC. */
export async function prepareHalt(
  db: LedgerDB,
  args: { tenant_id: string; paused: boolean; human_id: string },
): Promise<LedgerEntry> {
  return ledger.prepare(db, haltInput(args));
}

/** Phase 3 (spec 4.3): what the ledger itself says about the halt: the last tenant_status record wins. */
export function pausedByLedger(entries: LedgerEntry[]): boolean {
  for (let i = entries.length - 1; i >= 0; i--) {
    const status = (entries[i].output as { tenant_status?: string } | null)?.tenant_status;
    if (entries[i].action_type === "state_change" && status) return status === "paused";
  }
  return false;
}
