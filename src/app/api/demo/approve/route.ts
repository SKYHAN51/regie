import { NextResponse } from "next/server";
import { resolveGate, GateResolveError } from "@/core/gate/resolve";
import { gateRequestBelongsToContact } from "@/core/gate/lookup";
import { noopWebDispatch } from "@/server/demo-dispatch";
import { rateLimitKey } from "@/server/rate-limit";
import { allowVisitor, demoStore, validSessionId } from "@/server/demo-guard";
import { resolveDemoTenant } from "@/server/demo-tenant";
import { ledger } from "@/core/ledger/ledger";
import { ledgerDB, leadStore } from "@/server/db";
import { gateTtlMs, tenantStatus } from "@/server/gate";

// Public counterpart to /api/demo/message. Ownership-checked so one visitor's
// session can never resolve a gate belonging to another visitor's thread —
// never a stand-in for the real, authenticated /api/gate endpoint.
//
// Its own rate-limit bucket, separate from /api/demo/message: these are
// different endpoints with different cost profiles, but both are public,
// unauthenticated and do multiple ledger reads per call, so both are capped.
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

export async function POST(req: Request) {
  const body = (await req.json()) as Partial<{
    session_id: string;
    ledger_seq: number;
    decision: "approve" | "reject";
  }>;
  if (
    !validSessionId(body.session_id) ||
    typeof body.ledger_seq !== "number" ||
    (body.decision !== "approve" && body.decision !== "reject")
  ) {
    return NextResponse.json(
      { error: "session_id, ledger_seq, decision(approve|reject) required" },
      { status: 400 },
    );
  }

  // Phase 3 (spec 4.8): the same shared limit as /api/demo/message.
  if (!(await allowVisitor(demoStore(), rateLimitKey(req.headers), RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS))) {
    return NextResponse.json({ error: "too many demo requests, try again later" }, { status: 429 });
  }

  // Same guard as /api/demo/message: the tenant must really be the demo tenant,
  // and a paused (halted) demo resolves nothing.
  const demo = await resolveDemoTenant();
  if (!demo.ok) {
    if (demo.reason === "paused") {
      return NextResponse.json({ error: "demo tijdelijk gepauzeerd" }, { status: 503 });
    }
    return NextResponse.json({ error: "demo tenant not configured" }, { status: 500 });
  }
  const tenant_id = demo.tenant.id;

  const db = ledgerDB();

  const entries = await ledger.getForTenant(db, tenant_id);
  const leads = await leadStore().activeLeads(tenant_id);
  if (!gateRequestBelongsToContact(entries, leads, body.ledger_seq, body.session_id)) {
    return NextResponse.json({ error: "not your gate to resolve" }, { status: 403 });
  }

  try {
    // Phase 3 (spec 4.3-4.5): a halt or an expired proposal refuses approval; the visitor is recorded as such.
    const { gate, dispatched } = await resolveGate(
      { tenant_id, ledger_seq: body.ledger_seq, human_id: `demo:${body.session_id}`, decision: body.decision },
      { db, dispatchFn: noopWebDispatch, tenantStatus, gateTtlMs: gateTtlMs() },
    );
    return NextResponse.json({ seq: gate.seq, action_type: gate.action_type, dispatched });
  } catch (e) {
    if (e instanceof GateResolveError) {
      if (e.message === "tenant halted") return NextResponse.json({ error: "demo tijdelijk gepauzeerd" }, { status: 503 });
      if (e.message === "gate expired") return NextResponse.json({ error: "dit voorstel is verlopen" }, { status: 409 });
      // The other messages embed the tenant UUID and internal seq state — log them, but
      // hand the public only a generic line.
      console.error("[demo/approve] gate resolve failed:", e.message);
      return NextResponse.json({ error: "deze actie is al afgehandeld" }, { status: 409 });
    }
    throw e;
  }
}
