import { handleN8nCallback, type ExecuteIntent } from "@/limbs/execute";
import { ledgerDB } from "@/server/db";
import type { LedgerDB } from "@/core/ledger/ledger";

// Demo-only dispatch: writes the same `execute` ledger entry a real n8n
// callback would (spec §4.4), but never calls n8n or an external channel —
// there is no real recipient for a public visitor's session. The `db` param
// defaults to the real Supabase-backed ledger (matching the `ledgerDB(client
// = supabase())` injection idiom already used in this file) so this same
// function is both the production wiring and directly unit-testable.
export async function noopWebDispatch(intent: ExecuteIntent, db: LedgerDB = ledgerDB()): Promise<void> {
  await handleN8nCallback(
    {
      tenant_id: intent.tenant_id,
      ledger_seq: intent.ledger_seq,
      channel: intent.channel,
      target: intent.target,
      ok: true,
      provider_ref: "demo-noop",
    },
    db,
  );
}
