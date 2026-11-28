import { digest } from "@/core/ledger/hash";
import { ledger, type LedgerDB } from "@/core/ledger/ledger";
import type { LedgerEntry } from "@/core/ledger/types";

// The core emits an ExecuteIntent to n8n (Plane 3). n8n performs the real-world
// side effect and calls back with the result, which the core writes as an
// `execute` ledger entry. n8n NEVER writes the ledger directly (spec §6).
export interface ExecuteIntent {
  tenant_id: string;
  ledger_seq: number; // the decision/draft entry this intent executes
  channel: string;
  target: string;     // phone / handle
  payload: { text?: string; goal?: string };
  /** Phase 3 (spec 4.7): `${tenant_id}:${ledger_seq}`; derived when an older stored intent lacks it. */
  idempotency_key?: string;
}

export interface DispatchDeps {
  fetch: typeof fetch;
  webhookBase: string;
  /** Phase 3 (spec 4.9): sent as `x-regie-dispatch-key`; n8n's execute webhook refuses calls without it. */
  secret: string;
}

/** A send that did not reach n8n or that n8n refused: never reported as dispatched. */
export class DispatchError extends Error {}

export const idempotencyKey = (intent: ExecuteIntent) => intent.idempotency_key ?? `${intent.tenant_id}:${intent.ledger_seq}`;

export async function dispatch(intent: ExecuteIntent, deps: DispatchDeps): Promise<void> {
  // Fail closed: never send an unauthenticated intent.
  if (!deps.secret) throw new DispatchError("N8N_WEBHOOK_SECRET is not set");
  const key = idempotencyKey(intent);
  let res: Response;
  try {
    res = await deps.fetch(`${deps.webhookBase}/execute`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key, "x-regie-dispatch-key": deps.secret },
      body: JSON.stringify({ ...intent, idempotency_key: key }),
    });
  } catch (e) {
    throw new DispatchError(`n8n unreachable: ${(e as Error).message}`);
  }
  if (!res.ok) throw new DispatchError(`n8n answered ${res.status}`);
}

export interface N8nCallback {
  tenant_id: string;
  ledger_seq: number; // the intent this result corresponds to
  channel: string;
  target: string;
  ok: boolean;
  provider_ref?: string;
}

// Writes the `execute` ledger entry from an n8n result. Phase 3 (spec 4.7): once per intent; a
// repeated callback gets the existing entry back (the database index backs this under concurrency).
// A callback during a halt still reports what already happened, so it is recorded and marked.
export async function handleN8nCallback(
  result: N8nCallback,
  db: LedgerDB,
  opts: { duringHalt?: boolean } = {},
): Promise<LedgerEntry> {
  const existing = (await ledger.getForTenant(db, result.tenant_id)).find(
    (e) => e.action_type === "execute" && e.subject_ref.ledger_seq === result.ledger_seq,
  );
  if (existing) return existing;
  return ledger.append(db, {
    tenant_id: result.tenant_id,
    actor: "n8n",
    action_type: "execute",
    subject_ref: { ledger_seq: result.ledger_seq },
    input_digest: digest(result),
    output: opts.duringHalt ? { ...result, during_halt: true } : result,
  });
}
