import { NextResponse } from "next/server";
import { resolveGate, GateResolveError } from "@/core/gate/resolve";
import { ledgerDB } from "@/server/db";
import { dispatchIntent } from "@/server/dispatch";
import { authorized, operatorId } from "@/server/auth";
import { gateTtlMs, tenantStatus } from "@/server/gate";

// Human resolution of a gated action (spec §4.6). On approve, resolveGate
// dispatches the carried ExecuteIntent → n8n → an `execute` entry via callback.
// Phase 3: the approver is the server's operator, not a name in the body; a halt or
// an expired proposal refuses the approval (409).
export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json()) as { tenant_id?: string; ledger_seq?: number; decision?: string };
  if (!body.tenant_id || typeof body.ledger_seq !== "number" ||
      (body.decision !== "approve" && body.decision !== "reject")) {
    return NextResponse.json(
      { error: "tenant_id, ledger_seq, decision(approve|reject) required" },
      { status: 400 },
    );
  }
  try {
    const { gate, dispatched, error } = await resolveGate(
      { tenant_id: body.tenant_id, ledger_seq: body.ledger_seq, decision: body.decision, human_id: operatorId() },
      { db: ledgerDB(), dispatchFn: dispatchIntent, tenantStatus, gateTtlMs: gateTtlMs() },
    );
    if (error) {
      // the approval is on the record; the send failed and is not reported as done (spec 4.7)
      return NextResponse.json({ seq: gate.seq, action_type: gate.action_type, dispatched, error: "goedgekeurd, versturen mislukt" }, { status: 502 });
    }
    return NextResponse.json({ seq: gate.seq, action_type: gate.action_type, dispatched });
  } catch (e) {
    if (e instanceof GateResolveError) {
      return NextResponse.json({ error: e.message }, { status: 409 });
    }
    throw e;
  }
}
