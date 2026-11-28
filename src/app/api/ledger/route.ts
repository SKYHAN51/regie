import { NextResponse } from "next/server";
import { ledger } from "@/core/ledger/ledger";
import { ledgerDB } from "@/server/db";
import { authorized } from "@/server/auth";

// Read-only projection of the Action Ledger (spec §7). The control room reads
// ONLY through here. `?tenant=` is required; `?since=` filters by seq.
export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const tenant = url.searchParams.get("tenant");
  if (!tenant) {
    return NextResponse.json({ error: "?tenant= required" }, { status: 400 });
  }
  const since = Number(url.searchParams.get("since") ?? "0");
  try {
    const db = ledgerDB();
    const entries = await ledger.getForTenant(db, tenant);
    // Phase 3: the v1 boundary travels with the rows, so the browser verifies exactly as the server would.
    const legacy_until_seq = (await db.legacyUntilSeq?.(tenant)) ?? 0;
    return NextResponse.json({ entries: since > 0 ? entries.filter((e) => e.seq > since) : entries, legacy_until_seq });
  } catch (e) {
    // Surface the cause (missing env, bad key, unreachable DB) instead of a bare 500.
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
