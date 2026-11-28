import { resolve } from "node:path";
import { NextResponse } from "next/server";
import { ingest } from "@/core/ingest/ingest";
import { respondToInbound } from "@/core/inbound/respond";
import { loadBundle } from "@/core/bundle/loader";
import { defaultModel } from "@/server/model";
import { noopWebDispatch } from "@/server/demo-dispatch";
import { ledger } from "@/core/ledger/ledger";
import { findOpenGateRequestSeq } from "@/core/gate/lookup";
import { rateLimitKey } from "@/server/rate-limit";
import { allowVisitor, dailyBudget, demoStore, spendModelCall, validSessionId } from "@/server/demo-guard";
import { resolveDemoTenant } from "@/server/demo-tenant";
import { ledgerDB, leadStore, getTrustState } from "@/server/db";
import type { ContactEvent } from "@/core/contact/types";
import type { Lead } from "@/core/lead/types";
import type { EmitOutcome } from "@/core/brain/emit";
import type { DecideResponse } from "@/core/brain/types";

// Public, unauthenticated endpoint for the glass-box demo page (spec §4.3).
// Hardcoded to the demo tenant only — never a stand-in for the real,
// authenticated /api/ingest/[channel] webhook.
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

export async function POST(req: Request) {
  const body = (await req.json()) as Partial<{ session_id: string; text: string }>;
  // The id lands in the prompt and the ledger, so only the UUID the page generates is accepted.
  if (!validSessionId(body.session_id)) {
    return NextResponse.json({ error: "session_id (uuid) required" }, { status: 400 });
  }
  if (!body.text || typeof body.text !== "string" || body.text.length === 0 || body.text.length > 500) {
    return NextResponse.json({ error: "text required, max 500 characters" }, { status: 400 });
  }

  // Phase 3 (spec 4.8): one limit across every instance (Upstash when configured, memory otherwise).
  if (!(await allowVisitor(demoStore(), rateLimitKey(req.headers), RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS))) {
    return NextResponse.json({ error: "too many demo messages, try again later" }, { status: 429 });
  }

  // Resolve + validate the demo tenant BEFORE any write: the row must really be
  // the demo tenant, and a paused (halted) demo takes no action at all.
  const demo = await resolveDemoTenant();
  if (!demo.ok) {
    if (demo.reason === "paused") {
      return NextResponse.json({
        outcome: "none",
        draft: null,
        rationale: "De demo is tijdelijk gepauzeerd. Er wordt nu niets verwerkt.",
        confidence: 0,
        gate_seq: null,
      });
    }
    return NextResponse.json({ error: "demo tenant not configured" }, { status: 500 });
  }
  const tenant = demo.tenant;
  const tenant_id = tenant.id;

  // Phase 3 (spec 4.8): the daily model budget across all visitors, checked before anything is written.
  if (!(await spendModelCall(demoStore(), Date.now(), dailyBudget()))) {
    return NextResponse.json({ error: "demo vandaag vol, probeer morgen opnieuw" }, { status: 503 });
  }

  const db = ledgerDB();
  const store = leadStore();

  let event: ContactEvent;
  let lead: Lead;
  try {
    ({ event, lead } = await ingest("web_form", { session_id: body.session_id, text: body.text }, tenant_id, { db, store }));
  } catch (e) {
    // Never echo the raw failure: it can be a Postgres/Supabase error string.
    console.error("[demo/message] ingest failed:", e);
    return NextResponse.json({ error: "kon het bericht niet verwerken, probeer het opnieuw" }, { status: 422 });
  }

  let outcome: EmitOutcome;
  let decision: DecideResponse;
  try {
    const bundle = loadBundle(resolve(process.cwd(), "bundles", `${tenant.vertical_bundle_id}.yaml`));
    const trustState = await getTrustState(tenant_id);
    ({ outcome, decision } = await respondToInbound(
      { event, lead, bundle, trustState },
      { db, model: defaultModel(), dispatchFn: noopWebDispatch },
    ));
  } catch {
    return NextResponse.json(
      { error: "kon geen antwoord genereren, probeer het opnieuw" },
      { status: 502 },
    );
  }

  let gate_seq: number | null = null;
  if (outcome === "gate") {
    const entries = await ledger.getForTenant(db, tenant_id);
    gate_seq = findOpenGateRequestSeq(entries, lead.id);
  }

  return NextResponse.json({
    outcome,
    draft: decision.draft ?? null,
    rationale: decision.rationale,
    confidence: decision.confidence,
    gate_seq,
  });
}
