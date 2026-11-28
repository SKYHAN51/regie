import { digest } from "@/core/ledger/hash";
import { ledger, type LedgerDB } from "@/core/ledger/ledger";
import type { LedgerEntry } from "@/core/ledger/types";
import type { ExecuteIntent } from "@/limbs/execute";

// Reversibility (spec §8, EU AI Act Art. 14). A human can revert an executed
// action: we append a `revert` entry (never delete the original — the ledger is
// append-only) and, when a correction is supplied, dispatch a compensating
// side effect (e.g. a retraction message). The revert is itself receipted.
export interface RevertRequest {
  tenant_id: string;
  ledger_seq: number; // the `execute` entry being reverted
  human_id: string;
  reason: string;
  correction?: string; // optional compensating message text
}

export interface RevertDeps {
  db: LedgerDB;
  dispatchFn: (intent: ExecuteIntent) => Promise<void>;
}

export class RevertError extends Error {}

export async function revertExecute(
  req: RevertRequest,
  deps: RevertDeps,
): Promise<{ revert: LedgerEntry; dispatched: boolean }> {
  const entries = await ledger.getForTenant(deps.db, req.tenant_id);
  const target = entries.find((e) => e.seq === req.ledger_seq && e.action_type === "execute");
  if (!target) {
    throw new RevertError(`No execute entry at seq ${req.ledger_seq} for tenant ${req.tenant_id}`);
  }
  const already = entries.find(
    (e) => e.action_type === "revert" && e.subject_ref.ledger_seq === req.ledger_seq,
  );
  if (already) throw new RevertError(`Entry ${req.ledger_seq} already reverted`);

  const revert = await ledger.append(deps.db, {
    tenant_id: req.tenant_id,
    actor: "human",
    action_type: "revert",
    subject_ref: { ledger_seq: req.ledger_seq },
    input_digest: digest({ ledger_seq: req.ledger_seq, reason: req.reason }),
    output: { reason: req.reason },
    human_id: req.human_id,
  });

  const orig = (target.output ?? {}) as { channel?: string; target?: string };
  if (req.correction && orig.channel && orig.target) {
    await deps.dispatchFn({
      tenant_id: req.tenant_id,
      ledger_seq: revert.seq,
      channel: orig.channel,
      target: orig.target,
      payload: { goal: "revert", text: req.correction },
    });
    return { revert, dispatched: true };
  }
  return { revert, dispatched: false };
}
