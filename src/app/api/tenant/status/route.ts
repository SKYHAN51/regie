import { NextResponse } from "next/server";
import { prepareHalt } from "@/core/tenant/halt";
import { haltTenantAtomic, ledgerDB } from "@/server/db";
import { authorized, operatorId } from "@/server/auth";

// The kill switch (Art. 14). Sets tenant status and receipts the flip in the
// ledger. A paused tenant produces zero new dispatches (enforced in `tick`,
// follow-ups and, since Phase 3, in resolveGate for approvals that were waiting).
// Phase 3 (spec 4.2, 4.5): both writes in one transaction; the operator comes from the server.
export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json()) as { tenant_id?: string; paused?: boolean };
  if (!body.tenant_id || typeof body.paused !== "boolean") {
    return NextResponse.json({ error: "tenant_id, paused(boolean) required" }, { status: 400 });
  }
  const status = body.paused ? "paused" : "active";
  const entry = await prepareHalt(ledgerDB(), { tenant_id: body.tenant_id, paused: body.paused, human_id: operatorId() });
  await haltTenantAtomic(body.tenant_id, status, entry);
  return NextResponse.json({ status, seq: entry.seq });
}
