import { digest } from "@/core/ledger/hash";
import { ledger, type LedgerDB } from "@/core/ledger/ledger";
import type { LedgerEntry } from "@/core/ledger/types";
import { pausedByLedger } from "@/core/tenant/halt";
import type { TenantStatus } from "@/core/tenant/types";
import type { ExecuteIntent } from "@/limbs/execute";

/** How long a proposal may wait for approval (spec 4.4): the same 72 hours as EXPIRE_DELAY_MINUTES. */
export const DEFAULT_GATE_TTL_MS = 72 * 3_600_000;

// Human resolution of a gated action (spec §4.6). Writes gate_approve|gate_reject
// (actor: human) and, on approve, dispatches the ExecuteIntent the gate_request
// carried. The ledger stays the single source of truth — approval is itself an
// appended, hash-chained entry, never a mutation of the pending one.
export interface GateResolution {
  tenant_id: string;
  ledger_seq: number; // the gate_request entry being resolved
  decision: "approve" | "reject";
  human_id: string;
}

export interface ResolveGateDeps {
  db: LedgerDB;
  dispatchFn: (intent: ExecuteIntent) => Promise<void>;
  /** The stored tenant status (Phase 3); the ledger's own halt record is always checked as well. */
  tenantStatus?: (tenant_id: string) => Promise<TenantStatus | null>;
  now?: () => number;
  gateTtlMs?: number;
}

export class GateResolveError extends Error {}

export async function resolveGate(
  res: GateResolution,
  deps: ResolveGateDeps,
): Promise<{ gate: LedgerEntry; dispatched: boolean; error?: string }> {
  const entries = await ledger.getForTenant(deps.db, res.tenant_id);
  const request = entries.find((e) => e.seq === res.ledger_seq && e.action_type === "gate_request");
  if (!request) {
    throw new GateResolveError(`No gate_request at seq ${res.ledger_seq} for tenant ${res.tenant_id}`);
  }
  // A gate can only be resolved once — reject double-approval / double-reject.
  const already = entries.find(
    (e) => e.subject_ref.ledger_seq === res.ledger_seq &&
      (e.action_type === "gate_approve" || e.action_type === "gate_reject"),
  );
  if (already) {
    throw new GateResolveError(`Gate at seq ${res.ledger_seq} already resolved (${already.action_type})`);
  }
  // Phase 3 (spec 4.3, 4.4): an approval carries something out, so a halt or an expired proposal stops it.
  // A rejection carries nothing out and stays allowed.
  if (res.decision === "approve") {
    if (pausedByLedger(entries) || (await deps.tenantStatus?.(res.tenant_id)) === "paused") {
      throw new GateResolveError("tenant halted");
    }
    const now = deps.now?.() ?? Date.now();
    if (now - Date.parse(request.ts) > (deps.gateTtlMs ?? DEFAULT_GATE_TTL_MS)) {
      throw new GateResolveError("gate expired");
    }
  }

  const gate = await ledger.append(deps.db, {
    tenant_id: res.tenant_id,
    actor: "human",
    action_type: res.decision === "approve" ? "gate_approve" : "gate_reject",
    subject_ref: { ledger_seq: res.ledger_seq },
    input_digest: digest(res),
    output: { decision: res.decision },
    human_id: res.human_id,
  });

  if (res.decision === "approve") {
    const payload = request.output as { execute?: ExecuteIntent };
    if (!payload?.execute) {
      throw new GateResolveError(`gate_request at seq ${res.ledger_seq} has no execute intent`);
    }
    // Phase 3 (spec 4.7): the approval stays on the record, but a failed send is never reported as sent.
    try {
      await deps.dispatchFn(payload.execute);
    } catch (e) {
      return { gate, dispatched: false, error: (e as Error).message };
    }
    return { gate, dispatched: true };
  }
  return { gate, dispatched: false };
}
