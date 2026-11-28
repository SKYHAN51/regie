import { NextResponse } from "next/server";
import { env } from "@/config/env";
import { signCheckpoint } from "@/core/ledger/checkpoint";
import { ledgerDB } from "@/server/db";
import { checkpointKeys } from "@/server/checkpoint";

// Phase 3 (spec 4.6, D1): the public, signed head of the demo tenant's chain. Anyone may fetch and keep
// it; a later rewrite of the chain contradicts every copy. Only the demo tenant, and never unsigned.
export async function GET(req: Request) {
  const demo = env("REGIE_DEMO_TENANT_ID");
  const asked = new URL(req.url).searchParams.get("tenant");
  if (!demo || (asked && asked !== demo)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const keys = checkpointKeys();
  if (!keys) return NextResponse.json({ error: "checkpoints not configured" }, { status: 503 });
  const head = await ledgerDB().lastForTenant(demo);
  if (!head) return NextResponse.json({ error: "empty ledger" }, { status: 404 });
  const cp = signCheckpoint({ tenant_id: demo, seq: head.seq, head_hash: head.hash }, keys.privatePem);
  return NextResponse.json(cp, { headers: { "cache-control": "no-store" } });
}
