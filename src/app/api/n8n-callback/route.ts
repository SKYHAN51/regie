import { NextResponse } from "next/server";
import { handleN8nCallback, type N8nCallback } from "@/limbs/execute";
import { ledgerDB } from "@/server/db";
import { authorized } from "@/server/auth";
import { tenantStatus } from "@/server/gate";

// n8n posts here after performing a real-world side effect. We write the
// `execute` ledger entry (n8n never writes the ledger directly — spec §6).
// Phase 3 (spec 4.3, 4.7): once per intent, and marked when it arrives during a halt.
export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json()) as N8nCallback;
  if (!body?.tenant_id || typeof body.ledger_seq !== "number") {
    return NextResponse.json({ error: "tenant_id and ledger_seq required" }, { status: 400 });
  }
  const duringHalt = (await tenantStatus(body.tenant_id)) === "paused";
  const entry = await handleN8nCallback(body, ledgerDB(), { duringHalt });
  return NextResponse.json({ seq: entry.seq, hash: entry.hash });
}
