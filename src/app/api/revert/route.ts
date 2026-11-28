import { NextResponse } from "next/server";
import { revertExecute, RevertError } from "@/core/revert/revert";
import { ledgerDB } from "@/server/db";
import { dispatchIntent } from "@/server/dispatch";
import { authorized, operatorId } from "@/server/auth";

// Reversibility (Art. 14). Appends a `revert` entry and, when a correction is
// given, dispatches a compensating message. The original entry is never mutated.
// Phase 3 (spec 4.5): the operator comes from the server, not from the body.
export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json()) as { tenant_id?: string; ledger_seq?: number; reason?: string; correction?: string };
  if (!body.tenant_id || typeof body.ledger_seq !== "number" || !body.reason) {
    return NextResponse.json({ error: "tenant_id, ledger_seq, reason required" }, { status: 400 });
  }
  try {
    const { revert, dispatched } = await revertExecute(
      { tenant_id: body.tenant_id, ledger_seq: body.ledger_seq, reason: body.reason, correction: body.correction, human_id: operatorId() },
      { db: ledgerDB(), dispatchFn: dispatchIntent },
    );
    return NextResponse.json({ seq: revert.seq, dispatched });
  } catch (e) {
    if (e instanceof RevertError) return NextResponse.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
